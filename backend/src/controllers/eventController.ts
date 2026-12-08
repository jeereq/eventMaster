import { clampTicketsTotalToPass } from '../config/bigEventPass';
import { Response } from 'express';
import { mergeEventNotificationSettings } from '../services/eventNotificationSettings';
import { AuthenticatedRequest } from '../middleware/auth';
import { prisma } from '../db';
import { countTenantEventsForQuota } from '../services/tenantPeriodService';
import { getPlanLimitsForTenant, tenantCanPublishEvents } from '../config/plansConfig';
import { planUpgradeErrorBody, suggestPlanUpgrade } from '../services/planUpgradeAdvisor';
import {
  canAccessEvent,
  canManageEvent,
  getAccessibleEventIds,
  resolveOrgAccess,
  assertCanViewBilling,
} from '../services/permissionsService';
import { blueprintToTablePlan, mergeBlueprintIntoTablePlan, replaceTablePlanFromBlueprint } from '../services/roomLayoutService';
import { loadEventLayoutBlueprint } from './eventRoomLayoutController';
import { mergeFormPlanIntoImportedPlan, withLayoutSource } from '../services/eventRoomLayoutChoice';
import { readEventVenuePlan } from '../services/eventVenuePlan';
import { linkVenueListingToEvent, syncPrepVenueWithRoom, unlinkExternalVenue } from '../services/eventVenueLink';
import { withEventRoomBlueprint } from '../services/eventLayoutBlueprint';
import { mergePricingZonesIntoTablePlan } from '../services/ticketPricingService';
import { isOnlinePaymentsEnabled, getDonationsAccess, loadPlatformSettings } from '../services/platformSettingsService';
import { resolveEventCurrencyUpdate } from '../services/eventCurrency';
import {
  resolveDonationsAccess,
  sanitizeEventDonationsConfig,
  DEFAULT_EVENT_DONATIONS_CONFIG,
  extractEventDonationsConfig,
  type EventDonationsConfig,
} from '../services/donationsAccess';
import { notifyTableAssignmentChanges } from '../services/tableAssignmentNotificationService';
import { findAssignmentChanges } from '../utils/tablePlanAssignment';
import { toPrismaJson } from '../utils/prismaJson';
import { uniqueSlug } from '../utils/slug';
import { parseTicketsPerBuyerLimit } from '../utils/ticketOrderUtils';
import { parsePhotoUrls } from '../utils/publicVenue';
import { formatEventPlace } from '../utils/eventPlace';
import { collectionCommissionRangeLabel } from '../config/legalConfig.ts';
import {
  buildCollectionTermsAcceptance,
  extractCollectionTermsAcceptance,
  hasValidCollectionTermsAcceptance,
  requiresCollectionTermsAcceptance,
} from '../services/collectionTerms';
import {
  extractEventPayoutAccount,
  payoutAccountError,
  payoutChangeRequiresOwner,
  PAYOUT_PHONE_OWNER_ONLY_ERROR,
  preserveServerOwnedEventPrep,
  resolvePayoutAccountUpdate,
  type PayoutAccountResolution,
} from '../services/eventPayoutAccount';
import { notifyEventPayoutAccountChanged } from '../services/eventPayoutNotifications';

function rejectPaidTicketingIfDisabled(body: Record<string, unknown>, res: Response): boolean {
  const wantsPublic = body.isPublic === true || body.isPublic === 'true';
  const wantsPaid = body.ticketingEnabled === true || body.ticketingEnabled === 'true';
  if (wantsPublic && wantsPaid && !isOnlinePaymentsEnabled()) {
    res.status(403).json({
      error: 'Les paiements en ligne sont désactivés par la plateforme. Utilisez l’inscription gratuite.',
    });
    return true;
  }
  return false;
}

/** Les organisations particulier (B2C) n’organisent que des événements privés. */
async function rejectPublicEventForB2c(
  tenantId: string,
  body: Record<string, unknown>,
  res: Response,
): Promise<boolean> {
  const wantsPublic = body.isPublic === true || body.isPublic === 'true';
  if (!wantsPublic) return false;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: true, pendingPlan: true, accountKind: true },
  });
  if (tenant && !tenantCanPublishEvents(tenant.plan, tenant.pendingPlan)) {
    res.status(403).json(
      planUpgradeErrorBody(
        'Les forfaits Particulier sont réservés aux événements privés : un événement public demande un forfait organisation.',
        suggestPlanUpgrade(tenant, { kind: 'publicEvents' }),
      ),
    );
    return true;
  }
  return false;
}

function serializeEvent<T extends {
  id?: string;
  tenantId?: string;
  _count?: { posts: number };
  location?: string | null;
  neighborhood?: string | null;
  commune?: string | null;
  city?: string | null;
  eventPrep?: unknown;
}>(event: T) {
  const { _count, ...rest } = event;
  const donationsAccess = getDonationsAccess();
  const allowedByPlatform = event.tenantId
    ? resolveDonationsAccess(event.tenantId, donationsAccess).allowed
    : donationsAccess.enabled;
  const donationsConfig = extractEventDonationsConfig(event.eventPrep);

  return {
    ...rest,
    feedPostCount: _count?.posts ?? 0,
    placeLabel: formatEventPlace(rest),
    donations: donationsConfig
      ? { ...donationsConfig, allowedByPlatform }
      : { enabled: false, targetAmountFc: null, minAmountFc: donationsAccess.minAmountFc, cause: null, label: null, suggestedAmountsFc: donationsAccess.defaultSuggestedAmountsFc, minAmountUsd: DEFAULT_EVENT_DONATIONS_CONFIG.minAmountUsd, suggestedAmountsUsd: DEFAULT_EVENT_DONATIONS_CONFIG.suggestedAmountsUsd, donorAttendancePass: true, allowedByPlatform },
    collectionTerms: extractCollectionTermsAcceptance(event.eventPrep),
    payoutAccount: (() => {
      const account = extractEventPayoutAccount(event.eventPrep);
      return account ? { phone: account.phone, holderName: account.holderName } : null;
    })(),
  };
}

