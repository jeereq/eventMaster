import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireOrgOwner } from '../middleware/requireOrgOwner';
import {
  submitSubscriptionRequest,
  submitDiscountRequest,
  getMySubscriptionRequests,
  getSubscriptionPlans,
  checkoutSubscriptionFlexPay,
  verifySubscriptionFlexPay,
  retrySubscriptionFlexPay,
} from '../controllers/subscriptionController';

const router = Router();

router.use(requireAuth);

router.get('/plans', getSubscriptionPlans);
router.post('/request', requireOrgOwner, submitSubscriptionRequest);
router.post('/request-discount', requireOrgOwner, submitDiscountRequest);
router.post('/checkout', requireOrgOwner, checkoutSubscriptionFlexPay);
router.get('/requests/:id/verify', verifySubscriptionFlexPay);
router.post('/requests/:id/retry-payment', requireOrgOwner, retrySubscriptionFlexPay);
router.get('/my-requests', getMySubscriptionRequests);

export default router;
