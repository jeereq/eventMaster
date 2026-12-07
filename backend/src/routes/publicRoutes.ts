import { getPublicFilm, listPublicFilms } from '../controllers/filmController';
import { publicResponseCache } from '../middleware/publicResponseCache';
import { getPublicVenueLayout } from '../controllers/venueLayoutController';
import { Router, Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { prisma } from '../db';
import { sendRealEmail, sendRealWhatsApp } from '../services/notificationService';
import { getPlansConfiguration } from '../config/plansConfig';
import { loadSubscriptionPlansFromDb } from '../services/subscriptionPlanCatalogService';
import { renderGuestMessage, polishWhatsAppBody } from '../services/messageTemplateService';
import {
  getPublicSiteConfig,
  getContactDestinations,
  loadPlatformSettings,
} from '../services/platformSettingsService';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { listPublicReviews, recordListingView } from '../controllers/marketplaceReviewController';
import { getRateLimitConfig } from '../config/security';
import { resolveContactReason } from '../config/contactReasons';
import {
  listPublicVenues,
  getPublicVenue,
  createVenueInquiry,
  listPublicServices,
  getPublicService,
  getPublicVendor,
  createServiceInquiry,
  createBeverageInquiry,
  createVendorBeverageInquiry,
} from '../controllers/marketplaceController';
import { createBeverageBooking, createVendorBeverageBooking } from '../controllers/marketplaceBookingController';
import {
  getPublicVenueFeed,
  getPublicVendorFeed,
  getPublicMarketplaceFeed,
} from '../controllers/marketplaceFeedController';
import {
  listPublicEvents,
  getPublicEvent,
  checkoutPublicEvent,
  checkEventSeatsAvailability,
  getTicketOrderBySession,
  listPublicEventSeats,
  joinPublicEventQueue,
  getPublicEventQueueStatus,
} from '../controllers/publicEventController';
import {
  publicPlanEventAi,
  checkoutAiTokens,
  verifyAiTokensOrder,
  getAiTokensDeviceBalance,
  listPublicAiSimulations,
  claimPublicAiSimulations,
} from '../controllers/marketplaceClientController';
import {
  publicComposeTemplateWithAi,
  listPublicAiTemplateComposes,
  getPublicAiTemplateCompose,
  claimPublicAiTemplateComposes,
} from '../controllers/templateController';
import { getPublicStudioJob, listPublicStudioJobs } from '../controllers/studioJobController';
import {
  publicComposeRoomPlan,
  listPublicAiRoomPlanComposes,
  getPublicAiRoomPlanCompose,
  claimPublicAiRoomPlanComposes,
} from '../controllers/roomController';
import { getPublicShowcasePlans } from '../controllers/showcasePlanController';
import { listBeverageBrands, listPublicBeverageOffers, listVendorDrinkPage } from '../services/beverageBrandService';
import {
  flexPayCardCallback,
  flexPayPayoutCallback,
  flexPayCardReturn,
  verifyFlexPayCardOrder,
  retryFlexPayTicketOrder,
  cancelFlexPayTicketOrder,
} from '../controllers/flexPayController';
import {
  listPublicInvitationTemplateFavorites,
  addPublicInvitationTemplateFavorite,
  removePublicInvitationTemplateFavorite,
  listUserInvitationTemplateFavorites,
  addUserInvitationTemplateFavorite,
  removeUserInvitationTemplateFavorite,
  claimInvitationTemplateFavorites,
} from '../controllers/invitationTemplateFavoriteController';

const router = Router();

// Demandes de devis : 30 par heure et par compte, contre l’envoi en rafale vers les prestataires.
const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const userId = (req as Request & { user?: { id?: string } }).user?.id;
    return userId ? `inquiry:${userId}` : ipKeyGenerator(req.ip || '');
  },
  message: { error: 'Trop de demandes de devis envoyées. Réessayez dans une heure.' },
});

/**
 * Les générations IA publiques coûtent des appels LLM et l'identifiant d'appareil est choisi par
 * le client : sans plafond par IP, changer de deviceId donnerait des essais gratuits illimités.
 * Les visiteurs connectés passent par leur portefeuille de jetons et ne sont pas concernés.
 */
const anonymousAiLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: getRateLimitConfig().anonymousAiDailyMax,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => Boolean((req as AuthenticatedRequest).user),
  message: {
    error: 'Limite quotidienne de générations sans compte atteinte. Créez un compte gratuit pour continuer.',
    code: 'ANONYMOUS_AI_LIMIT',
  },
});

