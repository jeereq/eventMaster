import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { rateLimitIdentity } from './middleware/rateLimitIdentity';
import authRoutes from './routes/authRoutes';
import eventRoutes from './routes/eventRoutes';
import filmRoutes from './routes/filmRoutes';
import templateRoutes from './routes/templateRoutes';
import rsvpRoutes from './routes/rsvpRoutes';
import guestSpaceRoutes from './routes/guestSpaceRoutes';
import billingRoutes from './routes/billingRoutes';
import adminRoutes from './routes/adminRoutes';
import publicRoutes from './routes/publicRoutes';
import subscriptionRoutes from './routes/subscriptionRoutes';
import teamRoutes from './routes/teamRoutes';
import roomRoutes from './routes/roomRoutes';
import commercialRoutes from './routes/commercialRoutes';
import uploadRoutes from './routes/uploadRoutes';
import notificationRoutes from './routes/notificationRoutes';
import marketplaceRoutes from './routes/marketplaceRoutes';
import beverageBrandRoutes from './routes/beverageBrandRoutes';
import realtimeRoutes, { closeAllRealtimeStreams } from './routes/realtimeRoutes';
import { publishGuestPortalMutations } from './middleware/realtimePublish';
import { startRealtimeBridge, stopRealtimeBridge } from './services/realtime/realtimeBus';
import { handleStripeWebhook } from './controllers/billingController';
import { prisma } from './db';
import { startReminderWorker } from './services/reminderService';
import { startSubscriptionExpiryWorker } from './services/subscriptionExpiryService';
import { startCommercialPayoutWorker } from './services/commercialPayoutWorker';
import { startEventAutoPayoutWorker } from './services/eventAutoPayoutWorker';
import { startMarketplaceBookingCompletionWorker } from './services/marketplaceBookingCompletion';
import { startMarketplaceDepositWorker } from './services/marketplaceDepositService';
import { startMarketplaceCommissionWorker } from './services/marketplaceCommissionPaymentService';
import { startSmsCreditWorker } from './services/smsCreditService';
import { startFlexPayPayInReconcileWorker } from './services/flexPayPayInSettlementService';
import { describeFlexPayConfig } from './services/flexPayConfigStatus';
import { loadPlatformSettings } from './services/platformSettingsService';
import { startMarketPriceRefreshWorker } from './services/marketPriceResearchService';
import { loadSubscriptionPlansFromDb, refreshSubscriptionPlansCacheIfStale } from './services/subscriptionPlanCatalogService';
import { hydratePlatformSettingsFromDb } from './services/platformSettingsService';
import { isSendGridConfigured, logNotificationConfigStatus } from './config/notificationConfig';
import { maintenanceGuard } from './middleware/maintenanceGuard';
import { createCorsOptions, getJwtSecret, getRateLimitConfig } from './config/security';
import { bodyLimitFor, DEFAULT_BODY_LIMIT, LARGE_BODY_LIMIT } from './config/bodyLimits';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;
const rateLimits = getRateLimitConfig();

// Valide les secrets dès le démarrage, avant d'accepter du trafic.
getJwtSecret();

// Global Middlewares
app.set('trust proxy', 1);
app.use(cors(createCorsOptions()));
app.use((_req: Request, res: Response, next: NextFunction) => {
  // API JSON uniquement : pas d'interprétation de type MIME ni d'affichage en iframe.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.disable('x-powered-by');
const jwtSecretForLimiter = getJwtSecret();
app.use(rateLimit({
  windowMs: rateLimits.windowMs,
  // Comptes connectés : un compteur par compte (agents d'accueil), plus large. Visiteurs : par IP.
  limit: (req: Request) =>
    rateLimitIdentity(req.headers.authorization, jwtSecretForLimiter).kind === 'user'
      ? rateLimits.authenticatedMax
      : rateLimits.globalMax,
  keyGenerator: (req: Request) => {
    const identity = rateLimitIdentity(req.headers.authorization, jwtSecretForLimiter);
    return identity.kind === 'user' ? identity.key : ipKeyGenerator(req.ip || '');
  },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}));
const bodyParsers = new Map(
  [DEFAULT_BODY_LIMIT, LARGE_BODY_LIMIT].map((limit) => [
    limit,
    [express.json({ limit }), express.urlencoded({ limit, extended: true })] as const,
  ]),
);
app.use((req: Request, res: Response, next: NextFunction) => {
  const limit = bodyLimitFor(req.path, Boolean(req.headers.authorization?.startsWith('Bearer ')));
  const [json, urlencoded] = bodyParsers.get(limit)!;
  json(req, res, (err?: unknown) => (err ? next(err) : urlencoded(req, res, next)));
});

// Basic Route for Health Check
app.get('/health', async (req: Request, res: Response) => {
  try {
    // Basic Prisma connection test
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'OK', database: 'Connected', message: 'EventMaster API is running' });
  } catch (error: any) {
    console.error('[Health] Base de données injoignable:', error);
    res.status(500).json({ status: 'ERROR', database: 'Disconnected' });
  }
});

