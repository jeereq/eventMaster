import { MarketplaceBookingStatus, ServiceCategory, VenuePriceUnit } from '@prisma/client';
import { prisma } from '../db';
import { parseListingDetails } from '../utils/listingDetails';
import { parsePhotoUrls, coverFromMedia, isServiceRentalCategory, priceUnitLabel, RENTAL_CATEGORIES, serviceCategoryLabel } from '../utils/publicVenue';
import { normalizeAllowedCity, normalizeAllowedCommune } from '../utils/rdcCities';
import { isRangeAvailable, rowUnavailableDates } from '../utils/marketplaceDates';
import {
  EVENT_PLAN_TYPES,
  parseEventPlanInput,
  type EventPlanType,
  type FavoriteMode,
  type ParsedEventPlanInput,
  type SlotPriority,
} from './eventPlanBrief';
import { loadMarketPriceBook, type MarketPriceBook } from './marketPriceEstimates';
import { refreshStaleMarketPrices, researchChannelLabel, researchMissingMarketPrices } from './marketPriceResearchService';
import { isReferenceChannel, marketEstimateAmount, marketEstimateSlug, parsePriceSource, priceFreshness, type PriceSource, type MarketEstimateCheck, type MarketEstimatePriced, type MarketPriceStat, type MarketSourceLink } from './marketPriceStats.ts';
import { foldText } from './budgetCatalogSearch.ts';
import { beverageBudgetAmount, parseBudgetSimulationScope, parseWantedBrandIds, parseWantedDrinkLines, parseWantedSaleUnits, rentalBudgetAmount, type BeverageFocusBrand, type BudgetSimulationScope, type WantedSaleUnit } from './eventBudgetCost';

export { EVENT_PLAN_TYPES, type EventPlanType };

type PackSlot = { category: ServiceCategory; share: number; required: boolean; flex: boolean };
type PackStyle = 'cheap' | 'balanced' | 'comfort';

const EVENT_PACKS: Record<EventPlanType, { venueShare: number; required: Array<{ category: ServiceCategory; share: number }>; optional: Array<{ category: ServiceCategory; share: number }> }> = {
  wedding: {
    venueShare: 0.38,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'PHOTOGRAPHY', share: 0.1 },
      { category: 'DJ', share: 0.08 },
      { category: 'DECORATION', share: 0.1 },
    ],
    optional: [
      { category: 'VIDEO', share: 0.06 },
      { category: 'FLORIST', share: 0.05 },
      { category: 'MC', share: 0.04 },
      { category: 'RENTAL_CLOTHING_WOMEN', share: 0.05 },
      { category: 'RENTAL_CAR', share: 0.05 },
      { category: 'RENTAL_CHAIRS', share: 0.08 },
      { category: 'RENTAL_TENT', share: 0.04 },
    ],
  },
  birthday: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'DJ', share: 0.14 },
      { category: 'DECORATION', share: 0.1 },
    ],
    optional: [
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'RENTAL_CLOTHING_CHILD', share: 0.06 },
      { category: 'RENTAL_CHAIRS', share: 0.08 },
    ],
  },
  corporate: {
    venueShare: 0.42,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'MC', share: 0.08 },
    ],
    optional: [
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'VIDEO', share: 0.07 },
      { category: 'TRANSPORT', share: 0.06 },
      { category: 'RENTAL_CHAIRS', share: 0.06 },
      { category: 'RENTAL_AV', share: 0.05 },
    ],
  },
  gala: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.26 },
      { category: 'DJ', share: 0.08 },
      { category: 'DECORATION', share: 0.1 },
      { category: 'MC', share: 0.06 },
    ],
    optional: [
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'VIDEO', share: 0.06 },
      { category: 'RENTAL_CLOTHING_MEN', share: 0.05 },
      { category: 'RENTAL_CLOTHING_WOMEN', share: 0.05 },
      { category: 'RENTAL_CHAIRS', share: 0.08 },
    ],
  },
  religious: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.26 },
      { category: 'DECORATION', share: 0.12 },
    ],
    optional: [
      { category: 'TRANSPORT', share: 0.08 },
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'MC', share: 0.05 },
      { category: 'RENTAL_CHAIRS', share: 0.06 },
    ],
  },
  private: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'DJ', share: 0.12 },
    ],
    optional: [
      { category: 'DECORATION', share: 0.1 },
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'RENTAL_CHAIRS', share: 0.06 },
    ],
  },
  shooting: {
    venueShare: 0.35,
    required: [
      { category: 'PHOTOGRAPHY', share: 0.28 },
      { category: 'VIDEO', share: 0.18 },
    ],
    optional: [
      { category: 'DECORATION', share: 0.1 },
      { category: 'OTHER', share: 0.08 },
    ],
  },
};

const STYLE_VENUE_FACTOR: Record<PackStyle, number> = {
  cheap: 0.78,
  balanced: 1,
  comfort: 1.22,
};

const HOLD_BOOKING_STATUSES: MarketplaceBookingStatus[] = ['REQUESTED', 'ACCEPTED', 'CONFIRMED'];

type Scored<T> = T & {
  cost: number;
  match: 'exact' | 'unknown';
  favorite: boolean;
  amenityScore: number;
};

type MissingSlot = {
  slot: 'venue' | 'beverages' | ServiceCategory;
  label: string;
  reason: string;
};

