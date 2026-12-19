import mongoose from 'mongoose';
import {
  Exam,
  ExamAttempt,
  StudentAnswer,
  ExamResult,
  Question,
  IQuestionResult,
  CodeSubmission,
} from '../models';
import { QUESTION_TYPES } from '../constants';
import { EmailService } from './email.service';
import { createGroupBatchLoader, createBulkWriteCoalescer } from '../utils/batchCoalescer';

const loadAnswersByAttemptBatch = createGroupBatchLoader<any>('attemptId', (attemptIds) =>
  StudentAnswer.find({ attemptId: { $in: attemptIds } })
    .select('attemptId questionId answerValue isEvaluated marksAwarded teacherFeedback')
    .lean()
);

const coalesceExamResultBulkWrite = createBulkWriteCoalescer<any>(async (ops) => {
  await ExamResult.collection.bulkWrite(ops, { ordered: false });
});

// Short-lived question bank cache keyed by examId + sorted question IDs for concurrent submit bursts
const examQuestionsCache = new Map<string, { promise: Promise<any[]>; cachedAt: number }>();
const QUESTIONS_CACHE_TTL_MS = 5000;

async function getCachedQuestions(cacheKey: string, questionIds: any[]): Promise<any[]> {
  const now = Date.now();
  const cached = examQuestionsCache.get(cacheKey);
  if (cached && now - cached.cachedAt < QUESTIONS_CACHE_TTL_MS) {
    return cached.promise;
  }
  const promise = Question.find({ _id: { $in: questionIds } })
    .lean()
    .catch((err) => {
      examQuestionsCache.delete(cacheKey);
      throw err;
    });
  examQuestionsCache.set(cacheKey, { promise, cachedAt: now });
  return promise;
}

export class EvaluationService {
  static async prefetchStudentAnswers(attemptId: string | mongoose.Types.ObjectId): Promise<any[]> {
    return StudentAnswer.find({ attemptId })
      .select('questionId answerValue isEvaluated marksAwarded teacherFeedback')
      .lean();
  }

  static async prefetchStudentAnswersCoalesced(
    attemptId: string | mongoose.Types.ObjectId
  ): Promise<any[]> {
    return loadAnswersByAttemptBatch(attemptId);
  }

