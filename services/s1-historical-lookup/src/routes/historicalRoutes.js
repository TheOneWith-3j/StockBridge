import { Router } from 'express';
import { getHistoricalPrices, getHealthStatus } from '../controllers/historicalController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/historical', getHistoricalPrices);

export default router;