function formatFc(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FC`;
}

function estimateCost(
  priceFromFc: number | null,
  priceUnit: string,
  guestCount: number,
  extra?: {
    category?: string;
    promoPriceFc?: number | null;
    promoEndsAt?: Date | string | null;
    deliveryMode?: string | null;
    deliveryPriceFc?: number | null;
    details?: unknown;
    destinationCommune?: string | null;
  },
): { amountFc: number; note: string } | null {
  if (extra?.category) {
    return rentalBudgetAmount({
      category: extra.category,
      priceUnit,
      priceFromFc,
      promoPriceFc: extra.promoPriceFc,
      promoEndsAt: extra.promoEndsAt,
      guestCount,
      deliveryMode: extra.deliveryMode,
      deliveryPriceFc: extra.deliveryPriceFc,
      details: extra.details,
      destinationCommune: extra.destinationCommune,
    });
  }
  if (priceFromFc == null || priceFromFc <= 0) return null;
  if ((priceUnit === 'PERSON' || priceUnit === 'QUOTA') && guestCount > 0) {
    return { amountFc: priceFromFc * guestCount, note: `${guestCount} × ${formatFc(priceFromFc)}` };
  }
  return { amountFc: priceFromFc, note: formatFc(priceFromFc) };
}

function eventMatch(details: unknown, eventType: string): 'exact' | 'unknown' | 'no' {
  const types = parseListingDetails(details).eventTypes;
  if (!types.length) return 'unknown';
  return types.includes(eventType) ? 'exact' : 'no';
}

function amenityScore(details: unknown, wanted: string[]): number {
  if (!wanted.length) return 0;
  const have = new Set(parseListingDetails(details).amenities);
  return wanted.reduce((sum, id) => sum + (have.has(id) ? 1 : 0), 0);
}

function hasAllAmenities(details: unknown, wanted: string[]): boolean {
  if (!wanted.length) return true;
  const have = new Set(parseListingDetails(details).amenities);
  return wanted.every((id) => have.has(id));
}

function sortCandidates<T extends { cost: number; favorite: boolean; match: 'exact' | 'unknown'; amenityScore: number }>(
  items: T[],
  budget: number,
  style: PackStyle,
  favoriteMode: FavoriteMode,
): T[] {
  return items.slice().sort((a, b) => {
    if (favoriteMode === 'force') {
      const fav = Number(b.favorite) - Number(a.favorite);
      if (fav) return fav;
    }
    const amenities = b.amenityScore - a.amenityScore;
    if (amenities) return amenities;
    if (style === 'cheap') {
      const cost = a.cost - b.cost;
      if (cost) return cost;
    } else if (style === 'comfort') {
      const cost = b.cost - a.cost;
      if (cost) return cost;
    } else {
      const target = budget * 0.85;
      const diff = Math.abs(a.cost - target) - Math.abs(b.cost - target);
      if (diff) return diff;
    }
    const match = Number(b.match === 'exact') - Number(a.match === 'exact');
    if (match) return match;
    if (favoriteMode === 'ignore') return 0;
    return Number(b.favorite) - Number(a.favorite);
  });
}

function pickForBudget<T extends { slug: string; cost: number; favorite: boolean; match: 'exact' | 'unknown'; amenityScore: number }>(
  items: T[],
  budget: number,
  style: PackStyle,
  excludeSlugs: Set<string>,
  favoriteMode: FavoriteMode,
): { item: T; reused: boolean } | null {
  const affordable = items.filter((item) => item.cost <= budget);
  if (!affordable.length) return null;
  const fresh = affordable.filter((item) => !excludeSlugs.has(item.slug));
  const pool = fresh.length ? affordable.filter((item) => !excludeSlugs.has(item.slug)) : affordable;
  if (favoriteMode === 'force') {
    const favorites = pool.filter((item) => item.favorite);
    const forced = sortCandidates(favorites, budget, style, favoriteMode)[0];
    if (forced) return { item: forced, reused: excludeSlugs.has(forced.slug) };
  }
  const picked = sortCandidates(pool, budget, style, favoriteMode)[0];
  if (!picked) return null;
  return { item: picked, reused: excludeSlugs.has(picked.slug) };
}

function missingReason<T extends { cost: number }>(
  pool: T[],
  budget: number,
  label: string,
): string {
  if (!pool.length) return `Aucune offre « ${label} » pour ce type d’événement.`;
  if (!pool.some((item) => item.cost <= budget)) {
    return `Aucune offre « ${label} » sous ${formatFc(budget)}.`;
  }
  return `Aucune autre offre « ${label} » pour ce pack.`;
}

type VenueItem = {
  kind: 'venue';
  slug: string;
  title: string;
  orgName: string;
  city: string | null;
  location: string;
  coverUrl: string | null;
  priceFromFc: number | null;
  priceUnitLabel: string;
  estimatedFc: number;
  capacity: number | null;
  detail?: string;
  href: string;
  favorite: boolean;
  match: 'exact' | 'unknown';
  reused: boolean;
  alternatives: PlanItem[];
  marketEstimate?: MarketEstimateInfo;
};

/** Ligne chiffrée avec un prix du marché, faute d’offre sur la marketplace. */
type MarketEstimateInfo = {
  source: MarketPriceStat['source'];
  unit: MarketPriceStat['unit'];
  lowFc: number;
  typicalFc: number;
  highFc: number;
  city: string;
  sampleCount?: number;
  reviewedAt?: string | null;
  /** Pages web d’où vient le prix (source « reference »). */
  sources?: MarketSourceLink[];
  channel?: 'web' | 'facebook' | 'instagram';
  /** false : prix publié automatiquement, pas encore relu par EventMaster. */
  adminReviewed?: boolean;
  rationale?: string;
  model?: string;
  searchQueries?: string[];
  unitFc: number;
  quantity: number;
  /** Contrôle du coût : calcul, fourchette et fraîcheur de la référence. */
  check: MarketEstimateCheck;
};

type ServiceItem = {
  kind: 'service';
  slug: string;
  title: string;
  category: ServiceCategory;
  categoryLabel: string;
  orgName: string;
  city: string | null;
  location: string;
  coverUrl: string | null;
  priceFromFc: number | null;
  priceUnitLabel: string;
  estimatedFc: number;
  href: string;
  detail?: string;
  favorite: boolean;
  match: 'exact' | 'unknown';
  reused: boolean;
  alternatives: PlanItem[];
  marketEstimate?: MarketEstimateInfo;
};

type PlanItem = VenueItem | ServiceItem;

function marketInfo(stat: MarketPriceStat, priced: MarketEstimatePriced): MarketEstimateInfo {
  return {
    unitFc: priced.unitFc,
    quantity: priced.quantity,
    check: priced.check,
    ...(stat.sources?.length ? { sources: stat.sources } : {}),
    ...(stat.channel ? { channel: stat.channel } : {}),
    ...(stat.adminReviewed !== undefined ? { adminReviewed: stat.adminReviewed } : {}),
    ...(stat.rationale ? { rationale: stat.rationale } : {}),
    ...(stat.model ? { model: stat.model } : {}),
    ...(stat.searchQueries?.length ? { searchQueries: stat.searchQueries } : {}),
    source: stat.source,
    unit: stat.unit,
    lowFc: stat.lowFc,
    typicalFc: stat.typicalFc,
    highFc: stat.highFc,
    city: stat.city,
    ...(stat.sampleCount != null ? { sampleCount: stat.sampleCount } : {}),
    ...(stat.reviewedAt !== undefined ? { reviewedAt: stat.reviewedAt } : {}),
  };
}

function marketVenueItem(stat: MarketPriceStat, priced: MarketEstimatePriced): VenueItem {
  return {
    kind: 'venue',
    slug: marketEstimateSlug('venue'),
    title: 'Salle (estimation marché)',
    orgName: 'Hors marketplace',
    city: stat.city || null,
    location: '',
    coverUrl: null,
    priceFromFc: priced.unitFc,
    priceUnitLabel: stat.unit === 'PERSON' ? 'par invité' : 'Estimation',
    estimatedFc: priced.amountFc,
    capacity: null,
    detail: priced.note,
    href: '/dashboard/catalogue?hub=explore',
    favorite: false,
    match: 'unknown',
    reused: false,
    alternatives: [],
    marketEstimate: marketInfo(stat, priced),
  };
}

function marketServiceItem(
  category: ServiceCategory,
  stat: MarketPriceStat,
  priced: MarketEstimatePriced,
): ServiceItem {
  const label = serviceCategoryLabel(category);
  return {
    kind: 'service',
    slug: marketEstimateSlug(category),
    title: `${label} (estimation marché)`,
    category,
    categoryLabel: label,
    orgName: 'Hors marketplace',
    city: stat.city || null,
    location: '',
    coverUrl: null,
    priceFromFc: priced.unitFc,
    priceUnitLabel: stat.unit === 'PERSON' ? 'par invité' : 'Estimation',
    estimatedFc: priced.amountFc,
    href: '/dashboard/catalogue?hub=explore',
    detail: priced.note,
    favorite: false,
    match: 'unknown',
    reused: false,
    alternatives: [],
    marketEstimate: marketInfo(stat, priced),
  };
}

function formatMarketGap(label: string, stat: MarketPriceStat, guests: number): string {
  const low = stat.unit === 'PERSON' ? stat.lowFc * Math.max(1, guests) : stat.lowFc;
  return `Aucune offre « ${label} » sur la marketplace. Prix du marché estimé à partir de ${formatFc(low)}, au-dessus de l’enveloppe.`;
}

function serializeVenue(listing: Scored<{
  slug: string;
  headline: string | null;
  city: string | null;
  commune: string | null;
  neighborhood: string | null;
  priceFromFc: number | null;
  priceUnit: VenuePriceUnit;
  photos: unknown;
  room: { name: string; capacity: number | null };
  tenant: { name: string; vendorProfile: { displayName: string } | null };
}>, cost: number, extras?: { reused?: boolean }): VenueItem {
  const photos = parsePhotoUrls(listing.photos);
  return {
    kind: 'venue',
    slug: listing.slug,
    title: listing.headline || listing.room.name,
    orgName: listing.tenant.vendorProfile?.displayName || listing.tenant.name,
    city: listing.city,
    location: [listing.neighborhood, listing.commune, listing.city].filter(Boolean).join(', '),
    coverUrl: coverFromMedia(photos),
    priceFromFc: listing.priceFromFc,
    priceUnitLabel: priceUnitLabel(listing.priceUnit),
    estimatedFc: cost,
    capacity: listing.room.capacity,
    detail: [
      listing.room.capacity ? `${listing.room.capacity} places` : '',
      listing.priceFromFc && listing.priceFromFc > 0
        ? `${formatFc(listing.priceFromFc)} ${priceUnitLabel(listing.priceUnit)}`
        : '',
    ].filter(Boolean).join(' · ') || undefined,
    href: `/dashboard/catalogue/salles/${listing.slug}`,
    favorite: listing.favorite,
    match: listing.match,
    reused: Boolean(extras?.reused),
    alternatives: [],
  };
}

function serializeService(offering: Scored<{
  slug: string;
  title: string;
  category: ServiceCategory;
  city: string | null;
  commune: string | null;
  neighborhood: string | null;
  priceFromFc: number | null;
  priceUnit: VenuePriceUnit;
  photos: unknown;
  vendorProfile: { displayName: string };
  tenant: { name: string };
  budgetNote?: string;
}>, cost: number, extras?: { reused?: boolean }): ServiceItem {
  const photos = parsePhotoUrls(offering.photos);
  return {
    kind: 'service',
    slug: offering.slug,
    title: offering.title,
    category: offering.category,
    categoryLabel: serviceCategoryLabel(offering.category),
    orgName: offering.vendorProfile.displayName || offering.tenant.name,
    city: offering.city,
    location: [offering.neighborhood, offering.commune, offering.city].filter(Boolean).join(', '),
    coverUrl: coverFromMedia(photos),
    priceFromFc: offering.priceFromFc,
    priceUnitLabel: priceUnitLabel(offering.priceUnit),
    estimatedFc: cost,
    detail: offering.budgetNote,
    href: isServiceRentalCategory(offering.category)
      ? `/dashboard/catalogue/locations/${offering.slug}`
      : `/dashboard/catalogue/prestataires/${offering.slug}`,
    favorite: offering.favorite,
    match: offering.match,
    reused: Boolean(extras?.reused),
    alternatives: [],
  };
}

function attachAlternatives<T extends { slug: string; cost: number; favorite: boolean; match: 'exact' | 'unknown'; amenityScore: number }>(
  serialized: PlanItem,
  pool: T[],
  budget: number,
  style: PackStyle,
  serialize: (item: T, cost: number) => PlanItem,
  exclude: Set<string>,
  favoriteMode: FavoriteMode,
  limit = 3,
): PlanItem {
  const alternatives = sortCandidates(
    pool.filter((item) => item.cost <= budget && item.slug !== serialized.slug && !exclude.has(item.slug)),
    budget,
    style,
    favoriteMode,
  )
    .slice(0, limit)
    .map((item) => ({ ...serialize(item, item.cost), alternatives: [] }));
  return { ...serialized, alternatives };
}

function templateShare(eventType: EventPlanType, key: string): number {
  const template = EVENT_PACKS[eventType];
  if (key === 'venue') return template.venueShare * 100;
  const slot = [...template.required, ...template.optional].find((item) => item.category === key);
  return (slot?.share || 0.08) * 100;
}

const SEATED_RENTAL_SHARE = 0.12;
const OTHER_RENTAL_SHARE = 0.08;

function slotsForScope(scope: BudgetSimulationScope, slots: PackSlot[], eventType: EventPlanType): PackSlot[] {
  if (scope === 'drinks') return [];
  if (scope === 'rentals') {
    const rentals = slots.filter((slot) => isServiceRentalCategory(slot.category));
    if (rentals.length) return rentals;
    return RENTAL_CATEGORIES.map((category) => ({
      category,
      share: category === 'RENTAL_CHAIRS' || category === 'RENTAL_TABLEWARE' ? SEATED_RENTAL_SHARE : OTHER_RENTAL_SHARE,
      required: false,
      flex: category === 'RENTAL_CHAIRS' || category === 'RENTAL_TABLEWARE',
    }));
  }
  if (scope === 'services') {
    const trades = slots.filter((slot) => !isServiceRentalCategory(slot.category));
    if (trades.length) return trades;
    return EVENT_PACKS[eventType].required
      .filter((slot) => !isServiceRentalCategory(slot.category))
      .map((slot) => ({
        category: slot.category,
        share: slot.share,
        required: true,
        flex: false,
      }));
  }
  return slots;
}

function scopeBlurb(scope: BudgetSimulationScope, style: PackStyle, fallback: string): string {
  if (scope === 'drinks') {
    if (style === 'cheap') return 'Quantités les plus sobres, au conditionnement le moins cher.';
    if (style === 'comfort') return 'Quantités plus généreuses, au tarif le plus bas de chaque famille.';
    return 'Quantités courantes, au tarif le plus bas de chaque famille.';
  }
  if (scope === 'rentals') {
    if (style === 'cheap') return 'Les locations les moins chères. Chaises et vaisselle restent chiffrées par invité.';
    if (style === 'comfort') return 'Plus de matériels, dans l’enveloppe.';
    return 'Locations utiles au nombre d’invités, si le budget le permet.';
  }
  if (scope === 'services') {
    if (style === 'cheap') return 'Les métiers les moins chers qui tiennent dans l’enveloppe.';
    if (style === 'comfort') return 'Plus de métiers, dans l’enveloppe.';
    return 'Métiers proches de votre brief, options si le budget le permet.';
  }
  return fallback;
}

function resolveSlots(input: ParsedEventPlanInput): PackSlot[] {
  const template = EVENT_PACKS[input.eventType];
  const hasCustomSlots = Object.keys(input.slots).length > 0;
  if (!hasCustomSlots && input.legacyCategories) {
    return input.legacyCategories.map((category) => ({
      category,
      share: (template.required.find((slot) => slot.category === category)?.share
        || template.optional.find((slot) => slot.category === category)?.share
        || 0.08),
      required: true,
      flex: input.flexSlots.includes(category) || category === 'RENTAL_CHAIRS' || category === 'RENTAL_TABLEWARE',
    }));
  }
  if (!hasCustomSlots) {
    return [
      ...template.required.map((slot) => ({ ...slot, required: true })),
      ...template.optional.map((slot) => ({ ...slot, required: false })),
    ].map((slot) => ({
      category: slot.category,
      share: slot.share,
      required: slot.required,
      flex: input.flexSlots.includes(slot.category) || slot.category === 'RENTAL_CHAIRS' || slot.category === 'RENTAL_TABLEWARE',
    }));
  }
  return (Object.entries(input.slots) as Array<[ServiceCategory, SlotPriority]>)
    .filter(([, priority]) => priority !== 'excluded')
    .map(([category, priority]) => ({
      category,
      share: (input.shares[category] || templateShare(input.eventType, category)) / 100,
      required: priority === 'required',
      flex: input.flexSlots.includes(category) || category === 'RENTAL_CHAIRS' || category === 'RENTAL_TABLEWARE',
    }));
}

function resolveVenueShare(input: ParsedEventPlanInput, serviceSlots: PackSlot[]): number {
  if (input.includeVenue === 'no') return 0;
  if (input.shares.venue != null) return input.shares.venue / 100;
  const template = EVENT_PACKS[input.eventType].venueShare;
  const raw = [template, ...serviceSlots.map((slot) => slot.share)];
  const total = raw.reduce((sum, value) => sum + value, 0) || 1;
  return template / total;
}

function renormalizeShares(venueShare: number, slots: PackSlot[]): { venueShare: number; slots: PackSlot[] } {
  const total = venueShare + slots.reduce((sum, slot) => sum + slot.share, 0) || 1;
  return {
    venueShare: venueShare / total,
    slots: slots.map((slot) => ({ ...slot, share: slot.share / total })),
  };
}

const listingInclude = {
  room: { select: { name: true, capacity: true } },
  tenant: { select: { name: true, marketplaceUnavailableDates: true, vendorProfile: { select: { displayName: true } } } },
  bookings: {
    where: { status: { in: HOLD_BOOKING_STATUSES } },
    select: { eventDate: true, eventEndDate: true },
  },
} as const;

const offeringInclude = {
  vendorProfile: { select: { displayName: true } },
  tenant: { select: { name: true, marketplaceUnavailableDates: true } },
  bookings: {
    where: { status: { in: HOLD_BOOKING_STATUSES } },
    select: { eventDate: true, eventEndDate: true },
  },
} as const;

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

export async function buildEventPlanProposals(body: Record<string, unknown> & {
  favoriteSlugs?: Array<{ kind: string; slug: string }>;
}) {
  const parsed = parseEventPlanInput(body);
  const budgetScope = parseBudgetSimulationScope(body.budgetScope);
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
  const input = budgetScope === 'complete' ? parsed : { ...parsed, includeVenue: 'no' as const };
  // Web, Facebook ou Instagram : on ne lit pas le catalogue, chaque ligne vient des prix trouvés sur ce canal.
  const priceSource: PriceSource = parsePriceSource(body.priceSource);
  const externalOnly = isReferenceChannel(priceSource);
  const externalLabel = isReferenceChannel(priceSource) ? researchChannelLabel(priceSource) : 'web';
  const includeDrinksNote = budgetScope === 'complete' || budgetScope === 'drinks';
  const city = normalizeAllowedCity(input.city) || '';
  const commune = city ? (normalizeAllowedCommune(city, input.commune) || '') : '';
  const guests = input.guestCount;
  const favoriteVenues = new Set(
    (body.favoriteSlugs || []).filter((item) => item.kind === 'venue').map((item) => item.slug),
  );
  const favoriteServices = new Set(
    (body.favoriteSlugs || []).filter((item) => item.kind === 'service').map((item) => item.slug),
  );

  const relaxed: { commune?: boolean; city?: boolean; eventType?: boolean; availability?: boolean } = {};
  const serviceSlotsRaw = slotsForScope(budgetScope, resolveSlots(input), input.eventType);
  const { venueShare, slots: serviceSlots } = renormalizeShares(
    resolveVenueShare(input, serviceSlotsRaw),
    serviceSlotsRaw,
  );

  const loadCatalog = async (cityFilter: string) => {
    const [listings, offerings] = await Promise.all([
      prisma.venueListing.findMany({
        where: {
          isPublic: true,
          isBlockedByAdmin: false,
          tenant: { vendorProfile: { isBlockedByAdmin: false } },
          ...(cityFilter ? { city: cityFilter } : {}),
          ...(guests ? { room: { capacity: { gte: guests } } } : {}),
        },
        include: listingInclude,
        take: 400,
      }),
      prisma.serviceOffering.findMany({
        where: {
          isPublic: true,
          isBlockedByAdmin: false,
          vendorProfile: { isBlockedByAdmin: false },
          ...(cityFilter ? { city: cityFilter } : {}),
        },
        include: offeringInclude,
        take: 400,
      }),
    ]);
    return { listings, offerings };
  };

  let { listings, offerings } = externalOnly
    ? { listings: [] as Awaited<ReturnType<typeof loadCatalog>>['listings'], offerings: [] as Awaited<ReturnType<typeof loadCatalog>>['offerings'] }
    : await loadCatalog(city);
  if (!externalOnly && !listings.length && !offerings.length && city && (input.matchMode === 'widen' || input.missingStrategy === 'widen_city')) {
    const broader = await loadCatalog('');
    listings = broader.listings;
    offerings = broader.offerings;
    relaxed.city = true;
  }

  const dateKey = input.eventDate || '';
  const rankVenues = (rows: typeof listings, opts: { commune: string; date: boolean; type: 'strict' | 'unknown' | 'any'; amenities: boolean }) => (
    rows.flatMap((listing) => {
      if (opts.commune && foldText(listing.commune) !== foldText(opts.commune)) return [];
      if (opts.date && dateKey) {
        const unavailable = rowUnavailableDates(listing);
        if (!isRangeAvailable(unavailable, dateKey, dateKey)) return [];
      }
      const match = eventMatch(listing.details, input.eventType);
      if (opts.type === 'strict' && match !== 'exact') return [];
      if (opts.type === 'unknown' && match === 'no') return [];
      if (opts.amenities && input.amenityMode === 'blocking' && !hasAllAmenities(listing.details, input.venueAmenities)) return [];
      const priced = estimateCost(listing.priceFromFc, listing.priceUnit, guests);
      if (priced == null) return [];
      return [{
        ...listing,
        cost: priced.amountFc,
        match: match === 'no' ? 'unknown' as const : match,
        favorite: input.favoriteMode === 'ignore' ? false : favoriteVenues.has(listing.slug),
        amenityScore: input.venueAmenities.length ? amenityScore(listing.details, input.venueAmenities) : 0,
      }];
    })
  );

  const rankServices = (rows: typeof offerings, opts: { commune: string; date: boolean; type: 'strict' | 'unknown' | 'any' }) => (
    rows.flatMap((offering) => {
      if (opts.commune && foldText(offering.commune) !== foldText(opts.commune)) return [];
      if (opts.date && dateKey) {
        const unavailable = rowUnavailableDates(offering);
        if (!isRangeAvailable(unavailable, dateKey, dateKey)) return [];
      }
      const match = eventMatch(offering.details, input.eventType);
      if (opts.type === 'strict' && match !== 'exact') return [];
      if (opts.type === 'unknown' && match === 'no') return [];
      const priced = estimateCost(offering.priceFromFc, offering.priceUnit, guests, {
        category: offering.category,
        promoPriceFc: offering.promoPriceFc,
        promoEndsAt: offering.promoEndsAt,
        deliveryMode: offering.deliveryMode,
        deliveryPriceFc: offering.deliveryPriceFc,
        details: offering.details,
        destinationCommune: commune,
      });
      if (priced == null) return [];
      return [{
        ...offering,
        cost: priced.amountFc,
        budgetNote: priced.note,
        match: match === 'no' ? 'unknown' as const : match,
        favorite: input.favoriteMode === 'ignore' ? false : favoriteServices.has(offering.slug),
        amenityScore: 0,
      }];
    })
  );

  const widen = input.matchMode === 'widen' || input.missingStrategy === 'widen_city';
  let rankedVenues = rankVenues(listings, {
    commune,
    date: Boolean(dateKey),
    type: input.matchMode === 'exact' ? 'strict' : 'unknown',
    amenities: true,
  });
  let rankedServices = rankServices(offerings, {
    commune,
    date: Boolean(dateKey),
    type: input.matchMode === 'exact' ? 'strict' : 'unknown',
  });

  if (commune && widen && (!rankedVenues.length || !rankedServices.length)) {
    rankedVenues = rankVenues(listings, { commune: '', date: Boolean(dateKey), type: 'unknown', amenities: true });
    rankedServices = rankServices(offerings, { commune: '', date: Boolean(dateKey), type: 'unknown' });
    relaxed.commune = true;
  }
  if (dateKey && widen && (!rankedVenues.length || !rankedServices.length)) {
    rankedVenues = rankVenues(listings, { commune: relaxed.commune ? '' : commune, date: false, type: 'unknown', amenities: true });
    rankedServices = rankServices(offerings, { commune: relaxed.commune ? '' : commune, date: false, type: 'unknown' });
    relaxed.availability = true;
  }
  if (widen && (!rankedVenues.length || !rankedServices.length)) {
    rankedVenues = rankVenues(listings, { commune: '', date: false, type: 'any', amenities: false });
    rankedServices = rankServices(offerings, { commune: '', date: false, type: 'any' });
    relaxed.eventType = true;
  }

  // Prix du marché (réservations réelles, prix trouvés en ligne) pour les lignes sans aucune offre.
  let liveFound = 0;
  let marketBook: MarketPriceBook | null = body.marketEstimates === false && !externalOnly
    ? null
    : await loadMarketPriceBook(city, priceSource);

  // Lignes encore sans prix (ou au prix trop ancien) : recherche en ligne en direct, puis relecture du carnet.
  // Source « Tout » : on cherche sur le web ; web, Facebook ou Instagram : sur ce canal.
  if (marketBook && priceSource !== 'app') {
    const book = marketBook;
    const wanted = [
      ...(input.includeVenue !== 'no' && (externalOnly || !rankedVenues.length) ? ['venue'] : []),
      ...serviceSlots
        .map((slot) => slot.category as string)
        .filter((slot) => externalOnly || !rankedServices.some((service) => service.category === slot)),
    ];
    const channel = isReferenceChannel(priceSource) ? priceSource : 'web';
    const uniqueWanted = [...new Set(wanted)];
    const missingSlots = uniqueWanted.filter((slot) => priceFreshness(book.get(slot)) === 'missing');
    // Prix connus mais anciens : on les garde pour cette simulation et on relance la recherche en arrière-plan,
    // pour que la suivante ait des données à jour sans faire attendre celle-ci.
    const staleSlots = uniqueWanted.filter((slot) => priceFreshness(book.get(slot)) === 'stale');
    if (staleSlots.length) refreshStaleMarketPrices({ city, slots: staleSlots, channel, guestHint: guests || undefined });
    if (missingSlots.length) {
      const found = await researchMissingMarketPrices({
        city,
        slots: missingSlots,
        channel,
        guestHint: guests || undefined,
      });
      if (found > 0) {
        marketBook = await loadMarketPriceBook(city, priceSource);
        liveFound = found;
      }
    }
  }

  const drinkRows = !externalOnly && (budgetScope === 'complete' || budgetScope === 'drinks') && (guests > 0 || wantedDrinkLines.length > 0)
    ? await prisma.vendorBeveragePrice.findMany({
      where: {
        isAvailable: true,
        ...(wantedSaleUnits.length ? { unitKind: { in: wantedSaleUnits } } : {}),
        brand: { isActive: true, ...(wantedBrandIds.length ? { id: { in: wantedBrandIds } } : {}) },
      },
      select: {
        quantity: true,
        unitLabel: true,
        priceFc: true,
        promoPriceFc: true,
        promoEndsAt: true,
        unitKind: true,
        brand: { select: { id: true, name: true, kind: true, imageUrl: true } },
      },
    })
    : [];
  const focusBrands: BeverageFocusBrand[] = wantedBrandIds.length
    ? await prisma.beverageBrand.findMany({
      where: { id: { in: wantedBrandIds }, isActive: true },
      select: { id: true, name: true, kind: true },
    })
    : [];
  const drinkOffers = drinkRows.map((row) => ({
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

  const styles: Array<{ id: string; label: string; style: PackStyle; blurb: string }> = [
    { id: 'eco', label: 'Économique', style: 'cheap', blurb: 'Le moins cher qui tient dans l’enveloppe. Chaises et boissons restent chiffrées, les autres options sont laissées de côté.' },
    { id: 'balanced', label: 'Équilibré', style: 'balanced', blurb: 'Répartition proche de votre brief, options si le budget le permet.' },
    { id: 'comfort', label: 'Confort', style: 'comfort', blurb: 'Le plus complet dans l’enveloppe, options incluses.' },
  ];

  const usedVenueSlugs = new Set<string>();
  const usedServiceSlugs = new Set<string>();
  const envelope = input.spendableFc;
  const favoriteMode = input.favoriteMode;

  const packages = styles.map((style) => {
    const missing: MissingSlot[] = [];
    const notes: string[] = [];
    const items: PlanItem[] = [];
    let total = 0;
    let marketCount = 0;
    const skippedRequired: PackSlot[] = [];

    const addVenue = (requiredVenue: boolean) => {
      if (input.lock?.kind === 'venue') {
        const locked = rankedVenues.find((item) => item.slug === input.lock?.slug);
        if (locked && locked.cost <= envelope) {
          if (input.distinctVenues) usedVenueSlugs.add(locked.slug);
          const serialized = attachAlternatives(
            serializeVenue(locked, locked.cost),
            rankedVenues,
            envelope,
            style.style,
            (item, cost) => serializeVenue(item, cost),
            new Set(),
            favoriteMode,
          );
          items.push(serialized);
          total += locked.cost;
          notes.push('Salle figée depuis votre relance.');
          return;
        }
        notes.push('La salle figée n’est plus disponible dans l’enveloppe.');
      }
      const venueBudget = Math.min(envelope, Math.round(envelope * venueShare * STYLE_VENUE_FACTOR[style.style]));
      const venuePick = pickForBudget(
        rankedVenues,
        venueBudget,
        style.style,
        input.distinctVenues ? usedVenueSlugs : new Set(),
        favoriteMode,
      );
      if (venuePick) {
        if (input.distinctVenues) usedVenueSlugs.add(venuePick.item.slug);
        const serialized = attachAlternatives(
          serializeVenue(venuePick.item, venuePick.item.cost, { reused: venuePick.reused }),
          rankedVenues,
          venueBudget,
          style.style,
          (item, cost) => serializeVenue(item, cost),
          new Set(),
          favoriteMode,
        );
        items.push(serialized);
        total += venuePick.item.cost;
        if (venuePick.reused) notes.push('Même salle qu’un autre pack : pas d’alternative dans le budget.');
        if (venuePick.item.favorite) notes.push('Salle prise parmi vos favoris.');
      } else if (requiredVenue || externalOnly) {
        const stat = !rankedVenues.length ? marketBook?.get('venue') ?? null : null;
        const priced = stat ? marketEstimateAmount(stat, guests, style.style, venueBudget) : null;
        if (stat && priced) {
          items.push(marketVenueItem(stat, priced));
          total += priced.amountFc;
          marketCount += 1;
          return;
        }
        if (!requiredVenue) return;
        missing.push({
          slot: 'venue',
          label: 'Salle',
          reason: stat
            ? formatMarketGap('Salle', stat, guests)
            : externalOnly
              ? `Aucun prix ${externalLabel} trouvé pour « Salle ».`
              : missingReason(rankedVenues, venueBudget, 'Salle'),
        });
      }
    };

    if (input.includeVenue === 'yes') addVenue(true);
    else if (input.includeVenue === 'if_fits') addVenue(false);

    const addSlot = (slot: PackSlot, requiredSlot: boolean, mustPrice = false) => {
      if (input.lock?.kind === 'service' && (input.lock.category === slot.category || (!input.lock.category && items.every((item) => item.kind !== 'service' || item.category !== slot.category)))) {
        const locked = rankedServices.find((item) => item.slug === input.lock?.slug && item.category === slot.category);
        if (locked && (mustPrice || locked.cost <= envelope - total)) {
          usedServiceSlugs.add(locked.slug);
          items.push(attachAlternatives(
            serializeService(locked, locked.cost),
            rankedServices.filter((service) => service.category === slot.category),
            envelope - total,
            style.style,
            (item, cost) => serializeService(item, cost),
            new Set(items.filter((item) => item.kind === 'service').map((item) => item.slug)),
            favoriteMode,
          ));
          total += locked.cost;
          notes.push(`${serviceCategoryLabel(slot.category)} : ligne figée.`);
          return;
        }
      }
      const remaining = Math.max(0, envelope - total);
      if (remaining <= 0 && !mustPrice) {
        if (requiredSlot) {
          missing.push({
            slot: slot.category,
            label: serviceCategoryLabel(slot.category),
            reason: 'Budget déjà consommé par les autres lignes.',
          });
          skippedRequired.push(slot);
        }
        return;
      }
      const cap = mustPrice
        ? Number.POSITIVE_INFINITY
        : slot.flex
          ? remaining
          : Math.min(Math.round(envelope * slot.share * STYLE_VENUE_FACTOR[style.style]), remaining);
      const pool = rankedServices.filter((service) => service.category === slot.category);
      const picked = pickForBudget(pool, cap > 0 ? cap : remaining, style.style, usedServiceSlugs, favoriteMode);
      if (!picked) {
        const label = serviceCategoryLabel(slot.category);
        const stat = !pool.length && (requiredSlot || mustPrice || externalOnly) ? marketBook?.get(slot.category) ?? null : null;
        const priced = stat ? marketEstimateAmount(stat, guests, style.style, cap > 0 ? cap : remaining) : null;
        if (stat && priced) {
          items.push(marketServiceItem(slot.category, stat, priced));
          total += priced.amountFc;
          marketCount += 1;
          return;
        }
        if (mustPrice) notes.push(externalOnly ? `Aucun prix ${externalLabel} trouvé pour « ${label} ».` : `Aucune offre « ${label} » à chiffrer.`);
        if (requiredSlot) {
          missing.push({
            slot: slot.category,
            label,
            reason: stat
              ? formatMarketGap(label, stat, guests)
              : externalOnly
                ? `Aucun prix ${externalLabel} trouvé pour « ${label} ».`
                : missingReason(pool, cap > 0 ? cap : remaining, label),
          });
          skippedRequired.push(slot);
        }
        return;
      }
      usedServiceSlugs.add(picked.item.slug);
      const packExclude = new Set(items.filter((item) => item.kind === 'service').map((item) => item.slug));
      items.push(attachAlternatives(
        serializeService(picked.item, picked.item.cost, { reused: picked.reused }),
        pool,
        remaining,
        style.style,
        (item, cost) => serializeService(item, cost),
        packExclude,
        favoriteMode,
      ));
      total += picked.item.cost;
      if (picked.reused) {
        notes.push(`${serviceCategoryLabel(slot.category)} : même prestataire qu’un autre pack.`);
      }
    };

    const requiredSlots = serviceSlots.filter((slot) => slot.required);
    const optionalSlots = serviceSlots.filter((slot) => !slot.required);

    requiredSlots.forEach((slot) => addSlot(slot, true));

    if (input.missingStrategy === 'reallocate' && skippedRequired.length) {
      notes.push('Part des métiers introuvables réallouée au reste du pack.');
    }

    const seatedSlots = optionalSlots.filter((slot) => slot.category === 'RENTAL_CHAIRS' || slot.category === 'RENTAL_TABLEWARE');
    const laterSlots = optionalSlots.filter((slot) => slot.category !== 'RENTAL_CHAIRS' && slot.category !== 'RENTAL_TABLEWARE');
    seatedSlots.forEach((slot) => addSlot(slot, false, true));

    const includeDrinks = budgetScope === 'complete' || budgetScope === 'drinks';
    const drinks = includeDrinks
      ? beverageBudgetAmount(drinkOffers, guests, input.eventType, style.style, focusBrands, wantedDrinkLines)
      : null;
    if (drinks) {
      for (const line of drinks.lines) {
        items.push({
          kind: 'service',
          slug: line.slug,
          title: line.title,
          category: 'OTHER',
          categoryLabel: line.categoryLabel,
          orgName: 'Catalogue EventMaster',
          city: null,
          location: '',
          coverUrl: line.imageUrl,
          priceFromFc: line.unitPriceFc,
          priceUnitLabel: line.quantityLabel || 'Estimation',
          estimatedFc: line.amountFc,
          href: '/marketplace/boissons',
          detail: line.detail,
          favorite: false,
          match: 'unknown',
          reused: false,
          alternatives: [],
        });
        total += line.amountFc;
      }
      notes.push(drinkCriteriaNote(wantedBrandIds, wantedSaleUnits));
    } else if (budgetScope === 'drinks') {
      missing.push({
        slot: 'beverages',
        label: 'Boissons',
        reason: guests < 1
          ? 'Indiquez le nombre d’invités pour chiffrer les boissons.'
          : wantedSaleUnits.length
            ? 'Aucun tarif publié pour ces conditionnements.'
            : 'Aucun tarif publié pour ce type d’événement.',
      });
    }

    if (style.style !== 'cheap' || budgetScope !== 'complete') {
      laterSlots.forEach((slot) => {
        const remaining = envelope - total;
        const minKeep = style.style === 'balanced' && budgetScope === 'complete'
          ? Math.round(envelope * 0.04)
          : 0;
        if (remaining <= minKeep) return;
        addSlot(slot, false);
      });
    }

    const leftoverFc = Math.max(0, envelope - total);
    const favoriteCount = items.filter((item) => item.favorite).length;
    if (favoriteCount > 0) {
      notes.push(`${favoriteCount} favori${favoriteCount > 1 ? 's' : ''} inclus.`);
    }
    if (guests && items.some((item) => item.kind === 'venue' && item.capacity && item.capacity >= guests)) {
      notes.push(`Salle prévue pour au moins ${guests} invités.`);
    }
    if (input.budgetMinFc > 0 && total < input.budgetMinFc) {
      notes.push(`Sous le budget minimum (${formatFc(input.budgetMinFc)}).`);
    }
    if (input.marginPct > 0) {
      const reservedFc = Math.max(0, input.budgetMaxFc - envelope);
      notes.push(
        `Marge de sécurité ${input.marginPct} % = ${formatFc(reservedFc)} mis de côté · enveloppe utile ${formatFc(envelope)}.`,
      );
    }
    if (!missing.length && leftoverFc > 0) {
      notes.push(`Reste ${formatFc(leftoverFc)} à réallouer ou à garder en marge.`);
    }
    if (externalOnly) {
      notes.push(priceSource === 'facebook'
        ? 'Source choisie : Facebook. Prix trouvés sur des pages Facebook publiques, sans le catalogue.'
        : priceSource === 'instagram'
          ? 'Source choisie : Instagram. Prix trouvés sur des comptes Instagram publics, sans le catalogue.'
          : 'Source choisie : web. Prix trouvés sur internet, sans le catalogue.');
      if (includeDrinksNote) notes.push('Boissons non chiffrées : leurs prix viennent du catalogue EventMaster.');
    } else if (priceSource === 'app') {
      notes.push('Source choisie : base EventMaster (catalogue, réservations et devis réels).');
    }
    if (marketCount > 0 && !externalOnly) {
      notes.push(
        `${marketCount} ligne${marketCount > 1 ? 's' : ''} chiffrée${marketCount > 1 ? 's' : ''} au prix du marché, faute d’offre sur la marketplace. À confirmer auprès d’un prestataire.`,
      );
    }
    if (liveFound > 0) {
      notes.push(`${liveFound} prix cherché${liveFound > 1 ? 's' : ''} en direct ${externalOnly ? `sur ${externalLabel === 'web' ? 'internet' : externalLabel}` : 'sur internet'} pour cette simulation.`);
    }
    if (relaxed.city) notes.push('Ville élargie faute de catalogue local.');
    if (relaxed.commune) notes.push('Commune élargie pour trouver des offres.');
    if (relaxed.availability) notes.push('Date ignorée : trop peu d’offres disponibles ce jour-là.');
    if (relaxed.eventType) notes.push('Type d’événement élargi pour remplir le pack.');

    const venueItem = (items.find((item) => item.kind === 'venue') as VenueItem | undefined) || null;
    const serviceItems = items.filter((item) => item.kind === 'service') as ServiceItem[];
    const allocation = [
      ...(venueItem ? [{ key: 'venue', label: 'Salle', amountFc: venueItem.estimatedFc }] : []),
      ...serviceItems.map((item) => ({
        key: item.slug.startsWith('budget:boissons:') ? 'beverages' : item.category,
        label: item.categoryLabel,
        amountFc: item.estimatedFc,
      })),
    ];

    const venueRequired = input.includeVenue === 'yes';
    return {
      id: style.id,
      label: style.label,
      blurb: scopeBlurb(budgetScope, style.style, style.blurb),
      style: style.style,
      totalFc: total,
      leftoverFc,
      overBudget: total > input.budgetMaxFc,
      complete: missing.length === 0 && (!venueRequired || Boolean(venueItem)),
      venue: venueItem,
      services: serviceItems,
      items,
      missing,
      notes: [...new Set(notes)],
      requiredCount: requiredSlots.length + (venueRequired ? 1 : 0),
      filledCount: items.length,
      marketEstimateCount: marketCount,
      allocation,
    };
  }).filter((packResult) => packResult.items.length > 0 || packResult.missing.length > 0);

  return {
    eventType: input.eventType,
    budgetFc: input.budgetMaxFc,
    budgetMinFc: input.budgetMinFc,
    budgetMaxFc: input.budgetMaxFc,
    spendableFc: envelope,
    city: city || null,
    commune: commune || null,
    guestCount: guests || null,
    eventDate: dateKey || null,
    relaxed,
    priceSource,
    slots: {
      required: serviceSlots.filter((slot) => slot.required).map((slot) => ({ category: slot.category, label: serviceCategoryLabel(slot.category) })),
      optional: serviceSlots.filter((slot) => !slot.required).map((slot) => ({ category: slot.category, label: serviceCategoryLabel(slot.category) })),
    },
    packages,
    catalog: {
      venues: rankedVenues.length,
      services: rankedServices.length,
    },
  };
}