function eventPlaceData(body: Record<string, unknown>, forCreate: boolean) {
  const city = parseOptionalString(body.city);
  const commune = parseOptionalString(body.commune);
  const neighborhood = parseOptionalString(body.neighborhood);
  if (forCreate) {
    return {
      city: city ?? null,
      commune: commune ?? null,
      neighborhood: neighborhood ?? null,
    };
  }
  return {
    ...(city !== undefined ? { city } : {}),
    ...(commune !== undefined ? { commune } : {}),
    ...(neighborhood !== undefined ? { neighborhood } : {}),
  };
}

const EVENT_KIND_IDS = new Set([
  'WEDDING',
  'BIRTHDAY',
  'BAPTISM',
  'CORPORATE',
  'CONFERENCE',
  'GALA',
  'CONCERT',
  'FESTIVAL',
  'SHOW',
  'CINEMA',
  'OTHER',
]);

function parseOptionalString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function parseOptionalInt(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseEventKind(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const kind = String(value).trim().toUpperCase();
  return EVENT_KIND_IDS.has(kind) ? kind : null;
}

function eventDossierData(body: Record<string, unknown>, forCreate: boolean) {
  const eventKind = parseEventKind(body.eventKind);
  const clientName = parseOptionalString(body.clientName);
  const endsAt = parseOptionalDate(body.endsAt);
  const estimatedGuests = parseOptionalInt(body.estimatedGuests);
  const dayOfContactName = parseOptionalString(body.dayOfContactName);
  const dayOfContactPhone = parseOptionalString(body.dayOfContactPhone);

  if (forCreate) {
    return {
      eventKind: eventKind ?? null,
      clientName: clientName ?? null,
      endsAt: endsAt ?? null,
      estimatedGuests: estimatedGuests ?? null,
      dayOfContactName: dayOfContactName ?? null,
      dayOfContactPhone: dayOfContactPhone ?? null,
    };
  }

  return {
    ...(eventKind !== undefined ? { eventKind } : {}),
    ...(clientName !== undefined ? { clientName } : {}),
    ...(endsAt !== undefined ? { endsAt } : {}),
    ...(estimatedGuests !== undefined ? { estimatedGuests } : {}),
    ...(dayOfContactName !== undefined ? { dayOfContactName } : {}),
    ...(dayOfContactPhone !== undefined ? { dayOfContactPhone } : {}),
  };
}

async function eventVisibilityData(
  title: string,
  body: Record<string, unknown>,
  existing?: {
    id: string;
    slug: string | null;
    publishedAt: Date | null;
    ticketsSold: number;
    ticketsTotal: number | null;
    ticketsPerBuyerLimit?: number | null;
    bigEventCapacity?: number | null;
  } | null,
) {
  const isPublic = body.isPublic === true || body.isPublic === 'true';
  let slug = existing?.slug || null;
  if (isPublic && !slug) {
    slug = await uniqueSlug(title || 'evenement', async (s) => {
      const found = await prisma.event.findFirst({
        where: { slug: s, ...(existing?.id ? { NOT: { id: existing.id } } : {}) },
      });
      return Boolean(found);
    });
  }
  const ticketingEnabled = isPublic && (body.ticketingEnabled === true || body.ticketingEnabled === 'true');
  const ticketPricingMode =
    isPublic && ticketingEnabled && body.ticketPricingMode === 'by_zone' ? 'by_zone' : 'global';
  const ticketPriceFc = ticketingEnabled
    ? Math.max(0, Math.round(Number(body.ticketPriceFc) || 0))
    : 0;
  const rawTotal = body.ticketsTotal;
  const ticketsTotal =
    rawTotal === '' || rawTotal == null || rawTotal === undefined
      ? null
      : Math.max(existing?.ticketsSold || 0, Math.round(Number(rawTotal) || 0)) || null;
  const ticketsPerBuyerLimit = ticketingEnabled
    ? parseTicketsPerBuyerLimit(body.ticketsPerBuyerLimit)
    : existing?.ticketsPerBuyerLimit ?? null;

  return {
    isPublic,
    slug,
    publishedAt: isPublic ? existing?.publishedAt || new Date() : null,
    ticketingEnabled: isPublic ? ticketingEnabled : false,
    ticketPriceFc: isPublic ? ticketPriceFc : 0,
    ticketPricingMode: isPublic && ticketingEnabled ? ticketPricingMode : 'global',
    // Pass Grand événement : le stock ne dépasse jamais la capacité du pass.
    ticketsTotal: clampTicketsTotalToPass(
      isPublic ? ticketsTotal : existing?.ticketsTotal ?? null,
      existing?.bigEventCapacity ?? null,
    ),
    ticketsPerBuyerLimit: isPublic && ticketingEnabled ? ticketsPerBuyerLimit : existing?.ticketsPerBuyerLimit ?? null,
    seatSelectionEnabled:
      isPublic && (body.seatSelectionEnabled === true || body.seatSelectionEnabled === 'true'),
  };
}

const EVENT_LIST_SELECT = {
  id: true,
  tenantId: true,
  roomId: true,
  title: true,
  description: true,
  date: true,
  endsAt: true,
  location: true,
  city: true,
  commune: true,
  neighborhood: true,
  eventKind: true,
  /** Séance de cinéma : la liste regroupe les séances d'un même film sur une carte. */
  filmId: true,
  clientName: true,
  estimatedGuests: true,
  dayOfContactName: true,
  dayOfContactPhone: true,
  reminderFrequency: true,
  latitude: true,
  longitude: true,
  isPublic: true,
  slug: true,
  publishedAt: true,
  isBlockedByAdmin: true,
  adminBlockReason: true,
  ticketingEnabled: true,
  ticketPriceFc: true,
  ticketPricingMode: true,
  currency: true,
  currencyRateCdf: true,
  ticketsTotal: true,
  ticketsSold: true,
  ticketsPerBuyerLimit: true,
  seatSelectionEnabled: true,
  themeId: true,
  photos: true,
  eventPrep: true,
  notificationSettings: true,
  createdAt: true,
  updatedAt: true,
  room: { select: { id: true, name: true, roomType: true } },
  _count: { select: { posts: true } },
} as const;

// List all events for the current tenant
export async function getEvents(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    const accessible = await getAccessibleEventIds(userId, tenantId);
    const base =
      accessible === 'all'
        ? { tenantId }
        : { tenantId, id: { in: accessible.length ? accessible : ['__none__'] } };
    // Cinéma : par défaut, seules les séances proches (accueil du jour) sont renvoyées, pour les écrans
    // qui n'ont besoin que de l'actualité. La liste des événements demande ?scope=all : toutes les séances,
    // regroupées par film côté interface et filtrables par date.
    const now = Date.now();
    const where =
      req.query.scope === 'all'
        ? base
        : {
            ...base,
            OR: [
              { filmId: null },
              { date: { gte: new Date(now - 6 * 3600_000), lte: new Date(now + 36 * 3600_000) } },
            ],
          };

    const events = await prisma.event.findMany({
      where,
      select: EVENT_LIST_SELECT,
      orderBy: { date: 'asc' },
    });

    const access = await resolveOrgAccess(userId, tenantId);
    return res.json({ events: events.map(serializeEvent), access });
  } catch (error: any) {
    console.error('Erreur lors de la récupération des événements:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des événements' });
  }
}

