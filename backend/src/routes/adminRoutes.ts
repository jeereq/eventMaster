import { getAdminBigEventPass, updateAdminBigEventPass } from '../controllers/bigEventPassController';
import {
  getAdminEventCommissionRates,
  getTenantCommissionRates,
  updateAdminEventCommissionRates,
  updateTenantCommissionRates,
} from '../controllers/commissionRatesController';
import { Router, type Response, type NextFunction } from 'express';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth';
import {
  hasCommercialPermission,
  type CommercialGrantedPermissions,
} from '../services/platformSettingsService';
import { 
  getSystemStats, 
  listAdminTenants,
  createTenant,
  updateTenantPlanOrLicense, 
  deleteTenant,
  bulkDeleteAdminRecords,
  getAllUsers, 
  createUser,
  resendUserVerification,
  updateUserRoleOrStatus, 
  deleteUser, 
  getAllTemplates, 
  createGlobalTemplate, 
  toggleTemplateLanding,
  deleteTemplate,
  getAllEvents,
  createAdminEvent,
  updateAdminEvent,
  deleteAdminEvent,
  getAllGuests,
  createAdminGuest,
  updateAdminGuest,
  deleteAdminGuest,
  getAdminSettings,
  updateAdminSettings,
  getAdminInvoices,
  getTenantSubscriptionHistory,
  toggleAdminEventBlock,
} from '../controllers/adminController';
import {
  getGuestMessageTemplates,
  getGuestMessageTemplateById,
  createGuestMessageTemplate,
  updateGuestMessageTemplate,
  resetGuestMessageTemplate,
} from '../controllers/guestMessageTemplateController';
import {
  getAdminShowcasePlans,
  createShowcasePlan,
  updateShowcasePlan,
  deleteShowcasePlan,
  updateShowcasePlansSelection,
} from '../controllers/showcasePlanController';
import {
  getAdminSubscriptionRequests, 
  approveSubscriptionRequest, 
  rejectSubscriptionRequest,
  quoteSubscriptionDiscount,
} from '../controllers/subscriptionController';
import {
  getAdminSubscriptionReport,
  exportAdminSubscriptionReport,
  manageAdminSubscription,
} from '../controllers/adminSubscriptionReportController';
import {
  getAdminEventPayoutsReport,
  exportAdminEventPayoutsReport,
  settleAdminEventPayout,
  initiateAdminEventFlexPayPayout,
  verifyAdminEventFlexPayPayout,
  abandonAdminEventFlexPayPayout,
  getAdminFlexPayPayoutBalance,
  runAdminEventAutoPayouts,
} from '../controllers/eventPayoutController';
import { getRevenueReport, exportRevenueReport, notifyRevenuePayouts, markRevenuePayoutPaid } from '../controllers/revenueReportController';
import {
  initiateAdminSaasFlexPayPayout,
  listAdminSaasPayouts,
  settleAdminSaasPayout,
  verifyAdminSaasFlexPayPayout,
} from '../controllers/saasPayoutController';
import { getInvoiceDetail, downloadInvoicePdf, sendInvoiceByEmail, markAdminInvoicePaid } from '../controllers/invoiceController';
import {
  getOpsOverview,
  getPlatformInsights,
  getAuditLogs,
  getTenantOps,
  impersonateTenant,
} from '../controllers/adminOpsController';
import {
  getCatalogOverview,
  listAdminVenues,
  listAdminOfferings,
  listAdminInquiries,
  listAdminBookings,
  listAdminCommissions,
  settleMarketplaceCommission,
  setVenueListingVisibility,
  setServiceOfferingVisibility,
  unpublishVenueListing,
  unpublishServiceOffering,
  toggleVendorBlock,
  toggleVenueBlock,
  toggleOfferingBlock,
} from '../controllers/adminCatalogController';
import {
  listAdminReviews,
  setAdminReviewVisibility,
  listAdminDeposits,
  retryAdminDeposit,
  listAdminDisputes,
  resolveAdminDispute,
  markAdminRefunded,
} from '../controllers/adminMarketplaceModerationController';
import {
  deleteAdminBeverageBrand,
  getAdminBeverageBrands,
  postAdminBeverageBrand,
  putAdminBeverageBrand,
} from '../controllers/beverageBrandController';
import {
  getAdminPaymentsOverview,
  listAdminPaymentAttempts,
} from '../controllers/adminPaymentsController';
import {
  getAdminAiTokenUsage,
  exportAdminAiTokenUsage,
  grantAdminAiTokens,
} from '../controllers/adminAiTokensController';
import {
  getAdminDonationsReport,
  exportAdminDonationsReport,
} from '../controllers/donationReportController';

