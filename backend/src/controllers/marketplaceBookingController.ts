import { Response } from 'express';
import { MarketplaceBookingStatus } from '@prisma/client';
import { prisma } from '../db';
import { countTenantEventsForQuota } from '../services/tenantPeriodService';
import { AuthenticatedRequest } from '../middleware/auth';
import { canManageEvent, resolveOrgAccess } from '../services/permissionsService';
import { eventShareError, summarizeGuestsForVendor } from '../services/bookingEventSharePolicy';
import { cancellationTerms, disputeError } from '../services/bookingCancellationPolicy';
import { protocolShareError } from '../services/sharedEventProtocolPolicy';
import { notifyPlatformStaff, notifyTenantOperators, notifyUsers } from '../services/platformNotificationService';
import { PLATFORM_NOTIFICATION_TYPE } from '../config/platformNotificationTypes';
import {
  CONVERSATION_KIND,
  bookingChatClosedReason,
  bookingEventMessage,
  messagePreview,
  readMessageBody,
  resolveAuthorSide,
} from '../services/marketplaceConversationPolicy';
import {
  addBookingEventMessage,
  bookingConversationSummaries,
  bookingThreadWhere,
  conversationMessageSelect,
  listThreadMessages,
  markThreadRead,
} from '../services/marketplaceConversationService';
import { getPlanLimitsForTenant } from '../config/plansConfig';
import { computeMarketplaceAmounts, billedMarketplaceAmount, getMarketplaceBillingRates, getVendorBillingRates } from '../config/marketplaceBilling';
import { completePastMarketplaceBookings } from '../services/marketplaceBookingCompletion';
import { isOnlineDepositAvailable, serializeDepositPayment } from '../services/marketplaceDepositService';
import { rentalDeliverySurcharge } from '../services/eventBudgetCost';
import { isServiceRentalCategory } from '../utils/publicVenue';
import { parseListingDetails } from '../utils/listingDetails';
import { normalizeAllowedCity, normalizeAllowedCommune } from '../utils/rdcCities';
import { activePromoPrice } from '../services/offerPromotion';
import {
  beverageInquiryTitle,
  beverageLineRecords,
  beverageOrderMessage,
  resolveVendorDrinkLines,
  storedBeverageLineCreates,
} from '../services/beverageOrderService';
import {
  eachDateKey,
  effectiveBlockedDates,
  isRangeAvailable,
  mergeBlockedDates,
  parseBlockedDates,
  parseDateKey,
  toDateKey,
} from '../utils/marketplaceDates';
import {
  bookingBaseAmount,
  durationLabel,
  isPastDateKey,
  preConfirmationCancelError,
} from '../services/marketplaceRequestPolicy';

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const VENDOR_DAY_OFF_ERROR = 'Le professionnel n’est pas disponible à cette date. Choisissez un autre jour.';

const HOLD_STATUSES: MarketplaceBookingStatus[] = ['REQUESTED', 'ACCEPTED', 'CONFIRMED'];

const bookingInclude = {
  listing: { select: { slug: true, headline: true, roomId: true, address: true, latitude: true, longitude: true, blockedDates: true, room: { select: { name: true, location: true } } } },
  offering: { select: { slug: true, title: true, category: true, blockedDates: true } },
  beveragePrice: { select: { unitLabel: true, brand: { select: { name: true } } } },
  beverageLines: { select: { packCount: true, brandName: true, unitLabel: true } },
  event: { select: { id: true, title: true, date: true } },
  vendorTenant: { select: { id: true, name: true, managerId: true, marketplaceOnlineDeposit: true, marketplacePayoutPhone: true, manager: { select: { phone: true, phoneCountryCode: true } }, vendorProfile: { select: { slug: true, displayName: true } } } },
  organizerTenant: { select: { id: true, name: true } },
  depositPayments: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: { id: true, status: true, paymentMethod: true, amountFc: true, commissionFc: true, payoutAmountFc: true, paidAt: true, payoutStatus: true, payoutAt: true, createdAt: true },
  },
  review: { select: { id: true, rating: true, comment: true, vendorReply: true, createdAt: true } },
};

async function collectVendorBlockedDates(tenantId: string): Promise<string[]> {
  const [listings, offerings, vendorDays] = await Promise.all([
    prisma.venueListing.findMany({ where: { tenantId }, select: { blockedDates: true } }),
    prisma.serviceOffering.findMany({ where: { tenantId }, select: { blockedDates: true } }),
    vendorUnavailableDates(tenantId),
  ]);
  return parseBlockedDates([
    ...listings.flatMap((row) => parseBlockedDates(row.blockedDates)),
    ...offerings.flatMap((row) => parseBlockedDates(row.blockedDates)),
    ...vendorDays,
  ]);
}

/** Jours d’indisponibilité déclarés par le prestataire (toutes ses fiches). */
async function vendorUnavailableDates(tenantId: string): Promise<string[]> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { marketplaceUnavailableDates: true },
  });
  return parseBlockedDates(tenant?.marketplaceUnavailableDates);
}

function serializeBooking(row: {
  id: string;
  listingId: string | null;
  offeringId: string | null;
  vendorTenantId: string;
  organizerTenantId: string | null;
  eventId: string | null;
  eventDate: Date;
  eventEndDate: Date | null;
  guestCount: number | null;
  amountFc: number;
  depositFc: number;
  commissionRate: number;
  commissionFc: number;
  commissionSettledAt?: Date | null;
  status: MarketplaceBookingStatus;
  depositMarkedAt: Date | null;
  declineReason?: string | null;
  declinedAt?: Date | null;
  notes: string | null;
  beveragePriceId?: string | null;
  beveragePackCount?: number | null;
  eventShareEnabled?: boolean;
  eventProtocolShareEnabled?: boolean;
  cancelledBy?: string | null;
  refundDueFc?: number | null;
  refundedAt?: Date | null;
  disputeStatus?: string | null;
  disputeReason?: string | null;
  disputeOpenedAt?: Date | null;
  disputeOpenedBy?: string | null;
  disputeResolvedAt?: Date | null;
  disputeResolution?: string | null;
  beveragePrice?: { unitLabel: string; brand: { name: string } } | null;
  beverageLines?: { packCount: number; brandName: string; unitLabel: string }[];
  createdAt: Date;
  listing?: { slug: string; headline: string | null; blockedDates?: unknown; room?: { name: string } | null } | null;
  offering?: { slug: string; title: string; category: string; blockedDates?: unknown } | null;
  event?: { id: string; title: string; date: Date } | null;
  vendorTenant?: { name: string; marketplaceOnlineDeposit?: boolean; marketplacePayoutPhone?: string | null; manager?: { phone?: string | null; phoneCountryCode?: string | null } | null; vendorProfile?: { slug: string; displayName: string } | null } | null;
  organizerTenant?: { name: string } | null;
  review?: { id: string; rating: number; comment: string | null; vendorReply: string | null; createdAt: Date } | null;
  depositPayments?: Parameters<typeof serializeDepositPayment>[0][];
}) {
  const kind = row.beveragePriceId ? 'beverage' : row.offeringId ? 'service' : 'venue';
  const drinkTitle = beverageInquiryTitle({
    beveragePackCount: row.beveragePackCount,
    beveragePrice: row.beveragePrice,
    beverageLines: row.beverageLines,
  });
  const title = drinkTitle || row.offering?.title || row.listing?.headline || row.listing?.room?.name || 'Réservation';
  return {
    id: row.id,
    kind,
    title,
    listingSlug: row.listing?.slug || null,
    offeringSlug: row.offering?.slug || null,
    offeringCategory: row.offering?.category || null,
    vendorTenantId: row.vendorTenantId,
    organizerTenantId: row.organizerTenantId,
    vendorName: row.vendorTenant?.vendorProfile?.displayName || row.vendorTenant?.name || 'Prestataire',
    vendorSlug: row.vendorTenant?.vendorProfile?.slug || null,
    vendorPhone: row.vendorTenant?.manager?.phone || null,
    organizerName: row.organizerTenant?.name || null,
    eventDate: row.eventDate,
    eventEndDate: row.eventEndDate,
    guestCount: row.guestCount,
    amountFc: row.amountFc,
    depositFc: row.depositFc,
    commissionRate: row.commissionRate,
    commissionFc: row.commissionFc,
    commissionSettledAt: row.commissionSettledAt ?? null,
    status: row.status,
    depositMarkedAt: row.depositMarkedAt,
    declineReason: row.declineReason ?? null,
    declinedAt: row.declinedAt ?? null,
    notes: row.notes,
    createdAt: row.createdAt,
    event: row.event,
    blockedDates: parseBlockedDates(row.listing?.blockedDates ?? row.offering?.blockedDates),
    review: row.review ?? null,
    onlineDepositAvailable: Boolean(
      row.vendorTenant?.marketplaceOnlineDeposit && row.vendorTenant?.marketplacePayoutPhone && isOnlineDepositAvailable(),
    ),
    depositPayment: serializeDepositPayment(row.depositPayments?.[0]),
    eventShareEnabled: Boolean(row.eventShareEnabled),
    eventProtocolShareEnabled: Boolean(row.eventProtocolShareEnabled),
    cancelledBy: row.cancelledBy ?? null,
    refundDueFc: row.refundDueFc ?? null,
    refundedAt: row.refundedAt ?? null,
    dispute: row.disputeStatus
      ? {
          status: row.disputeStatus,
          reason: row.disputeReason ?? null,
          openedAt: row.disputeOpenedAt ?? null,
          openedBy: row.disputeOpenedBy ?? null,
          resolvedAt: row.disputeResolvedAt ?? null,
          resolution: row.disputeResolution ?? null,
        }
      : null,
  };
}