// Create an event under the current tenant
export async function createEvent(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canCreateEvents) {
      return res.status(403).json({ error: 'Vous n\'avez pas la permission de créer des événements.' });
    }

    const { title, description, date, location, reminderFrequency, latitude, longitude, roomId, importRoomLayout, guestGuidelines, rsvpForm, themeId } = req.body;

    if (!title || !date || !location) {
      return res.status(400).json({ error: 'Les champs title, date et location sont requis' });
    }

    if (rejectPaidTicketingIfDisabled(req.body, res)) return;
    if (await rejectPublicEventForB2c(tenantId, req.body, res)) return;

    const visibility = await eventVisibilityData(title, req.body);
    const currencyUpdate = resolveEventCurrencyUpdate({
      raw: req.body.currency,
      existing: null,
      paidOrdersCount: 0,
      platformRate: loadPlatformSettings().usdExchangeRateCdf,
    });
    if (!currencyUpdate.ok) {
      return res.status(400).json({ error: currencyUpdate.error, field: 'currency' });
    }
    const willDonationsEnabled = Boolean(
      req.body.donations && typeof req.body.donations === 'object' && req.body.donations.enabled,
    );
    if (
      requiresCollectionTermsAcceptance({
        wasTicketingEnabled: false,
        willTicketingEnabled: visibility.ticketingEnabled,
        wasDonationsEnabled: false,
        willDonationsEnabled,
        eventPrep: req.body.eventPrep,
        acceptCollectionTerms: req.body.acceptCollectionTerms === true,
      })
    ) {
      return res.status(400).json({
        error:
          `Pour activer la billetterie ou les dons, vous devez accepter les conditions de la plateforme en vigueur, y compris la commission de ${collectionCommissionRangeLabel()} sur le montant collecté.`,
      });
    }

    // Check Plan / Quota before creating event (will be integrated in Phase 4, but let's add a placeholder or simple check)
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { plan: true, accountKind: true },
    });

    if (tenant) {
      const limits = getPlanLimitsForTenant(tenant.plan, tenant.accountKind);
      // Quota par période payée (séances de cinéma exclues), essai gratuit : total historique.
      const eventsUsed = limits.maxEvents > 0 && limits.maxEvents < 9999 ? await countTenantEventsForQuota(tenantId) : 0;
      if (limits.maxEvents <= 0 || eventsUsed >= limits.maxEvents) {
        return res.status(403).json(
          planUpgradeErrorBody(
            limits.maxEvents <= 0
              ? `La création d’événements n’est pas incluse dans votre forfait ${limits.name}.`
              : `Quota d'événements atteint pour la période en cours de votre forfait ${limits.name} (${eventsUsed}/${limits.maxEvents}). Il se renouvelle au prochain cycle de facturation.`,
            suggestPlanUpgrade(tenant, { kind: 'quota', quota: 'events', needed: eventsUsed + 1 }),
          ),
        );
      }
    }

    if (roomId) {
      // Seules les salles de l'organisation se lient par `roomId` (une salle externe passe par `venueSlug`).
      const ownRoom = await prisma.organizationRoom.findFirst({ where: { id: String(roomId), tenantId }, select: { id: true } });
      if (!ownRoom) {
        return res.status(400).json({ error: 'Salle introuvable dans votre organisation.', field: 'roomId' });
      }
      const archivedRoom = await prisma.organizationRoom.findFirst({
        where: { id: String(roomId), tenantId, archivedAt: { not: null } },
        select: { id: true },
      });
      if (archivedRoom) {
        return res.status(400).json({ error: 'Cette salle est archivée (dépassement de forfait). Réactivez-la ou choisissez-en une autre.', field: 'roomId' });
      }
    }

    let tablePlanData: object | undefined;
    if (roomId && importRoomLayout !== false) {
      // Disposition choisie à la création (la principale par défaut).
      const chosen = await loadEventLayoutBlueprint(tenantId, String(roomId), req.body.roomLayoutId);
      if (!chosen && req.body.roomLayoutId && req.body.roomLayoutId !== 'main') {
        return res.status(400).json({ error: 'La disposition choisie n’existe plus pour cette salle.', field: 'roomLayoutId' });
      }
      if (chosen) {
        tablePlanData = withLayoutSource(blueprintToTablePlan(chosen.blueprint as any), chosen.source);
      }
    }
    if (req.body.tablePlan && typeof req.body.tablePlan === 'object') {
      // Plan importé de la salle : les tables simplifiées du formulaire ne le remplacent pas.
      tablePlanData = tablePlanData
        ? mergeFormPlanIntoImportedPlan(tablePlanData, req.body.tablePlan)
        : { ...(req.body.tablePlan as object) };
    }
    if (req.body.pricingZones !== undefined) {
      tablePlanData = mergePricingZonesIntoTablePlan(
        tablePlanData ?? { tables: [] },
        Array.isArray(req.body.pricingZones) ? req.body.pricingZones : [],
      ) as object;
    }

    const donationsAccess = getDonationsAccess();
    let donationsConfig: EventDonationsConfig | null = null;
    if (req.body.donations !== undefined) {
      if (req.body.donations && typeof req.body.donations === 'object' && req.body.donations.enabled) {
        const accessCheck = resolveDonationsAccess(tenantId, donationsAccess);
        if (!accessCheck.allowed) {
          return res.status(403).json({ error: accessCheck.reason });
        }
      }
      donationsConfig = sanitizeEventDonationsConfig(req.body.donations, donationsAccess);
    }
    const payoutResolution = resolvePayoutAccountUpdate({
      body: req.body,
      existingEventPrep: null,
      willCollect: Boolean(visibility.ticketingEnabled || donationsConfig?.enabled),
      userId,
    });
    const payoutError = payoutAccountError(payoutResolution);
    if (payoutError) {
      return res.status(400).json({ error: payoutError, field: 'payoutPhone' });
    }

    const initialEventPrep: Record<string, unknown> = {
      ...preserveServerOwnedEventPrep(
        req.body.eventPrep && typeof req.body.eventPrep === 'object' ? (req.body.eventPrep as Record<string, unknown>) : {},
        null,
      ),
      ...(payoutResolution.kind === 'set' ? { payoutAccount: payoutResolution.account } : {}),
      ...(donationsConfig ? { donations: donationsConfig } : {}),
      ...((visibility.ticketingEnabled || donationsConfig?.enabled) &&
      (req.body.acceptCollectionTerms === true || hasValidCollectionTermsAcceptance(req.body.eventPrep))
        ? {
            collectionTerms: hasValidCollectionTermsAcceptance(req.body.eventPrep)
              ? extractCollectionTermsAcceptance(req.body.eventPrep)
              : buildCollectionTermsAcceptance(userId),
          }
        : {}),
    };

    const event = await prisma.event.create({
      data: {
        tenantId,
        title,
        description,
        date: new Date(date),
        location,
        roomId: roomId || null,
        reminderFrequency: reminderFrequency || 'NONE',
        latitude: latitude !== undefined && latitude !== null ? parseFloat(latitude) : null,
        longitude: longitude !== undefined && longitude !== null ? parseFloat(longitude) : null,
        tablePlan: tablePlanData ? toPrismaJson(tablePlanData) : undefined,
        guestGuidelines: guestGuidelines !== undefined ? toPrismaJson(guestGuidelines) : undefined,
        rsvpForm: rsvpForm !== undefined ? toPrismaJson(rsvpForm) : undefined,
        eventPrep: Object.keys(initialEventPrep).length > 0 ? toPrismaJson(initialEventPrep) : undefined,
        themeId: themeId || null,
        photos: toPrismaJson(parsePhotoUrls(req.body.photos)),
        ...(req.body.eventProgram !== undefined
          ? { eventProgram: toPrismaJson(req.body.eventProgram) }
          : {}),
        ...(req.body.notificationSettings !== undefined
          ? { notificationSettings: toPrismaJson(mergeEventNotificationSettings(null, req.body.notificationSettings)) }
          : {}),
        ...visibility,
        ...(currencyUpdate.data ?? {}),
        ...eventDossierData(req.body, true),
        ...eventPlaceData(req.body, true),
      },
      include: {
        room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } },
        _count: { select: { posts: true } },
      },
    });

    // Salle du catalogue (y compris d'une autre organisation) choisie à la création, sinon
    // la fiche catalogue de la salle de l'organisation : elle devient la salle des préparatifs.
    const venueSlug = typeof req.body.venueSlug === 'string' ? req.body.venueSlug.trim() : '';
    const roomOrVenue = venueSlug || roomId;
    if (roomOrVenue) {
      if (venueSlug) {
        await linkVenueListingToEvent({
          tenantId,
          eventId: event.id,
          slug: venueSlug,
          layoutId: req.body.roomLayoutId,
          replaceExisting: true,
          preserveAssignments: true,
        }).then((linked) => {
          if (!linked.ok) console.warn('[Event] salle du catalogue non liée à la création:', linked.error);
        });
      } else {
        const prep = await syncPrepVenueWithRoom({
          tenantId,
          eventPrep: initialEventPrep,
          previousRoomId: null,
          nextRoomId: String(roomId),
        });
        if (prep.venue) {
          await prisma.event.update({ where: { id: event.id }, data: { eventPrep: toPrismaJson(prep) } });
        }
      }
      const linkedEvent = await prisma.event.findUniqueOrThrow({
        where: { id: event.id },
        include: {
          room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } },
          _count: { select: { posts: true } },
        },
      });
      return res.status(201).json(serializeEvent(await withEventRoomBlueprint(linkedEvent)));
    }

    return res.status(201).json(serializeEvent(await withEventRoomBlueprint(event)));
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'événement:', error);
    return res.status(500).json({ error: 'Erreur lors de la création de l\'événement' });
  }
}