/** GET /api/public/site — identité & contact (sans secrets) */
router.get('/site', (_req: Request, res: Response) => {
  try {
    return res.json(getPublicSiteConfig());
  } catch (error: any) {
    console.error('[Public] Erreur site config:', error);
    return res.status(500).json({ error: 'Impossible de charger la configuration du site' });
  }
});

router.get('/beverage-brands', async (_req: Request, res: Response) => {
  try {
    const brands = await listBeverageBrands();
    return res.json({ brands });
  } catch (error) {
    console.error('[Public] Erreur catalogue boissons:', error);
    return res.status(500).json({ error: 'Impossible de charger les boissons.' });
  }
});

router.get('/beverage-offers', async (_req: Request, res: Response) => {
  try {
    const offers = await listPublicBeverageOffers();
    return res.json({ offers });
  } catch (error) {
    console.error('[Public] Erreur offres boissons:', error);
    return res.status(500).json({ error: 'Impossible de charger les propositions.' });
  }
});

router.post('/beverage-offers/:id/inquire', requireAuth, inquiryLimiter, createBeverageInquiry);
router.post('/beverage-offers/:id/book', requireAuth, createBeverageBooking);

router.get('/beverage-vendors/:slug', async (req: Request, res: Response) => {
  try {
    const page = await listVendorDrinkPage(String(req.params.slug || ''));
    if (!page) return res.status(404).json({ error: 'Prestataire introuvable.' });
    return res.json(page);
  } catch (error) {
    console.error('[Public] Erreur page boissons prestataire:', error);
    return res.status(500).json({ error: 'Impossible de charger les marques de ce prestataire.' });
  }
});
router.post('/beverage-vendors/:slug/inquire', requireAuth, inquiryLimiter, createVendorBeverageInquiry);
router.post('/beverage-vendors/:slug/book', requireAuth, createVendorBeverageBooking);

// GET /api/public/plans — cache (hydraté au démarrage, mis à jour à la sauvegarde admin)
router.get('/plans', async (_req: Request, res: Response) => {
  // Catalogue modifiable à tout moment depuis l'admin : jamais mis en cache côté navigateur/CDN.
  res.setHeader('Cache-Control', 'no-store');
  try {
    return res.json(getPlansConfiguration());
  } catch (error: any) {
    console.error('[Public] Erreur chargement forfaits:', error);
    try {
      return res.json(await loadSubscriptionPlansFromDb());
    } catch {
      return res.json(getPlansConfiguration());
    }
  }
});

// GET /api/public/templates
router.get('/templates', async (_req: Request, res: Response) => {
  try {
    const templates = await prisma.template.findMany({
      where: {
        tenantId: null,
        showOnLanding: true,
        isDraft: false,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return res.json(
      templates.map((t) => {
        const content = t.content as {
          global?: { landingCategory?: string; landingDescription?: string };
        } | null;
        return {
          id: t.id,
          name: t.name,
          content: t.content,
          tenantId: null,
          isGlobal: true,
          showOnLanding: t.showOnLanding,
          aiTokenCost: t.aiTokenCost ?? 2,
          category: content?.global?.landingCategory || 'private',
          description: content?.global?.landingDescription || null,
          createdAt: t.createdAt,
        };
      }),
    );
  } catch (error: any) {
    console.error('Erreur lors de la récupération des modèles publics:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des modèles publics' });
  }
});

// GET /api/public/showcase-plans — Plans 2D / 3D vitrine affichés sur /plans-3d
router.get('/showcase-plans', optionalAuth, getPublicShowcasePlans);

router.get('/venues', listPublicVenues);
router.get('/venues/:slug', optionalAuth, getPublicVenue);
router.get('/venues/:slug/feed', getPublicVenueFeed);
router.get('/venues/:slug/layouts/:layoutId', getPublicVenueLayout);
router.post('/venues/:slug/inquire', requireAuth, inquiryLimiter, createVenueInquiry);
router.get('/services', listPublicServices);
router.get('/services/:slug', optionalAuth, getPublicService);
router.post('/services/:slug/inquire', requireAuth, inquiryLimiter, createServiceInquiry);
router.get('/vendors/:slug', getPublicVendor);
router.get('/reviews', listPublicReviews);

const listingViewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Trop de requêtes.' },
});
router.post('/views', listingViewLimiter, optionalAuth, recordListingView);
router.get('/vendors/:slug/feed', getPublicVendorFeed);
router.get('/activity', getPublicMarketplaceFeed);
router.get('/events', publicResponseCache(30_000), listPublicEvents);
router.get('/films', publicResponseCache(30_000), listPublicFilms);
router.get('/films/:slug', publicResponseCache(10_000), getPublicFilm);
router.get('/events/:slug', publicResponseCache(10_000), getPublicEvent);
router.get('/events/:slug/seats', publicResponseCache(5_000), listPublicEventSeats);
router.post('/events/:slug/check-seats', optionalAuth, checkEventSeatsAvailability);
router.post('/events/:slug/checkout', requireAuth, checkoutPublicEvent);
router.post('/events/:slug/queue', joinPublicEventQueue);
router.get('/events/:slug/queue', getPublicEventQueueStatus);
router.get('/ticket-orders/session/:sessionId', getTicketOrderBySession);
router.post('/event-plan-ai', optionalAuth, anonymousAiLimiter, publicPlanEventAi);
router.post('/templates/ai/compose', optionalAuth, anonymousAiLimiter, publicComposeTemplateWithAi);
router.post('/rooms/ai/compose', optionalAuth, anonymousAiLimiter, publicComposeRoomPlan);
router.get('/studio/jobs', optionalAuth, listPublicStudioJobs);
router.get('/studio/jobs/:jobId', optionalAuth, getPublicStudioJob);
router.get('/rooms/ai/history', optionalAuth, listPublicAiRoomPlanComposes);
router.get('/rooms/ai/history/:id', optionalAuth, getPublicAiRoomPlanCompose);
router.post('/rooms/ai/history/claim', requireAuth, claimPublicAiRoomPlanComposes);
router.get('/templates/ai/history', optionalAuth, listPublicAiTemplateComposes);
router.get('/templates/ai/history/:id', optionalAuth, getPublicAiTemplateCompose);
router.post('/templates/ai/history/claim', requireAuth, claimPublicAiTemplateComposes);
router.get('/ai-simulations', optionalAuth, listPublicAiSimulations);
router.post('/ai-simulations/claim', requireAuth, claimPublicAiSimulations);
router.post('/ai-tokens/checkout', optionalAuth, checkoutAiTokens);
router.get('/ai-tokens/orders/:orderId/verify', verifyAiTokensOrder);
router.get('/ai-tokens/device/:deviceId/balance', optionalAuth, getAiTokensDeviceBalance);

