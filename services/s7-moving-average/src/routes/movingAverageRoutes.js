import { Router } from 'express';
import { getMovingAverages, getHealthStatus } from '../controllers/movingAverageController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/moving-average', getMovingAverages);

export default router;
