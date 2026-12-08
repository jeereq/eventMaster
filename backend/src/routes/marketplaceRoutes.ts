import { Router, type Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { requireAuth, requireActiveLicense } from '../middleware/auth';
import {
  listMyServices,
  upsertService,
  deleteService,
  listMyInquiries,
  updateInquiryStatus,
  listInquiryMessages,
  postInquiryMessage,
  closeInquiryThread,
  saveVendorOnboarding,
} from '../controllers/marketplaceController';
import {
  createBooking,
  listBookings,
  updateBooking,
  listBookingMessages,
  postBookingMessage,
  convertInquiryToBooking,
  acceptInquiryQuote,
  setBookingEventShare,
  setBookingProtocolShare,
  listSharedProtocolEvents,
  getBookingEventSummary,
} from '../controllers/marketplaceBookingController';
import {
  getDepositSettings,
  updateDepositSettings,
  payBookingDeposit,
  getBookingDepositPayment,
  payCommission,
  getCommissionPayment,
} from '../controllers/marketplaceDepositController';
import {
  listFavorites,
  addFavorite,
  removeFavorite,
  planEvent,
  planEventAi,
  checkoutAiTokens,
  verifyAiTokensOrder,
  listSavedPacks,
  createSavedPack,
  deleteSavedPack,
  listSavedBriefs,
  createSavedBrief,
  deleteSavedBrief,
  listMyTickets,
  getListingRelation,
  listPublicAiSimulations,
} from '../controllers/marketplaceClientController';
import {
  listVenueFeedOwner,
  createVenueFeedPost,
  listVendorFeedOwner,
  createVendorFeedPost,
  deleteMarketplaceFeedPost,
  updateMarketplaceFeedPost,
  toggleMarketplaceFeedLike,
  createMarketplaceFeedComment,
  listFeedTargets,
  createLinkedFeedPost,
  listMyFeedPosts,
} from '../controllers/marketplaceFeedController';
import { getVendorUnavailableDates, updateVendorUnavailableDates } from '../controllers/marketplaceAvailabilityController';
import { getVendorStats } from '../controllers/marketplaceVendorStatsController';
import { createBookingReview, listReceivedReviews, replyToReview } from '../controllers/marketplaceReviewController';
import {
  getMyBeverageCatalog,
  putMyBeveragePrices,
} from '../controllers/beverageBrandController';

const router = Router();

router.use(requireAuth);
router.use(requireActiveLicense);

// Discussion devis / réservations : chaque message notifie l'autre partie (WhatsApp compris).
// 60 messages par 10 minutes et par compte suffisent à une vraie conversation et bloquent la rafale.
const conversationLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const userId = (req as Request & { user?: { id?: string } }).user?.id;
    return userId ? `conversation:${userId}` : ipKeyGenerator(req.ip || '');
  },
  message: { error: 'Trop de messages envoyés d’affilée. Patientez quelques minutes.' },
});

router.get('/beverage-catalog', getMyBeverageCatalog);
router.put('/beverage-prices', putMyBeveragePrices);
router.get('/services', listMyServices);
router.post('/services', upsertService);
router.post('/onboarding', saveVendorOnboarding);
router.put('/services/:id', upsertService);
router.delete('/services/:id', deleteService);
router.get('/inquiries', listMyInquiries);
router.get('/inquiries/:id/messages', listInquiryMessages);
router.post('/inquiries/:id/messages', conversationLimiter, postInquiryMessage);
router.post('/inquiries/:id/close', closeInquiryThread);
router.patch('/inquiries/:id', updateInquiryStatus);
router.post('/inquiries/:id/book', convertInquiryToBooking);
router.post('/inquiries/:id/accept', acceptInquiryQuote);
router.get('/bookings', listBookings);
router.get('/vendor-stats', getVendorStats);
router.post('/bookings/:id/review', createBookingReview);
router.get('/deposit-settings', getDepositSettings);
router.put('/deposit-settings', updateDepositSettings);
router.get('/unavailable-dates', getVendorUnavailableDates);
router.put('/unavailable-dates', updateVendorUnavailableDates);
router.post('/bookings/:id/deposit-payment', payBookingDeposit);
router.get('/bookings/:id/deposit-payment/:paymentId', getBookingDepositPayment);
router.post('/commission-payment', payCommission);
router.get('/commission-payment/:paymentId', getCommissionPayment);
router.get('/reviews/received', listReceivedReviews);
router.post('/reviews/:id/reply', replyToReview);
router.post('/bookings', createBooking);
router.patch('/bookings/:id', updateBooking);
// Discussion de la réservation (reprend la conversation du devis dont elle découle).
router.get('/bookings/:id/messages', listBookingMessages);
router.post('/bookings/:id/messages', conversationLimiter, postBookingMessage);
// Partage des effectifs et repas d'un événement avec le prestataire (sans noms ni contacts).
router.patch('/bookings/:id/event-share', setBookingEventShare);
router.patch('/bookings/:id/protocol-share', setBookingProtocolShare);
router.get('/protocol-events', listSharedProtocolEvents);
router.get('/bookings/:id/event-summary', getBookingEventSummary);
router.get('/listing-relation', getListingRelation);
router.get('/favorites', listFavorites);
router.post('/favorites', addFavorite);
router.delete('/favorites/:kind/:slug', removeFavorite);
router.post('/event-plan', planEvent);
router.post('/event-plan-ai', planEventAi);
router.get('/ai-simulations', listPublicAiSimulations);
router.post('/ai-tokens/checkout', checkoutAiTokens);
router.get('/ai-tokens/orders/:orderId/verify', verifyAiTokensOrder);
router.get('/event-packs', listSavedPacks);
router.post('/event-packs', createSavedPack);
router.delete('/event-packs/:id', deleteSavedPack);
router.get('/event-briefs', listSavedBriefs);
router.post('/event-briefs', createSavedBrief);
router.delete('/event-briefs/:id', deleteSavedBrief);
router.get('/my-tickets', listMyTickets);

router.get('/venues/:listingId/feed', listVenueFeedOwner);
router.post('/venues/:listingId/feed', createVenueFeedPost);
router.get('/vendors/me/feed', listVendorFeedOwner);
router.post('/vendors/me/feed', createVendorFeedPost);
router.get('/feed/targets', listFeedTargets);
router.get('/feed/mine', listMyFeedPosts);
router.post('/feed', createLinkedFeedPost);
router.patch('/feed/:postId', updateMarketplaceFeedPost);
router.delete('/feed/:postId', deleteMarketplaceFeedPost);
router.post('/feed/:postId/like', toggleMarketplaceFeedLike);
router.post('/feed/:postId/comments', createMarketplaceFeedComment);

export default router;