app.get('/api/health', async (req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'OK', database: 'Connected', message: 'EventMaster API is running' });
  } catch (error: any) {
    console.error('[Health] Base de données injoignable:', error);
    res.status(500).json({ status: 'ERROR', database: 'Disconnected' });
  }
});

app.use(maintenanceGuard);

// Forfaits : chaque instance relit la base au plus toutes les 30 s, pour que les changements
// faits dans l'admin (sur une autre instance) s'appliquent partout sans redémarrage.
app.use('/api', (_req, _res, next) => {
  void refreshSubscriptionPlansCacheIfStale().finally(() => next());
});

// Mount Routes
app.use('/api/auth', rateLimit({
  windowMs: rateLimits.windowMs,
  limit: rateLimits.authMax,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}), authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/films', filmRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/rsvp', publishGuestPortalMutations, rsvpRoutes);
// Espace invité : l'envoi et la vérification des codes suivent la limite des routes d'authentification.
const guestSpaceCodeLimiter = rateLimit({
  windowMs: rateLimits.windowMs,
  limit: rateLimits.authMax,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
app.use('/api/guest-space', (req, res, next) => (req.method === 'POST' ? guestSpaceCodeLimiter(req, res, next) : next()), guestSpaceRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/beverage-brands', beverageBrandRoutes);
app.use('/api/commercial', commercialRoutes);
app.use('/api/notifications', notificationRoutes);
// Temps réel (Server-Sent Events) : notifications, devis, réservations, accueil, fil d'actualité.
app.use('/api/realtime', realtimeRoutes);
app.post('/api/billing/webhook', handleStripeWebhook);
app.use('/api/billing', billingRoutes);

async function bootstrap() {
  try {
    await hydratePlatformSettingsFromDb();
  } catch (error) {
    console.error(
      '[EventMaster Server] Impossible de charger les réglages plateforme depuis la BD — fallback fichier/défauts.',
      error,
    );
  }

  try {
    await loadSubscriptionPlansFromDb();
  } catch (error) {
    console.error(
      '[EventMaster Server] Impossible de charger les forfaits depuis la BD — fallback défauts code.',
      error,
    );
  }

  try {
    const { ensureDefaultGuestMessageTemplates } = await import('./services/messageTemplateService');
    await ensureDefaultGuestMessageTemplates();
  } catch (error) {
    console.warn('[EventMaster Server] Impossible de synchroniser les modèles de messages invités.', error);
  }

  void startRealtimeBridge();

  const server = app.listen(PORT, () => {
    console.log(`[EventMaster Server] running on http://localhost:${PORT}`);

    if (!isSendGridConfigured()) {
      console.error(
        '[EventMaster Server] ATTENTION : SendGrid non configuré — aucun e-mail ne sera envoyé. Configurez SENDGRID_API_KEY et SENDGRID_FROM (ou les réglages plateforme).',
      );
    } else {
      logNotificationConfigStatus();
    }

    {
      // Configuration FlexPay : noms des variables manquantes seulement, jamais de valeur.
      const flexPay = describeFlexPayConfig(process.env, loadPlatformSettings());
      for (const issue of flexPay.issues) {
        (issue.level === 'error' ? console.error : console.warn)(`[EventMaster Server] FlexPay : ${issue.message}`);
      }
      if (!flexPay.issues.length) console.log('[EventMaster Server] FlexPay : encaissements et versements configurés.');
    }

    if (!process.env.CLOUDINARY_CLOUD_NAME) {
      console.warn(
        "[EventMaster Server] Cloudinary non configuré — uploads d'images modèles désactivés. CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.",
      );
    }

    startReminderWorker();
    startSubscriptionExpiryWorker();
    startCommercialPayoutWorker();
    startEventAutoPayoutWorker();
    startMarketplaceBookingCompletionWorker();
    startMarketplaceDepositWorker();
    startMarketplaceCommissionWorker();
    startSmsCreditWorker();
    startFlexPayPayInReconcileWorker();
    startMarketPriceRefreshWorker();
  });

  // Les flux temps réel restent ouverts : à l'arrêt (redéploiement), on ferme proprement
  // pour que les navigateurs se reconnectent aussitôt à la nouvelle instance.
  const shutdown = () => {
    void stopRealtimeBridge();
    closeAllRealtimeStreams();
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    // Les requêtes en cours ont 10 s pour se terminer.
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void bootstrap();

// Reload ts-node-dev after Prisma generate (maxServices + forfaits VENUE / SERVICE / CATALOG).

