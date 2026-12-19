import http from 'http';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

const CONCURRENT_STUDENTS = 200;
const TARGET_P95_MS = 1000;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

// Worker thread drives HTTP load externally so client fetch() loops don't contend on Express's event loop
if (!isMainThread) {
  const { baseUrl, jobs } = workerData as {
    baseUrl: string;
    jobs: Array<{ attemptId: string; submissionToken: string }>;
  };

  Promise.all(
    jobs.map(async (job) => {
      const reqStart = performance.now();
      const res = await fetch(`${baseUrl}/api/attempts/${job.attemptId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionToken: job.submissionToken,
          timeSpentSeconds: 1200,
        }),
      });
      const latencyMs = performance.now() - reqStart;
      if (!res.ok) {
        const error = await res.text().catch(() => '');
        return { ok: false, status: res.status, latencyMs, error };
      }
      await res.json();
      return { ok: true, status: res.status, latencyMs };
    })
  )
    .then((results) => {
      parentPort?.postMessage({ ok: true, results });
    })
    .catch((err) => {
      parentPort?.postMessage({ ok: false, error: err?.message || String(err) });
    });
} else {
  runLoadTest().catch((err) => {
    console.error('[LoadTest] Fatal error:', err);
    process.exit(1);
  });
}

async function runLoadTest(): Promise<void> {
  // Set test mode BEFORE dynamically importing server.ts so it does not auto-connect to Atlas or listen on 5000
  process.env.NODE_ENV = 'test';

  const [{ default: app }, { Exam, ExamAttempt, ExamResult, Question, StudentAnswer }, { ATTEMPT_STATUS, EXAM_STATUS, QUESTION_TYPES }] =
    await Promise.all([
      import('../src/server'),
      import('../src/models'),
      import('../src/constants'),
    ]);

  let mongod: MongoMemoryServer | null = null;
  let server: http.Server | null = null;

  try {
    const uri = process.env.LOAD_TEST_MONGODB_URI;
    if (uri) {
      await mongoose.connect(uri, { maxPoolSize: 50 });
    } else {
      mongod = await MongoMemoryServer.create();
      await mongoose.connect(mongod.getUri(), { maxPoolSize: 50 });
    }

    // Ensure indexes exist before starting benchmark timer
    await Promise.all([
      Exam.init(),
      Question.init(),
      ExamAttempt.init(),
      StudentAnswer.init(),
      ExamResult.init(),
    ]);

    const staffId = new mongoose.Types.ObjectId();

    const questions = await Question.insertMany(
      Array.from({ length: 5 }, (_, idx) => ({
        subject: 'Computer Science',
        topic: `Topic ${idx + 1}`,
        type: QUESTION_TYPES.MCQ,
        text: `Load test question ${idx + 1}?`,
        options: [
          { id: 'a', text: 'Option A' },
          { id: 'b', text: 'Option B' },
        ],
        correctAnswers: ['a'],
        defaultMarks: 2,
        creatorId: staffId,
      }))
    );

    const exam = await Exam.create({
      title: 'NFR 200 Concurrent Submissions Benchmark',
      examCode: 'NFR-BENCH',
      creatorId: staffId,
      subject: 'Computer Science',
      totalMarks: 10,
      passingMarks: 4,
      durationMinutes: 60,
      startsAt: new Date(Date.now() - 60000),
      endsAt: new Date(Date.now() + 3600000),
      releaseResultsMode: 'immediate',
      status: EXAM_STATUS.PUBLISHED,
      questions: questions.map((q, idx) => ({
        questionId: q._id,
        marks: 2,
        negativeMarks: 0,
        order: idx + 1,
      })),
    });

    const attemptsPayload = Array.from({ length: CONCURRENT_STUDENTS }, (_, idx) => ({
      examId: exam._id,
      studentInfo: {
        name: `Candidate ${idx + 1}`,
        email: `candidate${idx + 1}@loadtest.local`,
        rollNo: `LT-${String(idx + 1).padStart(3, '0')}`,
      },
      attemptNumber: 1,
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 3600000),
      status: ATTEMPT_STATUS.IN_PROGRESS,
      submissionToken: crypto.randomBytes(16).toString('hex'),
    }));

    const attempts = await ExamAttempt.insertMany(attemptsPayload);

    const answersPayload: any[] = [];
    for (const att of attempts) {
      for (const q of questions) {
        answersPayload.push({
          attemptId: att._id,
          examId: exam._id,
          questionId: q._id,
          answerValue: 'a',
          isAnswered: true,
        });
      }
    }
    await StudentAnswer.insertMany(answersPayload);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });

    const address = server!.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind ephemeral HTTP server');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Warm up Express route, V8 JIT, caches, and DB pool before measuring steady-state burst
    const warmupAttempt = await ExamAttempt.create({
      examId: exam._id,
      studentInfo: { name: 'Warmup', email: 'warmup@loadtest.local', rollNo: 'LT-000' },
      attemptNumber: 1,
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 3600000),
      status: ATTEMPT_STATUS.IN_PROGRESS,
      submissionToken: crypto.randomBytes(16).toString('hex'),
    });
    await StudentAnswer.insertMany(
      questions.map((q) => ({
        attemptId: warmupAttempt._id,
        examId: exam._id,
        questionId: q._id,
        answerValue: 'a',
        isAnswered: true,
      }))
    );
    await fetch(`${baseUrl}/api/attempts/${warmupAttempt._id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionToken: warmupAttempt.submissionToken, timeSpentSeconds: 600 }),
    });

    // Brief pause so warmup post-grading sync finishes before burst
    await new Promise((r) => setTimeout(r, 350));

    console.log(`\n[LoadTest] Firing ${CONCURRENT_STUDENTS} simultaneous POST /api/attempts/:id/submit requests...`);

    const jobs = attempts.map((att) => ({
      attemptId: String(att._id),
      submissionToken: att.submissionToken,
    }));

    const workerOutcome = await new Promise<{ totalWallMs: number; results: any[] }>((resolve, reject) => {
      const worker = new Worker(__filename, {
        workerData: { baseUrl, jobs },
        execArgv: process.execArgv,
      });
      let burstStart = performance.now();
      worker.on('online', () => {
        burstStart = performance.now();
      });
      worker.on('message', (msg) => {
        if (msg.ok) resolve({ totalWallMs: performance.now() - burstStart, results: msg.results });
        else reject(new Error(msg.error));
      });
      worker.on('error', reject);
    });
    const { totalWallMs, results: outcomes } = workerOutcome;

    const succeeded = outcomes.filter((o) => o.ok);
    const failed = outcomes.filter((o) => !o.ok);
    const latencies = outcomes.map((o) => o.latencyMs).sort((a, b) => a - b);

    const minMs = latencies[0] || 0;
    const p50Ms = percentile(latencies, 50);
    const p95Ms = percentile(latencies, 95);
    const p99Ms = percentile(latencies, 99);
    const maxMs = latencies[latencies.length - 1] || 0;

    console.log('==========================================================');
    console.log(` Concurrent Exam Submit Benchmark (${CONCURRENT_STUDENTS} students)`);
    console.log('==========================================================');
    console.log(` Succeeded   : ${succeeded.length}/${CONCURRENT_STUDENTS}`);
    console.log(` Failed      : ${failed.length}`);
    console.log(` Wall Time   : ${totalWallMs.toFixed(1)} ms`);
    console.log(` Min Latency : ${minMs.toFixed(1)} ms`);
    console.log(` p50 Latency : ${p50Ms.toFixed(1)} ms`);
    console.log(` p95 Latency : ${p95Ms.toFixed(1)} ms (target < ${TARGET_P95_MS} ms)`);
    console.log(` p99 Latency : ${p99Ms.toFixed(1)} ms`);
    console.log(` Max Latency : ${maxMs.toFixed(1)} ms`);
    console.log('==========================================================\n');

    if (failed.length > 0) {
      console.error('[LoadTest] Sample failure:', failed[0]);
      process.exitCode = 1;
    } else if (p95Ms >= TARGET_P95_MS) {
      console.error(`[LoadTest] FAILED SLO: p95 (${p95Ms.toFixed(1)}ms) >= ${TARGET_P95_MS}ms`);
      process.exitCode = 1;
    } else {
      console.log(`[LoadTest] PASSED SLO: All ${CONCURRENT_STUDENTS} concurrent submits succeeded with p95 = ${p95Ms.toFixed(1)}ms (< 1000ms).`);
    }
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await mongoose.disconnect().catch(() => {});
    if (mongod) {
      await mongod.stop().catch(() => {});
    }
  }
}