// Get a single event details
export async function getEventById(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!(await canAccessEvent(userId, tenantId, id))) {
      return res.status(403).json({ error: 'Accès refusé à cet événement.' });
    }

    const event = await prisma.event.findFirst({
      where: { id, tenantId },
      include: {
        room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } },
        _count: { select: { posts: true } },
      },
    });

    if (!event) {
      return res.status(404).json({ error: 'Événement non trouvé' });
    }

    return res.json(serializeEvent(await withEventRoomBlueprint(event)));
  } catch (error: any) {
    console.error('Erreur lors de la récupération de l\'événement:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération de l\'événement' });
  }
}

// Update an event
export async function updateEvent(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;
    const { title, description, date, location, reminderFrequency, latitude, longitude, tablePlan, roomId, guestGuidelines, rsvpForm, eventPrep, themeId } = req.body;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!(await canManageEvent(userId, tenantId, id))) {
      return res.status(403).json({ error: 'Vous n\'avez pas la permission de modifier cet événement.' });
    }

    const existingEvent = await prisma.event.findFirst({
      where: { id, tenantId },
    });

    if (!existingEvent) {
      return res.status(404).json({ error: 'Événement non trouvé ou non autorisé' });
    }

    if (rejectPaidTicketingIfDisabled(req.body, res)) return;
    if (await rejectPublicEventForB2c(tenantId, req.body, res)) return;

    const visibility =
      req.body.isPublic !== undefined
        ? await eventVisibilityData(title || existingEvent.title, req.body, existingEvent)
        : {};

    const currencyUpdate =
      req.body.currency !== undefined
        ? resolveEventCurrencyUpdate({
            raw: req.body.currency,
            existing: existingEvent,
            paidOrdersCount: await prisma.ticketOrder.count({ where: { eventId: id, status: 'PAID' } }),
            platformRate: loadPlatformSettings().usdExchangeRateCdf,
          })
        : ({ ok: true, data: null } as const);
    if (!currencyUpdate.ok) {
      return res.status(400).json({ error: currencyUpdate.error, field: 'currency' });
    }

    const existingDonations = extractEventDonationsConfig(existingEvent.eventPrep);
    const visibilityTicketing =
      visibility && typeof visibility === 'object' && 'ticketingEnabled' in visibility
        ? Boolean((visibility as { ticketingEnabled?: boolean }).ticketingEnabled)
        : undefined;
    const willTicketingEnabled =
      visibilityTicketing !== undefined
        ? visibilityTicketing
        : Boolean(existingEvent.ticketingEnabled);
    const willDonationsEnabled =
      req.body.donations !== undefined
        ? Boolean(req.body.donations && typeof req.body.donations === 'object' && req.body.donations.enabled)
        : Boolean(existingDonations?.enabled);

    if (
      requiresCollectionTermsAcceptance({
        wasTicketingEnabled: Boolean(existingEvent.ticketingEnabled),
        willTicketingEnabled,
        wasDonationsEnabled: Boolean(existingDonations?.enabled),
        willDonationsEnabled,
        eventPrep: existingEvent.eventPrep,
        acceptCollectionTerms: req.body.acceptCollectionTerms === true,
      })
    ) {
      return res.status(400).json({
        error:
          `Pour activer la billetterie ou les dons, vous devez accepter les conditions de la plateforme en vigueur, y compris la commission de ${collectionCommissionRangeLabel()} sur le montant collecté.`,
      });
    }

    let mergedTablePlan = tablePlan !== undefined ? tablePlan : undefined;
    // Nouvelle salle choisie dans le formulaire : son plan principal est importé en entier (rangées,
    // chaises, sièges, décor), et non les seules tables simplifiées envoyées par le formulaire.
    const roomChanged =
      roomId !== undefined && (roomId ? String(roomId) : null) !== existingEvent.roomId;
    if (roomChanged && roomId && tablePlan && typeof tablePlan === 'object') {
      const chosen = await loadEventLayoutBlueprint(tenantId, String(roomId), 'main');
      if (chosen) {
        mergedTablePlan = mergeFormPlanIntoImportedPlan(
          withLayoutSource(blueprintToTablePlan(chosen.blueprint as any), chosen.source),
          tablePlan,
        );
      }
    }
    if (req.body.pricingZones !== undefined) {
      const base = mergedTablePlan !== undefined ? mergedTablePlan : existingEvent.tablePlan;
      mergedTablePlan = mergePricingZonesIntoTablePlan(
        base,
        Array.isArray(req.body.pricingZones) ? req.body.pricingZones : [],
      );
    }

    const donationsAccess = getDonationsAccess();
    let updatedEventPrep: Record<string, unknown> =
      eventPrep !== undefined
        ? (eventPrep && typeof eventPrep === 'object' ? { ...(eventPrep as Record<string, unknown>) } : {})
        : (existingEvent.eventPrep && typeof existingEvent.eventPrep === 'object'
            ? { ...(existingEvent.eventPrep as Record<string, unknown>) }
            : {});

    if (req.body.donations !== undefined) {
      if (req.body.donations && typeof req.body.donations === 'object' && req.body.donations.enabled) {
        const accessCheck = resolveDonationsAccess(tenantId, donationsAccess);
        if (!accessCheck.allowed) {
          return res.status(403).json({ error: accessCheck.reason });
        }
      }
      const sanitized = sanitizeEventDonationsConfig(req.body.donations, donationsAccess);
      updatedEventPrep = {
        ...updatedEventPrep,
        donations: sanitized,
      };
    }

    // Le reversement (`payout`) et le compte de reversement ne s'écrivent jamais via `eventPrep`.
    updatedEventPrep = preserveServerOwnedEventPrep(updatedEventPrep, existingEvent.eventPrep);

    // Numéro de reversement obligatoire dès qu'on enregistre les réglages de collecte
    // (formulaire complet). Les sauvegardes partielles (plan de table…) ne sont pas bloquées.
    const touchesCollectionSettings =
      req.body.isPublic !== undefined || req.body.donations !== undefined || req.body.payoutPhone !== undefined;
    const payoutResolution = touchesCollectionSettings
      ? resolvePayoutAccountUpdate({
          body: req.body,
          existingEventPrep: existingEvent.eventPrep,
          willCollect: willTicketingEnabled || willDonationsEnabled,
          userId,
        })
      : ({ kind: 'unchanged', account: null } as PayoutAccountResolution);
    const payoutError = payoutAccountError(payoutResolution);
    if (payoutError) {
      return res.status(400).json({ error: payoutError, field: 'payoutPhone' });
    }
    if (payoutChangeRequiresOwner(payoutResolution) && !(await assertCanViewBilling(userId, tenantId))) {
      return res.status(403).json({ error: PAYOUT_PHONE_OWNER_ONLY_ERROR, field: 'payoutPhone' });
    }
    if (payoutResolution.kind === 'set') {
      updatedEventPrep = { ...updatedEventPrep, payoutAccount: payoutResolution.account };
    }

    if (
      (willTicketingEnabled || willDonationsEnabled) &&
      req.body.acceptCollectionTerms === true &&
      !hasValidCollectionTermsAcceptance(updatedEventPrep)
    ) {
      updatedEventPrep = {
        ...updatedEventPrep,
        collectionTerms: buildCollectionTermsAcceptance(userId),
      };
    }

    // Salle de l'événement : une salle de l'organisation (`roomId`), ou une salle du catalogue d'une autre
    // organisation (`venueSlug`, gardée en copie). La salle des préparatifs suit dans les deux cas.
    const nextRoomId: string | null = roomId !== undefined ? (roomId ? String(roomId) : null) : existingEvent.roomId;
    if (roomId) {
      const ownRoom = await prisma.organizationRoom.findFirst({ where: { id: String(roomId), tenantId }, select: { id: true } });
      if (!ownRoom) {
        return res.status(400).json({ error: 'Salle introuvable dans votre organisation.', field: 'roomId' });
      }
    }
    if (roomId !== undefined && nextRoomId !== existingEvent.roomId) {
      updatedEventPrep = await syncPrepVenueWithRoom({
        tenantId,
        eventPrep: updatedEventPrep,
        previousRoomId: existingEvent.roomId,
        nextRoomId,
      });
    }
    const venueSlug = typeof req.body.venueSlug === 'string' ? req.body.venueSlug.trim() : req.body.venueSlug;
    if (venueSlug === null || venueSlug === '') {
      updatedEventPrep = unlinkExternalVenue(updatedEventPrep);
    }
    const linkVenueSlug =
      typeof venueSlug === 'string' && venueSlug && readEventVenuePlan(updatedEventPrep)?.slug !== venueSlug
        ? venueSlug
        : null;

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: {
        title: title !== undefined ? title : existingEvent.title,
        description: description !== undefined ? description : existingEvent.description,
        date: date !== undefined ? new Date(date) : existingEvent.date,
        location: location !== undefined ? location : existingEvent.location,
        reminderFrequency: reminderFrequency !== undefined ? reminderFrequency : existingEvent.reminderFrequency,
        latitude: latitude !== undefined ? (latitude !== null ? parseFloat(latitude) : null) : existingEvent.latitude,
        longitude: longitude !== undefined ? (longitude !== null ? parseFloat(longitude) : null) : existingEvent.longitude,
        tablePlan: mergedTablePlan !== undefined ? mergedTablePlan : existingEvent.tablePlan,
        roomId: nextRoomId,
        guestGuidelines: guestGuidelines !== undefined ? toPrismaJson(guestGuidelines) : existingEvent.guestGuidelines ?? undefined,
        rsvpForm: rsvpForm !== undefined ? toPrismaJson(rsvpForm) : existingEvent.rsvpForm ?? undefined,
        eventPrep: Object.keys(updatedEventPrep).length > 0 ? toPrismaJson(updatedEventPrep) : (eventPrep !== undefined ? undefined : existingEvent.eventPrep ?? undefined),
        themeId: themeId !== undefined ? (themeId || null) : existingEvent.themeId,
        ...(req.body.photos !== undefined ? { photos: toPrismaJson(parsePhotoUrls(req.body.photos)) } : {}),
        ...(req.body.eventProgram !== undefined
          ? { eventProgram: toPrismaJson(req.body.eventProgram) }
          : {}),
        ...(req.body.notificationSettings !== undefined
          ? {
              notificationSettings: toPrismaJson(
                mergeEventNotificationSettings(existingEvent.notificationSettings, req.body.notificationSettings),
              ),
            }
          : {}),
        ...visibility,
        ...(currencyUpdate.data ?? {}),
        ...eventDossierData(req.body, false),
        ...eventPlaceData(req.body, false),
      },
      include: {
        room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } },
        _count: { select: { posts: true } },
      },
    });

    if (payoutResolution.kind === 'set' && payoutResolution.previousPhone) {
      void notifyEventPayoutAccountChanged({
        eventId: id,
        eventTitle: updatedEvent.title,
        tenantId,
        previousPhone: payoutResolution.previousPhone,
        newPhone: payoutResolution.account.phone,
        changedByUserId: userId,
      }).catch((err) => console.error('[Event] notification changement numéro reversement:', err));
    }

    let eventForResponse = updatedEvent;
    if (linkVenueSlug) {
      const linked = await linkVenueListingToEvent({
        tenantId,
        eventId: id,
        slug: linkVenueSlug,
        layoutId: req.body.venueLayoutId,
        replaceExisting: true,
        preserveAssignments: true,
      });
      if (!linked.ok) {
        return res.status(linked.status).json({ error: linked.error, field: 'venueSlug' });
      }
      eventForResponse = await prisma.event.findUniqueOrThrow({
        where: { id },
        include: {
          room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } },
          _count: { select: { posts: true } },
        },
      });
    }

    let assignmentNotifications = null;
    if (mergedTablePlan !== undefined) {
      const pendingGuestIds = findAssignmentChanges(existingEvent.tablePlan, mergedTablePlan);
      if (pendingGuestIds.length > 0) {
        assignmentNotifications = {
          notified: 0,
          skipped: 0,
          queued: true,
          pendingCount: pendingGuestIds.length,
          results: [],
        };
        void notifyTableAssignmentChanges({
          eventId: id,
          tenantId,
          oldPlan: existingEvent.tablePlan,
          newPlan: mergedTablePlan,
        })
          .then(async (summary) => {
            if ((summary?.notified ?? 0) <= 0) return;
            const current = await prisma.event.findUnique({
              where: { id },
              select: { tablePlan: true },
            });
            const currentPlan =
              current?.tablePlan && typeof current.tablePlan === 'object'
                ? current.tablePlan
                : mergedTablePlan;
            await prisma.event.update({
              where: { id },
              data: {
                tablePlan: toPrismaJson({
                  ...(typeof currentPlan === 'object' && currentPlan !== null ? currentPlan : {}),
                  placementNotifiedAt: new Date().toISOString(),
                }),
              },
            });
          })
          .catch((err) => {
            console.error('[table-assignment] notification asynchrone échouée', err);
          });
      } else {
        assignmentNotifications = { notified: 0, skipped: 0, queued: false, pendingCount: 0, results: [] };
      }
    }

    return res.json({
      ...serializeEvent(await withEventRoomBlueprint(eventForResponse)),
      assignmentNotifications,
    });
  } catch (error: any) {
    console.error('Erreur lors de la modification de l\'événement:', error);
    return res.status(500).json({ error: 'Erreur lors de la modification de l\'événement' });
  }
}

