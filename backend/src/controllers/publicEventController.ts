import { Request, Response } from 'express';
import { isUnlimitedQuota } from '../config/quotaLimits';
import { prisma } from '../db';
import { getJwtSecret } from '../config/security';
import { ConcurrencyLimitError, withSalesSlot } from '../services/eventSalesGate';
import {
  joinSalesQueue,
  salesQueueConfig,
  salesQueueIsBusy,
  salesQueueStatus,
  signQueueTicket,
  verifyQueueTicket,
} from '../services/salesQueue';
import {
  fulfillTicketOrder,
  ticketsRemaining,
  countPaidTicketsForBuyer,
  checkoutQuantityCap,
  buyerTicketsLimitMessage,
} from '../services/ticketOrderService';
import { assertSeatsAvailable, checkSeatsAvailability, listSeatInventory } from '../services/seatSelectionService';
import {
  normalizeTicketPricingMode,
  priceFromFcForEvent,
  pricingZonesFromPlan,
  resolveSeatPrice,
  resolveZoneTicketPrice,
} from '../services/ticketPricingService';
import { getPlanLimitsForTenant } from '../config/plansConfig';
import { countTenantGuestsForQuota } from '../services/tenantPeriodService';
import { TicketHoldError, createTicketOrderWithHold } from '../services/ticketQuotaHold';
import { pendingHoldCutoff, zoneRemaining } from '../services/ticketQuotaHoldPolicy';
import { commissionRateForNewOrder } from '../services/eventCommissionRates';
import { AuthenticatedRequest } from '../middleware/auth';
import { parsePhotoUrls, coverFromMedia } from '../utils/publicVenue';
import { formatEventPlace } from '../utils/eventPlace';
import { haversineKm, toDateKey } from '../utils/marketplaceDates';
import { enabledMarketplaceCities, normalizeAllowedCity, pointInCityBounds } from '../utils/rdcCities';
import { isOnlinePaymentsEnabled, loadPlatformSettings, getDonationsAccess } from '../services/platformSettingsService';
import { buildGuestRsvpUrl } from '../services/guestAccessService';
import {
  resolveDonationsAccess,
  extractEventDonationsConfig,
  type EventDonationsConfig,
} from '../services/donationsAccess';
import { toPrismaJson } from '../utils/prismaJson';
import {
  buildFlexPayReference,
  createFlexPayCardCheckout,
  createFlexPayMobileCheckout,
  getPublicApiBaseUrl,
  isFlexPayCardConfigured,
} from '../services/flexPayCardService';
import { resolveFlexPayCharge } from '../services/flexPayChargeCurrency';
import {
  eventImposedCurrency,
  eventUsdRate,
  resolveEventChargeCurrency,
  withEventDonationCurrency,
} from '../services/eventCurrency';
import {
  donationCurrencyMeta,
  emptyDonationCurrencyTotals,
  resolveDonationAmount,
  summarizeDonationCurrencies,
  type DonationCurrencyTotals,
} from '../services/donationCurrency';

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');

