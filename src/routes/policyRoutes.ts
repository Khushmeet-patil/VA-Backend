import express from 'express';
import { getPolicies, getPolicyByKey, updatePolicy } from '../controllers/policyController';
import { authMiddleware, adminMiddleware } from '../middleware/auth';

const router = express.Router();

router.get('/', getPolicies);
router.get('/:key', getPolicyByKey);
router.put('/:key', authMiddleware, adminMiddleware, updatePolicy);

export default router;