// Delete an event
export async function deleteEvent(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!(await canManageEvent(userId, tenantId, id))) {
      return res.status(403).json({ error: 'Vous n\'avez pas la permission de supprimer cet événement.' });
    }

    const existingEvent = await prisma.event.findFirst({
      where: { id, tenantId },
    });

    if (!existingEvent) {
      return res.status(404).json({ error: 'Événement non trouvé ou non autorisé' });
    }

    await prisma.event.delete({
      where: { id },
    });

    return res.json({ message: 'Événement supprimé avec succès' });
  } catch (error: any) {
    console.error('Erreur lors de la suppression de l\'événement:', error);
    return res.status(500).json({ error: 'Erreur lors de la suppression de l\'événement' });
  }
}

export async function importRoomLayout(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;
    const { replaceExisting, preserveAssignments, layoutId } = req.body;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!(await canManageEvent(userId, tenantId, id))) {
      return res.status(403).json({ error: 'Vous n\'avez pas la permission de modifier cet événement.' });
    }

    const event = await prisma.event.findFirst({
      where: { id, tenantId },
      include: {
        room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } },
      },
    });

    if (!event) {
      return res.status(404).json({ error: 'Événement non trouvé' });
    }

    if (!event.roomId) {
      return res.status(400).json({ error: 'Cet événement n\'est pas lié à une salle avec un plan configuré.' });
    }

    // Disposition choisie par l'organisateur (la principale si aucune n'est précisée).
    const chosen = await loadEventLayoutBlueprint(tenantId, event.roomId, layoutId);
    if (!chosen) {
      return res.status(layoutId && layoutId !== 'main' ? 404 : 400).json({
        error: layoutId && layoutId !== 'main'
          ? 'Cette disposition n\'existe plus pour la salle.'
          : 'Cet événement n\'est pas lié à une salle avec un plan configuré.',
      });
    }

    const existingPlan = event.tablePlan as { tables?: unknown[] } | null;
    const hasTables = Boolean(existingPlan?.tables && existingPlan.tables.length > 0);

    if (hasTables && !replaceExisting && preserveAssignments !== true) {
      return res.status(409).json({
        error: 'Un plan de table existe déjà. Utilisez replaceExisting ou preserveAssignments.',
        hasExistingPlan: true,
      });
    }

    const blueprint = chosen.blueprint as any;
    const keepSeats = preserveAssignments === true || (replaceExisting && preserveAssignments !== false);
    const tablePlan = withLayoutSource(
      keepSeats && hasTables
        ? mergeBlueprintIntoTablePlan(existingPlan as any, blueprint)
        : replaceTablePlanFromBlueprint(existingPlan as any, blueprint),
      chosen.source,
    );

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: { tablePlan: toPrismaJson(tablePlan) },
      include: { room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } } },
    });

    return res.json(serializeEvent(await withEventRoomBlueprint(updatedEvent)));
  } catch (error: any) {
    console.error('Erreur importRoomLayout:', error);
    return res.status(500).json({ error: 'Impossible d\'importer le plan de la salle.' });
  }
}