function serializePublicPost(post: {
  id: string;
  content: string | null;
  mediaUrl: string | null;
  mediaUrls: unknown;
  mediaType: string | null;
  createdAt: Date;
}) {
  let media: Array<{ url: string; type: 'IMAGE' | 'VIDEO' }> = [];
  if (Array.isArray(post.mediaUrls)) {
    media = post.mediaUrls.flatMap((item) => {
      const url = item && typeof item === 'object' && 'url' in item ? String((item as { url?: unknown }).url || '') : '';
      if (!url || !/^https?:\/\//i.test(url)) return [];
      const type = item && typeof item === 'object' && (item as { type?: unknown }).type === 'VIDEO' ? 'VIDEO' : 'IMAGE';
      return [{ url, type: type as 'IMAGE' | 'VIDEO' }];
    });
  } else if (post.mediaUrl && /^https?:\/\//i.test(post.mediaUrl)) {
    media = [{ url: post.mediaUrl, type: post.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE' }];
  }
  return {
    id: post.id,
    content: post.content,
    media,
    createdAt: post.createdAt,
  };
}

function serializePublicEvent(
  event: {
    id: string;
    slug: string | null;
    title: string;
    description: string | null;
    date: Date;
    location: string;
    city?: string | null;
    commune?: string | null;
    neighborhood?: string | null;
    latitude: number | null;
    longitude: number | null;
    isPublic: boolean;
    ticketingEnabled: boolean;
    ticketPriceFc: number;
    currency?: string | null;
    currencyRateCdf?: number | null;
    ticketsTotal: number | null;
    ticketsSold: number;
    ticketsPerBuyerLimit?: number | null;
    bigEventCapacity?: number | null;
    seatSelectionEnabled?: boolean;
    ticketPricingMode?: string;
    tablePlan?: unknown;
    eventProgram?: unknown;
    eventPrep?: unknown;
    photos?: unknown;
    tenantId?: string;
    tenant: { name: string };
    posts?: Array<{
      id: string;
      content: string | null;
      mediaUrl: string | null;
      mediaUrls: unknown;
      mediaType: string | null;
      createdAt: Date;
    }>;
  },
  donationStats?: { collectedAmountFc: number; donorsCount: number; collectedByCurrency?: DonationCurrencyTotals },
  zoneRemaining?: Record<string, number>,
) {
  const remaining = ticketsRemaining(event);
  const pricingMode = normalizeTicketPricingMode(event.ticketPricingMode);
  const pricingZones = pricingZonesFromPlan(event.tablePlan);
  const onlinePayments = isOnlinePaymentsEnabled();
  const paid =
    onlinePayments &&
    event.ticketingEnabled &&
    (event.ticketPriceFc > 0 || (pricingMode === 'by_zone' && pricingZones.some((z) => z.priceFc > 0)));
  const photos = parsePhotoUrls(event.photos);
  const plan = event.tablePlan as { tables?: unknown[] } | null;
  const hasTablePlan = Boolean(plan?.tables && plan.tables.length > 0);
  const priceFromFc = priceFromFcForEvent(event);

  const donationsAccess = getDonationsAccess();
  const allowedByPlatform = event.tenantId
    ? resolveDonationsAccess(event.tenantId, donationsAccess).allowed
    : donationsAccess.enabled;
  const donationsConfig = extractEventDonationsConfig(event.eventPrep);
  const donations =
    donationsConfig && donationsConfig.enabled && allowedByPlatform
      ? {
          ...donationsConfig,
          collectedAmountFc: donationStats?.collectedAmountFc || 0,
          donorsCount: donationStats?.donorsCount || 0,
          collectedByCurrency: donationStats?.collectedByCurrency || emptyDonationCurrencyTotals(),
          usdExchangeRateCdf: eventUsdRate(event, loadPlatformSettings().usdExchangeRateCdf),
          allowedByPlatform: true,
        }
      : null;

  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    description: event.description,
    date: event.date,
    location: formatEventPlace(event) || event.location,
    city: event.city || null,
    commune: event.commune || null,
    neighborhood: event.neighborhood || null,
    latitude: event.latitude,
    longitude: event.longitude,
    orgName: event.tenant.name,
    ticketingEnabled: event.ticketingEnabled,
    ticketPriceFc: event.ticketPriceFc,
    ticketPricingMode: pricingMode,
    priceFromFc,
    /** Devise imposée (CDF | USD) : billets et dons ne se paient que dans celle-ci. null = au choix. */
    currency: eventImposedCurrency(event),
    /** Taux FC pour 1 $ appliqué à cet événement (figé s'il est en dollars). */
    usdExchangeRateCdf: eventUsdRate(event, loadPlatformSettings().usdExchangeRateCdf),
    pricingZones:
      pricingMode === 'by_zone'
        ? pricingZones.map((z) => (zoneRemaining && z.id in zoneRemaining ? { ...z, remaining: zoneRemaining[z.id] } : z))
        : [],
    onlinePaymentsEnabled: onlinePayments,
    paid,
    ticketsTotal: event.ticketsTotal,
    ticketsSold: event.ticketsSold,
    ticketsRemaining: remaining,
    ticketsPerBuyerLimit: event.ticketsPerBuyerLimit ?? null,
    /** Grand événement : file d'attente virtuelle à l'ouverture des ventes. */
    salesQueue: event.bigEventCapacity != null,
    soldOut: remaining === 0,
    seatSelectionEnabled: Boolean(event.seatSelectionEnabled) && hasTablePlan,
    eventProgram: event.eventProgram ?? null,
    photos,
    coverUrl: coverFromMedia(photos),
    posts: (event.posts || []).map(serializePublicPost),
    donations,
  };
}

export async function listPublicEvents(req: Request, res: Response) {
  try {
    const q = String(req.query.q || '').trim();
    const enabledCities = enabledMarketplaceCities();
    const requestedCity = normalizeAllowedCity(req.query.city) || '';
    const city = requestedCity && enabledCities.includes(requestedCity) ? requestedCity : '';
    const commune = String(req.query.commune || '').trim();
    const neighborhood = String(req.query.neighborhood || '').trim();
    const street = String(req.query.street || '').trim();
    const entry = String(req.query.entry || '').trim();
    const minPrice = Number.parseInt(String(req.query.minPrice || ''), 10);
    const maxPrice = Number.parseInt(String(req.query.maxPrice || ''), 10);
    const fromKey = toDateKey(String(req.query.availableFrom || ''));
    const toKey = toDateKey(String(req.query.availableTo || ''));
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radiusKm = Number(req.query.radiusKm);
    const hasGeo = Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(radiusKm) && radiusKm > 0;
    const dateFrom = fromKey ? new Date(`${fromKey}T00:00:00.000Z`) : null;
    const dateTo = toKey ? new Date(`${toKey}T23:59:59.999Z`) : null;

    const locationBits = [city, commune, neighborhood, street].filter(Boolean);

    const priceFilter: { gt?: number; gte?: number; lte?: number } = {};
    if (entry === 'paid') priceFilter.gt = 0;
    if (Number.isFinite(minPrice) && minPrice >= 0) priceFilter.gte = minPrice;
    if (Number.isFinite(maxPrice) && maxPrice >= 0) priceFilter.lte = maxPrice;

    const events = await prisma.event.findMany({
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        date: true,
        location: true,
        city: true,
        commune: true,
        neighborhood: true,
        latitude: true,
        longitude: true,
        isPublic: true,
        ticketingEnabled: true,
        ticketPriceFc: true,
        ticketsTotal: true,
        ticketsSold: true,
        ticketsPerBuyerLimit: true,
        seatSelectionEnabled: true,
        ticketPricingMode: true,
        currency: true,
        currencyRateCdf: true,
        tablePlan: true,
        eventPrep: true,
        photos: true,
        tenantId: true,
        tenant: { select: { name: true } },
      },
      where: {
        isPublic: true,
        isBlockedByAdmin: false,
        slug: { not: null },
        // Les séances de cinéma ont leur propre page (films à l'affiche).
        filmId: null,
        date: {
          gte: dateFrom || new Date(Date.now() - 12 * 60 * 60 * 1000),
          ...(dateTo ? { lte: dateTo } : {}),
        },
        ...(entry === 'free' ? { OR: [{ ticketingEnabled: false }, { ticketPriceFc: { lte: 0 } }] } : {}),
        ...(entry === 'paid' ? { ticketingEnabled: true } : {}),
        ...(Object.keys(priceFilter).length ? { ticketPriceFc: priceFilter } : {}),
        ...((q || locationBits.length)
          ? {
              AND: [
                ...(q
                  ? [{
                      OR: [
                        { title: { contains: q, mode: 'insensitive' as const } },
                        { location: { contains: q, mode: 'insensitive' as const } },
                        { description: { contains: q, mode: 'insensitive' as const } },
                        { tenant: { name: { contains: q, mode: 'insensitive' as const } } },
                      ],
                    }]
                  : []),
                ...locationBits.map((bit) => ({
                  OR: [
                    { location: { contains: bit, mode: 'insensitive' as const } },
                    { city: { contains: bit, mode: 'insensitive' as const } },
                    { commune: { contains: bit, mode: 'insensitive' as const } },
                    { neighborhood: { contains: bit, mode: 'insensitive' as const } },
                  ],
                })),
              ],
            }
          : {}),
      },
      orderBy: { date: 'asc' },
      take: hasGeo || locationBits.length ? 200 : 80,
    });

    const filtered = events.filter((event) => {
      if (city && event.latitude != null && event.longitude != null && !pointInCityBounds(event.latitude, event.longitude, city)) {
        return false;
      }
      if (!city && enabledCities.length) {
        const loc = String(event.location || '').toLowerCase();
        const inEnabled = enabledCities.some((name) => {
          if (event.latitude != null && event.longitude != null) {
            return pointInCityBounds(event.latitude, event.longitude, name);
          }
          return loc.includes(name.toLowerCase());
        });
        if (!inEnabled && (event.latitude != null || loc)) return false;
      }
      if (hasGeo) {
        if (event.latitude == null || event.longitude == null) return false;
        if (haversineKm(lat, lng, event.latitude, event.longitude) > Math.min(80, radiusKm)) return false;
      }
      return true;
    });

    return res.json({ events: filtered.map((e) => serializePublicEvent(e)) });
  } catch (error) {
    console.error('[Public events] list', error);
    return res.status(500).json({ error: 'Impossible de charger les événements publics.' });
  }
}

/** Plafond d'une zone tarifaire (fosse, VIP…) quand l'acheteur ne choisit pas sa place. */
function zoneCapFor(tablePlan: unknown, zoneId: string | null) {
  if (!zoneId) return null;
  const zone = pricingZonesFromPlan(tablePlan).find((z) => z.id === zoneId);
  if (!zone || zone.maxSeats == null || zone.maxSeats <= 0) return null;
  return { zoneId: zone.id, zoneName: zone.name, maxSeats: zone.maxSeats };
}

/** Places restantes par zone à capacité limitée (billets payés + paiements en cours). */
async function zoneRemainingById(event: { id: string; tablePlan: unknown; seatSelectionEnabled?: boolean | null }) {
  const out: Record<string, number> = {};
  if (event.seatSelectionEnabled) return out;
  const capped = pricingZonesFromPlan(event.tablePlan).filter((z) => z.maxSeats != null && z.maxSeats > 0);
  if (capped.length === 0) return out;
  const rows = await prisma.ticketOrder.groupBy({
    by: ['pricingZoneId'],
    _sum: { quantity: true },
    where: {
      eventId: event.id,
      pricingZoneId: { in: capped.map((z) => z.id) },
      OR: [{ status: 'PAID' }, { status: 'PENDING', createdAt: { gte: pendingHoldCutoff() } }],
    },
  });
  for (const z of capped) {
    const taken = rows.find((r) => r.pricingZoneId === z.id)?._sum.quantity ?? 0;
    out[z.id] = zoneRemaining(z.maxSeats, taken) ?? 0;
  }
  return out;
}

export async function getPublicEvent(req: Request, res: Response) {
  try {
    const slug = String(req.params.slug || '');
    const event = await prisma.event.findFirst({
      where: { slug, isPublic: true, isBlockedByAdmin: false },
      include: {
        tenant: { select: { name: true } },
        film: { select: { slug: true, title: true, durationMin: true, ageRating: true, trailerUrl: true, posterUrl: true, isPublished: true } },
        posts: {
          where: { publishedOnListing: true },
          orderBy: { createdAt: 'desc' },
          take: 12,
          select: { id: true, content: true, mediaUrl: true, mediaUrls: true, mediaType: true, createdAt: true },
        },
      },
    });
    if (!event) return res.status(404).json({ error: 'Événement introuvable ou privé.' });

    let donationStats:
      | { collectedAmountFc: number; donorsCount: number; collectedByCurrency: DonationCurrencyTotals }
      | undefined;
    const donationsConfig = extractEventDonationsConfig(event.eventPrep);
    if (donationsConfig?.enabled) {
      const paid = await prisma.ticketOrder.findMany({
        where: {
          eventId: event.id,
          status: 'PAID',
          pricingZoneId: 'donation',
        },
        select: { amountFc: true, selectedSeats: true },
      });
      const collectedByCurrency = summarizeDonationCurrencies(paid);
      donationStats = {
        collectedAmountFc: collectedByCurrency.CDF.amountFc + collectedByCurrency.USD.amountFc,
        donorsCount: paid.length,
        collectedByCurrency,
      };
    }

    const remainingByZone =
      normalizeTicketPricingMode(event.ticketPricingMode) === 'by_zone' ? await zoneRemainingById(event) : undefined;

    const film = event.film?.isPublished
      ? {
          slug: event.film.slug,
          title: event.film.title,
          durationMin: event.film.durationMin,
          ageRating: event.film.ageRating,
          // Lue sur l'écran de la salle pendant le choix des places.
          trailerUrl: event.film.trailerUrl,
          posterUrl: event.film.posterUrl,
        }
      : null;
    return res.json({ event: { ...serializePublicEvent(event, donationStats, remainingByZone), film } });
  } catch (error) {
    console.error('[Public events] get', error);
    return res.status(500).json({ error: 'Impossible de charger l’événement.' });
  }
}

export async function listPublicEventSeats(req: Request, res: Response) {
  try {
    const slug = String(req.params.slug || '');
    const event = await prisma.event.findFirst({
      where: { slug, isPublic: true, isBlockedByAdmin: false },
      select: { id: true, seatSelectionEnabled: true, tablePlan: true },
    });
    if (!event) return res.status(404).json({ error: 'Événement introuvable ou privé.' });
    if (!event.seatSelectionEnabled) {
      return res.status(400).json({ error: 'Sélection de siège non activée.' });
    }
    const inventory = await listSeatInventory(event.id);
    return res.json(inventory);
  } catch (error) {
    console.error('[Public events] seats', error);
    return res.status(500).json({ error: 'Impossible de charger les places.' });
  }
}

export async function checkEventSeatsAvailability(req: Request, res: Response) {
  try {
    const slug = String(req.params.slug || '').trim();
    const event = await prisma.event.findFirst({
      where: { slug },
      select: { id: true, seatSelectionEnabled: true, tablePlan: true },
    });
    if (!event) return res.status(404).json({ error: 'Événement introuvable ou privé.' });
    if (!event.seatSelectionEnabled) {
      return res.json({ allAvailable: true, unavailable: [] });
    }
    const rawSeats = Array.isArray(req.body?.seats) ? req.body.seats : [];
    const seats = rawSeats
      .map((s: any) => ({
        tableId: String(s.tableId || ''),
        seatIndex: Number(s.seatIndex),
      }))
      .filter((s: any) => s.tableId && Number.isFinite(s.seatIndex) && s.seatIndex >= 0);

    const result = await checkSeatsAvailability(event.id, seats);
    return res.json(result);
  } catch (error) {
    console.error('[Public events] check seats', error);
    return res.status(500).json({ error: 'Impossible de vérifier la disponibilité des places.' });
  }
}

export async function checkoutPublicEvent(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Connectez-vous pour réserver ou vous inscrire.' });
    }

    const slug = String(req.params.slug || '');
    const account = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, name: true, phone: true },
    });
    if (!account) {
      return res.status(401).json({ error: 'Connectez-vous pour réserver ou vous inscrire.' });
    }

    const buyerEmail = account.email.trim().toLowerCase();
    const buyerName = String(req.body?.buyerName || account.name || '').trim();
    const buyerPhone = String(req.body?.buyerPhone || account.phone || '').trim() || null;
    let quantity = 1;
    const tableId = req.body?.tableId ? String(req.body.tableId) : null;
    const seatIndexRaw = req.body?.seatIndex;
    const seatIndex =
      seatIndexRaw === 0 || seatIndexRaw === '0'
        ? 0
        : seatIndexRaw != null && seatIndexRaw !== ''
          ? Number(seatIndexRaw)
          : null;
    const userId = account.id;

    if (!buyerName || !buyerEmail || !buyerEmail.includes('@')) {
      return res.status(400).json({ error: 'Nom et e-mail valides requis.' });
    }

    const event = await prisma.event.findFirst({
      where: { slug, isPublic: true, isBlockedByAdmin: false },
      include: { tenant: { select: { plan: true, accountKind: true } } },
    });
    if (event && event.bigEventCapacity != null && !req.body?.isDonation && salesQueueIsBusy(event.id)) {
      const now = Date.now();
      const ticket = verifyQueueTicket(getJwtSecret(), req.body?.queueTicket, event.id, now, salesQueueConfig());
      if (!ticket || !salesQueueStatus(event.id, ticket.seq, now).admitted) {
        return res.status(429).json({
          error: 'Beaucoup de monde en ce moment : patientez dans la file, votre tour arrive.',
          code: 'SALES_QUEUE',
        });
      }
    }
    if (!event) return res.status(404).json({ error: 'Événement introuvable ou privé.' });
    if (new Date(event.date).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Cet événement est déjà passé.' });
    }

    const isDonation = req.body?.isDonation === true || req.body?.orderKind === 'DONATION';
    if (isDonation) {
      const donationsAccess = getDonationsAccess();
      const platformCheck = resolveDonationsAccess(event.tenantId, donationsAccess);
      if (!platformCheck.allowed) {
        return res.status(403).json({ error: platformCheck.reason || 'Les donations sont désactivées pour cet événement.' });
      }

      const donationsConfig = extractEventDonationsConfig(event.eventPrep);
      if (!donationsConfig || !donationsConfig.enabled) {
        return res.status(400).json({ error: 'Les donations ne sont pas activées sur cet événement.' });
      }

      const donation = resolveDonationAmount({
        body: withEventDonationCurrency(req.body, event),
        minAmountFc: donationsConfig.minAmountFc || donationsAccess.minAmountFc || 1000,
        minAmountUsd: donationsConfig.minAmountUsd,
        usdExchangeRateCdf: eventUsdRate(event, loadPlatformSettings().usdExchangeRateCdf),
      });
      if (!donation.ok) {
        return res.status(400).json({ error: donation.error });
      }
      const amountFc = donation.amountFc;
      const isAnonymous = Boolean(req.body?.isAnonymous);
      const donationNote = typeof req.body?.donationNote === 'string' ? req.body.donationNote.trim().slice(0, 500) : null;

      const rawMethod = String(req.body?.paymentMethod || 'card').toLowerCase();
      const paymentMethod = rawMethod === 'mobile' ? 'mobile' : 'card';
      const paymentProvider = paymentMethod === 'mobile' ? 'flexpay_mobile' : 'flexpay_card';

      if (!isOnlinePaymentsEnabled()) {
        return res.status(403).json({ error: 'Les paiements en ligne sont actuellement désactivés.' });
      }

      const order = await prisma.ticketOrder.create({
        data: {
          eventId: event.id,
          buyerName: isAnonymous ? 'Donateur Anonyme' : buyerName,
          buyerEmail,
          buyerPhone,
          quantity: 1,
          amountFc,
          unitPriceFc: amountFc,
          pricingZoneId: 'donation',
          commissionRate: await commissionRateForNewOrder(event.id, 'donation'),
          status: 'PENDING',
          paymentProvider,
          userId,
          selectedSeats: toPrismaJson({
            kind: 'DONATION',
            isAnonymous,
            donationNote,
            originalBuyerName: buyerName,
            donorAttendancePass: donationsConfig.donorAttendancePass,
            ...donationCurrencyMeta(donation),
          }),
        },
      });

      if (!isFlexPayCardConfigured()) {
        await prisma.ticketOrder.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
        return res.status(503).json({
          error: 'Le paiement en ligne est momentanément indisponible. Réessayez plus tard ou contactez le support.',
        });
      }

      if (paymentProvider === 'flexpay_mobile') {
        const phone = String(req.body?.phone || buyerPhone || '').trim();
        if (!phone) {
          await prisma.ticketOrder.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
          return res.status(400).json({ error: 'Numéro Mobile Money requis (243…).' });
        }
        const charge = { currency: donation.currency, amount: donation.amount };
        const apiBase = getPublicApiBaseUrl();
        const reference = buildFlexPayReference('dn', order.id);
        try {
          const flex = await createFlexPayMobileCheckout({
            reference,
            amount: charge.amount,
            currency: charge.currency,
            phone,
            callbackUrl: `${apiBase}/api/public/payments/flexpay/callback`,
          });
          await prisma.ticketOrder.update({
            where: { id: order.id },
            data: {
              paymentProvider: 'flexpay_mobile',
              flexPayOrderNumber: flex.orderNumber,
              flexPayReference: reference,
            },
          });
          return res.status(201).json({
            paid: true,
            orderId: order.id,
            method: 'mobile',
            amountCustomer: charge.amount,
            currencyCustomer: charge.currency,
            orderNumber: flex.orderNumber,
            message: 'Approbation Mobile Money envoyée sur votre téléphone.',
          });
        } catch (err: any) {
          await prisma.ticketOrder.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
          return res.status(502).json({ error: err?.message || 'Erreur lors de l’initialisation FlexPay Mobile.' });
        }
      }

      // flexpay_card : débit dans la devise choisie par le donateur (FC ou $).
      const charge = { currency: donation.currency, amount: donation.amount };
      const apiBase = getPublicApiBaseUrl();
      const reference = buildFlexPayReference('dn', order.id);
      try {
        const flex = await createFlexPayCardCheckout({
          reference,
          amount: charge.amount,
          currency: charge.currency,
          description: `Donation: ${event.title}`.slice(0, 100),
          callbackUrl: `${apiBase}/api/public/payments/flexpay/callback`,
          approveUrl: `${FRONTEND_URL}/marketplace/evenements/${event.slug || event.id}?donationSuccess=1&orderId=${order.id}`,
          cancelUrl: `${FRONTEND_URL}/marketplace/evenements/${event.slug || event.id}?donationCancel=1`,
          declineUrl: `${FRONTEND_URL}/marketplace/evenements/${event.slug || event.id}?donationDecline=1`,
        });
        await prisma.ticketOrder.update({
          where: { id: order.id },
          data: {
            paymentProvider: 'flexpay_card',
            flexPayOrderNumber: flex.orderNumber,
            flexPayReference: reference,
          },
        });
        return res.status(201).json({
          paid: true,
          orderId: order.id,
          method: 'card',
          amountCustomer: charge.amount,
          currencyCustomer: charge.currency,
          checkoutUrl: flex.redirectUrl,
          orderNumber: flex.orderNumber,
        });
      } catch (err: any) {
        await prisma.ticketOrder.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
        return res.status(502).json({ error: err?.message || 'Erreur lors de l’initialisation FlexPay Card.' });
      }
    }

    const bodyPricingZoneId = req.body?.pricingZoneId ? String(req.body.pricingZoneId) : null;

    let requestedSeats: Array<{ tableId: string; seatIndex: number }> = [];
    if (Array.isArray(req.body?.seats) && req.body.seats.length > 0) {
      requestedSeats = req.body.seats
        .map((s: any) => ({
          tableId: String(s.tableId || ''),
          seatIndex: Number(s.seatIndex),
        }))
        .filter((s: { tableId: string; seatIndex: number }) => s.tableId && Number.isFinite(s.seatIndex) && s.seatIndex >= 0);
    } else if (tableId && seatIndex != null && Number.isFinite(seatIndex) && seatIndex >= 0) {
      requestedSeats = [{ tableId, seatIndex }];
    }

    const alreadyBought = await countPaidTicketsForBuyer(event.id, buyerEmail);
    const maxThisCheckout = checkoutQuantityCap({
      ticketsPerBuyerLimit: event.ticketsPerBuyerLimit ?? null,
      alreadyBought,
      ticketsRemaining: ticketsRemaining(event),
    });

    if (event.seatSelectionEnabled) {
      if (requestedSeats.length === 0) {
        return res.status(400).json({ error: 'Sélectionnez au moins une place sur le plan.' });
      }
      if (maxThisCheckout < 1) {
        return res.status(400).json({
          error: event.ticketsPerBuyerLimit
            ? buyerTicketsLimitMessage(event.ticketsPerBuyerLimit, alreadyBought)
            : 'Complet.',
        });
      }
      if (requestedSeats.length > maxThisCheckout) {
        return res.status(400).json({
          error: event.ticketsPerBuyerLimit
            ? buyerTicketsLimitMessage(event.ticketsPerBuyerLimit, alreadyBought)
            : `Vous pouvez réserver au maximum ${maxThisCheckout} place${maxThisCheckout > 1 ? 's' : ''} à la fois.`,
        });
      }
      const seen = new Set<string>();
      for (const s of requestedSeats) {
        const key = `${s.tableId}:${s.seatIndex}`;
        if (seen.has(key)) {
          return res.status(400).json({ error: 'Vous avez sélectionné plusieurs fois le même siège.' });
        }
        seen.add(key);
      }
      quantity = requestedSeats.length;
    } else {
      if (maxThisCheckout < 1) {
        return res.status(400).json({
          error: event.ticketsPerBuyerLimit
            ? buyerTicketsLimitMessage(event.ticketsPerBuyerLimit, alreadyBought)
            : 'Complet.',
        });
      }
      quantity = Math.min(maxThisCheckout, Math.max(1, Number(req.body?.quantity) || 1));
    }

    const pricingMode = normalizeTicketPricingMode(event.ticketPricingMode);
    let unitPriceFc = 0;
    let amountFc = 0;
    let pricingZoneId: string | null = null;
    let seatsWithPricing: Array<{
      tableId: string;
      seatIndex: number;
      priceFc: number;
      pricingZoneId: string | null;
      pricingZoneName: string | null;
    }> = [];

    try {
      if (event.seatSelectionEnabled) {
        let sum = 0;
        seatsWithPricing = requestedSeats.map((s) => {
          if (pricingMode === 'by_zone') {
            const resolved = resolveSeatPrice(event, s.tableId, s.seatIndex);
            sum += resolved.priceFc;
            return {
              tableId: s.tableId,
              seatIndex: s.seatIndex,
              priceFc: resolved.priceFc,
              pricingZoneId: resolved.pricingZoneId,
              pricingZoneName: resolved.pricingZoneName,
            };
          } else {
            const price = Math.max(0, event.ticketPriceFc);
            sum += price;
            return {
              tableId: s.tableId,
              seatIndex: s.seatIndex,
              priceFc: price,
              pricingZoneId: null,
              pricingZoneName: null,
            };
          }
        });
        amountFc = sum;
        unitPriceFc = quantity > 0 ? Math.round(sum / quantity) : 0;
        pricingZoneId = seatsWithPricing[0]?.pricingZoneId || null;
      } else if (pricingMode === 'by_zone') {
        if (!bodyPricingZoneId) {
          return res.status(400).json({ error: 'Choisissez une zone tarifaire.' });
        }
        const resolved = resolveZoneTicketPrice(event, bodyPricingZoneId);
        unitPriceFc = resolved.priceFc;
        pricingZoneId = resolved.pricingZoneId;
        amountFc = unitPriceFc * quantity;
      } else {
        unitPriceFc = Math.max(0, event.ticketPriceFc);
        amountFc = unitPriceFc * quantity;
      }
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Tarif invalide.' });
    }

    const remaining = ticketsRemaining(event);
    if (remaining != null && remaining < quantity) {
      return res.status(400).json({
        error: remaining === 0 ? 'Complet.' : `Il ne reste que ${remaining} place${remaining > 1 ? 's' : ''}.`,
      });
    }

    const limits = getPlanLimitsForTenant(event.tenant.plan, event.tenant.accountKind);
    // Pass Grand événement et séances de cinéma : hors quota mensuel d'invités.
    const outOfGuestQuota = event.bigEventCapacity != null || event.filmId != null;
    const { periodGuests } = outOfGuestQuota
      ? { periodGuests: 0 }
      : await countTenantGuestsForQuota(event.tenantId);
    if (!outOfGuestQuota && !isUnlimitedQuota(limits.maxGuests) && periodGuests + quantity > limits.maxGuests) {
      return res.status(403).json({ error: 'Plus de places du côté de l’organisateur (quota d’invités atteint pour la période en cours).' });
    }

    if (
      event.ticketsPerBuyerLimit != null &&
      alreadyBought + quantity > event.ticketsPerBuyerLimit
    ) {
      return res.status(400).json({
        error: buyerTicketsLimitMessage(event.ticketsPerBuyerLimit, alreadyBought),
      });
    }

    const paid = event.ticketingEnabled && amountFc > 0 && isOnlinePaymentsEnabled();
    if (!paid) amountFc = 0;
    const rawMethod = String(req.body?.paymentMethod || 'card').toLowerCase();
    const paymentMethod = rawMethod === 'mobile' ? 'mobile' : 'card';
    const paymentProvider = paid
      ? (paymentMethod === 'mobile' ? 'flexpay_mobile' : 'flexpay_card')
      : null;

    // Règle d'or : Vérifier la disponibilité de la place AVANT d'initier tout paiement
    if (event.seatSelectionEnabled && requestedSeats.length > 0) {
      try {
        await assertSeatsAvailable(event.id, requestedSeats);
      } catch (err: any) {
        return res.status(409).json({
          error: err?.message || 'Un ou plusieurs sièges sélectionnés ne sont plus disponibles. Veuillez choisir une autre place.',
        });
      }
    }

    // Quota et stock re-vérifiés sous verrou en comptant les commandes en cours de paiement.
    const orderCommissionRate = await commissionRateForNewOrder(event.id, 'ticket');
    let order;
    try {
      order = await withSalesSlot(event, () => createTicketOrderWithHold({
        tenantId: event.tenantId,
        event,
        quantity,
        maxGuests: limits.maxGuests,
        zoneCap: !event.seatSelectionEnabled ? zoneCapFor(event.tablePlan, pricingZoneId) : null,
        seats: event.seatSelectionEnabled ? requestedSeats : [],
        data: {
        eventId: event.id,
        buyerName,
        buyerEmail,
        buyerPhone,
        quantity,
        amountFc,
        unitPriceFc: paid ? unitPriceFc : null,
        pricingZoneId,
        commissionRate: orderCommissionRate,
        status: paid ? 'PENDING' : 'PAID',
        paidAt: paid ? null : new Date(),
        paymentProvider,
        userId,
        tableId: requestedSeats[0]?.tableId || null,
        seatIndex: requestedSeats[0]?.seatIndex ?? null,
        selectedSeats: seatsWithPricing.length > 0 ? toPrismaJson(seatsWithPricing) : undefined,
        },
      }));
    } catch (err) {
      if (err instanceof TicketHoldError) return res.status(err.status).json({ error: err.message });
      if (err instanceof ConcurrencyLimitError) {
        return res.status(503).json({ error: 'Beaucoup de demandes en ce moment : réessayez dans quelques secondes.', code: 'SALES_BUSY' });
      }
      throw err;
    }

    if (!paid) {
      // Billet gratuit : la commande est déjà comptée. Si l'émission des billets échoue,
      // on réessaie une fois, puis on annule pour rendre les places au lieu de les perdre.
      const placed = order;
      let fulfilled: Awaited<ReturnType<typeof fulfillTicketOrder>> | null = null;
      for (let attempt = 0; attempt < 2 && !fulfilled; attempt++) {
        try {
          fulfilled = await withSalesSlot(event, () => fulfillTicketOrder(placed.id));
        } catch (err) {
          console.error('[Public events] émission des billets', placed.id, err);
        }
      }
      if (!fulfilled) {
        const issued = await prisma.guest.count({ where: { ticketOrderId: placed.id } });
        if (issued === 0) {
          await cancelTicketOrder(placed.id);
        }
        return res.status(503).json({
          error: 'Beaucoup de demandes en ce moment : votre inscription n’a pas abouti, réessayez dans quelques secondes.',
          code: 'SALES_BUSY',
        });
      }
      const primary = fulfilled?.guests?.find((g) => g.email.toLowerCase() === buyerEmail) || fulfilled?.guests?.[0];
      return res.status(201).json({
        paid: false,
        orderId: order.id,
        guestId: primary?.id,
        rsvpUrl: primary ? buildGuestRsvpUrl(FRONTEND_URL, primary.id) : null,
        message: 'Inscription confirmée. Conservez le lien de votre badge QR.',
      });
    }

    if (paymentProvider === 'flexpay_card' || paymentProvider === 'flexpay_mobile') {
      if (!isFlexPayCardConfigured()) {
        await cancelTicketOrder(order.id);
        return res.status(503).json({
          error: 'Le paiement en ligne est momentanément indisponible. Réessayez plus tard ou contactez le support.',
        });
      }

      if (paymentProvider === 'flexpay_mobile') {
        const phone = String(req.body?.phone || buyerPhone || '').trim();
        if (!phone) {
          await cancelTicketOrder(order.id);
          return res.status(400).json({ error: 'Numéro Mobile Money requis (243…).' });
        }
        const operator = String(req.body?.operator || '').trim().toLowerCase() || null;
        const charge = resolveFlexPayCharge(
          amountFc,
          resolveEventChargeCurrency(event, req.body?.currency, 'mobile'),
          eventUsdRate(event, loadPlatformSettings().usdExchangeRateCdf),
        );
        const apiBase = getPublicApiBaseUrl();
        const reference = buildFlexPayReference('tk', order.id);
        try {
          const flex = await createFlexPayMobileCheckout({
            reference,
            amount: charge.amount,
            currency: charge.currency,
            phone,
            callbackUrl: `${apiBase}/api/public/payments/flexpay/callback`,
          });
          await prisma.ticketOrder.update({
            where: { id: order.id },
            data: {
              paymentProvider: 'flexpay_mobile',
              flexPayOrderNumber: flex.orderNumber,
              flexPayReference: reference,
              flexPayChannel: operator,
            },
          });
          return res.json({
            paid: false,
            mock: false,
            provider: 'flexpay_mobile',
            orderId: order.id,
            orderNumber: flex.orderNumber,
            currency: charge.currency,
            message:
              'Demande envoyée sur votre téléphone. Confirmez le paiement Mobile Money, puis ouvrez la page de succès.',
          });
        } catch (err: any) {
          await cancelTicketOrder(order.id);
          return res.status(502).json({
            error: err?.message || 'Impossible d’ouvrir le paiement Mobile Money FlexPay.',
          });
        }
      }

      const apiBase = getPublicApiBaseUrl();
      const reference = buildFlexPayReference('tk', order.id);
      // Carte : FC, sauf si l'événement impose le dollar.
      const cardCharge = resolveFlexPayCharge(
        amountFc,
        resolveEventChargeCurrency(event, null, 'card'),
        eventUsdRate(event, loadPlatformSettings().usdExchangeRateCdf),
      );
      try {
        const flex = await createFlexPayCardCheckout({
          reference,
          amount: cardCharge.amount,
          currency: cardCharge.currency,
          description: `${event.title} — ${quantity} billet${quantity > 1 ? 's' : ''}`.slice(0, 200),
          callbackUrl: `${apiBase}/api/public/payments/flexpay/callback`,
          approveUrl: `${apiBase}/api/public/payments/flexpay/return?orderId=${order.id}&result=approve`,
          cancelUrl: `${apiBase}/api/public/payments/flexpay/return?orderId=${order.id}&result=cancel`,
          declineUrl: `${apiBase}/api/public/payments/flexpay/return?orderId=${order.id}&result=decline`,
          language: 'fr',
        });

        await prisma.ticketOrder.update({
          where: { id: order.id },
          data: {
            paymentProvider: 'flexpay_card',
            flexPayOrderNumber: flex.orderNumber,
            flexPayReference: reference,
          },
        });

        return res.json({
          paid: true,
          mock: false,
          provider: 'flexpay_card',
          orderId: order.id,
          checkoutUrl: flex.redirectUrl,
        });
      } catch (err: any) {
        await cancelTicketOrder(order.id);
        return res.status(502).json({
          error: err?.message || 'Impossible d’ouvrir le paiement FlexPay.',
        });
      }
    }

    return res.status(400).json({ error: 'Mode de paiement non supporté. Utilisez Visa ou Mobile Money.' });
  } catch (error: any) {
    console.error('[Public events] checkout', error);
    return res.status(500).json({ error: error?.message || 'Inscription impossible.' });
  }
}

