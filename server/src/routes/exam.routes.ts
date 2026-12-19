import { Router } from 'express';
import { ExamController } from '../controllers/exam.controller';
import { authenticate, requireRoles } from '../middleware/auth';
import { ROLES } from '../constants';

const router = Router();

// Public route for students to view exam summary via code
router.get('/code/:code', ExamController.getPublicExamByCode);
router.get('/code/:code/seb-config', ExamController.downloadSebConfig);
router.get('/code/:code/seb-config.seb', ExamController.downloadSebConfig);
router.get('/code/:code/config.seb', ExamController.downloadSebConfig);
router.get('/:id/seb-config', ExamController.downloadSebConfig);
router.get('/:id/seb-config.seb', ExamController.downloadSebConfig);
router.get('/:id/config.seb', ExamController.downloadSebConfig);

// Protected staff/admin routes (returns 403 for students)
router.use(authenticate, requireRoles(ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN));

router.post('/', ExamController.createExam);
router.get('/', ExamController.listExams);
router.get('/:id', ExamController.getExamById);
router.put('/:id', ExamController.updateExam);
router.delete('/:id', ExamController.deleteExam);
router.post('/:id/publish', ExamController.publishExam);
router.post('/:id/unpublish', ExamController.unpublishExam);
router.get('/:id/live-monitoring', ExamController.getLiveMonitoring);
router.post('/:id/live-broadcast', ExamController.broadcastLiveMessage);
router.post('/:id/send-alert/:attemptId', ExamController.sendStudentAlert);
router.post('/:id/force-terminate/:attemptId', ExamController.forceTerminateAttempt);

export default router;