/**
 * Reprend le plan d'une salle du catalogue dans l'événement : salle retenue dans les préparatifs
 * ou simplement prévisualisée (simulation), y compris quand elle appartient à une autre organisation.
 * Une salle d'une autre organisation n'est jamais liée par `roomId` : on garde une copie de son plan public.
 */
export async function importVenueListingLayout(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const id = req.params.id as string;
    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }
    if (!(await canManageEvent(userId, tenantId, id))) {
      return res.status(403).json({ error: 'Vous n\'avez pas la permission de modifier cet événement.' });
    }
    const result = await linkVenueListingToEvent({
      tenantId,
      eventId: id,
      slug: typeof req.body?.slug === 'string' ? req.body.slug : '',
      layoutId: req.body?.layoutId,
      replaceExisting: req.body?.replaceExisting === true,
      preserveAssignments: req.body?.preserveAssignments === true,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, ...(result.hasExistingPlan ? { hasExistingPlan: true } : {}) });
    }
    const updatedEvent = await prisma.event.findUniqueOrThrow({
      where: { id },
      include: { room: { select: { id: true, name: true, roomType: true, layoutBlueprint: true } } },
    });
    return res.json(serializeEvent(await withEventRoomBlueprint(updatedEvent)));
  } catch (error) {
    console.error('Erreur importVenueListingLayout:', error);
    return res.status(500).json({ error: 'Impossible de reprendre le plan de cette salle.' });
  }
}