async function notifyBookingStatus(
  booking: {
    id: string;
    vendorTenantId: string;
    organizerTenantId?: string | null;
    organizerUserId: string | null;
    listing: { headline: string | null; room: { name: string } } | null;
    offering: { title: string } | null;
  },
  payload:
    | string
    | {
        title?: string;
        vendorMessage?: string;
        organizerMessage?: string;
        vendorWhatsApp?: string;
        organizerWhatsApp?: string;
      },
) {
  const isString = typeof payload === 'string';
  const defaultTitle = booking.offering?.title || booking.listing?.headline || booking.listing?.room.name || 'Réservation';
  const title = (!isString && payload.title) || defaultTitle;
  const vendorMessage = isString ? payload : (payload.vendorMessage || payload.organizerMessage || '');
  const organizerMessage = isString ? payload : (payload.organizerMessage || payload.vendorMessage || '');
  const vendorWhatsApp = !isString ? payload.vendorWhatsApp : undefined;
  const organizerWhatsApp = !isString ? payload.organizerWhatsApp : undefined;

  const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
  const organizerHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;

  void notifyTenantOperators(booking.vendorTenantId, {
    type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
    title,
    message: vendorMessage,
    metadata: { bookingId: booking.id, href: vendorHref },
    whatsapp: vendorWhatsApp,
  });

  if (booking.organizerTenantId && booking.organizerTenantId !== booking.vendorTenantId) {
    void notifyTenantOperators(booking.organizerTenantId, {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
      title,
      message: organizerMessage,
      metadata: { bookingId: booking.id, href: organizerHref },
      whatsapp: organizerWhatsApp,
    });
    return;
  }

  if (booking.organizerUserId) {
    void notifyUsers([booking.organizerUserId], {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
      title,
      message: organizerMessage,
      metadata: { bookingId: booking.id, href: organizerHref },
      whatsapp: organizerWhatsApp,
    });
  }
}

async function isRangeTaken(params: {
  listingId?: string | null;
  offeringId?: string | null;
  from: string;
  to: string;
  excludeId?: string;
  /** Statuts qui occupent la date (par défaut : demandes en cours et confirmées). */
  statuses?: MarketplaceBookingStatus[];
}) {
  const start = parseDateKey(params.from);
  const end = parseDateKey(params.to);
  if (!start || !end) return true;
  const rangeStart = new Date(`${params.from <= params.to ? params.from : params.to}T00:00:00.000Z`);
  const rangeEnd = new Date(`${params.from <= params.to ? params.to : params.from}T23:59:59.999Z`);
  const clash = await prisma.marketplaceBooking.findFirst({
    where: {
      status: { in: params.statuses ?? HOLD_STATUSES },
      ...(params.listingId ? { listingId: params.listingId } : {}),
      ...(params.offeringId ? { offeringId: params.offeringId } : {}),
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
      OR: [
        {
          eventEndDate: null,
          eventDate: { gte: rangeStart, lte: rangeEnd },
        },
        {
          eventEndDate: { not: null },
          AND: [
            { eventDate: { lte: rangeEnd } },
            { eventEndDate: { gte: rangeStart } },
          ],
        },
      ],
    },
    select: { id: true },
  });
  return Boolean(clash);
}

function parseBookingRange(eventDate: unknown, eventEndDate: unknown) {
  const from = toDateKey(String(eventDate || ''));
  const to = toDateKey(String(eventEndDate || eventDate || '')) || from;
  if (!from || !to) return null;
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const keys = eachDateKey(start, end);
  if (!keys.length || keys.length > 31) return null;
  const parsedStart = parseDateKey(start);
  const parsedEnd = parseDateKey(end);
  if (!parsedStart || !parsedEnd) return null;
  return {
    from: start,
    to: end,
    keys,
    parsedStart,
    parsedEnd: start === end ? null : parsedEnd,
    dayCount: keys.length,
  };
}

function formatRangeLabel(from: string, to: string) {
  return from === to ? from : `du ${from} au ${to}`;
}

/** Vrai si une autre réservation déjà confirmée occupe une date de cette réservation (salle ou prestation). */
async function clashesWithConfirmed(booking: {
  id: string;
  listingId: string | null;
  offeringId: string | null;
  eventDate: Date;
  eventEndDate: Date | null;
}) {
  if (!booking.listingId && !booking.offeringId) return false;
  const from = toDateKey(booking.eventDate);
  const to = toDateKey(booking.eventEndDate || booking.eventDate) || from;
  if (!from || !to) return false;
  return isRangeTaken({
    listingId: booking.listingId,
    offeringId: booking.offeringId,
    from,
    to,
    excludeId: booking.id,
    statuses: ['CONFIRMED'],
  });
}

/**
 * Une demande dont la réservation a été annulée peut être réservée à nouveau :
 * l’ancienne réservation (annulée) garde son historique mais libère le lien unique.
 * Renvoie une erreur si une réservation active existe déjà.
 */
async function releaseCancelledInquiryBooking(inquiryId: string): Promise<string | null> {
  const existing = await prisma.marketplaceBooking.findUnique({ where: { inquiryId }, select: { id: true, status: true } });
  if (!existing) return null;
  if (existing.status !== 'CANCELLED') return 'Une réservation existe déjà pour cette demande.';
  await prisma.marketplaceBooking.updateMany({ where: { id: existing.id, status: 'CANCELLED' }, data: { inquiryId: null } });
  return null;
}

const STALE_BOOKING_ERROR = 'La réservation a changé entre-temps. Rechargez la page.';

export async function createBooking(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) {
      return res.status(401).json({ error: 'Connectez-vous pour réserver.' });
    }

    const { listingSlug, offeringSlug, eventDate, eventEndDate, guestCount, durationCount, eventId, notes, destinationCommune: rawDestinationCommune } = req.body || {};
    const range = parseBookingRange(eventDate, eventEndDate);
    if (!range) {
      return res.status(400).json({ error: 'Indiquez une date, ou une plage de 31 jours maximum.' });
    }
    if (isPastDateKey(range.from)) {
      return res.status(400).json({ error: 'Cette date est passée. Choisissez un jour à partir d’aujourd’hui.' });
    }

    const listing = listingSlug
      ? await prisma.venueListing.findFirst({
          where: { slug: String(listingSlug), isPublic: true },
          include: { room: { select: { name: true, location: true } }, tenant: { select: { id: true, name: true, managerId: true, marketplaceUnavailableDates: true } } },
        })
      : null;
    const offering = offeringSlug
      ? await prisma.serviceOffering.findFirst({
          where: { slug: String(offeringSlug), isPublic: true },
          include: { tenant: { select: { id: true, name: true, managerId: true, marketplaceUnavailableDates: true } } },
        })
      : null;

    if (!listing && !offering) {
      return res.status(404).json({ error: 'Offre introuvable ou non publiée.' });
    }

    const vendorTenantId = listing?.tenantId || offering!.tenantId;
    if (vendorTenantId === tenantId) {
      return res.status(400).json({ error: 'Vous ne pouvez pas réserver votre propre offre.' });
    }

    const catalogPrice = listing?.priceFromFc ?? offering?.priceFromFc ?? null;
    const price = listing
      ? catalogPrice
      : (activePromoPrice({
          priceFc: offering?.priceFromFc,
          promoPriceFc: offering?.promoPriceFc,
          promoEndsAt: offering?.promoEndsAt,
        }) ?? catalogPrice);
    if (price == null || price < 0) {
      return res.status(400).json({ error: 'Cette offre n’a pas de tarif. Envoyez d’abord un devis.' });
    }

    const blocked = effectiveBlockedDates((listing ?? offering)!);
    const taken = await isRangeTaken({
      listingId: listing?.id,
      offeringId: offering?.id,
      from: range.from,
      to: range.to,
    });
    if (!isRangeAvailable(blocked, range.from, range.to) || taken) {
      // Le client a peut-être déjà envoyé cette demande (double clic, onglet resté ouvert).
      const ownPending = taken
        ? await prisma.marketplaceBooking.findFirst({
            where: {
              organizerTenantId: tenantId,
              status: { in: HOLD_STATUSES },
              ...(listing ? { listingId: listing.id } : { offeringId: offering!.id }),
              eventDate: { lte: new Date(`${range.to}T23:59:59.999Z`) },
              OR: [
                { eventEndDate: null, eventDate: { gte: new Date(`${range.from}T00:00:00.000Z`) } },
                { eventEndDate: { gte: new Date(`${range.from}T00:00:00.000Z`) } },
              ],
            },
            select: { id: true },
          })
        : null;
      if (ownPending) {
        return res.status(409).json({
          error: 'Vous avez déjà une demande en cours pour ces dates. Suivez-la dans Devis & réservations.',
          bookingId: ownPending.id,
        });
      }
      return res.status(409).json({ error: 'Une ou plusieurs dates de cette plage ne sont plus disponibles.' });
    }

    let linkedEventId: string | null = null;
    if (eventId) {
      const organizer = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { accountKind: true },
      });
      if (organizer?.accountKind !== 'CLIENT') {
        const event = await prisma.event.findFirst({
          where: { id: String(eventId), tenantId },
          select: { id: true },
        });
        linkedEventId = event?.id || null;
      }
    }

    const destinationCommune = normalizeAllowedCommune('Kinshasa', rawDestinationCommune);
    if (rawDestinationCommune && destinationCommune == null) {
      return res.status(400).json({ error: 'Choisissez une commune de Kinshasa.' });
    }
    const offeringDetails = offering ? parseListingDetails(offering.details) : null;
    const deliveryMode = String(offering?.deliveryMode || offeringDetails?.deliveryMode || '');
    const kinshasaDelivery = Boolean(
      offering
      && isServiceRentalCategory(offering.category)
      && deliveryMode === 'extra_fee'
      && normalizeAllowedCity(offering.city) === 'Kinshasa',
    );
    if (kinshasaDelivery && !destinationCommune) {
      return res.status(400).json({ error: 'Indiquez la commune de livraison à Kinshasa.' });
    }

    const parsedGuests = Number.parseInt(String(guestCount || ''), 10);
    const guests = Number.isFinite(parsedGuests) && parsedGuests > 0 ? parsedGuests : null;
    const priceUnit = listing?.priceUnit ?? offering?.priceUnit;
    const duration = Number(durationCount);
    const base = bookingBaseAmount({
      priceFc: price,
      priceUnit,
      dayCount: range.dayCount,
      guestCount: guests,
      durationCount: Number.isFinite(duration) ? duration : null,
    });
    if ('error' in base) return res.status(400).json({ error: base.error });
    const durationNote = durationLabel(priceUnit, duration);

    const vendorRates = await getVendorBillingRates(vendorTenantId);
    const rentalBase = priceUnit === 'PERSON' || durationNote
      ? computeMarketplaceAmounts(base.amountFc, vendorRates)
      : billedMarketplaceAmount(price, priceUnit, range.dayCount, vendorRates);
    const deliveryFee = offering
      ? rentalDeliverySurcharge({
          deliveryMode: offering.deliveryMode,
          deliveryPriceFc: offering.deliveryPriceFc,
          details: offering.details,
          destinationCommune,
        })
      : 0;
    const amounts = deliveryFee
      ? computeMarketplaceAmounts(rentalBase.amountFc + deliveryFee, vendorRates)
      : rentalBase;

    const inquiryCandidates = await prisma.marketplaceInquiry.findMany({
      where: {
        fromTenantId: tenantId,
        ...(listing ? { listingId: listing.id } : { offeringId: offering!.id }),
      },
      orderBy: { createdAt: 'desc' },
      take: 15,
      select: { id: true, eventId: true },
    });
    const takenInquiries = inquiryCandidates.length
      ? await prisma.marketplaceBooking.findMany({
          where: { inquiryId: { in: inquiryCandidates.map((row) => row.id) } },
          select: { inquiryId: true },
        })
      : [];
    const takenInquiryIds = new Set(takenInquiries.map((row) => row.inquiryId).filter(Boolean));
    const openInquiries = inquiryCandidates.filter((row) => !takenInquiryIds.has(row.id));
    const linkedInquiryId =
      (linkedEventId ? openInquiries.find((row) => row.eventId === linkedEventId)?.id : null)
      || openInquiries.find((row) => !row.eventId)?.id
      || (!linkedEventId ? openInquiries[0]?.id : null)
      || null;

    const booking = await prisma.marketplaceBooking.create({
      data: {
        listingId: listing?.id || null,
        offeringId: offering?.id || null,
        inquiryId: linkedInquiryId,
        vendorTenantId,
        organizerTenantId: tenantId,
        organizerUserId: userId,
        eventId: linkedEventId,
        eventDate: range.parsedStart,
        eventEndDate: range.parsedEnd,
        guestCount: guests,
        ...amounts,
        notes: [durationNote ? `Durée demandée : ${durationNote}.` : '', destinationCommune ? `Livraison vers ${destinationCommune} (Kinshasa).` : '', notes ? String(notes).trim() : '']
          .filter(Boolean)
          .join('\n')
          .slice(0, 2000) || null,
      },
      include: bookingInclude,
    });

    const title = offering?.title || listing?.headline || listing?.room.name || 'Offre';
    const period = formatRangeLabel(range.from, range.to);
    const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
    const organizerHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;
    const amountFormatted = `${amounts.amountFc.toLocaleString('fr-FR')} FC`;
    const depositFormatted = `${amounts.depositFc.toLocaleString('fr-FR')} FC`;
    const deliveryPlace = destinationCommune ? ` vers ${destinationCommune}` : '';
    const deliveryNote = deliveryFee
      ? ` Dont livraison${deliveryPlace} ${deliveryFee.toLocaleString('fr-FR')} FC (tarif publié, discutable par devis).`
      : offering?.deliveryMode === 'included' && offering.deliveryPriceFc
        ? ` Livraison incluse (${offering.deliveryPriceFc.toLocaleString('fr-FR')} FC).`
        : '';
    const vendorMessage = `Demande ${period}${durationNote ? ` (${durationNote})` : ''}. Montant ${amountFormatted}, acompte ${depositFormatted}.${deliveryNote}`;

    void notifyTenantOperators(vendorTenantId, {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Réservation — ${title}`,
      message: vendorMessage,
      metadata: {
        bookingId: booking.id,
        href: vendorHref,
      },
      whatsapp: `Nouvelle réservation ${period} pour « ${title} ». Montant ${amountFormatted}, acompte ${depositFormatted}.\nConsultez : ${vendorHref}`,
    });
    void notifyUsers([userId], {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Demande envoyée — ${title}`,
      message: `Votre demande de réservation (${period}) a été transmise. En attente de validation du professionnel.`,
      metadata: {
        bookingId: booking.id,
        href: organizerHref,
      },
      whatsapp: `Votre réservation pour « ${title} » (${period}) a bien été transmise au prestataire.\nSuivez l'avancement : ${organizerHref}`,
    });

    await addBookingEventMessage(booking, bookingEventMessage({ type: 'requested', amountFc: booking.amountFc, depositFc: booking.depositFc, period: period }), userId);
    return res.status(201).json({
      booking: serializeBooking(booking),
      message: 'Demande de réservation envoyée. Le professionnel doit l’accepter, puis vous versez l’acompte (en ligne ou directement, selon ses options).',
    });
  } catch (error) {
    console.error('createBooking:', error);
    return res.status(500).json({ error: 'Impossible de créer la réservation.' });
  }
}

