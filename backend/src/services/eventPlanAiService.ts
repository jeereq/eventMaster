import { MarketplaceBookingStatus, ServiceCategory, VenuePriceUnit } from '@prisma/client';
import { prisma } from '../db';
import { parseListingDetails } from '../utils/listingDetails';
import { coverFromMedia, isServiceRentalCategory, parsePhotoUrls, priceUnitLabel, serviceCategoryLabel } from '../utils/publicVenue';
import { haversineKm, rowUnavailableDates, isRangeAvailable, toDateKey } from '../utils/marketplaceDates';
import { allowedCityPrismaFilter, normalizeAllowedCity, normalizeAllowedCommune } from '../utils/rdcCities';
import { EVENT_PLAN_TYPES, type EventPlanType } from './eventPlanBrief';
import { beverageBudgetAmount, parseBudgetSimulationScope, parseWantedBrandIds, parseWantedDrinkLines, parseWantedSaleUnits, rentalBudgetAmount, type BeverageFocusBrand, type BeverageOrderLine, type BudgetSimulationScope, type BudgetStyle, type WantedSaleUnit } from './eventBudgetCost';
import { getGeminiApiKey, requestGeminiJson } from './geminiJsonClient.ts';
import { requestOpenAiJson } from './openaiJsonClient.ts';
import { buildEventPlanProposals, marketServiceItem, marketVenueItem } from './eventPlannerService';
import { channelPlace, isReferenceChannel, marketEstimateAmount, parsePriceSource, PER_GUEST_SLOTS, priceFreshness } from './marketPriceStats.ts';
import { loadMarketPriceBook } from './marketPriceEstimates';
import { refreshStaleMarketPrices, researchMissingMarketPrices } from './marketPriceResearchService';
import {
  buildBudgetSlots,
  capacityFit,
  composeBudgetPack,
  keepMatchingEventType,
  VENUE_SLOT,
  venueCapacity,
  type MissingLine,
} from './budgetPackComposer.ts';
import {
  keywordHits,
  mergeBySlug,
  parseBudgetWishes,
  placeMatches,
  serviceRelevance,
  type BudgetWishes,
} from './budgetCatalogSearch.ts';

const HOLD_BOOKING_STATUSES: MarketplaceBookingStatus[] = ['REQUESTED', 'ACCEPTED', 'CONFIRMED'];
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 8;
const rateBuckets = new Map<string, { count: number; startedAt: number }>();

type HttpError = Error & { status?: number };

function fail(status: number, message: string): never {
  const error: HttpError = new Error(message);
  error.status = status;
  throw error;
}

function rateLimit(userId: string) {
  const now = Date.now();
  const bucket = rateBuckets.get(userId);
  if (!bucket || now - bucket.startedAt > RATE_WINDOW_MS) {
    rateBuckets.set(userId, { count: 1, startedAt: now });
    return;
  }
  if (bucket.count >= RATE_MAX) {
    fail(429, 'Trop de simulations. Réessayez dans une minute.');
  }
  bucket.count += 1;
}

/** Prix par invité ou par pièce : sans nombre d’invités, le compter une seule fois fausserait le total. */
function needsGuestCount(category: string, priceUnit: string, guestCount: number): boolean {
  return guestCount < 1 && (priceUnit === 'PERSON' || priceUnit === 'QUOTA' || PER_GUEST_SLOTS.has(category));
}

function estimateCost(priceFromFc: number | null, priceUnit: string, guestCount: number): number {
  if (priceFromFc == null || priceFromFc <= 0) return 0;
  if (needsGuestCount(VENUE_SLOT, priceUnit, guestCount)) return 0;
  if ((priceUnit === 'PERSON' || priceUnit === 'QUOTA') && guestCount > 0) {
    return priceFromFc * guestCount;
  }
  return priceFromFc;
}