export async function getOrgTicketingSummary(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Tenant non identifié' });

    const accessible = await getAccessibleEventIds(userId, tenantId);
    if (Array.isArray(accessible) && accessible.length === 0) {
      return res.json({
        summary: {
          totalRevenueFc: 0,
          paidTicketsCount: 0,
          pendingTicketsCount: 0,
          paidOrdersCount: 0,
          pendingOrdersCount: 0,
          totalOrdersCount: 0,
          checkedInGuestsCount: 0,
        },
        events: [],
      });
    }

    const eventFilter: Record<string, unknown> = {
      tenantId,
      ...(Array.isArray(accessible) ? { id: { in: accessible } } : {}),
      OR: [{ ticketingEnabled: true }, { ticketOrders: { some: {} } }],
    };

    const events = await prisma.event.findMany({
      where: eventFilter,
      select: {
        id: true,
        title: true,
        slug: true,
        date: true,
        location: true,
        isPublic: true,
        ticketingEnabled: true,
        ticketPriceFc: true,
        ticketPricingMode: true,
        ticketsSold: true,
        ticketsTotal: true,
        tablePlan: true,
        _count: {
          select: {
            ticketOrders: true,
            guests: true,
          },
        },
      },
      orderBy: { date: 'desc' },
    });

    const orderWhere: Record<string, unknown> = {
      event: { tenantId },
      ...(Array.isArray(accessible) ? { eventId: { in: accessible } } : {}),
    };

    const [
      paidAggregate,
      paidTicketsAggregate,
      paidDonationsAggregate,
      pendingAggregate,
      totalOrdersCount,
      checkedInGuestsCount,
    ] = await Promise.all([
      prisma.ticketOrder.aggregate({
        where: { ...orderWhere, status: 'PAID' },
        _sum: { amountFc: true, quantity: true },
        _count: { _all: true },
      }),
      prisma.ticketOrder.aggregate({
        where: { ...orderWhere, status: 'PAID', NOT: { pricingZoneId: 'donation' } },
        _sum: { amountFc: true, quantity: true },
        _count: { _all: true },
      }),
      prisma.ticketOrder.aggregate({
        where: { ...orderWhere, status: 'PAID', pricingZoneId: 'donation' },
        _sum: { amountFc: true, quantity: true },
        _count: { _all: true },
      }),
      prisma.ticketOrder.aggregate({
        where: { ...orderWhere, status: 'PENDING' },
        _sum: { amountFc: true, quantity: true },
        _count: { _all: true },
      }),
      prisma.ticketOrder.count({ where: orderWhere }),
      prisma.guest.count({
        where: {
          ticketOrderId: { not: null },
          checkedInAt: { not: null },
          event: { tenantId, ...(Array.isArray(accessible) ? { id: { in: accessible } } : {}) },
        },
      }),
    ]);

    return res.json({
      summary: {
        totalRevenueFc: paidAggregate._sum.amountFc || 0,
        ticketsRevenueFc: paidTicketsAggregate._sum.amountFc || 0,
        donationsRevenueFc: paidDonationsAggregate._sum.amountFc || 0,
        paidTicketsCount: paidTicketsAggregate._sum.quantity || 0,
        donationsCount: paidDonationsAggregate._count._all || 0,
        pendingTicketsCount: pendingAggregate._sum.quantity || 0,
        pendingRevenueFc: pendingAggregate._sum.amountFc || 0,
        paidOrdersCount: paidAggregate._count._all || 0,
        pendingOrdersCount: pendingAggregate._count._all || 0,
        totalOrdersCount,
        checkedInGuestsCount,
      },
      events,
    });
  } catch (error: any) {
    console.error('getOrgTicketingSummary', error);
    return res.status(500).json({ error: 'Impossible de calculer la synthèse billetterie.' });
  }
}

