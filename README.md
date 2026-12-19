# EvalTech — AI-Assisted Secure Examination & Analytics SaaS Platform

EvalTech is a multi-tenant online examination and evaluation platform built with React, Vite, TypeScript, Tailwind CSS, Node.js, Express, and MongoDB. It supports secure proctored exams (R1), AI question generation & rubric grading (R2), item analysis & LMS exports (R3), RBAC, rate limiting & audit logging (R4), Telugu/Hindi/Tamil/English multilingual UI + voice read-aloud + 360px mobile accessibility (R5), and 200-concurrent-submission performance & automated testing (NFR).

---

## Core Capabilities

- **R1 — Secure Exam Delivery & AI Proctoring**: Server-synchronized timer, randomized questions and options, fullscreen lock, tab-switch and copy-paste detection, 60-second webcam snapshots, 30-second auto-save with offline buffering/resume, 5-strike auto-submit, and live direct per-student proctor warnings.
- **R2 — AI Question Generation & Grading**: Upload PDF/DOCX notes to extract MCQs, short-answer, and coding questions with teacher review before publishing; rubric-based descriptive AI grading with AI-vs-teacher ±1 mark calibration benchmark; multi-language code evaluation (Python, C, C++, Java) via local sandbox / Judge0 CE.
- **R3 — Analytics, Exports & Certificates**: Per-question Difficulty Index ($p$) and Kelley 27% Discrimination Index ($D$), class and student topic-wise weakness reports, CSV & Google Sheets export, and downloadable PDF certificates for passing candidates.
- **R4 — Security & RBAC**: 4 roles (`super_admin`, `org_admin`, `staff`, `student`), HTTP-only cookie + bearer JWT auth, Zod validation, route rate limiting (`429`), and immutable admin audit logs.
- **R5 — Multilingual, TTS & Accessible Web App**:
  - Instant UI translation across **English (`en-US`)**, **Telugu (`te-IN`)**, **Hindi (`hi-IN`)**, and **Tamil (`ta-IN`)**.
  - **Web Speech API Text-to-Speech** voice read-aloud for exam results, proctor malpractice warnings, direct proctor alerts, and onboarding steps.
  - Responsive layouts tested at **360px mobile width** with zero horizontal scrolling and accessible ARIA controls.
  - Replayable **5-step first-run onboarding tour** accessible from navigation headers.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, TypeScript, Tailwind CSS, Monaco Editor, Recharts, jsPDF, Lucide Icons, Web Speech API |
| **Backend** | Node.js, Express, TypeScript, Mongoose, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `express-rate-limit`, `mammoth` |
| **Database** | MongoDB / MongoDB Atlas (`mongodb-memory-server` for isolated tests) |
| **Testing & Perf** | Vitest, Supertest, Playwright, custom 200-concurrent-submit Node benchmark (`server/scripts/loadTest200.ts`) |
| **Deployment** | Docker & Docker Compose (`Dockerfile`, `docker-compose.yml`), Render / Vercel |

---

## One-Command Setup (Docker Compose)

Start MongoDB and the full EvalTech application (frontend + backend served together on port `5000`) with a single command:

```bash
docker compose up --build
```

Then open **`http://localhost:5000`**.

To stop cleanly:
```bash
docker compose down
```

---

## Local Development Setup

### 1. Prerequisites
- **Node.js** 18+ (tested with Node 20/22/24)
- **npm** 9+
- **MongoDB** local instance or MongoDB Atlas URI (tests & performance benchmark use `mongodb-memory-server` automatically)

### 2. Install & Build in One Step
```bash
npm run setup
```
This installs workspace dependencies and builds both `server` (`dist/`) and `client` (`dist/`).

### 3. Configure Environment Variables
Copy `server/.env.example` to `server/.env`:

```bash
cp server/.env.example server/.env
```

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `development`, `production`, or `test` |
| `PORT` | Yes | `5000` | Backend HTTP port |
| `MONGODB_URI` | Yes | `mongodb://localhost:27017/evaltech` | MongoDB / Atlas connection URI |
| `JWT_SECRET` | Yes | _(random 64-char secret)_ | Signing key for access tokens |
| `JWT_EXPIRES_IN` | No | `7d` | JWT token expiration window |
| `CLIENT_URL` | Yes | `http://localhost:5173` | Allowed frontend origin for CORS |
| `GEMINI_API_KEY` | Optional | — | Gemini API key for AI generation/grading |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash` | Gemini model identifier |
| `OPENAI_API_KEY` | Optional | — | Optional OpenAI fallback key |
| `COMPILER_PROVIDER` | No | `local_sandbox` | `local_sandbox`, `judge0`, or `piston` |
| `JUDGE0_API_URL` | Optional | `https://ce.judge0.com` | Judge0 endpoint for remote code execution |
| `JUDGE0_API_KEY` | Optional | — | Judge0 RapidAPI key (if using RapidAPI) |
| `JUDGE0_AUTH_TOKEN` | Optional | — | Judge0 auth header token (if self-hosted) |
| `EXECUTION_TIMEOUT_MS` | No | `5000` | Code execution timeout in ms |
| `EMAIL_PROVIDER` | No | `auto` | `auto`, `brevo`, `resend`, or `smtp` |
| `BREVO_API_KEY` / `RESEND_API_KEY` | Optional | — | Transactional email API keys |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Optional | — | SMTP transport settings |
| `EMAIL_FROM` | No | `EvalTech Examinations <noreply@evaltech.io>` | Sender header for result emails |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Optional | — | Razorpay billing & webhook verification |
| `UPI_MERCHANT_VPA` / `UPI_MERCHANT_NAME` / `UPI_WEBHOOK_SECRET` | Optional | — | Direct UPI payment verification |

### 4. Run Dev Servers
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api/health`

Or serve the production build locally from Express:
```bash
npm run build
npm start
```

---

## Automated Tests, Coverage, E2E & Performance Benchmark

| Command | Purpose |
|---|---|
| `npm test` | Run all automated Vitest unit & integration test suites in one command |
| `npm run test:coverage` | Run Vitest suites with V8 coverage summary (requires `@vitest/coverage-v8` if checking coverage thresholds) |
| `npm run test:perf` | Benchmark **200 simultaneous student exam submissions** against `POST /api/attempts/:id/submit`, verifying all 200 succeed with **p95 latency < 1000 ms** |
| `npm run test:e2e` | Run Playwright E2E flow (`tests/r5-nfr-flow.spec.ts`) checking onboarding, TE/HI/TA/EN switching, TTS, and 360px zero-overflow responsiveness |

### Running Playwright E2E Against Local App
In terminal 1 (serve built frontend & backend):
```bash
npm start
```
In terminal 2:
```bash
BASE_URL=http://localhost:5000 npm run test:e2e
```
*(In Windows PowerShell: `$env:BASE_URL="http://localhost:5000"; npm run test:e2e`)*