export async function listBookings(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });

    const role = req.query.role === 'organizer' ? 'organizer' : req.query.role === 'vendor' ? 'vendor' : 'all';
    const where =
      role === 'vendor'
        ? { vendorTenantId: tenantId }
        : role === 'organizer'
          ? { organizerTenantId: tenantId }
          : { OR: [{ vendorTenantId: tenantId }, { organizerTenantId: tenantId }] };

    // Les réservations confirmées dont la date est passée deviennent « Terminées ».
    await completePastMarketplaceBookings({ tenantId }).catch((error) => {
      console.error('listBookings/complete:', error);
    });

    const rows = await prisma.marketplaceBooking.findMany({
      where,
      include: bookingInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Totaux calculés en base (pas seulement sur les 100 dernières lignes affichées).
    const billable = { vendorTenantId: tenantId, status: { in: ['CONFIRMED', 'COMPLETED'] as MarketplaceBookingStatus[] } };
    const [dueAgg, paidAgg, revenueAgg] = role === 'organizer'
      ? [null, null, null]
      : await Promise.all([
        prisma.marketplaceBooking.aggregate({ where: { ...billable, commissionSettledAt: null }, _sum: { commissionFc: true } }),
        prisma.marketplaceBooking.aggregate({ where: { ...billable, commissionSettledAt: { not: null } }, _sum: { commissionFc: true } }),
        prisma.marketplaceBooking.aggregate({ where: billable, _sum: { amountFc: true }, _count: { _all: true } }),
      ]);

    const vendorBlockedDates = role === 'organizer' ? [] : await collectVendorBlockedDates(tenantId);

    const linkedInquiries = await prisma.marketplaceInquiry.findMany({
      where: { id: { in: rows.map((row) => row.inquiryId).filter((value): value is string => Boolean(value)) } },
      select: { id: true, clientReadAt: true, vendorReadAt: true },
    });
    const inquiryReads = new Map(linkedInquiries.map((row) => [row.id, row]));
    const conversations = await bookingConversationSummaries(rows.map((row) => {
      const inquiry = row.inquiryId ? inquiryReads.get(row.inquiryId) : undefined;
      return {
        id: row.id,
        inquiryId: row.inquiryId,
        viewerSide: row.vendorTenantId === tenantId ? 'VENDOR' as const : 'CLIENT' as const,
        organizerReadAt: row.organizerReadAt,
        vendorReadAt: row.vendorReadAt,
        inquiryClientReadAt: inquiry?.clientReadAt ?? null,
        inquiryVendorReadAt: inquiry?.vendorReadAt ?? null,
      };
    })).catch((error) => {
      console.error('listBookings/conversations:', error);
      return new Map();
    });

    return res.json({
      bookings: rows.map((row) => {
        const conversation = conversations.get(row.id);
        return {
          ...serializeBooking(row),
          viewerRole: row.vendorTenantId === tenantId ? 'vendor' : 'organizer',
          inquiryId: row.inquiryId,
          unreadCount: conversation?.unread ?? 0,
          messageCount: conversation?.messageCount ?? 0,
          lastMessage: conversation?.lastMessage ?? null,
        };
      }),
      blockedDates: vendorBlockedDates,
      /** Commission encore à régler (hors commissions déjà marquées payées). */
      commissionDueFc: dueAgg?._sum.commissionFc ?? 0,
      onlinePaymentAvailable: isOnlineDepositAvailable(),
      commissionPaidFc: paidAgg?._sum.commissionFc ?? 0,
      confirmedRevenueFc: revenueAgg?._sum.amountFc ?? 0,
      confirmedCount: revenueAgg?._count._all ?? 0,
      commissionRate: getMarketplaceBillingRates().commissionRate,
    });
  } catch (error) {
    console.error('listBookings:', error);
    return res.status(500).json({ error: 'Impossible de charger les réservations.' });
  }
}