import {
  listMarketPrices,
  researchMarketPricesHandler,
  updateMarketPrice,
  approveMarketPrice,
  rejectMarketPrice,
} from '../controllers/adminMarketPricesController';

const router = Router();

router.use(requireAuth);

// Personnel plateforme (Super Admin + Commercial sans organisation)
router.get('/stats', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), getSystemStats);
router.get('/tenants', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), listAdminTenants);
router.get('/invoices', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), getAdminInvoices);
router.get('/invoices/:id', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), getInvoiceDetail);
router.get('/invoices/:id/pdf', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), downloadInvoicePdf);
router.post('/invoices/:id/send', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), sendInvoiceByEmail);
router.patch('/invoices/:id/paid', requireRole(['SUPER_ADMIN']), markAdminInvoicePaid);
router.get('/subscriptions/requests', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), getAdminSubscriptionRequests);
router.post('/subscriptions/requests/:id/approve', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), approveSubscriptionRequest);
router.post('/subscriptions/requests/:id/quote', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), quoteSubscriptionDiscount);
router.post('/subscriptions/requests/:id/reject', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), rejectSubscriptionRequest);
router.post('/tenants', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), createTenant);
router.get('/tenants/:id/subscription-history', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), getTenantSubscriptionHistory);

/**
 * Middleware vérifiant les privilèges Super Admin ou une permission commerciale déléguée.
 */
function requireAdminOrCommercialPerm(permission: keyof CommercialGrantedPermissions) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }
    if (req.user.role === 'COMMERCIAL' && hasCommercialPermission(req.user.id, permission)) {
      return next();
    }
    return res.status(403).json({
      error: `Accès refusé. Privilèges Super Admin ou droit délégué (${permission}) requis.`,
    });
  };
}

// Super Admin uniquement pour les opérations financières et système critiques
router.get('/reports/revenue', requireRole(['SUPER_ADMIN']), getRevenueReport);
router.get('/reports/revenue/export', requireRole(['SUPER_ADMIN']), exportRevenueReport);
router.post('/reports/revenue/notify-payouts', requireRole(['SUPER_ADMIN']), notifyRevenuePayouts);
router.post('/reports/revenue/mark-paid', requireRole(['SUPER_ADMIN']), markRevenuePayoutPaid);
router.get('/reports/subscriptions', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), getAdminSubscriptionReport);
router.get('/reports/subscriptions/export', requireRole(['SUPER_ADMIN', 'COMMERCIAL']), exportAdminSubscriptionReport);
router.post('/subscriptions/manage', requireRole(['SUPER_ADMIN']), manageAdminSubscription);
router.get('/reports/event-payouts', requireRole(['SUPER_ADMIN']), getAdminEventPayoutsReport);
router.get('/reports/event-payouts/export', requireRole(['SUPER_ADMIN']), exportAdminEventPayoutsReport);
router.post('/reports/event-payouts/auto-run', requireRole(['SUPER_ADMIN']), runAdminEventAutoPayouts);
router.post('/reports/event-payouts/:eventId/settle', requireRole(['SUPER_ADMIN']), settleAdminEventPayout);
router.post('/reports/event-payouts/:eventId/flexpay', requireRole(['SUPER_ADMIN']), initiateAdminEventFlexPayPayout);
router.get(
  '/reports/event-payouts/transfers/:transferId/verify',
  requireRole(['SUPER_ADMIN']),
  verifyAdminEventFlexPayPayout,
);
router.post(
  '/reports/event-payouts/transfers/:transferId/abandon',
  requireRole(['SUPER_ADMIN']),
  abandonAdminEventFlexPayPayout,
);
router.get('/payouts/flexpay/balance', requireRole(['SUPER_ADMIN']), getAdminFlexPayPayoutBalance);
router.get('/donations/report', requireRole(['SUPER_ADMIN']), getAdminDonationsReport);
router.get('/donations/export', requireRole(['SUPER_ADMIN']), exportAdminDonationsReport);
router.get('/payouts', requireRole(['SUPER_ADMIN']), listAdminSaasPayouts);
router.patch('/payouts', requireRole(['SUPER_ADMIN']), settleAdminSaasPayout);
router.post('/payouts/flexpay', requireRole(['SUPER_ADMIN']), initiateAdminSaasFlexPayPayout);
router.get(
  '/payouts/flexpay/:transferId/verify',
  requireRole(['SUPER_ADMIN']),
  verifyAdminSaasFlexPayPayout,
);

