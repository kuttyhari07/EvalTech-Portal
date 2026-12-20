import path from 'path';
import fs from 'fs';
import express from 'express';
import 'express-async-errors';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';

import { config } from './config/env';
import { connectDatabase } from './config/db';
import { errorHandler } from './middleware/errorHandler';
import { generalLimiter } from './middleware/rateLimiter';
import { User, SubscriptionPlan } from './models';
import { ROLES, INITIAL_PLANS } from './constants';

// Import Routes
import authRoutes from './routes/auth.routes';
import orgRoutes from './routes/organization.routes';
import departmentRoutes from './routes/department.routes';
import classRoutes from './routes/class.routes';
import studentRoutes from './routes/student.routes';
import subscriptionRoutes from './routes/subscription.routes';
import questionRoutes from './routes/question.routes';
import aiRoutes from './routes/ai.routes';
import examRoutes from './routes/exam.routes';
import attemptRoutes from './routes/attempt.routes';
import resultRoutes from './routes/result.routes';
import adminRoutes from './routes/admin.routes';
import webhookRoutes from './routes/webhook.routes';
import healthRoutes from './routes/health.routes';
import programmingQuestionRoutes from './routes/programmingQuestion.routes';
import codeExecutionRoutes from './routes/codeExecution.routes';
import studentPortalRoutes from './routes/studentPortal.routes';
import practiceRoutes from './routes/practice.routes';
import aiAdvancedRoutes from './routes/aiAdvanced.routes';
import upiPaymentRoutes from './routes/upiPayment.routes';
import { SubscriptionController } from './controllers/subscription.controller';
import { optionalAuthenticate } from './middleware/auth';

const app = express();

// Trust first reverse proxy (Render / Vercel / Nginx) so req.ip uses real client IP
app.set('trust proxy', 1);

// Security & Parsing Middleware
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowed = [
        config.CLIENT_URL,
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:5000',
        'http://localhost:3000',
      ].filter(Boolean);

      if (
        allowed.includes(origin) ||
        origin.endsWith('.vercel.app') ||
        origin.endsWith('.onrender.com') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1')
      ) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '35mb' }));
app.use(express.urlencoded({ extended: true, limit: '35mb' }));

if (config.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Global API rate limit
// Root Health & Service Status when running API-only (skip when client/dist SPA is served)
const clientDistPath = path.resolve(__dirname, '../../client/dist');
if (!fs.existsSync(clientDistPath)) {
  app.get('/', (_req, res) => {
    res.status(200).json({ status: 'ok', name: 'EvalTech API Service', version: '1.0.0' });
  });
}

app.use('/api', generalLimiter);

// Mount Modular Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/organizations', orgRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/programming-questions', programmingQuestionRoutes);
app.use('/api/code-executions', codeExecutionRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/attempts', attemptRoutes);
app.use('/api/results', resultRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/student-portal', studentPortalRoutes);
app.use('/api/practice', practiceRoutes);
app.use('/api/ai-advanced', aiAdvancedRoutes);
app.use('/api/direct-upi', upiPaymentRoutes);
app.post('/api/create-order', optionalAuthenticate, SubscriptionController.createCheckoutOrder);
app.post('/api/verify-payment', optionalAuthenticate, SubscriptionController.verifyPayment);

// Centralized Error Handling

// Serve static client assets if built (enables full SPA hosting on Render & Docker)
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

app.use(errorHandler);

/**
 * Seed essential system defaults on first startup
 */
async function seedSystemDefaults(): Promise<void> {
  try {
    // 1. Seed Subscription Plans
    const planCount = await SubscriptionPlan.countDocuments();
    if (planCount === 0) {
      await SubscriptionPlan.insertMany(INITIAL_PLANS);
      console.log('[Seed] Subscription plans seeded.');
    }

    // 2. Seed Default Super Admin Accounts
    const adminAccounts = [
      {
        email: 'evaltech32@gmail.com',
        name: 'Super Admin',
        password: process.env.INITIAL_ADMIN_PASSWORD || 'Admin@EvalTech2025!',
      },
      {
        email: 'admin@evaltech.io',
        name: 'Super Admin (Backup)',
        password: process.env.INITIAL_ADMIN_PASSWORD || 'Admin@EvalTech2025!',
      },
    ];

    for (const admin of adminAccounts) {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(admin.password, salt);
      const existing = await User.findOne({ email: admin.email });
      if (!existing) {
        await User.create({
          name: admin.name,
          email: admin.email,
          passwordHash,
          role: ROLES.SUPER_ADMIN,
          status: 'active',
          emailVerified: true,
        });
        console.log('[Seed] Super Admin account created:', admin.email);
      } else {
        await User.updateOne(
          { _id: existing._id },
          {
            $set: {
              passwordHash,
              status: 'active',
              emailVerified: true,
            },
          }
        );
        console.log('[Seed] Super Admin verified:', admin.email);
      }
    }
  } catch (err: any) {
    console.error('[Seed] Error seeding system defaults:', err.message);
  }
}

// Start Server
if (process.env.NODE_ENV !== 'test') {
  connectDatabase()
    .then(async () => {
      await seedSystemDefaults();
      app.listen(config.PORT, () => {
        console.log(`[EvalTech API] Server listening on port ${config.PORT} [${config.NODE_ENV}]`);
      // Render Free-tier keep-alive heartbeat to prevent 60-second cold starts
      const renderUrl = process.env.RENDER_EXTERNAL_URL || 'https://evaltech-portal.onrender.com';
      const keepAliveInterval = 10 * 60 * 1000; // 10 minutes
      setInterval(() => {
        fetch(`${renderUrl}/api/health`)
          .then((r) => {
            if (r.ok) console.log('[KeepAlive] Warmup heartbeat successful');
          })
          .catch(() => {});
      }, keepAliveInterval);

      });
    })
    .catch((err) => {
      console.error('[EvalTech API] Fatal startup error:', err);
      process.exit(1);
    });
}

export default app;