export async function updateBooking(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });

    const booking = await prisma.marketplaceBooking.findFirst({
      where: { id, OR: [{ vendorTenantId: tenantId }, { organizerTenantId: tenantId }] },
      include: {
        listing: { include: { room: true } },
        offering: true,
        vendorTenant: { select: { id: true, name: true, managerId: true } },
        organizerTenant: { select: { id: true, name: true } },
      },
    });
    if (!booking) return res.status(404).json({ error: 'Réservation introuvable.' });

    const isVendor = booking.vendorTenantId === tenantId;
    const isOrganizer = booking.organizerTenantId === tenantId || (Boolean(booking.organizerUserId) && booking.organizerUserId === userId);
    const action = String(req.body?.action || '');

    // Côté prestataire, seuls le propriétaire et les managers engagent l'organisation
    // (montant, acompte, confirmation), comme pour le chiffrage des devis.
    if (isVendor && !isOrganizer) {
      const access = await resolveOrgAccess(userId, tenantId);
      if (!access.canManageRooms) {
        return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent traiter les réservations.' });
      }
    }

    if (action === 'accept') {
      if (!isVendor) return res.status(403).json({ error: 'Seul le professionnel peut accepter.' });
      if (booking.status !== 'REQUESTED') return res.status(400).json({ error: 'Cette demande n’est plus en attente.' });
      const rawAmount = req.body?.amountFc;
      const amountFc = rawAmount != null && rawAmount !== '' ? Number.parseInt(String(rawAmount), 10) : booking.amountFc;
      if (!Number.isFinite(amountFc) || amountFc < 0) return res.status(400).json({ error: 'Montant invalide.' });
      if (amountFc === 0 && booking.amountFc > 0) {
        return res.status(400).json({ error: 'Indiquez le montant à confirmer (0 FC n’est pas accepté).' });
      }
      const acceptFrom = toDateKey(booking.eventDate);
      const acceptTo = toDateKey(booking.eventEndDate || booking.eventDate) || acceptFrom;
      if (acceptFrom && acceptTo && !isRangeAvailable(await vendorUnavailableDates(booking.vendorTenantId), acceptFrom, acceptTo)) {
        return res.status(409).json({
          error: 'Vous avez marqué un jour de cette demande comme indisponible. Retirez-le de vos indisponibilités ou proposez une autre date.',
        });
      }
      if (await clashesWithConfirmed(booking)) {
        return res.status(409).json({ error: 'Une autre réservation est déjà confirmée sur ces dates. Refusez cette demande ou proposez une autre date.' });
      }
      const amounts = computeMarketplaceAmounts(amountFc, await getVendorBillingRates(booking.vendorTenantId));
      const accepted = await prisma.marketplaceBooking.updateMany({
        where: { id, status: 'REQUESTED' },
        data: { status: 'ACCEPTED', ...amounts },
      });
      if (accepted.count === 0) return res.status(409).json({ error: STALE_BOOKING_ERROR });
      const updated = await prisma.marketplaceBooking.findUniqueOrThrow({ where: { id }, include: bookingInclude });
      const title = booking.offering?.title || booking.listing?.headline || booking.listing?.room.name || 'Réservation';
      const depositFormatted = `${amounts.depositFc.toLocaleString('fr-FR')} FC`;
      const organizerHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;
      const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;

      void notifyBookingStatus(
        { ...booking, organizerUserId: booking.organizerUserId },
        {
          title: `Réservation acceptée — ${title}`,
          vendorMessage: `Vous avez accepté la réservation pour « ${title} ». En attente de l'acompte (${depositFormatted}).`,
          organizerMessage: `Votre réservation pour « ${title} » a été acceptée ! Veuillez verser l'acompte de ${depositFormatted} pour bloquer la date.`,
          organizerWhatsApp: `Bonne nouvelle ! Votre réservation pour « ${title} » a été acceptée par le professionnel.\nAcompte requis : ${depositFormatted}.\nConsultez et finalisez : ${organizerHref}`,
          vendorWhatsApp: `Vous avez accepté la réservation pour « ${title} ». Acompte attendu : ${depositFormatted} : ${vendorHref}`,
        },
      );
      await addBookingEventMessage(booking, bookingEventMessage({ type: 'accepted', amountFc: amounts.amountFc, depositFc: amounts.depositFc }), userId);
      return res.json({ booking: serializeBooking(updated), message: 'Réservation acceptée. En attente de l’acompte.' });
    }

    // Annulation d'une réservation confirmée : barème sur l'acompte payé en ligne.
    if (action === 'cancel' && booking.status === 'CONFIRMED') {
      if (!isVendor && !isOrganizer) return res.status(403).json({ error: 'Accès refusé.' });
      if (isOrganizer && !isVendor && booking.organizerTenantId === tenantId) {
        const access = await resolveOrgAccess(userId, tenantId);
        if (!access.canCreateEvents) {
          return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent annuler une réservation confirmée.' });
        }
      }
      if (booking.disputeStatus === 'OPEN') {
        return res.status(400).json({ error: 'Un litige est ouvert : l’équipe EventMaster doit d’abord trancher.' });
      }
      const party = isVendor ? 'VENDOR' : 'ORGANIZER';
      const paid = await prisma.marketplaceDepositPayment.findFirst({
        where: { bookingId: booking.id, status: 'PAID' },
        orderBy: { paidAt: 'desc' },
        select: { amountFc: true },
      });
      const terms = cancellationTerms({ party, eventDate: booking.eventDate, now: new Date(), paidDepositFc: paid?.amountFc ?? 0 });
      if ('error' in terms) return res.status(400).json({ error: terms.error });
      const reason = req.body?.reason ? String(req.body.reason).trim().slice(0, 500) : null;
      if (party === 'VENDOR' && !reason) {
        return res.status(400).json({ error: 'Indiquez le motif de l’annulation à l’organisateur.' });
      }
      const changed = await prisma.marketplaceBooking.updateMany({
        where: { id, status: 'CONFIRMED' },
        data: {
          status: 'CANCELLED',
          cancelledBy: party,
          declineReason: reason,
          declinedAt: new Date(),
          refundDueFc: paid ? terms.refundFc : null,
          eventShareEnabled: false,
          eventProtocolShareEnabled: false,
        },
      });
      if (changed.count === 0) return res.status(409).json({ error: 'La réservation a changé entre-temps. Rechargez la page.' });
      const updated = await prisma.marketplaceBooking.findUniqueOrThrow({ where: { id }, include: bookingInclude });
      const title = booking.offering?.title || booking.listing?.headline || booking.listing?.room.name || 'Réservation';
      const who = party === 'VENDOR' ? 'le prestataire' : 'l’organisateur';
      const refundLine = paid
        ? terms.refundFc > 0
          ? ` Acompte à rembourser par EventMaster : ${terms.refundFc.toLocaleString('fr-FR')} FC (${Math.round(terms.refundRate * 100)} %).`
          : ' Selon le barème, l’acompte n’est pas remboursé.'
        : '';
      const reasonSuffix = reason ? ` Motif : ${reason}` : '';
      void notifyBookingStatus(booking, {
        title: `Réservation confirmée annulée — ${title}`,
        vendorMessage: `La réservation du ${booking.eventDate.toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' })} pour « ${title} » a été annulée par ${who}.${refundLine}${reasonSuffix}`,
        organizerMessage: `La réservation du ${booking.eventDate.toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' })} pour « ${title} » a été annulée par ${who}.${refundLine}${reasonSuffix}`,
        organizerWhatsApp: `Votre réservation pour « ${title} » a été annulée par ${who}.${refundLine}`,
      });
      if (paid && terms.refundFc > 0) {
        void notifyPlatformStaff({
          type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
          title: `Remboursement d’acompte à faire — ${title}`,
          message: `${terms.refundFc.toLocaleString('fr-FR')} FC à rendre à l’organisateur (annulation par ${who}).`,
          metadata: { bookingId: booking.id, href: `${FRONTEND_URL}/dashboard/admin/catalogue?tab=disputes` },
        });
      }
      await addBookingEventMessage(
        booking,
        bookingEventMessage({ type: 'cancelled', by: isVendor ? 'VENDOR' : 'CLIENT', reason, refundDueFc: paid ? terms.refundFc : null }),
        userId,
      );
      return res.json({ booking: serializeBooking(updated), message: `Réservation annulée.${refundLine}` });
    }

    if (action === 'dispute') {
      if (!isVendor && !isOrganizer) return res.status(403).json({ error: 'Accès refusé.' });
      const reason = String(req.body?.reason || '').trim().slice(0, 1000);
      if (reason.length < 10) return res.status(400).json({ error: 'Décrivez le problème en quelques mots (10 caractères minimum).' });
      const hasPaid = await prisma.marketplaceDepositPayment.count({ where: { bookingId: booking.id, status: 'PAID' } });
      const refusal = disputeError({
        status: booking.status,
        eventDate: booking.eventDate,
        eventEndDate: booking.eventEndDate,
        disputeStatus: booking.disputeStatus,
        hasPaidDeposit: hasPaid > 0,
      }, new Date());
      if (refusal) return res.status(400).json({ error: refusal });
      const party = isVendor ? 'VENDOR' : 'ORGANIZER';
      const changed = await prisma.marketplaceBooking.updateMany({
        where: { id, OR: [{ disputeStatus: null }, { disputeStatus: { not: 'OPEN' } }] },
        data: {
          disputeStatus: 'OPEN',
          disputeReason: reason,
          disputeOpenedAt: new Date(),
          disputeOpenedBy: party,
          disputeResolvedAt: null,
          disputeResolution: null,
        },
      });
      if (changed.count === 0) return res.status(409).json({ error: 'Un litige est déjà ouvert sur cette réservation.' });
      const updated = await prisma.marketplaceBooking.findUniqueOrThrow({ where: { id }, include: bookingInclude });
      const title = booking.offering?.title || booking.listing?.headline || booking.listing?.room.name || 'Réservation';
      const who = party === 'VENDOR' ? 'le prestataire' : 'l’organisateur';
      void notifyBookingStatus(booking, {
        title: `Litige signalé — ${title}`,
        vendorMessage: `Un litige a été signalé par ${who} sur « ${title} ». L’équipe EventMaster va vous contacter ; le reversement de l’acompte est suspendu en attendant.`,
        organizerMessage: `Un litige a été signalé par ${who} sur « ${title} ». L’équipe EventMaster va vous contacter.`,
      });
      void notifyPlatformStaff({
        type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
        title: `Litige marketplace — ${title}`,
        message: `Signalé par ${who} : ${reason.slice(0, 200)}`,
        metadata: { bookingId: booking.id, href: `${FRONTEND_URL}/dashboard/admin/catalogue?tab=disputes` },
      });
      await addBookingEventMessage(booking, bookingEventMessage({ type: 'dispute', by: isVendor ? 'VENDOR' : 'CLIENT' }), userId);
      return res.json({ booking: serializeBooking(updated), message: 'Litige signalé. L’équipe EventMaster revient vers vous.' });
    }

    if (action === 'decline' || action === 'cancel') {
      if (!isVendor && !isOrganizer) return res.status(403).json({ error: 'Accès refusé.' });
      const party = isVendor ? 'VENDOR' : 'ORGANIZER';
      const refusal = preConfirmationCancelError(action, party, booking.status);
      if (refusal) return res.status(400).json({ error: refusal });
      const paidOnline = await prisma.marketplaceDepositPayment.findFirst({
        where: { bookingId: booking.id, status: 'PAID' },
        select: { id: true },
      });
      if (paidOnline) {
        return res.status(400).json({
          error: 'L’acompte a été payé en ligne. Contactez le support EventMaster pour annuler et organiser le remboursement.',
        });
      }
      const declineReason = req.body?.reason ? String(req.body.reason).trim().slice(0, 500) : null;
      const cancelled = await prisma.marketplaceBooking.updateMany({
        where: { id, status: { in: ['REQUESTED', 'ACCEPTED'] } },
        data: {
          status: 'CANCELLED',
          cancelledBy: party,
          declineReason,
          declinedAt: new Date(),
        },
      });
      if (cancelled.count === 0) return res.status(409).json({ error: STALE_BOOKING_ERROR });
      const updated = await prisma.marketplaceBooking.findUniqueOrThrow({ where: { id }, include: bookingInclude });
      const title = booking.offering?.title || booking.listing?.headline || booking.listing?.room.name || 'Réservation';
      const reasonSuffix = declineReason ? ` Motif : ${declineReason}` : '';
      const actionLabel = action === 'decline' ? 'refusée' : 'annulée';

      void notifyBookingStatus(booking, {
        title: `Réservation ${actionLabel} — ${title}`,
        vendorMessage: `Réservation pour « ${title} » ${actionLabel}.${reasonSuffix}`,
        organizerMessage: `Votre réservation pour « ${title} » a été ${actionLabel}.${reasonSuffix}`,
        organizerWhatsApp: `Information : votre réservation pour « ${title} » a été ${actionLabel}.${reasonSuffix}`,
      });
      await addBookingEventMessage(
        booking,
        action === 'decline'
          ? bookingEventMessage({ type: 'declined', reason: declineReason })
          : bookingEventMessage({ type: 'cancelled', by: isVendor ? 'VENDOR' : 'CLIENT', reason: declineReason }),
        userId,
      );
      return res.json({ booking: serializeBooking(updated), message: `Réservation ${action === 'decline' ? 'refusée' : 'annulée'}.` });
    }

    if (action === 'mark-deposit') {
      if (booking.status !== 'ACCEPTED') {
        return res.status(400).json({ error: 'Acceptez d’abord la réservation.' });
      }
      if (!isVendor && !isOrganizer) return res.status(403).json({ error: 'Accès refusé.' });
      if (booking.depositMarkedAt) {
        return res.status(409).json({
          error: isVendor
            ? 'L’acompte est déjà marqué. Confirmez la réservation pour bloquer la date.'
            : 'L’acompte est déjà signalé. Le professionnel doit maintenant confirmer.',
        });
      }
      const depositNote = req.body?.depositNote ? String(req.body.depositNote).trim().slice(0, 300) : null;
      const updatedNotes = depositNote
        ? (booking.notes ? `${booking.notes}\n[Acompte] ${depositNote}` : `[Acompte] ${depositNote}`)
        : booking.notes;
      const marked = await prisma.marketplaceBooking.updateMany({
        where: { id, status: 'ACCEPTED', depositMarkedAt: null },
        data: {
          depositMarkedAt: new Date(),
          notes: updatedNotes,
        },
      });
      if (marked.count === 0) return res.status(409).json({ error: STALE_BOOKING_ERROR });
      const updated = await prisma.marketplaceBooking.findUniqueOrThrow({ where: { id }, include: bookingInclude });

      const title = booking.offering?.title || booking.listing?.headline || booking.listing?.room.name || 'Réservation';
      const depositFormatted = `${booking.depositFc.toLocaleString('fr-FR')} FC`;
      const noteSuffix = depositNote ? ` (Réf : ${depositNote})` : '';
      const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
      const organizerHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;

      if (isOrganizer) {
        // Le client indique avoir versé l'acompte -> Notifier le professionnel pour vérification
        void notifyTenantOperators(booking.vendorTenantId, {
          type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
          title: `Acompte déclaré — ${title}`,
          message: `Le client a déclaré avoir versé l'acompte de ${depositFormatted}${noteSuffix}. Vérifiez votre compte et confirmez la réservation.`,
          metadata: { bookingId: booking.id, href: vendorHref },
          whatsapp: `Acompte déclaré pour « ${title} » : Le client indique avoir versé ${depositFormatted}${noteSuffix}.\nVérifiez votre compte et confirmez la réservation : ${vendorHref}`,
        });
        // Le client voit déjà le résultat à l’écran : pas de second message à soi-même.
      } else {
        // Le professionnel a validé la réception de l'acompte
        void notifyTenantOperators(booking.vendorTenantId, {
          type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
          title: `Acompte validé — ${title}`,
          message: `Vous avez validé la réception de l'acompte (${depositFormatted}). Confirmez pour verrouiller la date.`,
          metadata: { bookingId: booking.id, href: vendorHref },
        });
        const organizerPayload = {
          type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
          title: `Acompte validé — ${title}`,
          message: `Le professionnel a confirmé la réception de votre acompte de ${depositFormatted}. La réservation sera confirmée sous peu.`,
          metadata: { bookingId: booking.id, href: organizerHref },
          whatsapp: `Bonne nouvelle ! Votre acompte de ${depositFormatted} pour « ${title} » a été validé par le professionnel.\nConsultez : ${organizerHref}`,
        };
        if (booking.organizerTenantId && booking.organizerTenantId !== booking.vendorTenantId) {
          void notifyTenantOperators(booking.organizerTenantId, organizerPayload);
        } else if (booking.organizerUserId) {
          void notifyUsers([booking.organizerUserId], organizerPayload);
        }
      }

      await addBookingEventMessage(
        booking,
        bookingEventMessage({ type: 'deposit-marked', by: isVendor ? 'VENDOR' : 'CLIENT', depositFc: booking.depositFc }),
        userId,
      );
      return res.json({
        booking: serializeBooking(updated),
        message: isVendor
          ? 'Acompte marqué comme reçu. Confirmez pour bloquer la date.'
          : 'Versement signalé au professionnel. Il vérifie puis confirme la réservation.',
      });
    }

    if (action === 'confirm') {
      if (!isVendor) return res.status(403).json({ error: 'Seul le professionnel peut confirmer.' });
      if (booking.status !== 'ACCEPTED') return res.status(400).json({ error: 'La réservation doit être acceptée.' });
      if (!booking.depositMarkedAt) {
        return res.status(400).json({ error: 'Marquez d’abord l’acompte comme reçu.' });
      }
      if (await clashesWithConfirmed(booking)) {
        return res.status(409).json({ error: 'Une autre réservation est déjà confirmée sur ces dates. Annulez celle-ci en indiquant le motif au client.' });
      }
      // Verrou : un seul « Confirmer » passe, même en cas de double clic ou de deux managers.
      const locked = await prisma.marketplaceBooking.updateMany({
        where: { id, status: 'ACCEPTED' },
        data: { status: 'CONFIRMED' },
      });
      if (locked.count === 0) return res.status(409).json({ error: STALE_BOOKING_ERROR });

      const dateKeys = eachDateKey(
        toDateKey(booking.eventDate) || '',
        toDateKey(booking.eventEndDate || booking.eventDate) || toDateKey(booking.eventDate) || '',
      );
      let eventId = booking.eventId;
      const attachEvent = req.body?.attachEvent !== false;

      if (booking.listing && booking.organizerTenantId && attachEvent) {
        const organizer = await prisma.tenant.findUnique({
          where: { id: booking.organizerTenantId },
          select: { plan: true, accountKind: true },
        });
        if (organizer?.accountKind !== 'CLIENT') {
          if (eventId) {
            await prisma.event.update({
              where: { id: eventId },
              data: {
                roomId: booking.listing.roomId,
                location: booking.listing.address || booking.listing.room.location || undefined,
                latitude: booking.listing.latitude ?? undefined,
                longitude: booking.listing.longitude ?? undefined,
                date: booking.eventDate,
              },
            });
          } else {
            const limits = organizer ? getPlanLimitsForTenant(organizer.plan, organizer.accountKind) : null;
            const eventsUsed = organizer && limits && limits.maxEvents > 0
              ? await countTenantEventsForQuota(booking.organizerTenantId)
              : 0;
            if (organizer && limits && eventsUsed < limits.maxEvents) {
              const created = await prisma.event.create({
                data: {
                  tenantId: booking.organizerTenantId,
                  title: `Réservation — ${booking.listing.headline || booking.listing.room.name}`,
                  date: booking.eventDate,
                  location: booking.listing.address || booking.listing.room.location || booking.listing.room.name,
                  latitude: booking.listing.latitude,
                  longitude: booking.listing.longitude,
                  roomId: booking.listing.roomId,
                },
              });
              eventId = created.id;
            }
          }
        }
      }

      if (dateKeys.length) {
        if (booking.listingId) {
          const listing = await prisma.venueListing.findUnique({ where: { id: booking.listingId }, select: { blockedDates: true } });
          await prisma.venueListing.update({
            where: { id: booking.listingId },
            data: { blockedDates: mergeBlockedDates(listing?.blockedDates, dateKeys) },
          });
        }
        if (booking.offeringId) {
          const offering = await prisma.serviceOffering.findUnique({ where: { id: booking.offeringId }, select: { blockedDates: true } });
          await prisma.serviceOffering.update({
            where: { id: booking.offeringId },
            data: { blockedDates: mergeBlockedDates(offering?.blockedDates, dateKeys) },
          });
        }
      }

      const updated = await prisma.marketplaceBooking.update({
        where: { id },
        data: { status: 'CONFIRMED', eventId },
        include: bookingInclude,
      });
      const confirmTitle = updated.offering?.title || updated.listing?.headline || updated.listing?.room.name || 'Réservation';
      const confirmPeriod = formatRangeLabel(toDateKey(booking.eventDate) || '', toDateKey(booking.eventEndDate || booking.eventDate) || '');
      const vendorConfirmHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
      const organizerConfirmHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;

      notifyBookingStatus(updated, {
        title: `Réservation confirmée — ${confirmTitle}`,
        vendorMessage: `Réservation confirmée pour « ${confirmTitle} » (${confirmPeriod}). Date bloquée au calendrier.`,
        organizerMessage: `Votre réservation pour « ${confirmTitle} » (${confirmPeriod}) est officiellement confirmée ! La date est verrouillée.`,
        organizerWhatsApp: `Félicitations ! Votre réservation pour « ${confirmTitle} » (${confirmPeriod}) est officiellement confirmée sur EventMaster !\nConsultez votre reçu et récapitulatif : ${organizerConfirmHref}`,
        vendorWhatsApp: `Réservation confirmée pour « ${confirmTitle} » (${confirmPeriod}). Le calendrier a été mis à jour automatiquement : ${vendorConfirmHref}`,
      });

      await addBookingEventMessage(booking, bookingEventMessage({ type: 'confirmed' }), userId);
      return res.json({
        booking: serializeBooking(updated),
        message: eventId
          ? 'Réservation confirmée. La salle a été rattachée à l’événement.'
          : 'Réservation confirmée. Date bloquée au calendrier.',
      });
    }

    return res.status(400).json({ error: 'Action inconnue.' });
  } catch (error) {
    console.error('updateBooking:', error);
    return res.status(500).json({ error: 'Impossible de mettre à jour la réservation.' });
  }
}

