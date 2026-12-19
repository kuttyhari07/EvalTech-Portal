import { Router } from 'express';
import { ResultController } from '../controllers/result.controller';
import { authenticate, optionalAuthenticate, requireRoles } from '../middleware/auth';
import { ROLES } from '../constants';

const router = Router();

// Student access endpoints for released results & analytics
router.get('/student-view', ResultController.getStudentReleasedResult);
router.get('/student/analytics', optionalAuthenticate, ResultController.getStudentAnalytics);

// Teacher/Admin endpoints (strict RBAC: returns 403 for students)
router.use(authenticate, requireRoles(ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN));

router.get('/exam/:examId', ResultController.getExamResults);
router.get('/exam/:examId/analytics', ResultController.getExamAnalytics);
router.get('/exam/:examId/export-csv', ResultController.exportExamResultsCsv);
router.get('/exam/:examId/ai-comparison', ResultController.getAiVsTeacherComparison);
router.post('/exam/:examId/ai-grade-descriptive', ResultController.aiGradeExamDescriptive);
router.post('/ai-grade/:attemptId/:questionId', ResultController.aiGradeDescriptiveQuestion);
router.post('/ai-benchmark', ResultController.runAiBenchmarkComparison);
router.post('/grade/:attemptId/:questionId', ResultController.gradeSubjectiveQuestion);
router.post('/release/:examId', ResultController.toggleReleaseResults);
router.post('/email/:examId', ResultController.emailResultsToStudents);

export default router;