export async function getTicketOrderBySession(req: Request, res: Response) {
  try {
    const sessionId = String(req.params.sessionId || '');
    if (!sessionId) return res.status(400).json({ error: 'Session manquante.' });

    const order = await prisma.ticketOrder.findFirst({
      where: {
        OR: [{ stripeCheckoutSessionId: sessionId }, { id: sessionId }],
      },
      include: {
        event: { select: { title: true, slug: true, date: true, location: true } },
        guests: { select: { id: true, email: true, firstName: true } },
      },
    });

    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });
    const primary = order.guests[0];
    return res.json({
      status: order.status,
      paid: order.status === 'PAID',
      quantity: order.quantity,
      amountFc: order.amountFc,
      event: order.event,
      guestId: primary?.id,
      rsvpUrl: primary ? buildGuestRsvpUrl(FRONTEND_URL, primary.id) : null,
      guests: order.guests.map((g) => ({
        id: g.id,
        firstName: g.firstName,
        email: g.email,
        rsvpUrl: buildGuestRsvpUrl(FRONTEND_URL, g.id),
      })),
    });
  } catch (error) {
    console.error('[Public events] session', error);
    return res.status(500).json({ error: 'Impossible de vérifier le paiement.' });
  }
}

// ── File d'attente virtuelle ────────────────────────────────────────────────