/** Réservation accessible pour la discussion : côté professionnel ou côté organisateur. */
async function resolveBookingConversation(bookingId: string, tenantId: string, userId: string) {
  const booking = await prisma.marketplaceBooking.findFirst({
    where: {
      id: bookingId,
      OR: [{ vendorTenantId: tenantId }, { organizerTenantId: tenantId }, { organizerUserId: userId }],
    },
    select: {
      id: true,
      inquiryId: true,
      status: true,
      vendorTenantId: true,
      organizerTenantId: true,
      organizerUserId: true,
      beveragePackCount: true,
      beveragePrice: { select: { unitLabel: true, brand: { select: { name: true } } } },
      beverageLines: { select: { packCount: true, brandName: true, unitLabel: true } },
      listing: { select: { headline: true, room: { select: { name: true } } } },
      offering: { select: { title: true } },
      vendorTenant: { select: { name: true, vendorProfile: { select: { displayName: true } } } },
      organizerTenant: { select: { name: true } },
    },
  });
  if (!booking) return null;
  const isVendor = booking.vendorTenantId === tenantId;
  const isClient = booking.organizerTenantId === tenantId || booking.organizerUserId === userId;
  const title = beverageInquiryTitle({
    beveragePackCount: booking.beveragePackCount,
    beveragePrice: booking.beveragePrice,
    beverageLines: booking.beverageLines,
  }) || booking.offering?.title || booking.listing?.headline || booking.listing?.room?.name || 'Réservation';
  return { booking, isVendor, isClient, title };
}

