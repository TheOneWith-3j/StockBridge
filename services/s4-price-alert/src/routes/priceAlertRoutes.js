import { Router } from 'express';
import { checkPriceAlert, getHealthStatus } from '../controllers/priceAlertController.js';

const router = Router();

router.get('/health', getHealthStatus);
router.get('/api/price-alert', checkPriceAlert);

export default router;