const queueEventCache = new Map<string, { value: { id: string; bigEventCapacity: number | null } | null; expiresAt: number }>();

/** Les acheteurs en file interrogent leur position toutes les 5 s : l'événement est gardé 15 s en mémoire. */
async function queueEvent(slug: string) {
  const now = Date.now();
  const hit = queueEventCache.get(slug);
  if (hit && hit.expiresAt > now) return hit.value;
  const value = await prisma.event.findFirst({
    where: { slug, isPublic: true, isBlockedByAdmin: false },
    select: { id: true, bigEventCapacity: true },
  });
  if (queueEventCache.size > 1000) queueEventCache.clear();
  queueEventCache.set(slug, { value, expiresAt: now + 15_000 });
  return value;
}

/** Prend un numéro dans la file d'un grand événement (sans file : passage direct). */
export async function joinPublicEventQueue(req: Request, res: Response) {
  try {
    const event = await queueEvent(String(req.params.slug || ''));
    if (!event) return res.status(404).json({ error: 'Événement introuvable ou privé.' });
    if (event.bigEventCapacity == null) {
      return res.json({ active: false, admitted: true, ticket: null, position: 0, etaSeconds: 0 });
    }
    const now = Date.now();
    const { seq, admitted, position, etaSeconds } = joinSalesQueue(event.id, now);
    return res.json({
      active: true,
      ticket: signQueueTicket(getJwtSecret(), event.id, seq, now),
      admitted,
      position,
      etaSeconds,
    });
  } catch (error) {
    console.error('[Public events] queue join', error);
    return res.status(500).json({ error: 'File d’attente indisponible.' });
  }
}

export async function getPublicEventQueueStatus(req: Request, res: Response) {
  try {
    const event = await queueEvent(String(req.params.slug || ''));
    if (!event) return res.status(404).json({ error: 'Événement introuvable ou privé.' });
    if (event.bigEventCapacity == null) return res.json({ active: false, admitted: true, position: 0, etaSeconds: 0 });
    const now = Date.now();
    const ticket = verifyQueueTicket(getJwtSecret(), req.query.ticket, event.id, now, salesQueueConfig());
    if (!ticket) return res.status(400).json({ error: 'Numéro de file invalide ou expiré.', code: 'SALES_QUEUE_TICKET' });
    return res.json({ active: true, ...salesQueueStatus(event.id, ticket.seq, now) });
  } catch (error) {
    console.error('[Public events] queue status', error);
    return res.status(500).json({ error: 'File d’attente indisponible.' });
  }
}

/** Annule une commande de billets et rend tout de suite ses sièges réservés. */
async function cancelTicketOrder(orderId: string) {
  await prisma.ticketOrder.update({ where: { id: orderId }, data: { status: 'CANCELLED' } }).catch(() => undefined);
  await prisma.seatHold.deleteMany({ where: { orderId } }).catch(() => undefined);
}