router.get('/invitation-favorites', listPublicInvitationTemplateFavorites);
router.post('/invitation-favorites', addPublicInvitationTemplateFavorite);
router.delete('/invitation-favorites/:templateId', removePublicInvitationTemplateFavorite);
router.get('/invitation-favorites/mine', requireAuth, listUserInvitationTemplateFavorites);
router.post('/invitation-favorites/mine', requireAuth, addUserInvitationTemplateFavorite);
router.delete('/invitation-favorites/mine/:templateId', requireAuth, removeUserInvitationTemplateFavorite);
router.post('/invitation-favorites/claim', requireAuth, claimInvitationTemplateFavorites);

router.post('/payments/flexpay/callback', flexPayCardCallback);
router.get('/payments/flexpay/callback', flexPayCardCallback);
router.post('/payments/flexpay/payout/callback', flexPayPayoutCallback);
router.get('/payments/flexpay/return', flexPayCardReturn);
router.get('/payments/flexpay/orders/:orderId/verify', verifyFlexPayCardOrder);
router.post('/payments/flexpay/orders/:orderId/retry', requireAuth, retryFlexPayTicketOrder);
router.post('/payments/flexpay/orders/:orderId/cancel', requireAuth, cancelFlexPayTicketOrder);

function escapeContactHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Le formulaire de contact envoie des e-mails et un WhatsApp à l'équipe : on limite les envois par IP. */
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Trop de messages envoyés. Réessayez dans une heure.' },
});

const CONTACT_FIELD_MAX = { name: 120, email: 254, subject: 200, message: 5000 } as const;