function snippet(text: string | null | undefined, max = 180): string {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

type CatalogKind = 'venue' | 'trade' | 'rental';

type CatalogRow = {
  slug: string;
  kind: CatalogKind;
  title: string;
  category: string;
  city: string | null;
  commune: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  priceFromFc: number | null;
  estimatedFc: number;
  capacity: number | null;
  travels: boolean | null;
  summary: string;
  amenities: string[];
};

export type EventPlanAiItem = {
  kind: 'venue' | 'service';
  slug: string;
  title: string;
  orgName: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number | null;
  coverUrl: string | null;
  estimatedFc: number;
  detail?: string;
  categoryLabel?: string;
  category?: ServiceCategory;
  href: string;
  capacity?: number | null;
  /** Ligne chiffrée hors catalogue (prix web, Facebook ou réels), avec ses sources et le contrôle du coût. */
  marketEstimate?: unknown;
};

export type EventPlanAiStyleId = 'eco' | 'balanced' | 'comfort';

export type EventPlanAiPackage = {
  id: EventPlanAiStyleId;
  label: string;
  blurb: string;
  summary: string;
  rationale: string;
  warnings: string[];
  estimatedTotalFc: number;
  venue: EventPlanAiItem | null;
  services: EventPlanAiItem[];
  /** Postes cherchés mais absents de la formule, avec la raison. */
  missing?: Array<{ category: string; label: string; reason: string }>;
};

/** Ce que la recherche a compris et trouvé, poste par poste. */
export type EventPlanAiSearchNeed = {
  category: string;
  label: string;
  /** Coché ou écrit par l’organisateur (sinon : poste habituel de ce type d’événement). */
  asked: boolean;
  /** Fiches du catalogue pour ce poste. */
  offers: number;
  source: 'catalog' | 'quote' | 'market' | 'none';
};

export type EventPlanAiResult = {
  catalog: { venues: number; trades: number; rentals: number; widenedCommune?: boolean };
  packages: EventPlanAiPackage[];
  warnings?: string[];
  search?: { needs: EventPlanAiSearchNeed[]; excluded: string[] };
  criteria?: {
    ambiance?: string;
    moment?: string;
    setting?: string;
    neighborhood?: string;
    budgetMinFc?: number | null;
    wantedCategories?: string[];
    wantedBrandIds?: string[];
    wantedSaleUnits?: string[];
    wantedDrinkLines?: BeverageOrderLine[];
    venueAmenities?: string[];
  };
};

const AI_STYLES: Array<{ id: EventPlanAiStyleId; label: string; blurb: string }> = [
  { id: 'eco', label: 'Économique', blurb: 'Le moins cher qui tient dans l’enveloppe. Chaises et boissons restent chiffrées.' },
  { id: 'balanced', label: 'Équilibré', blurb: 'Répartition proche de votre projet, options si le budget le permet.' },
  { id: 'comfort', label: 'Confort', blurb: 'Le plus complet dans l’enveloppe, options incluses.' },
];

function scopeBlurb(scope: BudgetSimulationScope, style: { id: EventPlanAiStyleId; blurb: string }): string {
  if (scope === 'rentals') {
    if (style.id === 'eco') return 'Les locations les moins chères. Chaises et vaisselle restent chiffrées par invité.';
    if (style.id === 'comfort') return 'Plus de matériels, dans l’enveloppe.';
    return 'Locations utiles au nombre d’invités, si le budget le permet.';
  }
  if (scope === 'services') {
    if (style.id === 'eco') return 'Les métiers les moins chers qui tiennent dans l’enveloppe.';
    if (style.id === 'comfort') return 'Plus de métiers, dans l’enveloppe.';
    return 'Métiers proches de votre projet, options si le budget le permet.';
  }
  return style.blurb;
}

function drinkCriteriaNote(brandIds: string[], saleUnits: WantedSaleUnit[]): string {
  if (brandIds.length) {
    return saleUnits.length
      ? 'Boissons : une ligne par marque choisie, quantité adaptée aux invités et aux conditionnements choisis.'
      : 'Boissons : une ligne par marque choisie, quantité adaptée aux invités, au conditionnement le moins cher.';
  }
  return saleUnits.length
    ? 'Boissons : tarif le plus bas de chaque famille, dans les conditionnements choisis, sans filtre de ville.'
    : 'Boissons : quantité, marque et tarif le plus bas du catalogue, sans filtre de ville.';
}

async function loadFocusBrands(brandIds: string[]): Promise<BeverageFocusBrand[]> {
  if (!brandIds.length) return [];
  const rows = await prisma.beverageBrand.findMany({
    where: { id: { in: brandIds }, isActive: true },
    select: { id: true, name: true, kind: true },
  });
  return rows;
}

async function loadDrinkOffers(guests: number, brandIds: string[], saleUnits: WantedSaleUnit[], allowWithoutGuests = false) {
  if (guests < 1 && !allowWithoutGuests) return [];
  const rows = await prisma.vendorBeveragePrice.findMany({
    where: {
      isAvailable: true,
      ...(saleUnits.length ? { unitKind: { in: saleUnits } } : {}),
      brand: { isActive: true, ...(brandIds.length ? { id: { in: brandIds } } : {}) },
    },
    select: {
      unitKind: true,
      quantity: true,
      unitLabel: true,
      priceFc: true,
      promoPriceFc: true,
      promoEndsAt: true,
      brand: { select: { id: true, name: true, kind: true, imageUrl: true } },
    },
  });
  return rows.map((row) => ({
    kind: row.brand.kind,
    brandId: row.brand.id,
    brandName: row.brand.name,
    unitKind: row.unitKind,
    imageUrl: row.brand.imageUrl,
    quantity: row.quantity,
    unitLabel: row.unitLabel,
    priceFc: row.priceFc,
    promoPriceFc: row.promoPriceFc,
    promoEndsAt: row.promoEndsAt,
  }));
}

function budgetStyleOf(id: EventPlanAiStyleId): BudgetStyle {
  if (id === 'eco') return 'cheap';
  if (id === 'comfort') return 'comfort';
  return 'balanced';
}

function parseEventType(value: unknown): EventPlanType {
  return typeof value === 'string' && EVENT_PLAN_TYPES.includes(value as EventPlanType)
    ? value as EventPlanType
    : 'private';
}

function scoreVenue(
  amenities: string[],
  opts: { venueAmenities: string[]; setting: string; neighborhood: string },
  neighborhood?: string | null,
): number {
  let score = 0;
  if (opts.venueAmenities.length) {
    score += opts.venueAmenities.filter((id) => amenities.includes(id)).length * 4;
  }
  if (opts.setting === 'outdoor' && amenities.includes('garden')) score += 5;
  if (opts.setting === 'indoor' && amenities.includes('garden')) score -= 1;
  if (placeMatches(neighborhood, opts.neighborhood)) score += 6;
  return score;
}

function distanceFromOrigin(
  origin: { lat: number; lng: number } | null,
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): number | null {
  if (!origin || latitude == null || longitude == null) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return Math.round(haversineKm(origin.lat, origin.lng, latitude, longitude) * 10) / 10;
}

function placeRank(
  neighborhood: string | null | undefined,
  wantedNeighborhood: string,
  distanceKm: number | null,
): number {
  let rank = 0;
  if (placeMatches(neighborhood, wantedNeighborhood)) rank += 40;
  if (distanceKm != null) rank += Math.max(0, 30 - distanceKm);
  return rank;
}

type CatalogHit = CatalogRow & { item: EventPlanAiItem; relevance: number; wishHits: number; eventMatch: 'exact' | 'unknown' | 'no' };

function eventMatch(eventTypes: string[], eventType: string): 'exact' | 'unknown' | 'no' {
  if (!eventTypes.length) return 'unknown';
  return eventTypes.includes(eventType) ? 'exact' : 'no';
}

async function loadCatalog(opts: {
  city: string;
  commune: string;
  destinationCommune: string;
  dateKey: string;
  guestCount: number;
  wantedCategories: string[];
  venueAmenities: string[];
  setting: string;
  neighborhood: string;
  origin: { lat: number; lng: number } | null;
  eventType: EventPlanType;
  /** Envies écrites librement, déjà analysées. */
  wishes: BudgetWishes;
  /** Postes à chercher : cherchés en plus des fiches récentes. */
  targetCategories: string[];
}): Promise<{
  venues: CatalogHit[];
  services: CatalogHit[];
  /** Fiches écartées car déjà réservées à cette date, par poste. */
  booked: Record<string, number>;
}> {
  const cityFilter = allowedCityPrismaFilter(opts.city);
  const communeFilter = opts.commune
    ? { commune: { contains: opts.commune, mode: 'insensitive' as const } }
    : {};
  // Les fiches bloquées par un administrateur ne doivent jamais remonter dans une simulation.
  const visibleVenue = { isPublic: true, isBlockedByAdmin: false, tenant: { vendorProfile: { isBlockedByAdmin: false } } };
  const visibleService = { isPublic: true, isBlockedByAdmin: false, vendorProfile: { isBlockedByAdmin: false } };
  // Salles trop petites écartées dès la requête, pour ne pas gaspiller la limite sur des fiches inutilisables.
  const capacityFilter = opts.guestCount
    ? {
      OR: [
        { room: { capacity: { gte: opts.guestCount } } },
        { quotaMax: { gte: opts.guestCount } },
        // Capacité jamais renseignée : la salle reste proposée, « à confirmer ».
        { room: { OR: [{ capacity: null }, { capacity: 0 }] }, OR: [{ quotaMax: null }, { quotaMax: 0 }] },
      ],
    }
    : {};
  const serviceInclude = {
    vendorProfile: { select: { displayName: true } },
    tenant: { select: { name: true, marketplaceUnavailableDates: true } },
    bookings: {
      where: { status: { in: HOLD_BOOKING_STATUSES } },
      select: { eventDate: true, eventEndDate: true },
    },
  };
  const wantedEnum = opts.targetCategories.filter((id): id is ServiceCategory =>
    (Object.values(ServiceCategory) as string[]).includes(id));

  const [venueRows, recentServiceRows, targetedServiceRows] = await Promise.all([
    prisma.venueListing.findMany({
      where: { ...visibleVenue, ...communeFilter, AND: [cityFilter, capacityFilter] },
      include: {
        room: { select: { name: true, capacity: true, description: true } },
        tenant: { select: { name: true, marketplaceUnavailableDates: true, vendorProfile: { select: { displayName: true } } } },
        bookings: {
          where: { status: { in: HOLD_BOOKING_STATUSES } },
          select: { eventDate: true, eventEndDate: true },
        },
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: 120,
    }),
    prisma.serviceOffering.findMany({
      where: { ...visibleService, ...cityFilter, ...communeFilter },
      include: serviceInclude,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: 120,
    }),
    // Les catégories demandées sont cherchées à part : un DJ publié il y a longtemps reste trouvable
    // même si 120 fiches plus récentes d’autres métiers existent.
    wantedEnum.length
      ? prisma.serviceOffering.findMany({
        where: { ...visibleService, ...cityFilter, ...communeFilter, category: { in: wantedEnum } },
        include: serviceInclude,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        take: Math.min(240, 16 * wantedEnum.length),
      })
      : Promise.resolve([]),
  ]);
  const serviceRows = mergeBySlug(targetedServiceRows, recentServiceRows);

  const booked: Record<string, number> = {};
  const available = <T extends { blockedDates?: unknown; tenant?: { marketplaceUnavailableDates?: unknown } | null; bookings?: Array<{ eventDate: Date; eventEndDate?: Date | null }> }>(
    rows: T[],
    categoryOf: (row: T) => string,
  ) => {
    if (!opts.dateKey) return rows;
    return rows.filter((row) => {
      if (isRangeAvailable(rowUnavailableDates(row), opts.dateKey, opts.dateKey)) return true;
      const category = categoryOf(row);
      booked[category] = (booked[category] || 0) + 1;
      return false;
    });
  };

  const venues = keepMatchingEventType(available(venueRows, () => VENUE_SLOT)
    .map((row) => {
      const capacity = venueCapacity(row.room.capacity, row.quotaMax);
      const extra = parseListingDetails(row.details);
      const photos = parsePhotoUrls(row.photos);
      const orgName = row.tenant.vendorProfile?.displayName || row.tenant.name;
      const estimatedFc = estimateCost(row.priceFromFc, row.priceUnit, opts.guestCount);
      const distanceKm = distanceFromOrigin(opts.origin, row.latitude, row.longitude);
      const item: EventPlanAiItem = {
        kind: 'venue',
        slug: row.slug,
        title: row.headline || row.room.name,
        orgName,
        location: [row.neighborhood, row.commune, row.city].filter(Boolean).join(', '),
        latitude: row.latitude,
        longitude: row.longitude,
        distanceKm,
        coverUrl: coverFromMedia(photos),
        estimatedFc,
        categoryLabel: 'Salle',
        href: `/dashboard/catalogue/salles/${row.slug}`,
        capacity,
        detail: [
          capacity ? `${capacity} places` : 'Capacité à confirmer',
          row.priceFromFc && row.priceFromFc > 0
            ? `${Math.round(row.priceFromFc).toLocaleString('fr-FR')} FC ${priceUnitLabel(row.priceUnit as VenuePriceUnit)}`
            : '',
        ].filter(Boolean).join(' · ') || undefined,
      };
      const catalog: CatalogRow = {
        slug: row.slug,
        kind: 'venue',
        title: item.title,
        category: VENUE_SLOT,
        city: row.city,
        commune: row.commune,
        neighborhood: row.neighborhood,
        latitude: row.latitude,
        longitude: row.longitude,
        distanceKm,
        priceFromFc: row.priceFromFc,
        estimatedFc,
        capacity,
        travels: null,
        summary: snippet(extra.description || row.room.description),
        amenities: extra.amenities.slice(0, 10),
      };
      const hits = keywordHits([item.title, row.room.name, extra.description, row.room.description, ...extra.amenities], opts.wishes.keywords);
      return {
        ...catalog,
        item,
        wishHits: hits,
        eventMatch: eventMatch(extra.eventTypes, opts.eventType),
        relevance: scoreVenue(extra.amenities, opts, row.neighborhood)
          + placeRank(row.neighborhood, opts.neighborhood, distanceKm)
          + Math.min(5, hits) * 6
          + capacityFit(capacity, opts.guestCount)
          + (extra.eventTypes.includes(opts.eventType) ? 10 : 0),
      };
    }))
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 28);

  const services = keepMatchingEventType(available(serviceRows, (row) => row.category).map((row) => {
    const extra = parseListingDetails(row.details);
    const photos = parsePhotoUrls(row.photos);
    const rental = isServiceRentalCategory(row.category);
    const priced = rentalBudgetAmount({
      category: row.category,
      priceUnit: row.priceUnit,
      priceFromFc: row.priceFromFc,
      promoPriceFc: row.promoPriceFc,
      promoEndsAt: row.promoEndsAt,
      guestCount: opts.guestCount,
      deliveryMode: row.deliveryMode,
      deliveryPriceFc: row.deliveryPriceFc,
      details: row.details,
      destinationCommune: opts.destinationCommune,
    });
    const perGuestOnly = needsGuestCount(row.category, row.priceUnit, opts.guestCount);
    const estimatedFc = perGuestOnly ? 0 : priced?.amountFc ?? 0;
    const distanceKm = distanceFromOrigin(opts.origin, row.latitude, row.longitude);
    const item: EventPlanAiItem = {
      kind: 'service',
      slug: row.slug,
      title: row.title,
      orgName: row.vendorProfile.displayName || row.tenant.name,
      location: [row.neighborhood, row.commune, row.city].filter(Boolean).join(', '),
      latitude: row.latitude,
      longitude: row.longitude,
      distanceKm,
      coverUrl: coverFromMedia(photos),
      estimatedFc,
      detail: perGuestOnly && priced ? `${priced.note}. Indiquez le nombre d’invités` : priced?.note,
      category: row.category,
      categoryLabel: serviceCategoryLabel(row.category),
      href: rental
        ? `/dashboard/catalogue/locations/${row.slug}`
        : `/dashboard/catalogue/prestataires/${row.slug}`,
    };
    const catalog: CatalogRow = {
      slug: row.slug,
      kind: rental ? 'rental' : 'trade',
      title: row.title,
      category: row.category,
      city: row.city,
      commune: row.commune,
      neighborhood: row.neighborhood,
      latitude: row.latitude,
      longitude: row.longitude,
      distanceKm,
      priceFromFc: row.priceFromFc,
      estimatedFc,
      capacity: null,
      travels: Boolean(row.travels),
      summary: snippet(extra.description || row.description),
      amenities: extra.amenities.slice(0, 8),
    };
    const texts = [row.title, extra.description, row.description, ...extra.amenities];
    const relevance = serviceRelevance({
      category: row.category,
      texts,
      checkedCategories: opts.wantedCategories,
      wishes: opts.wishes,
      place: placeRank(row.neighborhood, opts.neighborhood, distanceKm)
        + (extra.eventTypes.includes(opts.eventType) ? 10 : 0),
    });
    return { ...catalog, item, relevance, wishHits: keywordHits(texts, opts.wishes.keywords), eventMatch: eventMatch(extra.eventTypes, opts.eventType) };
  }));

  // Tri par pertinence (catégories cochées, envies, mots-clés, proximité) AVANT de couper la liste.
  const rankedServices = [...services].sort((left, right) => right.relevance - left.relevance);

  // Au plus 10 fiches par poste : un métier très représenté ne chasse plus les autres de la liste.
  const perCategory = new Map<string, number>();
  const kept = rankedServices.filter((row) => {
    const count = perCategory.get(row.category) || 0;
    perCategory.set(row.category, count + 1);
    return count < 10;
  });
  const trades = kept.filter((row) => row.kind === 'trade').slice(0, 60);
  const rentals = kept.filter((row) => row.kind === 'rental').slice(0, 50);
  return { venues, services: [...trades, ...rentals], booked };
}

/** Packs chiffrés uniquement avec les prix web ou Facebook validés, au format du simulateur IA. */
async function externalSourcePlan(
  body: Record<string, unknown>,
  scope: {
    budgetScope: BudgetSimulationScope;
    includeVenue: boolean;
    includeTrades: boolean;
    includeRentals: boolean;
    selectedCategories: string[];
  },
  criteria: EventPlanAiResult['criteria'],
): Promise<EventPlanAiResult> {
  const slots = scope.selectedCategories.length
    ? Object.fromEntries(scope.selectedCategories.map((category) => [category, 'required']))
    : undefined;
  const plan = await buildEventPlanProposals({
    ...body,
    budgetScope: scope.budgetScope,
    includeVenue: scope.includeVenue ? 'yes' : 'no',
    ...(slots ? { slots } : {}),
  });
  const keep = (item: { category?: string }) => {
    if (!item.category) return true;
    const rental = isServiceRentalCategory(item.category);
    return rental ? scope.includeRentals : scope.includeTrades;
  };
  const packages: EventPlanAiPackage[] = plan.packages.map((pack) => {
    const services = pack.services.filter(keep);
    const total = (pack.venue?.estimatedFc || 0) + services.reduce((sum, item) => sum + item.estimatedFc, 0);
    return {
      id: pack.id as EventPlanAiStyleId,
      label: pack.label,
      blurb: pack.blurb,
      summary: `${services.length + (pack.venue ? 1 : 0)} ligne${services.length + (pack.venue ? 1 : 0) > 1 ? 's' : ''} chiffrée${services.length + (pack.venue ? 1 : 0) > 1 ? 's' : ''} avec les prix trouvés ${channelPlace(isReferenceChannel(plan.priceSource) ? plan.priceSource : 'web')}.`,
      rationale: '',
      warnings: [...pack.notes, ...pack.missing.map((slot) => slot.reason)],
      estimatedTotalFc: total,
      venue: pack.venue,
      services,
    };
  });
  return {
    catalog: { venues: 0, trades: 0, rentals: 0 },
    packages,
    warnings: packages.every((pack) => !pack.venue && !pack.services.length)
      ? [`Aucun prix trouvé ${channelPlace(isReferenceChannel(plan.priceSource) ? plan.priceSource : 'web')} pour ces lignes. Réessayez plus tard ou choisissez une autre source.`]
      : [],
    criteria,
  };
}

async function askPlannerJson(system: string, user: string): Promise<Record<string, unknown>> {
  if (getGeminiApiKey()) {
    try {
      const parsed = await requestGeminiJson({
        system,
        userText: user,
        temperature: 0.55,
        timeoutMs: 45_000,
        failMessage: 'Gemini n’a pas renvoyé de packs utilisables.',
      });
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch (error) {
      console.warn('[eventPlanAi] Gemini failed, falling back to OpenAI:', (error as Error)?.message);
    }
  }
  return askOpenAi(system, user);
}

async function askOpenAi(system: string, user: string): Promise<Record<string, unknown>> {
  if (!String(process.env.OPENAI_API_KEY || '').trim()) {
    return { packages: [] };
  }
  try {
    const parsed = await requestOpenAiJson({
      system,
      userText: user,
      temperature: 0.55,
      timeoutMs: 45_000,
      failMessage: 'OpenAI n’a pas renvoyé de packs utilisables.',
    });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { packages: [] };
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    console.warn('Simulation IA fetch fallback to heuristic:', (error as Error)?.message);
    return { packages: [] };
  }
}

export async function simulateEventPlanAi(userId: string, body: Record<string, unknown>): Promise<EventPlanAiResult> {
  rateLimit(userId);
  const eventType = parseEventType(body.eventType);
  const city = normalizeAllowedCity(body.city) || '';
  const commune = normalizeAllowedCommune(city || undefined, body.commune) || '';
  const guestCount = Number(body.guestCount);
  const guests = Number.isFinite(guestCount) && guestCount > 0 ? Math.round(guestCount) : 0;
  const budgetMaxFc = Number(body.budgetMaxFc);
  const budget = Number.isFinite(budgetMaxFc) && budgetMaxFc > 0 ? Math.round(budgetMaxFc) : 0;
  const dateKey = toDateKey(String(body.eventDate || '')) || '';
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '';
  const budgetScope = parseBudgetSimulationScope(body.budgetScope);
  const includeVenue = budgetScope === 'complete' && body.includeVenue !== false;
  const includeTrades = budgetScope === 'services' || (budgetScope === 'complete' && body.includeTrades !== false);
  const includeRentals = budgetScope === 'rentals' || (budgetScope === 'complete' && body.includeRentals !== false);
  const keepVenueSlug = typeof body.keepVenueSlug === 'string' ? body.keepVenueSlug.trim() : '';
  const keepServiceSlugs = Array.isArray(body.keepServiceSlugs)
    ? body.keepServiceSlugs.filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    : [];
  const neighborhood = typeof body.neighborhood === 'string' ? body.neighborhood.trim().slice(0, 80) : '';
  const originLat = Number(body.latitude);
  const originLng = Number(body.longitude);
  const origin = Number.isFinite(originLat) && Number.isFinite(originLng)
    && originLat >= -90 && originLat <= 90 && originLng >= -180 && originLng <= 180
    && !(Math.abs(originLat) < 0.01 && Math.abs(originLng) < 0.01)
    ? { lat: originLat, lng: originLng }
    : null;
  const ambiance = typeof body.ambiance === 'string' ? body.ambiance.trim().slice(0, 32) : '';
  const moment = typeof body.moment === 'string' ? body.moment.trim().slice(0, 32) : '';
  const setting = typeof body.setting === 'string' ? body.setting.trim().slice(0, 32) : '';
  const budgetMinRaw = Number(body.budgetMinFc);
  const budgetMinFc = Number.isFinite(budgetMinRaw) && budgetMinRaw > 0 ? Math.round(budgetMinRaw) : 0;
  const wantedCategories = Array.isArray(body.wantedCategories)
    ? body.wantedCategories.filter((value): value is string => typeof value === 'string' && value.trim().length > 0).slice(0, 40)
    : [];
  const drinksInScope = budgetScope === 'complete' || budgetScope === 'drinks';
  const wantedDrinkLines = drinksInScope ? parseWantedDrinkLines(body.wantedDrinkLines) : [];
  const wantedBrandIds = drinksInScope
    ? parseWantedBrandIds([...(Array.isArray(body.wantedBrandIds) ? body.wantedBrandIds : []), ...wantedDrinkLines.map((line) => line.brandId)])
    : [];
  const wantedSaleUnits = drinksInScope
    ? (wantedDrinkLines.length
      ? parseWantedSaleUnits(wantedDrinkLines.map((line) => line.unitKind))
      : parseWantedSaleUnits(body.wantedSaleUnits))
    : [];
  const selectedCategories = wantedCategories.filter((id) => {
    if (budgetScope === 'drinks') return false;
    if (budgetScope === 'services') return !isServiceRentalCategory(id);
    if (budgetScope === 'rentals') return isServiceRentalCategory(id);
    return true;
  });
  const venueAmenities = Array.isArray(body.venueAmenities)
    ? body.venueAmenities.filter((value): value is string => typeof value === 'string' && value.trim().length > 0).slice(0, 10)
    : [];
  const criteria = {
    ambiance: ambiance || undefined,
    moment: moment || undefined,
    setting: setting || undefined,
    neighborhood: neighborhood || undefined,
    budgetMinFc: budgetMinFc || null,
    wantedCategories,
    wantedBrandIds,
    wantedSaleUnits,
    wantedDrinkLines,
    venueAmenities,
  };

  // Source web, Facebook ou Instagram : pas de catalogue ni d’IA de choix, chaque ligne vient des prix trouvés sur ce canal.
  const priceSource = parsePriceSource(body.priceSource);
  if (isReferenceChannel(priceSource)) {
    return externalSourcePlan(body, {
      budgetScope,
      includeVenue,
      includeTrades,
      includeRentals,
      selectedCategories,
    }, criteria);
  }

  if (budgetScope === 'drinks') {
    const drinkOffers = await loadDrinkOffers(guests, wantedBrandIds, wantedSaleUnits, wantedDrinkLines.length > 0);
    const focusBrands = await loadFocusBrands(wantedBrandIds);
    const packages = AI_STYLES.map((style) => {
      const drinks = beverageBudgetAmount(drinkOffers, guests, eventType, budgetStyleOf(style.id), focusBrands, wantedDrinkLines);
      const warnings = drinks
        ? [drinkCriteriaNote(wantedBrandIds, wantedSaleUnits)]
        : [guests < 1
          ? 'Indiquez le nombre d’invités pour chiffrer les boissons.'
          : wantedSaleUnits.length
            ? 'Aucun tarif publié pour ces conditionnements.'
            : 'Aucun tarif publié pour ce type d’événement.'];
      return {
        id: style.id,
        label: style.label,
        blurb: wantedBrandIds.length
          ? (style.id === 'eco'
            ? 'Quantités sobres pour chaque marque choisie.'
            : style.id === 'comfort'
              ? 'Quantités plus généreuses pour chaque marque choisie.'
              : 'Quantités courantes pour chaque marque choisie.')
          : (style.id === 'eco'
            ? 'Quantités les plus sobres, au conditionnement le moins cher.'
            : style.id === 'comfort'
              ? 'Quantités plus généreuses, au tarif le plus bas de chaque famille.'
              : 'Quantités courantes, au tarif le plus bas de chaque famille.'),
        summary: drinks
          ? (wantedBrandIds.length
            ? 'Chaque marque choisie indique la quantité adaptée et le prix.'
            : 'Chaque famille indique la marque, la quantité et le prix unitaire.')
          : 'Simulation des boissons uniquement.',
        rationale: '',
        warnings,
        estimatedTotalFc: drinks?.amountFc || 0,
        venue: null,
        services: drinks ? drinks.lines.map((line) => ({
          kind: 'service' as const,
          slug: line.slug,
          title: line.title,
          orgName: 'Catalogue EventMaster',
          location: '',
          coverUrl: line.imageUrl,
          estimatedFc: line.amountFc,
          categoryLabel: line.categoryLabel,
          href: '/marketplace/boissons',
          detail: line.detail,
        })) : [],
      };
    });
    return {
      catalog: { venues: 0, trades: 0, rentals: 0 },
      packages,
      criteria,
    };
  }

  // Envies écrites librement : catégories demandées (« un DJ, des chaises… »), écartées (« sans tente ») et mots-clés.
  const wishes = parseBudgetWishes(prompt);
  const scopedWishes: BudgetWishes = {
    ...wishes,
    categories: wishes.categories.filter((id) => (isServiceRentalCategory(id) ? includeRentals : includeTrades)),
  };
  const slots = buildBudgetSlots({
    eventType,
    scope: budgetScope,
    includeVenue,
    includeTrades,
    includeRentals,
    checked: selectedCategories,
    wishes: scopedWishes,
  });
  const searchCategories = slots.map((slot) => slot.category).filter((id) => id !== VENUE_SLOT);

  const catalogOpts = {
    city,
    commune,
    destinationCommune: commune,
    dateKey,
    guestCount: guests,
    wantedCategories,
    venueAmenities,
    setting,
    neighborhood,
    origin,
    eventType,
    wishes: scopedWishes,
    targetCategories: searchCategories,
  };

  const catalogWarnings: string[] = [];
  let widenedCommune = false;
  let catalog = await loadCatalog(catalogOpts);
  if (commune) {
    // Élargissement ciblé : on ne va chercher dans toute la ville que ce qui manque dans la commune
    // (salle absente, ou catégorie demandée sans aucune fiche), au lieu d’attendre que tout soit vide.
    const emptyCommune = !catalog.venues.length && !catalog.services.length;
    const missingVenue = includeVenue && !catalog.venues.length;
    const found = new Set(catalog.services.map((row) => row.category));
    const missingCategories = searchCategories.filter((id) => !found.has(id));
    if (emptyCommune || missingVenue || missingCategories.length) {
      const wide = await loadCatalog({ ...catalogOpts, commune: '' });
      const where = city || 'toute la ville';
      if (emptyCommune) {
        catalog = wide;
        if (wide.venues.length || wide.services.length) {
          widenedCommune = true;
          catalogWarnings.push(
            `La commune « ${commune} » n’avait pas assez de fiches publiques : recherche élargie à ${where}.`,
          );
        }
      } else {
        if (missingVenue && wide.venues.length) {
          catalog = { ...catalog, venues: wide.venues, booked: { ...wide.booked, ...catalog.booked } };
          widenedCommune = true;
          catalogWarnings.push(`Aucune salle publiée dans la commune « ${commune} » : salles de ${where} proposées.`);
        }
        const extra = wide.services.filter((row) => missingCategories.includes(row.category));
        if (extra.length) {
          catalog = { ...catalog, services: mergeBySlug(catalog.services, extra) };
          widenedCommune = true;
          const labels = [...new Set(extra.map((row) => serviceCategoryLabel(row.category as ServiceCategory)))];
          catalogWarnings.push(
            `${labels.slice(0, 4).join(', ')} : rien dans la commune « ${commune} », fiches de ${where} ajoutées.`,
          );
        }
      }
    }
  }
  if (neighborhood) {
    const inQuarter = catalog.services.filter((row) => row.kind !== 'venue'
      && placeMatches(row.neighborhood, neighborhood));
    if (!inQuarter.length) {
      catalogWarnings.push(
        `Aucun prestataire publié dans le quartier « ${neighborhood} ». Les fiches de la commune restent proposées.`,
      );
    }
  }
  const searched = new Set(slots.map((slot) => slot.category));
  const compact = [...(includeVenue ? catalog.venues : []), ...catalog.services.filter((row) => {
    // L’IA ne voit que les postes cherchés : ni métier hors sujet, ni poste refusé (« sans DJ »).
    return searched.has(row.category) || keepServiceSlugs.includes(row.slug);
  })].map((row) => ({
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    category: row.category,
    city: row.city,
    commune: row.commune,
    neighborhood: row.neighborhood,
    latitude: row.latitude,
    longitude: row.longitude,
    distanceKm: row.distanceKm,
    estimatedFc: row.estimatedFc,
    capacity: row.capacity,
    travels: row.travels,
    summary: row.summary,
    amenities: row.amenities,
  }));

  const system = [
    'Tu es l’assistant EventMaster (Kinshasa et Lubumbashi).',
    'Tu ne proposes QUE des fiches dont le slug est dans le catalogue JSON fourni. N’invente jamais de slug, de prix ou de prestataire.',
    'Réponds uniquement en JSON : { "packages": [ { "id": "eco"|"balanced"|"comfort", "summary": string, "rationale": string, "venueSlug": string|null, "serviceSlugs": string[], "warnings": string[] } ] }.',
    'Propose EXACTEMENT 3 packs distincts : eco (sobre, moins cher), balanced (compromis), comfort (plus complet).',
    'Chaque pack : au plus 1 salle, métiers et locations cohérents. Varie les slugs entre packs quand le catalogue le permet.',
    'Si un budget est donné, chaque pack vise un total estimé inférieur ou égal. Sinon, explique-le dans warnings.',
    'Préfère le même quartier et la commune. Si distanceKm est présent, préfère les fiches les plus proches. Si keepVenueSlug est fourni, utilise-le pour les 3 packs.',
    'Si ambiance, moment, intérieur/extérieur, quartier ou prestations souhaitées sont fournis, oriente les packs dessus sans inventer de fiches.',
    'Si un budget min est donné, évite les packs trop en dessous sauf le pack économique.',
    'neededCategories liste les postes à couvrir : choisis la fiche la plus fidèle aux envies pour chacun, si le catalogue le permet. N’ajoute jamais une catégorie de excludedNeeds.',
  ].join(' ');

  const user = JSON.stringify({
    brief: {
      eventType,
      city: city || null,
      commune: commune || null,
      guestCount: guests || null,
      budgetMaxFc: budget || null,
      eventDate: dateKey || null,
      prompt: prompt || null,
      includeVenue,
      includeTrades,
      includeRentals,
      keepVenueSlug: keepVenueSlug || null,
      keepServiceSlugs,
      ...criteria,
      neededCategories: searchCategories,
      excludedNeeds: scopedWishes.excluded,
    },
    catalog: compact,
  });

  // Prix du marché pour les postes sans offre chiffrée. Source « Tout » : on cherche aussi en ligne, en direct,
  // pendant que l’IA lit le catalogue, pour ne pas allonger l’attente.
  const pricedCategories = new Set([...(includeVenue ? catalog.venues : []), ...catalog.services]
    .filter((row) => row.estimatedFc > 0)
    .map((row) => row.category));
  const marketSlot = (category: string) => (category === VENUE_SLOT ? 'venue' : category);
  const loadBook = async () => {
    const book = await loadMarketPriceBook(city, priceSource);
    if (priceSource !== 'all') return book;
    const unpriced = slots.filter((slot) => slot.required && !pricedCategories.has(slot.category)).map((slot) => marketSlot(slot.category));
    const guestHint = guests || undefined;
    const stale = unpriced.filter((slot) => priceFreshness(book.get(slot)) === 'stale');
    if (stale.length) refreshStaleMarketPrices({ city, slots: stale, channel: 'web', guestHint });
    const absent = unpriced.filter((slot) => priceFreshness(book.get(slot)) === 'missing');
    if (!absent.length) return book;
    const found = await researchMissingMarketPrices({ city, slots: absent, channel: 'web', guestHint });
    return found > 0 ? loadMarketPriceBook(city, priceSource) : book;
  };
  const [ai, book] = await Promise.all([
    compact.length ? askPlannerJson(system, user) : Promise.resolve({} as Record<string, unknown>),
    loadBook(),
  ]);
  const rawPackages = Array.isArray(ai.packages) ? ai.packages : [];

  const drinkOffers = budgetScope === 'complete' ? await loadDrinkOffers(guests, wantedBrandIds, wantedSaleUnits, wantedDrinkLines.length > 0) : [];
  const focusBrands = budgetScope === 'complete' ? await loadFocusBrands(wantedBrandIds) : [];
  const drinksChosen = wantedBrandIds.length > 0 || wantedDrinkLines.length > 0;

  const slotLabel = (category: string) => (category === VENUE_SLOT ? 'Salle' : serviceCategoryLabel(category as ServiceCategory));
  const money = (amount: number) => `${Math.round(amount).toLocaleString('fr-FR')} FC`;
  const offers = [...(includeVenue ? catalog.venues : []), ...catalog.services];
  const keep = [
    ...(includeVenue ? catalog.venues.filter((row) => row.slug === keepVenueSlug) : []),
    ...catalog.services.filter((row) => keepServiceSlugs.includes(row.slug) && (row.kind === 'rental' ? includeRentals : includeTrades)),
  ];
  const estimate = (category: string, style: BudgetStyle, capFc: number) => {
    const stat = book.get(marketSlot(category));
    const priced = stat ? marketEstimateAmount(stat, guests, style, capFc) : null;
    return stat && priced ? { ...priced, stat } : null;
  };
  const missingReason = (line: MissingLine): string => {
    if (line.reason === 'budget') {
      return `à partir de ${money(line.fromFc || 0)}, au-dessus de ce qui reste dans le budget.`;
    }
    const busy = catalog.booked[line.category] || 0;
    if (busy) return `${busy} offre${busy > 1 ? 's' : ''} trouvée${busy > 1 ? 's' : ''}, déjà réservée${busy > 1 ? 's' : ''} à cette date.`;
    if (!guests && book.get(marketSlot(line.category))) return 'indiquez le nombre d’invités pour le chiffrer.';
    return `aucune offre publiée à ${city || 'Kinshasa ou Lubumbashi'}, et pas encore de prix du marché.`;
  };

  let foundLines = 0;
  const used = new Set<string>();
  const floors = new Map<string, number>();
  const packages = AI_STYLES.map((style, index): EventPlanAiPackage => {
    const raw = rawPackages.find((row) => row && typeof row === 'object' && (row as { id?: string }).id === style.id)
      || rawPackages[index];
    const row = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const suggested = new Set([row.venueSlug, ...(Array.isArray(row.serviceSlugs) ? row.serviceSlugs : [])]
      .filter((value): value is string => typeof value === 'string'));
    const budgetStyle = budgetStyleOf(style.id);

    // Des boissons choisies par l’organisateur comptent toujours. Sinon elles ne doivent pas vider le budget.
    const drinksFor = (drinkStyle: BudgetStyle) => (budgetScope === 'complete'
      ? beverageBudgetAmount(drinkOffers, guests, eventType, drinkStyle, focusBrands, wantedDrinkLines)
      : null);
    const drinksFit = (amount: number) => drinksChosen || !budget || amount <= budget * 0.3;
    let drinks = drinksFor(budgetStyle);
    if (drinks && !drinksFit(drinks.amountFc)) drinks = drinksFor('cheap');
    const droppedDrinksFc = drinks && !drinksFit(drinks.amountFc) ? drinks.amountFc : 0;
    if (droppedDrinksFc) drinks = null;

    const { lines, missing } = composeBudgetPack({
      style: budgetStyle,
      scope: budgetScope,
      slots,
      offers,
      estimate,
      budgetFc: budget,
      committedFc: drinks?.amountFc || 0,
      keep,
      suggested,
      used,
      floors,
    });

    foundLines += lines.length;

    const warnings: string[] = [];
    let venue: EventPlanAiItem | null = null;
    const services: EventPlanAiItem[] = [];
    for (const line of lines) {
      const market = line.estimate;
      floors.set(line.category, line.amountFc);
      let item: EventPlanAiItem;
      if (line.offer) {
        used.add(line.offer.slug);
        item = line.offer.item;
        if (line.offer.estimatedFc <= 0) {
          item = {
            ...item,
            estimatedFc: line.amountFc,
            detail: [item.detail || 'Prix à demander', market ? `compté au prix du marché : ${market.note}` : 'non compté dans le total'].join(', '),
          };
          if (!market) warnings.push(`${slotLabel(line.category)} : prix non compté dans le total, à demander au prestataire.`);
        }
      } else if (market) {
        item = line.category === VENUE_SLOT
          ? marketVenueItem(market.stat, market)
          : marketServiceItem(line.category as ServiceCategory, market.stat, market);
        if (line.tooExpensiveFc) {
          warnings.push(`${slotLabel(line.category)} : l’offre la moins chère du catalogue est à ${money(line.tooExpensiveFc)}. Un prix du marché plus bas est utilisé.`);
        }
      } else continue;
      if (line.category === VENUE_SLOT) venue = item;
      else services.push(item);
    }
    const marketCount = lines.filter((line) => !line.offer).length;
    if (marketCount) {
      warnings.push(`${marketCount} poste${marketCount > 1 ? 's' : ''} au prix du marché, faute d’offre adaptée au catalogue. À confirmer auprès d’un prestataire.`);
    }
    if (venue && guests && !venue.capacity && !venue.marketEstimate) warnings.push('Salle : capacité à confirmer avec le propriétaire.');

    if (drinks) {
      for (const line of drinks.lines) {
        services.push({
          kind: 'service',
          slug: line.slug,
          title: line.title,
          orgName: 'Catalogue EventMaster',
          location: '',
          coverUrl: line.imageUrl,
          estimatedFc: line.amountFc,
          categoryLabel: line.categoryLabel,
          href: '/marketplace/boissons',
          detail: line.detail,
        });
      }
      warnings.push(drinkCriteriaNote(wantedBrandIds, wantedSaleUnits));
    }
    const estimatedTotalFc = (venue?.estimatedFc || 0) + services.reduce((sum, item) => sum + item.estimatedFc, 0);
    if (budget && estimatedTotalFc > budget) {
      warnings.push(`Estimation ${money(estimatedTotalFc)} au-dessus du budget ${money(budget)}.`);
    }

    // Le texte de l’IA n’est gardé que s’il décrit exactement les fiches retenues.
    const chosen = lines.flatMap((line) => (line.offer ? [line.offer.slug] : []));
    const faithful = marketCount === 0 && chosen.length === suggested.size && chosen.every((slug) => suggested.has(slug));
    const text = (value: unknown, max: number) => (faithful && typeof value === 'string' ? value.trim().slice(0, max) : '');
    const count = lines.length;
    return {
      id: style.id,
      label: style.label,
      blurb: scopeBlurb(budgetScope, style),
      summary: text(row.summary, 400)
        || `${count} poste${count > 1 ? 's' : ''} chiffré${count > 1 ? 's' : ''}${marketCount === count ? ' au prix du marché' : marketCount ? `, dont ${marketCount} au prix du marché` : ' avec le catalogue EventMaster'}.`,
      rationale: text(row.rationale, 1200),
      warnings,
      estimatedTotalFc,
      venue,
      services,
      missing: [
        ...missing.map((line) => ({ category: line.category, label: slotLabel(line.category), reason: missingReason(line) })),
        ...(droppedDrinksFc
          ? [{ category: 'BEVERAGES', label: 'Boissons', reason: `environ ${money(droppedDrinksFc)}, plus de 30 % du budget. Non comptées.` }]
          : []),
      ],
    };
  });

  // Des boissons seules ne répondent pas à la demande : mieux vaut le dire, sans débiter de jeton.
  if (!foundLines) {
    const where = [commune, city || 'Kinshasa ou Lubumbashi'].filter(Boolean).join(', ');
    fail(404, `Aucune offre ni prix du marché trouvé pour cette demande (${where}). Choisissez une autre commune, une autre date ou d’autres postes.`);
  }

  if (catalogWarnings.length) {
    for (const pack of packages) {
      pack.warnings = [...catalogWarnings, ...pack.warnings];
    }
  }

  const needs = slots.filter((slot) => slot.required).map((slot): EventPlanAiSearchNeed => {
    const count = offers.filter((row) => row.category === slot.category).length;
    const market = Boolean(estimate(slot.category, 'cheap', Number.POSITIVE_INFINITY));
    return {
      category: slot.category,
      label: slotLabel(slot.category),
      asked: slot.asked,
      offers: count,
      source: pricedCategories.has(slot.category) ? 'catalog' : market ? 'market' : count ? 'quote' : 'none',
    };
  });

  return {
    catalog: {
      venues: catalog.venues.length,
      trades: catalog.services.filter((row) => row.kind === 'trade').length,
      rentals: catalog.services.filter((row) => row.kind === 'rental').length,
      widenedCommune: widenedCommune || undefined,
    },
    packages,
    warnings: catalogWarnings.length ? catalogWarnings : undefined,
    search: {
      needs,
      excluded: scopedWishes.excluded.filter((id) => !searched.has(id)).map(slotLabel),
    },
    criteria,
  };
}
