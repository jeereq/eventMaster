import { getPlanOverage, setOverageArchive } from '../controllers/planOverageController';
import { Router } from 'express';
import { getBillingStatus, createCheckoutSession, mockUpgrade, getPlanFeatures, getTenantInvoices } from '../controllers/billingController';
import { getInvoiceDetail, downloadInvoicePdf, sendInvoiceByEmail } from '../controllers/invoiceController';
import { getMyBranding, updateMyBranding } from '../controllers/brandingController';
import { checkoutSmsCredits, getSmsCreditOrder, getSmsCredits } from '../controllers/smsCreditController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

router.get('/status', getBillingStatus);
router.get('/invoices', getTenantInvoices);
router.get('/invoices/:id', getInvoiceDetail);
router.get('/invoices/:id/pdf', downloadInvoicePdf);
router.post('/invoices/:id/send', sendInvoiceByEmail);
router.get('/plan-features', getPlanFeatures);
// Dépassement du forfait après une rétrogradation : archiver ce qui dépasse.
router.get('/overage', getPlanOverage);
router.post('/overage/:kind/:id/archive', setOverageArchive);
router.post('/overage/:kind/:id/unarchive', setOverageArchive);
router.get('/sms-credits', getSmsCredits);
router.post('/sms-credits/checkout', checkoutSmsCredits);
router.get('/sms-credits/orders/:orderId', getSmsCreditOrder);
router.get('/branding', getMyBranding);
router.put('/branding', updateMyBranding);
router.post('/checkout', createCheckoutSession);
router.post('/mock-upgrade', mockUpgrade);

export default router;