export async function listBookingMessages(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });
    const access = await resolveBookingConversation(String(req.params.id), tenantId, userId);
    if (!access) return res.status(404).json({ error: 'Réservation introuvable.' });
    const viewerRole = resolveAuthorSide({ isClient: access.isClient, isVendor: access.isVendor, requested: req.query.as }) ?? 'CLIENT';

    const messages = await listThreadMessages(bookingThreadWhere(access.booking));
    if (req.query.markRead !== '0') {
      await markThreadRead({ side: viewerRole, inquiryId: access.booking.inquiryId, bookingIds: [access.booking.id] });
    }
    const closedReason = bookingChatClosedReason(access.booking.status);
    return res.json({
      messages,
      status: access.booking.status,
      closed: Boolean(closedReason),
      closedReason,
      viewerRole,
    });
  } catch (error) {
    console.error('listBookingMessages:', error);
    return res.status(500).json({ error: 'Impossible de charger la discussion.' });
  }
}

export async function postBookingMessage(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });
    const parsed = readMessageBody(req.body?.body);
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });

    const access = await resolveBookingConversation(String(req.params.id), tenantId, userId);
    if (!access) return res.status(404).json({ error: 'Réservation introuvable.' });
    const authorRole = resolveAuthorSide({ isClient: access.isClient, isVendor: access.isVendor, requested: req.body?.authorRole });
    if (!authorRole) return res.status(403).json({ error: 'Vous ne pouvez pas écrire dans cette discussion.' });
    const closedReason = bookingChatClosedReason(access.booking.status);
    if (closedReason) return res.status(409).json({ error: closedReason });

    const { booking, title } = access;
    const created = await prisma.marketplaceInquiryMessage.create({
      data: {
        bookingId: booking.id,
        // Réservation issue d'un devis : le message continue la conversation du devis.
        inquiryId: booking.inquiryId,
        authorRole,
        authorUserId: userId,
        kind: CONVERSATION_KIND.TEXT,
        body: parsed.body,
      },
      select: conversationMessageSelect,
    });
    await markThreadRead({ side: authorRole, inquiryId: booking.inquiryId, bookingIds: [booking.id] });

    const preview = messagePreview(parsed.body);
    if (authorRole === 'CLIENT') {
      const href = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}&chat=1`;
      const sender = access.booking.organizerTenant?.name || 'Le client';
      void notifyTenantOperators(
        booking.vendorTenantId,
        {
          type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
          title: `Nouveau message — ${title}`,
          message: `${sender} vous a écrit à propos de la réservation « ${title} » : ${preview}`,
          metadata: { bookingId: booking.id, href },
          whatsapp: `${sender} vous a écrit à propos de « ${title} » : ${preview}\nRépondez dans EventMaster : ${href}`,
        },
        { excludeUserIds: [userId] },
      );
    } else {
      const href = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}&chat=1`;
      const sender = access.booking.vendorTenant?.vendorProfile?.displayName || access.booking.vendorTenant?.name || 'Le professionnel';
      const payload = {
        type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
        title: `Nouveau message — ${title}`,
        message: `${sender} vous a écrit à propos de la réservation « ${title} » : ${preview}`,
        metadata: { bookingId: booking.id, href },
        whatsapp: `${sender} vous a écrit à propos de « ${title} » : ${preview}\nRépondez dans EventMaster : ${href}`,
      };
      if (booking.organizerTenantId && booking.organizerTenantId !== booking.vendorTenantId) {
        void notifyTenantOperators(booking.organizerTenantId, payload, { excludeUserIds: [userId] });
      } else if (booking.organizerUserId && booking.organizerUserId !== userId) {
        void notifyUsers([booking.organizerUserId], payload);
      }
    }

    return res.status(201).json({ message: created });
  } catch (error) {
    console.error('postBookingMessage:', error);
    return res.status(500).json({ error: 'Impossible d’envoyer le message.' });
  }
}

export async function acceptInquiryQuote(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const inquiryId = req.params.id as string;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    const email = user?.email?.trim().toLowerCase() || '';

    const inquiry = await prisma.marketplaceInquiry.findFirst({
      where: {
        id: inquiryId,
        OR: [
          { fromTenantId: tenantId },
          ...(email ? [{ fromEmail: { equals: email, mode: 'insensitive' as const } }] : []),
        ],
      },
      include: {
        listing: true,
        offering: true,
        beveragePrice: { select: { tenantId: true, unitLabel: true, brand: { select: { name: true } } } },
        beverageLines: true,
      },
    });
    if (!inquiry) return res.status(404).json({ error: 'Demande introuvable.' });
    if (inquiry.status !== 'QUOTED' || inquiry.quotedAmountFc == null) {
      return res.status(400).json({
        error: 'Attendez le devis chiffré du professionnel avant de demander une réservation.',
      });
    }
    if (!inquiry.eventDate) {
      return res.status(400).json({
        error: 'Une date est nécessaire. Écrivez au professionnel pour la confirmer, puis acceptez le devis.',
      });
    }

    const vendorTenantId = inquiry.listing?.tenantId || inquiry.offering?.tenantId || inquiry.beveragePrice?.tenantId;
    const drinkOrder = Boolean(inquiry.beveragePriceId) && !inquiry.listingId && !inquiry.offeringId;
    if (!vendorTenantId) {
      return res.status(400).json({ error: 'Offre introuvable pour cette demande.' });
    }
    if (vendorTenantId === tenantId) {
      return res.status(400).json({ error: 'Vous ne pouvez pas réserver votre propre offre.' });
    }

    const dateKey = toDateKey(inquiry.eventDate);
    if (isPastDateKey(dateKey)) {
      return res.status(400).json({ error: 'La date de cette demande est passée. Écrivez au professionnel pour convenir d’une nouvelle date.' });
    }
    const alreadyBooked = await releaseCancelledInquiryBooking(inquiryId);
    if (alreadyBooked) return res.status(409).json({ error: alreadyBooked });

    const blocked = parseBlockedDates(inquiry.listing?.blockedDates ?? inquiry.offering?.blockedDates);
    const vendorDays = await vendorUnavailableDates(vendorTenantId);
    if (
      (dateKey && vendorDays.includes(dateKey))
      || (!drinkOrder && (
        !dateKey
        || !isRangeAvailable(blocked, dateKey, dateKey)
        || await isRangeTaken({ listingId: inquiry.listingId, offeringId: inquiry.offeringId, from: dateKey, to: dateKey })
      ))
    ) {
      return res.status(409).json({ error: 'Cette date n’est plus disponible. Écrivez au professionnel pour en convenir une autre.' });
    }

    const amounts = computeMarketplaceAmounts(inquiry.quotedAmountFc, await getVendorBillingRates(vendorTenantId));
    const booking = await prisma.marketplaceBooking.create({
      data: {
        listingId: inquiry.listingId,
        offeringId: inquiry.offeringId,
        beveragePriceId: inquiry.beveragePriceId,
        beveragePackCount: inquiry.beveragePackCount,
        beverageLines: storedBeverageLineCreates(inquiry.beverageLines),
        inquiryId: inquiry.id,
        vendorTenantId,
        organizerTenantId: inquiry.fromTenantId || tenantId,
        organizerUserId: userId,
        eventId: inquiry.eventId,
        eventDate: inquiry.eventDate,
        guestCount: inquiry.guestCount,
        notes: inquiry.message,
        ...amounts,
        status: 'REQUESTED',
      },
      include: bookingInclude,
    });

    const bookingTitle = beverageInquiryTitle(booking)
      || booking.offering?.title
      || booking.listing?.headline
      || booking.listing?.room.name
      || 'Réservation';
    const amountFormatted = `${amounts.amountFc.toLocaleString('fr-FR')} FC`;
    const depositFormatted = `${amounts.depositFc.toLocaleString('fr-FR')} FC`;
    const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
    const clientHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;

    void notifyTenantOperators(vendorTenantId, {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Devis accepté — ${bookingTitle}`,
      message: `${inquiry.fromName} a accepté votre devis (${amountFormatted}). Confirmez la réservation, puis l’acompte de ${depositFormatted}.`,
      metadata: { bookingId: booking.id, href: vendorHref },
      whatsapp: `${inquiry.fromName} a accepté le devis pour « ${bookingTitle} » (${amountFormatted}).\nAcompte : ${depositFormatted}.\nConfirmez : ${vendorHref}`,
    });
    void notifyUsers([userId], {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Réservation demandée — ${bookingTitle}`,
      message: `Votre acceptation du devis (${amountFormatted}) a été transmise. Le professionnel doit confirmer, puis vous versez l’acompte de ${depositFormatted}.`,
      metadata: { bookingId: booking.id, href: clientHref },
      whatsapp: `Devis accepté pour « ${bookingTitle} » (${amountFormatted}).\nProchaine étape : confirmation du professionnel, puis acompte ${depositFormatted}.\nSuivi : ${clientHref}`,
    });

    await addBookingEventMessage(booking, bookingEventMessage({ type: 'requested', amountFc: booking.amountFc, depositFc: booking.depositFc, period: null }), userId);
    return res.status(201).json({
      booking: serializeBooking(booking),
      message: 'Devis accepté. Le professionnel doit confirmer la réservation, puis vous versez l’acompte.',
    });
  } catch (error) {
    console.error('acceptInquiryQuote:', error);
    return res.status(500).json({ error: 'Impossible d’accepter le devis.' });
  }
}

