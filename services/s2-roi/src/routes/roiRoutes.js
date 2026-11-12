import { Router } from 'express';
import { calculateROI, getHealthStatus } from '../controllers/roiController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/roi', calculateROI);

export default router;
