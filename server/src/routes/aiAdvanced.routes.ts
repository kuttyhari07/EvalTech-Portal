import { Router } from 'express';
import { AIAdvancedController } from '../controllers/aiAdvanced.controller';
import { authenticate, requireRoles } from '../middleware/auth';
import { ROLES } from '../constants';

const router = Router();

// 1. AI Socratic Viva
router.post('/socratic-viva/generate', AIAdvancedController.generateSocraticViva);
router.post('/socratic-viva/evaluate', AIAdvancedController.evaluateSocraticViva);

// 4. Adversarial AI Mutation Testing
router.post('/mutation-test', AIAdvancedController.runMutationTest);

// 2. Keystroke Snapshots for Thought Playback
router.post('/attempts/:attemptId/keystroke-snapshot', AIAdvancedController.saveKeystrokeSnapshot);
router.get(
  '/attempts/:attemptId/thought-playback',
  authenticate,
  requireRoles(ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN),
  AIAdvancedController.getThoughtPlayback
);

// 6. Skill DNA & GitHub / LinkedIn Portfolio Export
router.get('/results/:resultId/portfolio', AIAdvancedController.getPortfolioBundle);
router.get('/credential/:token', AIAdvancedController.getVerifiedCredential);

export default router;