export async function convertInquiryToBooking(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const inquiryId = req.params.id as string;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageRooms) return res.status(403).json({ error: 'Accès refusé.' });

    const inquiry = await prisma.marketplaceInquiry.findFirst({
      where: {
        id: inquiryId,
        OR: [{ listing: { tenantId } }, { offering: { tenantId } }, { beveragePrice: { tenantId } }],
      },
      include: {
        listing: true,
        offering: true,
        beveragePrice: { select: { unitLabel: true, brand: { select: { name: true } } } },
        beverageLines: true,
      },
    });
    if (!inquiry) return res.status(404).json({ error: 'Demande introuvable.' });
    if (!inquiry.eventDate) {
      return res.status(400).json({ error: 'La demande n’a pas de date. Demandez-la au client avant de réserver.' });
    }

    if (isPastDateKey(toDateKey(inquiry.eventDate))) {
      return res.status(400).json({ error: 'La date de cette demande est passée. Convenez d’une nouvelle date avec le client.' });
    }
    if (inquiry.status === 'DECLINED') {
      return res.status(409).json({ error: 'Vous avez décliné cette demande : elle ne peut plus devenir une réservation.' });
    }
    const alreadyBooked = await releaseCancelledInquiryBooking(inquiryId);
    if (alreadyBooked) return res.status(409).json({ error: alreadyBooked });

    const customAmount = req.body?.amountFc != null ? Number.parseInt(String(req.body.amountFc), 10) : null;
    const price = (Number.isFinite(customAmount) && (customAmount ?? 0) >= 0)
      ? customAmount
      : (inquiry.quotedAmountFc ?? inquiry.listing?.priceFromFc ?? inquiry.offering?.priceFromFc);
    if (price == null) return res.status(400).json({ error: 'Ajoutez un tarif sur l’offre ou fournissez un montant pour convertir.' });

    const drinkOrder = Boolean(inquiry.beveragePriceId) && !inquiry.listingId && !inquiry.offeringId;
    const dateKey = toDateKey(inquiry.eventDate);
    if (dateKey && (await vendorUnavailableDates(tenantId)).includes(dateKey)) {
      return res.status(409).json({
        error: 'Vous avez marqué ce jour comme indisponible. Retirez-le de vos indisponibilités pour réserver.',
      });
    }
    const blocked = parseBlockedDates(inquiry.listing?.blockedDates ?? inquiry.offering?.blockedDates);
    if (
      !drinkOrder && (
        !dateKey
        || !isRangeAvailable(blocked, dateKey, dateKey)
        || await isRangeTaken({ listingId: inquiry.listingId, offeringId: inquiry.offeringId, from: dateKey, to: dateKey })
      )
    ) {
      return res.status(409).json({ error: 'Cette date n’est plus disponible.' });
    }

    const inquirerUser = await prisma.user.findFirst({
      where: { email: { equals: inquiry.fromEmail, mode: 'insensitive' } },
      select: { id: true },
    });
    const organizerUserId = inquirerUser?.id || null;

    const amounts = computeMarketplaceAmounts(price, await getVendorBillingRates(tenantId));
    const booking = await prisma.marketplaceBooking.create({
      data: {
        listingId: inquiry.listingId,
        offeringId: inquiry.offeringId,
        beveragePriceId: inquiry.beveragePriceId,
        beveragePackCount: inquiry.beveragePackCount,
        beverageLines: storedBeverageLineCreates(inquiry.beverageLines),
        inquiryId: inquiry.id,
        vendorTenantId: tenantId,
        organizerTenantId: inquiry.fromTenantId,
        organizerUserId,
        eventId: inquiry.eventId,
        eventDate: inquiry.eventDate,
        guestCount: inquiry.guestCount,
        notes: inquiry.message,
        ...amounts,
        status: 'ACCEPTED',
      },
      include: bookingInclude,
    });

    // Le montant retenu devient le devis de référence (au lieu de repasser la demande à « Contacté »).
    await prisma.marketplaceInquiry.update({
      where: { id: inquiry.id },
      data: { status: 'QUOTED', quotedAmountFc: amounts.amountFc, respondedAt: inquiry.respondedAt ?? new Date() },
    });

    const bookingTitle = beverageInquiryTitle(booking)
      || booking.offering?.title
      || booking.listing?.headline
      || booking.listing?.room.name
      || 'Réservation';
    const depositFormatted = `${amounts.depositFc.toLocaleString('fr-FR')} FC`;
    const amountFormatted = `${amounts.amountFc.toLocaleString('fr-FR')} FC`;
    const clientBookingHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${booking.id}`;

    const clientPayload = {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Réservation acceptée — ${bookingTitle}`,
      message: `Votre devis a été converti en réservation acceptée (${amountFormatted}). Veuillez verser l'acompte de ${depositFormatted}.`,
      metadata: { bookingId: booking.id, href: clientBookingHref },
      whatsapp: `Votre devis pour « ${bookingTitle} » a été converti en réservation acceptée au montant de ${amountFormatted}.\nAcompte requis : ${depositFormatted}.\nConsultez les détails : ${clientBookingHref}`,
    };
    if (inquiry.fromTenantId) {
      void notifyTenantOperators(inquiry.fromTenantId, clientPayload);
    } else if (organizerUserId) {
      void notifyUsers([organizerUserId], clientPayload);
    }

    await addBookingEventMessage(booking, bookingEventMessage({ type: 'accepted', amountFc: booking.amountFc, depositFc: booking.depositFc }), userId);
    return res.status(201).json({
      booking: serializeBooking(booking),
      message: 'Demande convertie en réservation acceptée. Marquez l’acompte puis confirmez.',
    });
  } catch (error) {
    console.error('convertInquiryToBooking:', error);
    return res.status(500).json({ error: 'Impossible de convertir la demande.' });
  }
}