  /**
   * Evaluates an exam attempt, grades all objective questions and programming submissions,
   * calculates score and percentage, and generates/updates ExamResult.
   */
  static async evaluateAttempt(
    attemptId: string | mongoose.Types.ObjectId,
    preloaded?: {
      attempt?: any;
      exam?: any;
      studentAnswers?: any[];
      asyncEmail?: boolean;
      deferAnswerSync?: boolean;
    }
  ): Promise<any> {
    const attempt = preloaded?.attempt || (await ExamAttempt.findById(attemptId).lean());
    if (!attempt) {
      throw new Error(`Attempt not found: ${attemptId}`);
    }

    const exam = preloaded?.exam || (await Exam.findById(attempt.examId).lean());
    if (!exam) {
      throw new Error(`Exam not found: ${attempt.examId}`);
    }

    const questionIds = (exam.questions || []).map((q: any) => q.questionId);
    const qCacheKey = `${exam._id.toString()}:${questionIds.map((q: any) => q.toString()).join(',')}`;

    // Fetch answers (or reuse preloaded) and cached questions concurrently in lean mode
    const [studentAnswers, questions] = await Promise.all([
      preloaded?.studentAnswers
        ? Promise.resolve(preloaded.studentAnswers)
        : this.prefetchStudentAnswers(attempt._id),
      getCachedQuestions(qCacheKey, questionIds),
    ]);

    const answerMap = new Map<string, any>();
    for (const ans of studentAnswers) {
      answerMap.set(ans.questionId.toString(), ans);
    }

    const questionMap = new Map<string, any>();
    let hasProgrammingQuestions = false;
    for (const q of questions) {
      questionMap.set(q._id.toString(), q);
      if (q.type === QUESTION_TYPES.PROGRAMMING || q.type === QUESTION_TYPES.DEBUGGING) {
        hasProgrammingQuestions = true;
      }
    }

    // Batch-fetch latest 'submit' CodeSubmission per question only if needed
    const latestSubmissionMap = new Map<string, any>();
    if (hasProgrammingQuestions) {
      const codeSubmissions = await CodeSubmission.find({
        attemptId: attempt._id,
        type: 'submit',
      })
        .sort({ createdAt: -1 })
        .lean();

      for (const sub of codeSubmissions) {
        const qKey = sub.questionId.toString();
        if (!latestSubmissionMap.has(qKey)) {
          latestSubmissionMap.set(qKey, sub);
        }
      }
    }

    let totalScore = 0;
    let totalMaxMarks = 0;
    let totalProgrammingScore = 0;
    let totalProgrammingMaxMarks = 0;
    let hasPendingEvaluation = false;
    const questionBreakdown: IQuestionResult[] = [];
    const answerBulkOps: any[] = [];

    for (const examQ of exam.questions || []) {
      const qIdStr = examQ.questionId.toString();
      const question = questionMap.get(qIdStr);
      if (!question) continue;

      const studentAnsDoc = answerMap.get(qIdStr);
      const studentVal = studentAnsDoc ? studentAnsDoc.answerValue : null;

      const maxMarks = examQ.marks || question.defaultMarks || 1;
      const penalty = exam.negativeMarking?.enabled
        ? exam.negativeMarking.penaltyPerQuestion || examQ.negativeMarks || 0
        : 0;

      totalMaxMarks += maxMarks;

      let marksObtained = 0;
      let isCorrect = false;
      let isPartial = false;
      let verdict: string | undefined = undefined;
      let passedTestCases: number | undefined = undefined;
      let totalTestCases: number | undefined = undefined;
      let language: string | undefined = undefined;
      let codeSubmissionId: mongoose.Types.ObjectId | undefined = undefined;

      switch (question.type) {
        case QUESTION_TYPES.MCQ: {
          if (studentVal !== null && studentVal !== undefined && studentVal !== '') {
            const correctAnswer = question.correctAnswers[0];
            if (String(studentVal).trim() === String(correctAnswer).trim()) {
              marksObtained = maxMarks;
              isCorrect = true;
            } else if (penalty > 0) {
              marksObtained = -penalty;
            }
          }
          break;
        }

        case QUESTION_TYPES.TRUE_FALSE: {
          if (studentVal !== null && studentVal !== undefined && studentVal !== '') {
            const correctVal = String(question.correctAnswers[0]).toLowerCase().trim();
            const givenVal = String(studentVal).toLowerCase().trim();
            if (givenVal === correctVal) {
              marksObtained = maxMarks;
              isCorrect = true;
            } else if (penalty > 0) {
              marksObtained = -penalty;
            }
          }
          break;
        }

        case QUESTION_TYPES.FILL_BLANK: {
          if (studentVal !== null && studentVal !== undefined && String(studentVal).trim() !== '') {
            const normalizedGiven = String(studentVal).toLowerCase().trim();
            const matched = question.correctAnswers.some(
              (ans: string) => ans.toLowerCase().trim() === normalizedGiven
            );
            if (matched) {
              marksObtained = maxMarks;
              isCorrect = true;
            } else if (penalty > 0) {
              marksObtained = -penalty;
            }
          }
          break;
        }

        case QUESTION_TYPES.MULTIPLE_SELECT: {
          if (Array.isArray(studentVal) && studentVal.length > 0) {
            const correctSet = new Set(question.correctAnswers.map((a: string) => String(a).trim()));
            const givenSet = new Set(studentVal.map((a: string) => String(a).trim()));

            let correctCount = 0;
            let wrongCount = 0;

            for (const ans of givenSet) {
              if (correctSet.has(ans)) {
                correctCount++;
              } else {
                wrongCount++;
              }
            }

            if (wrongCount === 0 && correctCount === correctSet.size) {
              marksObtained = maxMarks;
              isCorrect = true;
            } else if (wrongCount === 0 && correctCount > 0) {
              marksObtained = Number(((correctCount / correctSet.size) * maxMarks).toFixed(2));
              isPartial = true;
            } else if (penalty > 0) {
              marksObtained = -penalty;
            }
          }
          break;
        }

        case QUESTION_TYPES.PROGRAMMING:
        case QUESTION_TYPES.DEBUGGING: {
          totalProgrammingMaxMarks += maxMarks;
          const submission = latestSubmissionMap.get(qIdStr);

          if (submission) {
            codeSubmissionId = submission._id as mongoose.Types.ObjectId;
            language = submission.language;
            verdict = submission.verdict;
            passedTestCases = submission.passedTestCasesCount;
            totalTestCases = submission.totalTestCasesCount;

            if (submission.status === 'completed') {
              marksObtained = submission.marksObtained;
              isCorrect = marksObtained === maxMarks;
              isPartial = marksObtained > 0 && marksObtained < maxMarks;
              totalProgrammingScore += marksObtained;
            } else {
              hasPendingEvaluation = true;
              marksObtained = 0;
            }
          } else if (studentAnsDoc && studentAnsDoc.isEvaluated) {
            marksObtained = studentAnsDoc.marksAwarded || 0;
            isCorrect = marksObtained === maxMarks;
            isPartial = marksObtained > 0 && marksObtained < maxMarks;
            totalProgrammingScore += marksObtained;
          } else {
            marksObtained = 0;
            verdict = 'No Submission';
          }
          break;
        }

        case QUESTION_TYPES.SHORT_ANSWER:
        case QUESTION_TYPES.LONG_ANSWER:
        case QUESTION_TYPES.CODE: {
          if (studentAnsDoc && studentAnsDoc.isEvaluated) {
            marksObtained = studentAnsDoc.marksAwarded || 0;
            isCorrect = marksObtained === maxMarks;
            isPartial = marksObtained > 0 && marksObtained < maxMarks;
          } else {
            hasPendingEvaluation = true;
            marksObtained = 0;
          }
          break;
        }

        default:
          marksObtained = 0;
      }

      totalScore += marksObtained;

      questionBreakdown.push({
        questionId: question._id,
        questionText: question.text,
        questionType: question.type,
        topic: question.topic || question.subject || exam.subject,
        studentAnswer: studentVal,
        correctAnswer:
          question.type === QUESTION_TYPES.PROGRAMMING || question.type === QUESTION_TYPES.DEBUGGING
            ? undefined
            : question.correctAnswers,
        marksObtained,
        maxMarks,
        isCorrect,
        isPartial,
        explanation: question.explanation,
        feedback: studentAnsDoc?.teacherFeedback,
        verdict,
        passedTestCases,
        totalTestCases,
        language,
        codeSubmissionId,
      });

      if (studentAnsDoc) {
        answerBulkOps.push({
          updateOne: {
            filter: { _id: studentAnsDoc._id },
            update: { $set: { isEvaluated: true, marksAwarded: marksObtained } },
          },
        });
      }
    }

    const finalScore = Math.max(0, Number(totalScore.toFixed(2)));
    const percentage = totalMaxMarks > 0 ? Number(((finalScore / totalMaxMarks) * 100).toFixed(2)) : 0;
    const isPassed = finalScore >= exam.passingMarks;
    const isReleased = exam.releaseResultsMode === 'immediate';
    const evaluationStatus = hasPendingEvaluation ? 'pending_evaluation' : 'completed';

    const now = new Date();
    const resultPayload = {
      attemptId: new mongoose.Types.ObjectId(attempt._id),
      examId: new mongoose.Types.ObjectId(exam._id),
      ...(attempt.studentId ? { studentId: new mongoose.Types.ObjectId(attempt.studentId) } : {}),
      studentInfo: attempt.studentInfo,
      totalScore: finalScore,
      maxScore: totalMaxMarks,
      percentage,
      isPassed,
      programmingScore: Number(totalProgrammingScore.toFixed(2)),
      programmingMaxScore: totalProgrammingMaxMarks,
      evaluationStatus,
      questionBreakdown,
      isReleased,
      ...(isReleased ? { releasedAt: now } : {}),
      evaluatedAt: now,
    };

    let result: any;
    if (preloaded?.deferAnswerSync) {
      await coalesceExamResultBulkWrite({
        updateOne: {
          filter: { attemptId: resultPayload.attemptId },
          update: {
            $set: { ...resultPayload, updatedAt: now },
            $setOnInsert: { emailSent: false, createdAt: now },
          },
          upsert: true,
        },
      });
      result = { ...resultPayload, emailSent: false };
    } else {
      result = await ExamResult.findOneAndUpdate(
        { attemptId: attempt._id },
        resultPayload,
        { upsert: true, returnDocument: 'after' }
      );
    }

    const runPostGradingSync = async () => {
      if (mongoose.connection.readyState !== 1) return;
      try {
        await Promise.all([
          ExamAttempt.updateOne({ _id: attempt._id }, { $set: { status: 'evaluated' } }),
          answerBulkOps.length > 0
            ? StudentAnswer.bulkWrite(answerBulkOps, { ordered: false })
            : Promise.resolve(),
        ]);
      } catch (err: any) {
        if (mongoose.connection.readyState === 1) {
          console.error('[Evaluation] Post-grading sync failed:', err.message);
        }
      }
    };

    if (preloaded?.deferAnswerSync) {
      const syncTimer = setTimeout(() => {
        void runPostGradingSync();
      }, 250);
      syncTimer.unref();
    } else {
      await runPostGradingSync();
    }

    // Dispatch result email (non-blocking during high-concurrency submitAttempt; skip synthetic .local domains)
    const recipientEmail: string = attempt.studentInfo?.email || '';
    if (!result.emailSent && recipientEmail && !recipientEmail.endsWith('.local')) {
      const studentName = attempt.studentInfo.name || 'Student';
      const dispatchEmail = async () => {
        try {
          const sent = await EmailService.sendExamResultEmail(
            attempt.studentInfo.email,
            studentName,
            exam.title,
            finalScore,
            totalMaxMarks,
            percentage,
            isPassed,
            exam.examCode,
            {
              programmingScore: totalProgrammingScore,
              programmingMaxScore: totalProgrammingMaxMarks,
              evaluationStatus,
            }
          );

          if (sent) {
            result.emailSent = true;
            result.emailSentAt = new Date();
            await ExamResult.updateOne(
              { _id: result._id },
              { $set: { emailSent: true, emailSentAt: result.emailSentAt } }
            );
          }
        } catch (err: any) {
          console.error('[Evaluation] Failed to dispatch result email:', err.message);
        }
      };

      if (preloaded?.asyncEmail) {
        const timer = setTimeout(() => {
          if (mongoose.connection.readyState === 1) {
            void dispatchEmail();
          }
        }, 1500);
        timer.unref();
      } else {
        await dispatchEmail();
      }
    }

    return result;
  }
}
