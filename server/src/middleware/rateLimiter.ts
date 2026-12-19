import rateLimit from 'express-rate-limit';

export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1500, // supports shared campus/hackathon Wi-Fi NAT IPs without false 429s
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health' || req.path === '/auth/me',
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes.',
  },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20, // max 20 failed/spam auth attempts per 15 mins
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again after 15 minutes.',
  },
});

export const examSaveLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 120, // allows frequent autosave without blocking real answers
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Autosave rate limit reached. Please wait a moment.',
  },
});