export async function createBeverageBooking(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(401).json({ error: 'Connectez-vous pour réserver.' });
    const id = String(req.params.id || '').trim();
    const packs = Math.round(Number(req.body?.packCount));
    if (!Number.isFinite(packs) || packs < 1 || packs > 500) {
      return res.status(400).json({ error: 'Indiquez une quantité entre 1 et 500.' });
    }
    const range = parseBookingRange(req.body?.eventDate, req.body?.eventDate);
    if (!range) return res.status(400).json({ error: 'Indiquez la date de l’événement.' });
    const offer = await prisma.vendorBeveragePrice.findFirst({
      where: { id, isAvailable: true, brand: { isActive: true } },
      include: { brand: { select: { name: true } }, tenant: { select: { id: true, name: true } } },
    });
    if (!offer) return res.status(404).json({ error: 'Cette proposition n’est plus disponible.' });
    if (offer.tenantId === tenantId) {
      return res.status(400).json({ error: 'Vous ne pouvez pas réserver votre propre tarif.' });
    }
    if ((await vendorUnavailableDates(offer.tenantId)).includes(range.from)) {
      return res.status(409).json({ error: VENDOR_DAY_OFF_ERROR });
    }
    const unit = activePromoPrice({
      priceFc: offer.priceFc,
      promoPriceFc: offer.promoPriceFc,
      promoEndsAt: offer.promoEndsAt,
    }) ?? offer.priceFc;
    const amounts = computeMarketplaceAmounts(unit * packs, await getVendorBillingRates(offer.tenantId));
    const note = req.body?.notes ? String(req.body.notes).trim().slice(0, 2000) : '';
    const booking = await prisma.marketplaceBooking.create({
      data: {
        beveragePriceId: offer.id,
        beveragePackCount: packs,
        vendorTenantId: offer.tenantId,
        organizerTenantId: tenantId,
        organizerUserId: userId,
        eventDate: range.parsedStart,
        amountFc: amounts.amountFc,
        depositFc: amounts.depositFc,
        commissionRate: amounts.commissionRate,
        commissionFc: amounts.commissionFc,
        notes: [`${packs} × ${offer.unitLabel} de ${offer.brand.name}.`, note].filter(Boolean).join(' ').slice(0, 2000),
      },
      include: bookingInclude,
    });
    const title = `${packs} × ${offer.unitLabel} · ${offer.brand.name}`;
    const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
    void notifyTenantOperators(offer.tenantId, {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Réservation — ${title}`,
      message: `Demande de ${title}. Montant ${amounts.amountFc.toLocaleString('fr-FR')} FC.`,
      metadata: { bookingId: booking.id, href: vendorHref },
    });
    return res.status(201).json({
      booking: serializeBooking(booking),
      message: 'Demande de réservation envoyée. Le professionnel doit l’accepter.',
    });
  } catch (error) {
    console.error('createBeverageBooking:', error);
    return res.status(500).json({ error: 'Impossible de créer la réservation.' });
  }
}

export async function createVendorBeverageBooking(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(401).json({ error: 'Connectez-vous pour réserver.' });
    const range = parseBookingRange(req.body?.eventDate, req.body?.eventDate);
    if (!range) return res.status(400).json({ error: 'Indiquez la date de l’événement.' });
    const resolved = await resolveVendorDrinkLines(String(req.params.slug || ''), req.body?.lines);
    if (!resolved.ok) return res.status(resolved.status).json({ error: resolved.error });
    if (resolved.profile.tenantId === tenantId) {
      return res.status(400).json({ error: 'Vous ne pouvez pas réserver vos propres tarifs.' });
    }
    if ((await vendorUnavailableDates(resolved.profile.tenantId)).includes(range.from)) {
      return res.status(409).json({ error: VENDOR_DAY_OFF_ERROR });
    }
    const total = resolved.lines.reduce((sum, line) => sum + line.payableFc * line.packCount, 0);
    const amounts = computeMarketplaceAmounts(total, await getVendorBillingRates(resolved.profile.tenantId));
    const note = req.body?.notes ? String(req.body.notes).trim().slice(0, 2000) : '';
    const dateLabel = range.parsedStart.toISOString().slice(0, 10);
    const first = resolved.lines[0];
    const booking = await prisma.marketplaceBooking.create({
      data: {
        beveragePriceId: first.id,
        beveragePackCount: first.packCount,
        beverageLines: { create: beverageLineRecords(resolved.lines) },
        vendorTenantId: resolved.profile.tenantId,
        organizerTenantId: tenantId,
        organizerUserId: userId,
        eventDate: range.parsedStart,
        amountFc: amounts.amountFc,
        depositFc: amounts.depositFc,
        commissionRate: amounts.commissionRate,
        commissionFc: amounts.commissionFc,
        notes: beverageOrderMessage(resolved.lines, note, dateLabel).slice(0, 2000),
      },
      include: bookingInclude,
    });
    const title = beverageInquiryTitle({ beverageLines: resolved.lines }) || 'Boissons';
    const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
    void notifyTenantOperators(resolved.profile.tenantId, {
      type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
      title: `Réservation — ${title}`,
      message: `Demande de ${title}. Montant ${amounts.amountFc.toLocaleString('fr-FR')} FC.`,
      metadata: { bookingId: booking.id, href: vendorHref },
    });
    return res.status(201).json({
      booking: serializeBooking(booking),
      message: 'Demande de réservation envoyée. Le professionnel doit l’accepter.',
    });
  } catch (error) {
    console.error('createVendorBeverageBooking:', error);
    return res.status(500).json({ error: 'Impossible de créer la réservation.' });
  }
}

/**
 * PATCH /marketplace/bookings/:id/event-share — l'organisateur partage (ou non) les effectifs
 * et repas de l'événement lié avec le prestataire. Jamais les noms ni contacts des invités.
 */
export async function setBookingEventShare(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ error: 'Le champ enabled est requis (true ou false).' });
    }
    const enabled = req.body.enabled as boolean;

    const booking = await prisma.marketplaceBooking.findFirst({
      where: { id, organizerTenantId: tenantId },
      include: bookingInclude,
    });
    if (!booking) return res.status(404).json({ error: 'Réservation introuvable.' });

    if (enabled) {
      const shareError = eventShareError(booking);
      if (shareError) return res.status(400).json({ error: shareError });
    }
    if (booking.eventId && !(await canManageEvent(userId, tenantId, booking.eventId))) {
      return res.status(403).json({ error: 'Seuls les gestionnaires de cet événement peuvent le partager.' });
    }

    const updated = await prisma.marketplaceBooking.update({
      where: { id },
      data: { eventShareEnabled: enabled, eventSharedAt: enabled ? new Date() : null },
      include: bookingInclude,
    });

    if (enabled && !booking.eventShareEnabled) {
      const vendorHref = `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}`;
      const organizerName = booking.organizerTenant?.name || 'L’organisateur';
      void notifyTenantOperators(booking.vendorTenantId, {
        type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
        title: 'Effectifs partagés',
        message: `${organizerName} partage avec vous les effectifs et les repas de « ${booking.event?.title || 'son événement'} ».`,
        metadata: { bookingId: booking.id, href: vendorHref },
      });
    }

    return res.json({
      booking: serializeBooking(updated),
      message: enabled
        ? 'Le prestataire voit maintenant les effectifs et les repas (sans les noms ni contacts).'
        : 'Le partage est arrêté.',
    });
  } catch (error) {
    console.error('setBookingEventShare:', error);
    return res.status(500).json({ error: 'Impossible de modifier le partage.' });
  }
}

/**
 * PATCH /marketplace/bookings/:id/protocol-share — l'organisateur autorise (ou non) l'équipe
 * de la salle réservée à scanner ses invités le jour J. Les noms des invités deviennent alors
 * visibles par ce protocole, comme pour ses propres agents.
 */
export async function setBookingProtocolShare(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ error: 'Le champ enabled est requis (true ou false).' });
    }
    const enabled = req.body.enabled as boolean;
    const booking = await prisma.marketplaceBooking.findFirst({
      where: { id, organizerTenantId: tenantId },
      include: bookingInclude,
    });
    if (!booking) return res.status(404).json({ error: 'Réservation introuvable.' });
    if (enabled) {
      const shareError = protocolShareError(booking);
      if (shareError) return res.status(400).json({ error: shareError });
    }
    if (booking.eventId && !(await canManageEvent(userId, tenantId, booking.eventId))) {
      return res.status(403).json({ error: 'Seuls les gestionnaires de cet événement peuvent ouvrir l’accès protocole.' });
    }
    const updated = await prisma.marketplaceBooking.update({
      where: { id },
      data: { eventProtocolShareEnabled: enabled },
      include: bookingInclude,
    });
    if (enabled && !booking.eventProtocolShareEnabled) {
      const organizerName = booking.organizerTenant?.name || 'L’organisateur';
      void notifyTenantOperators(booking.vendorTenantId, {
        type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
        title: 'Accès protocole ouvert',
        message: `${organizerName} autorise votre équipe à scanner les invités de « ${booking.event?.title || 'son événement'} ».`,
        metadata: {
          bookingId: booking.id,
          href: `${FRONTEND_URL}/dashboard/bookings/protocol/${booking.eventId}`,
        },
      });
    }
    return res.json({
      booking: serializeBooking(updated),
      message: enabled
        ? 'L’équipe de la salle peut scanner vos invités le jour J.'
        : 'L’accès protocole de la salle est fermé.',
    });
  } catch (error) {
    console.error('setBookingProtocolShare:', error);
    return res.status(500).json({ error: 'Impossible de modifier l’accès protocole.' });
  }
}

/**
 * GET /marketplace/protocol-events — événements d'autres organisations que l'équipe de la salle
 * peut scanner (accès protocole ouvert par l'organisateur), à venir ou de moins de 2 jours.
 */
export async function listSharedProtocolEvents(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });
    const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const rows = await prisma.marketplaceBooking.findMany({
      where: {
        vendorTenantId: tenantId,
        eventProtocolShareEnabled: true,
        status: { in: ['CONFIRMED', 'COMPLETED'] },
        eventId: { not: null },
        event: { date: { gte: since } },
      },
      orderBy: { eventDate: 'asc' },
      take: 50,
      select: {
        id: true,
        eventId: true,
        organizerTenant: { select: { name: true } },
        listing: { select: { roomId: true, room: { select: { name: true } } } },
        event: { select: { id: true, title: true, date: true } },
      },
    });
    const access = await resolveOrgAccess(userId, tenantId);
    const staffRooms = new Set(
      (await prisma.roomStaff.findMany({ where: { userId }, select: { roomId: true } })).map((r) => r.roomId),
    );
    const items = rows
      .filter((row) => access.canManageRooms || access.canProtocolAllEvents || (row.listing?.roomId && staffRooms.has(row.listing.roomId)))
      .map((row) => ({
        bookingId: row.id,
        event: row.event,
        organizerName: row.organizerTenant?.name || null,
        roomName: row.listing?.room?.name || null,
      }));
    return res.json({ items });
  } catch (error) {
    console.error('listSharedProtocolEvents:', error);
    return res.status(500).json({ error: 'Impossible de charger les événements partagés.' });
  }
}

/** GET /marketplace/bookings/:id/event-summary — le prestataire lit les effectifs partagés. */
export async function getBookingEventSummary(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const id = req.params.id as string;
    if (!tenantId) return res.status(403).json({ error: 'Organisation non identifiée.' });

    const booking = await prisma.marketplaceBooking.findFirst({
      where: { id, vendorTenantId: tenantId },
      select: {
        eventId: true,
        eventShareEnabled: true,
        eventSharedAt: true,
        organizerTenant: { select: { name: true } },
      },
    });
    if (!booking) return res.status(404).json({ error: 'Réservation introuvable.' });
    if (!booking.eventShareEnabled || !booking.eventId) {
      return res.status(403).json({ error: 'L’organisateur ne partage pas les effectifs de cet événement.' });
    }

    const [event, guests] = await Promise.all([
      prisma.event.findUnique({
        where: { id: booking.eventId },
        select: { title: true, date: true, location: true },
      }),
      prisma.guest.findMany({
        where: { eventId: booking.eventId },
        select: { rsvp: true, checkedInAt: true, preferences: true },
      }),
    ]);
    if (!event) return res.status(404).json({ error: 'Événement introuvable.' });

    return res.json({
      event,
      organizerName: booking.organizerTenant?.name || null,
      sharedAt: booking.eventSharedAt,
      ...summarizeGuestsForVendor(guests),
    });
  } catch (error) {
    console.error('getBookingEventSummary:', error);
    return res.status(500).json({ error: 'Impossible de charger les effectifs.' });
  }
}
