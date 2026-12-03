import { Router } from 'express';
import { calculatePortfolio, getHealthStatus } from '../controllers/portfolioController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/portfolio', calculatePortfolio);

export default router;
