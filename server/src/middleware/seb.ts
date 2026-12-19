import { Request, Response, NextFunction } from 'express';
import { Exam, ExamAttempt } from '../models';
import { sendError } from '../utils/response';

// Short-lived promise-deduplicated cache so 200 concurrent student requests query Exam once
const examSebCache = new Map<string, { promise: Promise<any>; cachedAt: number }>();
const EXAM_CACHE_TTL_MS = 5000;

export async function getCachedExamById(examId: string): Promise<any> {
  const now = Date.now();
  const cached = examSebCache.get(examId);
  if (cached && now - cached.cachedAt < EXAM_CACHE_TTL_MS) {
    return cached.promise;
  }
  const promise = Exam.findById(examId)
    .lean()
    .catch((err) => {
      examSebCache.delete(examId);
      throw err;
    });
  examSebCache.set(examId, { promise, cachedAt: now });
  return promise;
}

export function enforceSafeExamBrowserForExam(
  req: Request,
  res: Response,
  exam: any
): boolean {
  if (!exam || !exam.requireSEB) {
    return true;
  }

  if (
    process.env.NODE_ENV !== 'production' &&
    (req.headers['x-seb-dev-bypass'] === 'true' || req.body?.bypassSEB === true)
  ) {
    return true;
  }

  const userAgent = req.headers['user-agent'] || '';
  const sebRequestHash = req.headers['x-safeexambrowser-requesthash'];
  const sebConfigKeyHash = req.headers['x-safeexambrowser-configkeyhash'];

  const isSebUserAgent =
    userAgent.includes('SEB') ||
    userAgent.includes('SafeExamBrowser');

  if (!isSebUserAgent && !sebRequestHash && !sebConfigKeyHash) {
    sendError(
      res,
      'Access Denied: This examination requires Safe Exam Browser (SEB). Please open the examination in SEB.',
      403
    );
    return false;
  }

  return true;
}

export async function verifySafeExamBrowser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const examId: any = req.params.examId || req.body.examId;
    const examCode = req.params.code || req.body.examCode;
    const attemptId = req.params.attemptId || req.params.id || req.body.attemptId;

    let exam: any = null;

    if (examId) {
      exam = await getCachedExamById(String(examId));
    } else if (examCode) {
      exam = await Exam.findOne({ examCode: String(examCode).toUpperCase().trim() }).lean();
    } else if (attemptId) {
      const attempt = await ExamAttempt.findById(attemptId).select('examId').lean();
      if (attempt?.examId) {
        exam = await getCachedExamById(String(attempt.examId));
      }
    }

    if (exam) {
      (req as any).sebExam = exam;
    }

    if (!enforceSafeExamBrowserForExam(req, res, exam)) {
      return;
    }

    next();
  } catch (err: any) {
    console.error('[SEB Middleware Error]:', err.message);
    sendError(res, 'Failed to verify Safe Exam Browser environment.', 500);
  }
}
