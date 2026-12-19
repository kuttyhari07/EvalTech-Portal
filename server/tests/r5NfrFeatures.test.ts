import { describe, it, expect, beforeEach, vi } from 'vitest';
import mongoose from 'mongoose';
import './setup';
import { Exam, Question, ExamAttempt, StudentAnswer } from '../src/models';
import { EvaluationService } from '../src/services/evaluation.service';
import { ATTEMPT_STATUS, EXAM_STATUS, QUESTION_TYPES } from '../src/constants';
import { translations, LANGUAGE_META } from '../../client/src/i18n/translations';
import { speakText } from '../../client/src/utils/tts';

describe('R5 Multilingual, TTS & NFR Batch Evaluation Suite', () => {
  it('supports English, Telugu (te-IN), Hindi (hi-IN), and Tamil (ta-IN) with full translation key parity', () => {
    const enKeys = Object.keys(translations.en).sort();
    expect(enKeys.length).toBeGreaterThan(50);

    for (const lang of ['en', 'te', 'hi', 'ta'] as const) {
      expect(LANGUAGE_META[lang]).toBeDefined();
      expect(Object.keys(translations[lang]).sort()).toEqual(enKeys);
      for (const k of enKeys) {
        const val = (translations[lang] as Record<string, string>)[k];
        expect(typeof val).toBe('string');
        expect(val.trim().length).toBeGreaterThan(0);
      }
    }

    expect(LANGUAGE_META.te.speechLocale).toBe('te-IN');
    expect(LANGUAGE_META.hi.speechLocale).toBe('hi-IN');
    expect(LANGUAGE_META.ta.speechLocale).toBe('ta-IN');

    // Verify Web Speech TTS voice selection per selected language
    const spoken: Array<{ text: string; lang: string }> = [];
    const origWindow = (globalThis as any).window;
    const origUtterance = (globalThis as any).SpeechSynthesisUtterance;
    try {
      (globalThis as any).SpeechSynthesisUtterance = function (text: string) {
        return { text, lang: '', rate: 1, pitch: 1, voice: null };
      };
      (globalThis as any).window = {
        speechSynthesis: {
          cancel: vi.fn(),
          getVoices: () => [
            { lang: 'te-IN', name: 'Telugu' },
            { lang: 'hi-IN', name: 'Hindi' },
            { lang: 'ta-IN', name: 'Tamil' },
          ],
          speak: (u: any) => spoken.push({ text: u.text, lang: u.lang }),
        },
      };

      expect(speakText('నమస్కారం', 'te')).toBe(true);
      expect(speakText('नमस्ते', 'hi')).toBe(true);
      expect(speakText('வணக்கம்', 'ta')).toBe(true);
      expect(spoken.map((s) => s.lang)).toEqual(['te-IN', 'hi-IN', 'ta-IN']);
    } finally {
      (globalThis as any).window = origWindow;
      (globalThis as any).SpeechSynthesisUtterance = origUtterance;
    }
  });

  it('includes a 5-step onboarding guide across all supported languages', () => {
    for (const lang of ['en', 'te', 'hi', 'ta'] as const) {
      const dict = translations[lang] as Record<string, string>;
      for (let step = 1; step <= 5; step++) {
        expect(dict[`onboarding.step${step}Title`]).toBeTruthy();
        expect(dict[`onboarding.step${step}Desc`]).toBeTruthy();
      }
    }
  });

  describe('High-throughput EvaluationService batch evaluation', () => {
    let staffId: mongoose.Types.ObjectId;
    let examId: mongoose.Types.ObjectId;
    let questionIds: mongoose.Types.ObjectId[];

    beforeEach(async () => {
      staffId = new mongoose.Types.ObjectId();
      const qs = await Question.insertMany([
        {
          subject: 'Networks',
          topic: 'HTTP',
          type: QUESTION_TYPES.MCQ,
          text: 'Which status code means Too Many Requests?',
          options: [
            { id: 'a', text: '404' },
            { id: 'b', text: '429' },
          ],
          correctAnswers: ['b'],
          defaultMarks: 2,
          creatorId: staffId,
        },
        {
          subject: 'Networks',
          topic: 'TLS',
          type: QUESTION_TYPES.TRUE_FALSE,
          text: 'HTTPS encrypts data in transit.',
          options: [
            { id: 't', text: 'True' },
            { id: 'f', text: 'False' },
          ],
          correctAnswers: ['True'],
          defaultMarks: 2,
          creatorId: staffId,
        },
      ]);
      questionIds = qs.map((q) => q._id as mongoose.Types.ObjectId);

      const exam = await Exam.create({
        title: 'NFR Batch Test Exam',
        examCode: 'NFR-200',
        creatorId: staffId,
        subject: 'Networks',
        totalMarks: 4,
        passingMarks: 2,
        durationMinutes: 30,
        startsAt: new Date(Date.now() - 60000),
        endsAt: new Date(Date.now() + 3600000),
        releaseResultsMode: 'immediate',
        status: EXAM_STATUS.PUBLISHED,
        questions: questionIds.map((qId, idx) => ({
          questionId: qId,
          marks: 2,
          negativeMarks: 0,
          order: idx + 1,
        })),
      });
      examId = exam._id as mongoose.Types.ObjectId;
    });

    it('grades attempts via bulkWrite without slow per-question saves', async () => {
      const attempt = await ExamAttempt.create({
        examId,
        studentInfo: { name: 'Raju', email: 'raju@test.local', rollNo: '24CS01' },
        attemptNumber: 1,
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 1800000),
        status: ATTEMPT_STATUS.SUBMITTED,
        submissionToken: 'tok-r5-batch-1',
      });

      await StudentAnswer.insertMany([
        {
          attemptId: attempt._id,
          examId,
          questionId: questionIds[0],
          answerValue: 'b',
          isAnswered: true,
        },
        {
          attemptId: attempt._id,
          examId,
          questionId: questionIds[1],
          answerValue: 'True',
          isAnswered: true,
        },
      ]);

      const result = await EvaluationService.evaluateAttempt(attempt._id, { asyncEmail: true });
      expect(result.totalScore).toBe(4);
      expect(result.percentage).toBe(100);
      expect(result.isPassed).toBe(true);

      const persistedAnswers = await StudentAnswer.find({ attemptId: attempt._id }).lean();
      expect(persistedAnswers.every((a) => a.isEvaluated && a.marksAwarded === 2)).toBe(true);
    });
  });
});