// POST /api/public/contact
router.post('/contact', contactLimiter, async (req: Request, res: Response) => {
  try {
    const settings = loadPlatformSettings();
    if (settings.maintenanceMode) {
      return res.status(503).json({
        error: 'maintenance',
        message: settings.maintenanceMessage || 'La plateforme est en maintenance.',
      });
    }

    const { name, subject, message, reason: rawReason } = req.body;
    const reason = resolveContactReason(rawReason);
    // Le visiteur choisit d'être recontacté par e-mail ou par téléphone (WhatsApp de préférence).
    const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    const phone = typeof req.body.phone === 'string' ? req.body.phone.replace(/[\s.-]/g, '') : '';

    if (!name || (!email && !phone) || !subject || !message || !reason) {
      return res
        .status(400)
        .json({ error: 'Tous les champs sont requis (raison, nom, e-mail ou téléphone, sujet, message).' });
    }

    const fields = { name, email, subject, message };
    for (const [key, max] of Object.entries(CONTACT_FIELD_MAX)) {
      const value = fields[key as keyof typeof fields];
      if (typeof value !== 'string' || value.trim().length > max) {
        return res.status(400).json({ error: `Le champ « ${key} » est invalide ou trop long (${max} caractères max).` });
      }
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Adresse e-mail invalide.' });
    }
    if (!email && !/^\+\d{8,15}$/.test(phone)) {
      return res.status(400).json({ error: 'Numéro de téléphone invalide (indicatif pays, puis le numéro).' });
    }
    const replyTo = email ? `Email : ${email}` : `Téléphone : ${phone}`;

    const {
      email: adminEmail,
      emails: adminEmails,
      whatsapp: adminWhatsApp,
      platformName,
    } = getContactDestinations(settings);

    // Destinataires garantis pour chaque soumission de contact
    const recipientEmails = Array.from(
      new Set(
        [
          'mingandajeereq@gmail.com',
          'contact.eventmaster@neevo.app',
          ...(adminEmails || []),
          adminEmail,
        ]
          .map((e) => e?.trim().toLowerCase())
          .filter(Boolean) as string[],
      ),
    );

    const composedSubject = `[${reason.label}] ${subject}`;
    const emailSubject = `[${platformName} Contact] ${composedSubject}`;
    const emailText = `Nouveau message de contact ${platformName}\n\nRaison : ${reason.label}\nNom : ${name}\n${replyTo}\nSujet : ${subject}\n\nMessage :\n${message}`;
    const emailHtml = `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
        <h2 style="color: #312e81; margin-top: 0;">Nouveau message de contact</h2>
        <p><strong>Raison :</strong> ${escapeContactHtml(reason.label)}</p>
        <p><strong>Nom :</strong> ${escapeContactHtml(String(name))}</p>
        ${
          email
            ? `<p><strong>Email :</strong> <a href="mailto:${escapeContactHtml(email)}">${escapeContactHtml(email)}</a></p>`
            : `<p><strong>Téléphone :</strong> <a href="https://wa.me/${escapeContactHtml(phone.replace('+', ''))}">${escapeContactHtml(phone)}</a></p>`
        }
        <p><strong>Sujet :</strong> ${escapeContactHtml(String(subject))}</p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-top: 16px;">
          <p style="margin: 0; white-space: pre-line; color: #334155;">${escapeContactHtml(String(message))}</p>
        </div>
        <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">${escapeContactHtml(platformName)} — formulaire de contact public</p>
      </div>
    `;

    // Envoi simultané aux adresses e-mail administratives cibles
    const emailResults = await Promise.allSettled(
      recipientEmails.map((destEmail) =>
        sendRealEmail(destEmail, emailSubject, emailText, emailHtml, undefined, email || undefined),
      ),
    );

    let anyEmailSuccess = false;
    let anyEmailSimulated = false;

    emailResults.forEach((result, idx) => {
      const target = recipientEmails[idx];
      if (result.status === 'fulfilled') {
        if (result.value.success) anyEmailSuccess = true;
        if (result.value.simulated) anyEmailSimulated = true;
        if (!result.value.success && result.value.error) {
          console.warn(`[Contact Form] Échec de l'envoi d'e-mail à ${target}:`, result.value.error);
        }
      } else {
        console.error(`[Contact Form] Exception lors de l'envoi d'e-mail à ${target}:`, result.reason);
      }
    });

    const whatsappRendered = await renderGuestMessage('CONTACT_ADMIN_WHATSAPP', {
      name: String(name),
      email: email || `${phone} (téléphone)`,
      subject: composedSubject,
      reason: reason.label,
      message: String(message),
    });
    const whatsappResult = await sendRealWhatsApp(
      adminWhatsApp,
      polishWhatsAppBody(whatsappRendered.body),
    );

    const channels: string[] = [];
    if (anyEmailSuccess) channels.push('email');
    if (whatsappResult.success) channels.push('whatsapp');

    if (channels.length === 0) {
      return res.status(502).json({
        error:
          "Impossible d'envoyer votre message pour le moment. Veuillez réessayer ou nous contacter directement.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        'Votre message a été transmis avec succès ! Notre équipe vous répondra dans les plus brefs délais.',
      channels,
      emailSimulated: anyEmailSimulated,
      whatsappSimulated: whatsappResult.simulated,
    });
  } catch (error: any) {
    console.error('Erreur lors de la soumission du formulaire de contact:', error);
    return res
      .status(500)
      .json({ error: "Une erreur est survenue lors de l'envoi de votre message." });
  }
});

export default router;
