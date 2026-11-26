import { Router } from 'express';
import { getTopMovers, getHealthStatus } from '../controllers/topMoversController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/top-movers', getTopMovers);

export default router;
