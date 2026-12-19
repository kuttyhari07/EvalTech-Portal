import { Response } from 'express';
import { z } from 'zod';
import { AIQuestionService, GeneratedQuestionItemSchema } from '../services/aiQuestion.service';
import { Question, QuestionBank, ProgrammingQuestion, ProgrammingTestCase } from '../models';
import { AuthRequest } from '../middleware/auth';
import { sendSuccess, sendError } from '../utils/response';
import { DifficultyLevel, QuestionType } from '../constants';

const generateSchema = z.object({
  subject: z.string().min(1, 'Subject is required'),
  topic: z.string().min(1, 'Topic is required'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  count: z.number().int().min(1).max(100).optional(),
  mcqCount: z.number().int().min(0).max(100).optional(),
  shortAnswerCount: z.number().int().min(0).max(50).optional(),
  codingCount: z.number().int().min(0).max(50).optional(),
  questionTypes: z.array(z.string()).optional(),
  marksPerQuestion: z.number().min(1).default(1),
  language: z.string().default('English'),
});

const generateProgSchema = z.object({
  subject: z.string().min(1, 'Subject is required'),
  topic: z.string().min(1, 'Topic is required'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
});

const generateFromDocSchema = z.object({
  fileBase64: z.string().optional(),
  fileName: z.string().optional(),
  mimeType: z.string().optional(),
  textContent: z.string().optional(),
  bankTitle: z.string().optional(),
  subject: z.string().optional(),
  count: z.number().int().min(1).max(100).optional(),
  mcqCount: z.number().int().min(0).max(100).optional(),
  shortAnswerCount: z.number().int().min(0).max(50).optional(),
  codingCount: z.number().int().min(0).max(50).optional(),
  questionTypes: z.enum(['all', 'mcq', 'programming', 'short_answer']).default('all'),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
});

const createBankWithQuestionsSchema = z.object({
  bankTitle: z.string().min(1, 'Question Bank title is required'),
  subject: z.string().min(1, 'Subject is required'),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
  existingBankId: z.string().optional(),
  questions: z.array(z.any()).min(1, 'At least one question is required'),
});

export class AIController {
  /**
   * Shared helper to persist a programming question along with its ProgrammingQuestion and ProgrammingTestCase records.
   */
  private static async persistProgrammingQuestion(params: {
    q: any;
    subject: string;
    topicFallback: string;
    difficulty: DifficultyLevel;
    userId: string;
    organizationId?: string;
    questionBankId?: string;
  }) {
    const { q, subject, topicFallback, difficulty, userId, organizationId, questionBankId } = params;

    const baseQ = await Question.create({
      subject,
      topic: q.topic || topicFallback,
      difficulty,
      type: 'programming',
      title: q.title || 'Coding Problem',
      text: q.problemStatement || q.title || 'Solve the coding problem',
      defaultMarks: Number(q.defaultMarks) || 10,
      negativeMarks: 0,
      tags: Array.isArray(q.tags) ? q.tags : [],
      options: [],
      correctAnswers: [],
      creatorId: userId,
      organizationId,
      questionBankId: questionBankId || undefined,
      approvalStatus: 'approved',
      isApproved: true,
      aiGenerated: true,
    });

    const progDoc = await ProgrammingQuestion.create({
      questionId: baseQ._id,
      creatorId: userId,
      organizationId,
      title: q.title || 'Coding Problem',
      problemStatement: q.problemStatement || q.title || 'Solve the coding problem.',
      problemDescriptionMarkdown: q.problemDescriptionMarkdown || q.problemStatement || '',
      inputFormat: q.inputFormat || '',
      outputFormat: q.outputFormat || '',
      constraints: q.constraints || '',
      difficulty,
      topic: q.topic || topicFallback,
      tags: Array.isArray(q.tags) ? q.tags : [],
      supportedLanguages: ['python', 'java', 'cpp', 'c'],
      starterCode: typeof q.starterCode === 'object' && q.starterCode !== null ? q.starterCode : {},
      sampleInput: q.sampleInput || '',
      sampleExpectedOutput: q.sampleExpectedOutput || '',
      sampleExplanation: q.sampleExplanation || '',
      defaultMarks: Number(q.defaultMarks) || 10,
      timeLimitSeconds: Number(q.timeLimitSeconds) || 2,
      memoryLimitMb: Number(q.memoryLimitMb) || 256,
      allowedAttempts: 10,
      scoringPolicy: 'weighted',
      status: 'published',
    });

    if (Array.isArray(q.testCases) && q.testCases.length > 0) {
      const testCaseDocs = q.testCases.map((tc: any, idx: number) => ({
        questionId: baseQ._id,
        programmingQuestionId: progDoc._id,
        input: String(tc.input ?? ''),
        expectedOutput: String(tc.expectedOutput ?? ''),
        isHidden: !!tc.isHidden,
        isSample: !!tc.isSample,
        weight: Number(tc.weight) || 1,
        description: tc.description || `Test case ${idx + 1}`,
        isEnabled: true,
        order: idx,
      }));
      await ProgrammingTestCase.insertMany(testCaseDocs);
    }

    baseQ.programmingQuestionId = progDoc._id as any;
    await baseQ.save();
    return baseQ;
  }

  static async generateQuestions(req: AuthRequest, res: Response): Promise<void> {
    const data = generateSchema.parse(req.body);
    const userId = req.user!.userId;
    const orgId = req.user?.organizationId;

    const hasSplitCounts =
      data.mcqCount !== undefined ||
      data.shortAnswerCount !== undefined ||
      data.codingCount !== undefined;
    const targetMcqCount = hasSplitCounts ? data.mcqCount ?? 0 : data.count ?? 5;
    const targetShortAnswerCount = hasSplitCounts ? data.shortAnswerCount ?? 0 : 0;
    const targetCodingCount = hasSplitCounts ? data.codingCount ?? 0 : 0;

    if (targetMcqCount + targetShortAnswerCount + targetCodingCount < 1) {
      sendError(res, 'Please request at least 1 MCQ, Short Answer, or Coding question.', 400);
      return;
    }

    const mcqItems =
      targetMcqCount > 0
        ? await AIQuestionService.generateQuestions({
            userId,
            organizationId: orgId,
            subject: data.subject,
            topic: data.topic,
            difficulty: data.difficulty,
            count: targetMcqCount,
            questionTypes: data.questionTypes || ['mcq'],
            marksPerQuestion: data.marksPerQuestion,
            language: data.language,
          })
        : [];

    const shortAnswerItems =
      targetShortAnswerCount > 0
        ? await AIQuestionService.generateQuestions({
            userId,
            organizationId: orgId,
            subject: data.subject,
            topic: data.topic,
            difficulty: data.difficulty,
            count: targetShortAnswerCount,
            questionTypes: ['short_answer'],
            marksPerQuestion: Math.max(data.marksPerQuestion, 5),
            language: data.language,
          })
        : [];

    const codingItems =
      targetCodingCount > 0
        ? await AIQuestionService.generateProgrammingBatch({
            userId,
            organizationId: orgId,
            subject: data.subject,
            topic: data.topic,
            difficulty: data.difficulty,
            count: targetCodingCount,
          })
        : [];

    const questions = [...mcqItems, ...shortAnswerItems, ...codingItems];

    sendSuccess(
      res,
      questions,
      `Generated ${questions.length} questions (${mcqItems.length} MCQs, ${shortAnswerItems.length} Short Answer, ${codingItems.length} Coding). Please review before saving to your question bank.`
    );
  }

  static async generateProgrammingQuestion(req: AuthRequest, res: Response): Promise<void> {
    const data = generateProgSchema.parse(req.body);
    const userId = req.user!.userId;
    const orgId = req.user?.organizationId;

    const question = await AIQuestionService.generateProgrammingQuestion({
      userId,
      organizationId: orgId,
      ...data,
    });

    sendSuccess(res, question, 'AI Programming problem generated successfully.');
  }

  static async saveApprovedQuestions(req: AuthRequest, res: Response): Promise<void> {
    const { questions, questionBankId } = req.body;
    if (!Array.isArray(questions) || questions.length === 0) {
      sendError(res, 'No questions provided to save.', 400);
      return;
    }

    const userId = req.user!.userId;
    const orgId = req.user?.organizationId;

    const savedDocs = [];
    for (const q of questions) {
      if (q.type === 'programming') {
        const rawDiff = String(q.difficulty || 'medium').toLowerCase();
        const difficulty: DifficultyLevel = (
          ['easy', 'medium', 'hard'].includes(rawDiff) ? rawDiff : 'medium'
        ) as DifficultyLevel;
        const baseQ = await AIController.persistProgrammingQuestion({
          q,
          subject: q.subject || 'Computer Science',
          topicFallback: q.topic || 'Programming',
          difficulty,
          userId,
          organizationId: orgId,
          questionBankId: questionBankId || undefined,
        });
        savedDocs.push(baseQ);
      } else {
        const validated = GeneratedQuestionItemSchema.parse(q);
        const doc = await Question.create({
          ...validated,
          creatorId: userId,
          organizationId: orgId,
          questionBankId: questionBankId || undefined,
          isApproved: true,
          approvalStatus: 'approved',
          aiGenerated: true,
        });
        savedDocs.push(doc);
      }
    }

    if (questionBankId && savedDocs.length > 0) {
      await QuestionBank.findByIdAndUpdate(questionBankId, {
        $addToSet: { questionIds: { $each: savedDocs.map((d) => d._id) } },
      });
    }

    sendSuccess(
      res,
      savedDocs,
      `Successfully saved ${savedDocs.length} approved questions into your Question Bank.`,
      201
    );
  }

  static async generateFromDocument(req: AuthRequest, res: Response): Promise<void> {
    const data = generateFromDocSchema.parse(req.body);
    const userId = req.user!.userId;
    const orgId = req.user?.organizationId;

    if (!data.fileBase64 && !data.textContent) {
      sendError(res, 'Please provide an uploaded file or text content to generate questions.', 400);
      return;
    }

    if (
      (data.mcqCount !== undefined ||
        data.shortAnswerCount !== undefined ||
        data.codingCount !== undefined) &&
      (data.mcqCount ?? 0) + (data.shortAnswerCount ?? 0) + (data.codingCount ?? 0) < 1
    ) {
      sendError(res, 'Please request at least 1 MCQ, Short Answer, or Coding question.', 400);
      return;
    }

    const result = await AIQuestionService.generateFromDocument({
      userId,
      organizationId: orgId,
      ...data,
    });

    sendSuccess(
      res,
      result,
      `Successfully extracted ${result.questions.length} questions from ${data.fileName || 'document'}.`
    );
  }

  static async createBankWithQuestions(req: AuthRequest, res: Response): Promise<void> {
    try {
      const data = createBankWithQuestionsSchema.parse(req.body);
      const userId = req.user?.userId;
      if (!userId) {
        sendError(res, 'Authentication required to create questions.', 401);
        return;
      }
      const orgId = req.user?.organizationId;

      let bank: any = null;
      if (data.existingBankId) {
        bank = await QuestionBank.findById(data.existingBankId);
        if (!bank) {
          sendError(res, 'Target question bank not found.', 404);
          return;
        }
      } else {
        bank = await QuestionBank.create({
          title: data.bankTitle,
          subject: data.subject,
          description: data.description || '',
          tags: data.tags || [],
          creatorId: userId,
          organizationId: orgId,
          questionIds: [],
        });
      }

      const savedQuestionIds: any[] = [];
      const savedDocs: any[] = [];

      for (const q of data.questions) {
        const rawDifficulty = String(q.difficulty || 'medium').toLowerCase();
        const difficulty: DifficultyLevel = (
          ['easy', 'medium', 'hard'].includes(rawDifficulty) ? rawDifficulty : 'medium'
        ) as DifficultyLevel;

        if (q.type === 'programming') {
          const baseQ = await AIController.persistProgrammingQuestion({
            q,
            subject: data.subject,
            topicFallback: data.bankTitle,
            difficulty,
            userId,
            organizationId: orgId,
            questionBankId: bank._id.toString(),
          });

          savedQuestionIds.push(baseQ._id);
          savedDocs.push(baseQ);
        } else {
          // Standard MCQ / True False / Short Answer
          let rawType = String(q.type || 'mcq').toLowerCase();
          if (['multiple-choice', 'single_choice'].includes(rawType)) rawType = 'mcq';
          const validTypes: QuestionType[] = [
            'mcq',
            'multiple_select',
            'true_false',
            'fill_blank',
            'short_answer',
            'long_answer',
            'code',
            'programming',
            'debugging',
          ];
          const qType: QuestionType = validTypes.includes(rawType as QuestionType)
            ? (rawType as QuestionType)
            : 'mcq';

          const rawOpts = Array.isArray(q.options) ? q.options : [];
          const formattedOptions = rawOpts.map((opt: any, idx: number) => {
            const textVal = (typeof opt === 'string' ? opt : opt?.text || '').trim();
            return {
              id: opt?.id || String.fromCharCode(65 + idx),
              text: textVal || `Option ${String.fromCharCode(65 + idx)}`,
            };
          });

          if (formattedOptions.length === 0 && qType === 'mcq') {
            formattedOptions.push(
              { id: 'A', text: 'True' },
              { id: 'B', text: 'False' }
            );
          }

          let correctAns = Array.isArray(q.correctAnswers)
            ? q.correctAnswers.filter(Boolean)
            : q.correctAnswer
            ? [q.correctAnswer]
            : [];
          if (correctAns.length === 0 && formattedOptions.length > 0) {
            correctAns = [formattedOptions[0].id];
          }

          const doc = await Question.create({
            subject: data.subject,
            topic: q.topic || data.bankTitle,
            difficulty,
            type: qType,
            text: (q.text || q.questionText || q.title || 'Question').trim(),
            options: formattedOptions,
            correctAnswers: correctAns,
            explanation: q.explanation || '',
            defaultMarks: Number(q.defaultMarks) || 1,
            negativeMarks: Number(q.negativeMarks) || 0,
            tags: Array.isArray(q.tags) ? q.tags : [],
            creatorId: userId,
            organizationId: orgId,
            questionBankId: bank._id,
            approvalStatus: 'approved',
            isApproved: true,
            aiGenerated: true,
          });

          savedQuestionIds.push(doc._id);
          savedDocs.push(doc);
        }
      }

      // Attach all new questions to the QuestionBank
      if (savedQuestionIds.length > 0) {
        await QuestionBank.findByIdAndUpdate(bank._id, {
          $addToSet: { questionIds: { $each: savedQuestionIds } },
        });
      }

      const updatedBank = await QuestionBank.findById(bank._id).populate('questionIds');

      sendSuccess(
        res,
        {
          bank: updatedBank,
          savedCount: savedQuestionIds.length,
        },
        `Successfully added ${savedQuestionIds.length} questions to Question Bank "${bank.title}".`,
        201
      );
    } catch (err: any) {
      console.error('[AI] Error in createBankWithQuestions:', err);
      sendError(res, err.message || 'Failed to save question bank with questions.', 400);
    }
  }

  static async reviewCode(req: AuthRequest, res: Response): Promise<void> {
    const rawCode =
      req.body.sourceCode || req.body.code || req.body.studentAnswer || '';

    if (!rawCode || !rawCode.trim() || rawCode.trim() === '// No code submitted') {
      sendError(res, 'No source code was submitted for this question to review.', 400);
      return;
    }

    const userId = req.user?.userId || 'guest_student';
    const orgId = req.user?.organizationId;

    const review = await AIQuestionService.reviewCodeWithAI({
      userId,
      organizationId: orgId,
      sourceCode: rawCode.trim(),
      language: req.body.language || req.body.programmingLanguage || 'python',
      problemTitle: req.body.problemTitle || req.body.title || 'Coding Challenge',
      problemStatement: req.body.problemStatement || req.body.questionText || '',
      constraints: req.body.constraints || '',
    });

    // Normalize output so all UI components receive both flat and nested properties
    const currentTC =
      typeof review.timeComplexity === 'object'
        ? (review.timeComplexity as any)?.current
        : review.timeComplexity || 'O(N)';
    const optimalTC =
      typeof review.timeComplexity === 'object'
        ? (review.timeComplexity as any)?.optimal
        : review.optimalTimeComplexity || 'O(N)';

    const currentSC =
      typeof review.spaceComplexity === 'object'
        ? (review.spaceComplexity as any)?.current
        : review.spaceComplexity || 'O(1)';
    const optimalSC =
      typeof review.spaceComplexity === 'object'
        ? (review.spaceComplexity as any)?.optimal
        : review.optimalSpaceComplexity || 'O(1)';

    let cleanlinessScore = Number(review.cleanlinessScore) || 8;
    if (cleanlinessScore <= 10) cleanlinessScore = cleanlinessScore * 10;

    const strengths =
      Array.isArray(review.strengths) && review.strengths.length > 0
        ? review.strengths
        : ['Clear logical structure', 'Adheres to requested language syntax'];

    const potentialRisks =
      Array.isArray((review as any).potentialRisks) && (review as any).potentialRisks.length > 0
        ? (review as any).potentialRisks
        : Array.isArray(review.areasForImprovement) && review.areasForImprovement.length > 0
        ? review.areasForImprovement
        : ['Verify boundary edge cases and empty collection inputs'];

    const recommendations =
      Array.isArray((review as any).recommendations) && (review as any).recommendations.length > 0
        ? (review as any).recommendations
        : review.optimizationHint
        ? [review.optimizationHint]
        : ['Consider leveraging in-place memory operations to minimize space overhead'];

    const refactoredCode =
      (review as any).refactoredCode || review.refactoredSnippet || rawCode.trim();

    const normalizedReview = {
      ...review,
      timeComplexity: {
        current: currentTC,
        optimal: optimalTC,
      },
      spaceComplexity: {
        current: currentSC,
        optimal: optimalSC,
      },
      cleanlinessScore,
      strengths,
      potentialRisks,
      areasForImprovement: potentialRisks,
      recommendations,
      optimizationHint: review.optimizationHint || recommendations[0],
      refactoredCode,
      refactoredSnippet: refactoredCode,
    };

    sendSuccess(res, normalizedReview, 'AI Code review and complexity analysis completed.');
  }

  static async assistantDraft(req: AuthRequest, res: Response): Promise<void> {
    const { subject, examTitle, durationMinutes } = req.body;

    const draftInstructions = `
1. Please read each question carefully before submitting your final response.
2. The examination duration is ${durationMinutes || 60} minutes. A live countdown timer is synchronized with the server.
3. Your answers are automatically saved every few seconds. You may review your answers before submitting.
4. Switching browser tabs, minimizing the screen, or unauthorized peripheral connections are strictly logged.
5. Once the time expires, your exam will be automatically submitted.
    `.trim();

    sendSuccess(res, { instructions: draftInstructions });
  }
}