router.get('/ops-overview', requireRole(['SUPER_ADMIN']), getOpsOverview);
router.get('/insights', requireRole(['SUPER_ADMIN']), getPlatformInsights);
router.get('/audit-logs', requireRole(['SUPER_ADMIN']), getAuditLogs);
router.get('/tenants/:id/ops', requireRole(['SUPER_ADMIN']), getTenantOps);
router.post('/tenants/:id/impersonate', requireRole(['SUPER_ADMIN']), impersonateTenant);

// Catalogue : Super Admin ou Commercial avec droit 'canManageCatalog'.
// Les gestes d'argent (commission réglée, versement relancé, litige tranché, remboursement) restent Super Admin.
router.get('/catalog/overview', requireAdminOrCommercialPerm('canManageCatalog'), getCatalogOverview);
router.get('/catalog/venues', requireAdminOrCommercialPerm('canManageCatalog'), listAdminVenues);
router.get('/catalog/offerings', requireAdminOrCommercialPerm('canManageCatalog'), listAdminOfferings);
router.patch('/catalog/vendors/:id/block', requireAdminOrCommercialPerm('canManageCatalog'), toggleVendorBlock);
router.patch('/catalog/venues/:id/block', requireAdminOrCommercialPerm('canManageCatalog'), toggleVenueBlock);
router.patch('/catalog/offerings/:id/block', requireAdminOrCommercialPerm('canManageCatalog'), toggleOfferingBlock);
router.get('/catalog/inquiries', requireAdminOrCommercialPerm('canManageCatalog'), listAdminInquiries);
router.get('/catalog/bookings', requireAdminOrCommercialPerm('canManageCatalog'), listAdminBookings);
router.get('/catalog/commissions', requireAdminOrCommercialPerm('canManageCatalog'), listAdminCommissions);
router.patch('/catalog/bookings/:id/commission', requireRole(['SUPER_ADMIN']), settleMarketplaceCommission);
router.get('/catalog/reviews', requireAdminOrCommercialPerm('canManageCatalog'), listAdminReviews);
router.patch('/catalog/reviews/:id/visibility', requireAdminOrCommercialPerm('canManageCatalog'), setAdminReviewVisibility);
router.get('/catalog/deposits', requireAdminOrCommercialPerm('canManageCatalog'), listAdminDeposits);
router.post('/catalog/deposits/:id/retry', requireRole(['SUPER_ADMIN']), retryAdminDeposit);
router.get('/catalog/disputes', requireAdminOrCommercialPerm('canManageCatalog'), listAdminDisputes);
router.post('/catalog/disputes/:id/resolve', requireRole(['SUPER_ADMIN']), resolveAdminDispute);
router.post('/catalog/disputes/:id/refunded', requireRole(['SUPER_ADMIN']), markAdminRefunded);
router.patch('/catalog/venues/:id/visibility', requireAdminOrCommercialPerm('canManageCatalog'), setVenueListingVisibility);
router.patch('/catalog/offerings/:id/visibility', requireAdminOrCommercialPerm('canManageCatalog'), setServiceOfferingVisibility);
router.patch('/catalog/venues/:id/unpublish', requireAdminOrCommercialPerm('canManageCatalog'), unpublishVenueListing);
router.patch('/catalog/offerings/:id/unpublish', requireAdminOrCommercialPerm('canManageCatalog'), unpublishServiceOffering);

