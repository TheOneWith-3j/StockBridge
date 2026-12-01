import { Router } from 'express';
import { compareCompanies, getHealthStatus } from '../controllers/compareController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/compare', compareCompanies);

export default router;
