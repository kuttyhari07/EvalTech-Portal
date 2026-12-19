import { Router } from 'express';
import { StudentController } from '../controllers/student.controller';
import { authenticate, requireRoles } from '../middleware/auth';
import { ROLES } from '../constants';

const router = Router();

router.use(authenticate, requireRoles(ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN));

router.post('/', StudentController.addStudent);
router.post('/batch-import', StudentController.batchImport);
router.get('/', StudentController.listStudents);
router.put('/:id', StudentController.updateStudent);
router.delete('/:id', StudentController.archiveStudent);

export default router;