export async function listOrgTicketOrders(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Tenant non identifié' });

    const accessible = await getAccessibleEventIds(userId, tenantId);
    if (Array.isArray(accessible) && accessible.length === 0) {
      return res.json({ orders: [], total: 0 });
    }

    const { eventId, status, q, page, limit } = req.query;
    const where: Record<string, unknown> = {
      event: { tenantId },
      ...(Array.isArray(accessible) ? { eventId: { in: accessible } } : {}),
    };

    if (eventId && typeof eventId === 'string' && eventId !== 'all') {
      if (Array.isArray(accessible) && !accessible.includes(eventId)) {
        return res.status(403).json({ error: 'Accès non autorisé à cet événement.' });
      }
      where.eventId = eventId;
    }

    if (status && typeof status === 'string' && status !== 'all') {
      where.status = status.toUpperCase();
    }

    if (q && typeof q === 'string' && q.trim()) {
      const query = q.trim();
      where.OR = [
        { buyerName: { contains: query, mode: 'insensitive' } },
        { buyerEmail: { contains: query, mode: 'insensitive' } },
        { buyerPhone: { contains: query } },
        { flexPayOrderNumber: { contains: query, mode: 'insensitive' } },
        { flexPayReference: { contains: query, mode: 'insensitive' } },
        {
          guests: {
            some: {
              OR: [
                { firstName: { contains: query, mode: 'insensitive' } },
                { lastName: { contains: query, mode: 'insensitive' } },
                { phone: { contains: query } },
              ],
            },
          },
        },
      ];
    }

    const pageSize = Math.min(200, Math.max(1, Number(limit) || 50));
    const pageNum = Math.max(1, Number(page) || 1);

    const [orders, total] = await Promise.all([
      prisma.ticketOrder.findMany({
        where,
        include: {
          event: {
            select: {
              id: true,
              title: true,
              slug: true,
              date: true,
              location: true,
              ticketPricingMode: true,
              tablePlan: true,
            },
          },
          guests: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              rsvp: true,
              checkedInAt: true,
              seatVerified: true,
              category: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: pageSize,
        skip: (pageNum - 1) * pageSize,
      }),
      prisma.ticketOrder.count({ where }),
    ]);

    return res.json({ orders, total });
  } catch (error: any) {
    console.error('listOrgTicketOrders', error);
    return res.status(500).json({ error: 'Impossible de charger les billets.' });
  }
}

export async function listEventTicketOrders(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;
    if (!tenantId || !userId) return res.status(403).json({ error: 'Tenant non identifié' });
    if (!(await canAccessEvent(userId, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès refusé à cet événement.' });
    }
    const orders = await prisma.ticketOrder.findMany({
      where: { eventId, event: { tenantId } },
      include: {
        guests: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            rsvp: true,
            checkedInAt: true,
            seatVerified: true,
            category: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return res.json({ orders });
  } catch (error: any) {
    console.error('listEventTicketOrders', error);
    return res.status(500).json({ error: 'Impossible de charger les commandes.' });
  }
}