router.get('/beverage-brands', requireAdminOrCommercialPerm('canManageCatalog'), getAdminBeverageBrands);
router.post('/beverage-brands', requireAdminOrCommercialPerm('canManageCatalog'), postAdminBeverageBrand);
router.put('/beverage-brands/:id', requireAdminOrCommercialPerm('canManageCatalog'), putAdminBeverageBrand);
router.delete('/beverage-brands/:id', requireAdminOrCommercialPerm('canManageCatalog'), deleteAdminBeverageBrand);

// Paiements et jetons : Super Admin uniquement
router.get('/payments/overview', requireRole(['SUPER_ADMIN']), getAdminPaymentsOverview);
router.get('/payments/attempts', requireRole(['SUPER_ADMIN']), listAdminPaymentAttempts);
router.get('/ai-tokens/usage', requireRole(['SUPER_ADMIN']), getAdminAiTokenUsage);
router.get('/ai-tokens/export', requireRole(['SUPER_ADMIN']), exportAdminAiTokenUsage);
router.post('/ai-tokens/grant', requireRole(['SUPER_ADMIN']), grantAdminAiTokens);

// Gestion des organisations et utilisateurs : Super Admin uniquement
// Suppression groupée (organisations, utilisateurs, modèles, événements, invités) : Super Admin uniquement
router.post('/bulk-delete', requireRole(['SUPER_ADMIN']), bulkDeleteAdminRecords);

router.put('/tenants/:id', requireRole(['SUPER_ADMIN']), updateTenantPlanOrLicense);
router.get('/tenants/:id/commission-rates', requireRole(['SUPER_ADMIN']), getTenantCommissionRates);
router.put('/tenants/:id/commission-rates', requireRole(['SUPER_ADMIN']), updateTenantCommissionRates);
router.delete('/tenants/:id', requireRole(['SUPER_ADMIN']), deleteTenant);

router.get('/users', requireRole(['SUPER_ADMIN']), getAllUsers);
router.post('/users', requireRole(['SUPER_ADMIN']), createUser);
router.post('/users/:id/resend-verification', requireRole(['SUPER_ADMIN']), resendUserVerification);
router.put('/users/:id', requireRole(['SUPER_ADMIN']), updateUserRoleOrStatus);
router.delete('/users/:id', requireRole(['SUPER_ADMIN']), deleteUser);

// Modèles d'invitations : Super Admin ou Commercial avec droit 'canManageTemplates'
router.get('/templates', requireAdminOrCommercialPerm('canManageTemplates'), getAllTemplates);
router.post('/templates/global', requireAdminOrCommercialPerm('canManageTemplates'), createGlobalTemplate);
router.put('/templates/:id/landing', requireAdminOrCommercialPerm('canManageTemplates'), toggleTemplateLanding);
router.delete('/templates/:id', requireAdminOrCommercialPerm('canManageTemplates'), deleteTemplate);

// Plans 2D / 3D vitrine : Super Admin ou Commercial avec droit 'canManageShowcasePlans'
router.get('/showcase-plans', requireAdminOrCommercialPerm('canManageShowcasePlans'), getAdminShowcasePlans);
router.post('/showcase-plans', requireAdminOrCommercialPerm('canManageShowcasePlans'), createShowcasePlan);
router.put('/showcase-plans/selection', requireAdminOrCommercialPerm('canManageShowcasePlans'), updateShowcasePlansSelection);
router.put('/showcase-plans/:id', requireAdminOrCommercialPerm('canManageShowcasePlans'), updateShowcasePlan);
router.delete('/showcase-plans/:id', requireAdminOrCommercialPerm('canManageShowcasePlans'), deleteShowcasePlan);

// Modèles de messages automatiques : Super Admin ou Commercial avec droit 'canManageMessageTemplates'
router.get('/message-templates', requireAdminOrCommercialPerm('canManageMessageTemplates'), getGuestMessageTemplates);
router.get('/message-templates/:id', requireAdminOrCommercialPerm('canManageMessageTemplates'), getGuestMessageTemplateById);
router.post('/message-templates', requireAdminOrCommercialPerm('canManageMessageTemplates'), createGuestMessageTemplate);
router.put('/message-templates/:id', requireAdminOrCommercialPerm('canManageMessageTemplates'), updateGuestMessageTemplate);
router.post('/message-templates/:id/reset', requireAdminOrCommercialPerm('canManageMessageTemplates'), resetGuestMessageTemplate);

// Événements : Super Admin, ou Commercial avec droit 'canManageEvents' limité à ses organisations parrainées.
// Blocage et suppression : Super Admin uniquement.
router.get('/events', requireAdminOrCommercialPerm('canManageEvents'), getAllEvents);
router.post('/events', requireAdminOrCommercialPerm('canManageEvents'), createAdminEvent);
router.put('/events/:id', requireAdminOrCommercialPerm('canManageEvents'), updateAdminEvent);
router.get('/events/:id/commission-rates', requireRole(['SUPER_ADMIN']), getAdminEventCommissionRates);
router.put('/events/:id/commission-rates', requireRole(['SUPER_ADMIN']), updateAdminEventCommissionRates);
router.get('/events/:id/big-event-pass', requireRole(['SUPER_ADMIN']), getAdminBigEventPass);
router.put('/events/:id/big-event-pass', requireRole(['SUPER_ADMIN']), updateAdminBigEventPass);
router.patch('/events/:id/block', requireRole(['SUPER_ADMIN']), toggleAdminEventBlock);
router.delete('/events/:id', requireRole(['SUPER_ADMIN']), deleteAdminEvent);

// Invités : Super Admin, ou Commercial avec droit 'canManageGuests' limité à ses organisations parrainées
// (chaque consultation est journalisée). Suppression : Super Admin uniquement.
router.get('/guests', requireAdminOrCommercialPerm('canManageGuests'), getAllGuests);
router.post('/guests', requireAdminOrCommercialPerm('canManageGuests'), createAdminGuest);
router.put('/guests/:id', requireAdminOrCommercialPerm('canManageGuests'), updateAdminGuest);
router.delete('/guests/:id', requireRole(['SUPER_ADMIN']), deleteAdminGuest);

// Réglages système : Super Admin uniquement
router.get('/settings', requireRole(['SUPER_ADMIN']), getAdminSettings);
router.put('/settings', requireRole(['SUPER_ADMIN']), updateAdminSettings);

// Prix du marché hors catalogue (simulateur de budget) : Super Admin uniquement
router.get('/market-prices', requireRole(['SUPER_ADMIN']), listMarketPrices);
router.post('/market-prices/research', requireRole(['SUPER_ADMIN']), researchMarketPricesHandler);
router.patch('/market-prices/:id', requireRole(['SUPER_ADMIN']), updateMarketPrice);
router.post('/market-prices/:id/approve', requireRole(['SUPER_ADMIN']), approveMarketPrice);
router.post('/market-prices/:id/reject', requireRole(['SUPER_ADMIN']), rejectMarketPrice);

export default router;
