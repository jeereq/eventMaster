import { EVENT_PACKS } from './eventPackTemplates.ts';
import type { EventPlanType } from './eventPlanBrief';
import type { BudgetSimulationScope, BudgetStyle } from './eventBudgetCost';
import type { BudgetWishes } from './budgetCatalogSearch';

/**
 * Composition des formules du simulateur de budget : calculs purs (sans base de données).
 *
 * 1. `buildBudgetSlots` : les postes à chercher (cochés, écrits dans les envies, habituels pour l’événement) ;
 * 2. `composeBudgetPack` : pour chaque poste, la meilleure offre du catalogue qui tient dans le budget,
 *    sinon le prix du marché, sinon un poste manquant avec sa raison. Rien n’est écarté en silence.
 */

export const VENUE_SLOT = 'VENUE';

export type BudgetSlot = {
  category: string;
  /** Part du budget, entre 0 et 1. */
  share: number;
  required: boolean;
  /** Demandé par l’organisateur : coché ou écrit dans les envies. */
  asked: boolean;
};

export type BudgetOffer = {
  slug: string;
  category: string;
  /** Coût pour cet événement ; 0 quand la fiche n’affiche pas de prix. */
  estimatedFc: number;
  relevance: number;
  /** Mots des envies retrouvés dans la fiche (« rumba », « bord du fleuve »). */
  wishHits?: number;
};

export type SlotEstimate = { amountFc: number };

export type PackLine<O extends BudgetOffer, E extends SlotEstimate> = {
  category: string;
  offer: O | null;
  /** Prix du marché, quand le catalogue n’a pas de prix utilisable. */
  estimate: E | null;
  amountFc: number;
  /** Offre la moins chère du catalogue, laissée de côté car trop chère. */
  tooExpensiveFc?: number;
};

export type MissingLine = {
  category: string;
  asked: boolean;
  reason: 'none' | 'budget';
  /** Montant le plus bas trouvé, quand le poste dépasse le budget. */
  fromFc?: number;
};

const DEFAULT_SHARE = 0.08;
const SEATED = ['RENTAL_CHAIRS', 'RENTAL_TABLEWARE'];
const RENTAL_ONLY = ['RENTAL_CHAIRS', 'RENTAL_TABLEWARE', 'RENTAL_TENT', 'RENTAL_FURNITURE', 'RENTAL_DECOR', 'RENTAL_AV', 'RENTAL_EQUIPMENT'];

const isRental = (category: string) => category.startsWith('RENTAL_');

export function buildBudgetSlots(input: {
  eventType: EventPlanType;
  scope: BudgetSimulationScope;
  includeVenue: boolean;
  includeTrades: boolean;
  includeRentals: boolean;
  checked: string[];
  wishes: Pick<BudgetWishes, 'categories' | 'excluded'>;
}): BudgetSlot[] {
  const template = EVENT_PACKS[input.eventType];
  const shares = new Map<string, number>([...template.required, ...template.optional].map((slot) => [slot.category, slot.share]));
  const slots = new Map<string, BudgetSlot>();
  const add = (category: string, required: boolean, asked: boolean) => {
    if (slots.has(category)) return;
    if (isRental(category) ? !input.includeRentals : !input.includeTrades) return;
    // Une case cochée l’emporte sur « sans … » écrit dans le texte.
    if (input.wishes.excluded.includes(category) && !input.checked.includes(category)) return;
    slots.set(category, { category, required, asked, share: shares.get(category) ?? DEFAULT_SHARE });
  };

  input.checked.forEach((category) => add(category, true, true));
  input.wishes.categories.forEach((category) => add(category, true, true));
  // Des cases cochées disent exactement quoi chercher ; sinon on complète avec les postes habituels.
  if (!input.checked.length) {
    template.required.forEach((slot) => add(slot.category, true, false));
    // Une place assise par invité : les chaises comptent dans toutes les formules.
    template.optional.forEach((slot) => add(slot.category, slot.category === 'RENTAL_CHAIRS', false));
    if (input.scope === 'rentals') RENTAL_ONLY.forEach((category) => add(category, SEATED.includes(category), false));
  }

  const venue: BudgetSlot[] = input.includeVenue
    ? [{ category: VENUE_SLOT, share: template.venueShare, required: true, asked: false }]
    : [];
  const all = [...venue, ...slots.values()];
  const total = all.reduce((sum, slot) => sum + slot.share, 0) || 1;
  return all.map((slot) => ({ ...slot, share: slot.share / total }));
}

/** Marge au-dessus de la part habituelle d’un poste, selon la formule. */
const CAP_FACTOR: Record<BudgetStyle, number> = { cheap: 1.25, balanced: 1.4, comfort: 1.9 };
/** Poids du prix face à la pertinence (envies, quartier, distance, équipements). */
const PRICE_WEIGHT: Record<BudgetStyle, number> = { cheap: 0.8, balanced: 0.5, comfort: 0.5 };
/** Au-delà de ce multiple de la part du poste, un prix du marché plus bas est préféré à l’offre du catalogue. */
const TOO_EXPENSIVE = 2.2;

const priced = <O extends BudgetOffer>(offers: O[]) => offers.filter((offer) => offer.estimatedFc > 0);

function chooseOffer<O extends BudgetOffer>(offers: O[], opts: {
  style: BudgetStyle;
  targetFc: number;
  floorFc: number;
  used: ReadonlySet<string>;
  suggested: ReadonlySet<string>;
}): O {
  // Une formule plus complète ne descend pas sous le prix de la précédente quand le choix existe.
  const above = offers.filter((offer) => offer.estimatedFc >= opts.floorFc);
  const pool = above.length ? above : offers;
  const costs = pool.map((offer) => offer.estimatedFc);
  const low = Math.min(...costs);
  const high = Math.max(...costs);
  const best = Math.max(...pool.map((offer) => offer.relevance));
  const worst = Math.min(...pool.map((offer) => offer.relevance));
  const priceFit = (cost: number) => {
    if (high === low) return 1;
    if (opts.style === 'cheap') return (high - cost) / (high - low);
    if (opts.style === 'comfort') return (cost - low) / (high - low);
    const target = Math.min(high, Math.max(low, opts.targetFc));
    return 1 - Math.abs(cost - target) / (high - low);
  };
  const weight = PRICE_WEIGHT[opts.style];
  const score = (offer: O) => weight * priceFit(offer.estimatedFc)
    + (1 - weight) * (best === worst ? 1 : (offer.relevance - worst) / (best - worst))
    // Une envie écrite noir sur blanc passe avant la variété entre formules.
    + (offer.wishHits ? 0.35 : 0)
    + (opts.suggested.has(offer.slug) ? 0.15 : 0)
    - (opts.used.has(offer.slug) && !offer.wishHits ? 0.4 : 0);
  return pool.reduce((top, offer) => {
    const gap = score(offer) - score(top);
    return gap > 1e-9 || (Math.abs(gap) <= 1e-9 && offer.estimatedFc < top.estimatedFc) ? offer : top;
  });
}

const mostRelevant = <O extends BudgetOffer>(offers: O[]) => offers.reduce((top, offer) => (offer.relevance > top.relevance ? offer : top));

export function composeBudgetPack<O extends BudgetOffer, E extends SlotEstimate>(input: {
  style: BudgetStyle;
  scope: BudgetSimulationScope;
  slots: BudgetSlot[];
  offers: O[];
  /** Prix du marché du poste pour cette formule, au plus `capFc`. */
  estimate: (category: string, style: BudgetStyle, capFc: number) => E | null;
  /** 0 : pas de budget indiqué. */
  budgetFc: number;
  /** Déjà engagé hors des postes (boissons). */
  committedFc?: number;
  keep?: O[];
  suggested?: ReadonlySet<string>;
  used?: ReadonlySet<string>;
  /** Montants de la formule précédente, par poste : la suivante ne fait pas moins bien. */
  floors?: ReadonlyMap<string, number>;
}): { lines: PackLine<O, E>[]; missing: MissingLine[] } {
  const used = input.used ?? new Set<string>();
  const suggested = input.suggested ?? new Set<string>();
  const lines: PackLine<O, E>[] = [];
  const missing: MissingLine[] = [];
  const limited = input.budgetFc > 0;
  const spendable = limited ? Math.max(0, input.budgetFc - (input.committedFc || 0)) : Number.POSITIVE_INFINITY;
  let remaining = spendable;

  for (const offer of input.keep ?? []) {
    lines.push({ category: offer.category, offer, estimate: null, amountFc: offer.estimatedFc });
    remaining -= offer.estimatedFc;
  }
  const kept = new Set(lines.map((line) => line.category));
  const open = input.slots.filter((slot) => !kept.has(slot.category));
  const offersOf = (category: string) => input.offers.filter((offer) => offer.category === category);
  const targetOf = (slot: BudgetSlot) => (limited ? spendable * slot.share : 0);

  /** Montant le plus bas possible pour le poste, ou null si rien n’est trouvé. */
  const floorOf = (slot: BudgetSlot): number | null => {
    const offers = offersOf(slot.category);
    const amounts = priced(offers).map((offer) => offer.estimatedFc);
    const market = input.estimate(slot.category, 'cheap', Number.POSITIVE_INFINITY)?.amountFc;
    if (amounts.length) {
      const cheapest = Math.min(...amounts);
      return market && limited && cheapest > targetOf(slot) * TOO_EXPENSIVE ? Math.min(cheapest, market) : cheapest;
    }
    if (market) return market;
    return offers.length ? 0 : null;
  };

  const fill = (slot: BudgetSlot, capFc: number): boolean => {
    const offers = offersOf(slot.category);
    const target = targetOf(slot);
    const withPrice = priced(offers);
    const affordable = withPrice.filter((offer) => offer.estimatedFc <= capFc);
    const cheapest = withPrice.length ? Math.min(...withPrice.map((offer) => offer.estimatedFc)) : 0;
    const previous = input.floors?.get(slot.category) ?? 0;
    // Le prix du marché suit la même part que les offres : un seul poste ne prend pas tout le surplus.
    const shareCap = limited ? Math.min(capFc, Math.max(target * CAP_FACTOR[input.style], previous)) : capFc;
    const market = input.estimate(slot.category, input.style, shareCap) ?? input.estimate(slot.category, input.style, capFc);
    const preferMarket = Boolean(market && limited && cheapest > target * TOO_EXPENSIVE && market.amountFc < cheapest);
    if (affordable.length && !preferMarket) {
      const ceiling = limited ? Math.max(cheapest, target * CAP_FACTOR[input.style]) : Number.POSITIVE_INFINITY;
      const pool = affordable.filter((offer) => offer.estimatedFc <= ceiling);
      const sorted = pool.map((offer) => offer.estimatedFc).sort((a, b) => a - b);
      const offer = chooseOffer(pool, {
        style: input.style,
        targetFc: limited ? target * 0.85 : sorted[Math.floor((sorted.length - 1) / 2)],
        floorFc: previous,
        used,
        suggested,
      });
      lines.push({ category: slot.category, offer, estimate: null, amountFc: offer.estimatedFc });
      remaining -= offer.estimatedFc;
      return true;
    }
    // Fiche sans prix affiché : elle reste proposée, chiffrée au prix du marché quand il existe.
    const unpriced = offers.filter((offer) => offer.estimatedFc <= 0);
    if (unpriced.length && !withPrice.length) {
      if (!market && input.estimate(slot.category, 'cheap', Number.POSITIVE_INFINITY)) return false;
      lines.push({ category: slot.category, offer: mostRelevant(unpriced), estimate: market, amountFc: market?.amountFc ?? 0 });
      remaining -= market?.amountFc ?? 0;
      return true;
    }
    if (!market) return false;
    lines.push({
      category: slot.category,
      offer: null,
      estimate: market,
      amountFc: market.amountFc,
      ...(cheapest > 0 ? { tooExpensiveFc: cheapest } : {}),
    });
    remaining -= market.amountFc;
    return true;
  };

  // Les postes nécessaires sont tous réservés à leur prix le plus bas avant de monter en gamme :
  // la salle ne mange plus l’argent du traiteur.
  const required = open.filter((slot) => slot.required);
  const reserved = new Map<string, number>();
  let free = remaining;
  for (const slot of required) {
    const floor = floorOf(slot);
    if (floor == null) {
      missing.push({ category: slot.category, asked: slot.asked, reason: 'none' });
    } else if (floor > free) {
      missing.push({ category: slot.category, asked: slot.asked, reason: 'budget', fromFc: floor });
    } else {
      reserved.set(slot.category, floor);
      free -= floor;
    }
  }
  for (const [category, floor] of reserved) {
    const raise = (input.floors?.get(category) ?? 0) - floor;
    if (raise > 0 && raise <= free) {
      reserved.set(category, floor + raise);
      free -= raise;
    }
  }
  for (const slot of required) {
    const floor = reserved.get(slot.category);
    if (floor == null) continue;
    reserved.delete(slot.category);
    const others = [...reserved.values()].reduce((sum, value) => sum + value, 0);
    if (!fill(slot, remaining - others)) {
      missing.push({ category: slot.category, asked: slot.asked, reason: 'budget', fromFc: floor });
    }
  }

  const dedicated = input.scope !== 'complete';
  if (input.style !== 'cheap' || dedicated) {
    const margin = limited && input.style === 'balanced' && !dedicated ? input.budgetFc * 0.04 : 0;
    const limit = dedicated || input.style === 'comfort' ? 6 : 2;
    let added = 0;
    for (const slot of open.filter((item) => !item.required)) {
      if (added >= limit) break;
      if (remaining - margin <= 0) break;
      const cap = limited ? Math.min(remaining - margin, spendable * slot.share * CAP_FACTOR[input.style]) : remaining;
      if (fill(slot, cap)) added += 1;
    }
  }

  // Budget trop court pour tout : on montre le premier poste trouvé plutôt qu’une formule vide.
  if (!lines.length) {
    const first = missing.filter((line) => line.reason === 'budget').sort((a, b) => (a.fromFc || 0) - (b.fromFc || 0))[0];
    const slot = first && open.find((item) => item.category === first.category);
    if (slot) {
      const cheapest = priced(offersOf(slot.category)).sort((a, b) => a.estimatedFc - b.estimatedFc)[0];
      const market = input.estimate(slot.category, 'cheap', Number.POSITIVE_INFINITY);
      const useMarket = Boolean(market && (!cheapest || market.amountFc < cheapest.estimatedFc));
      lines.push(useMarket
        ? { category: slot.category, offer: null, estimate: market, amountFc: market!.amountFc }
        : { category: slot.category, offer: cheapest, estimate: null, amountFc: cheapest.estimatedFc });
      missing.splice(missing.indexOf(first), 1);
    }
  }
  return { lines, missing };
}

/** Places réelles d’une salle : le plan dessiné ou le quota déclaré par le propriétaire, le plus grand des deux. */
export function venueCapacity(roomCapacity: number | null | undefined, quotaMax: number | null | undefined): number | null {
  const best = Math.max(roomCapacity || 0, quotaMax || 0);
  return best > 0 ? best : null;
}

/** Une salle à la bonne taille passe avant une salle vide aux trois quarts ou de capacité inconnue. */
export function capacityFit(capacity: number | null, guests: number): number {
  if (!guests) return 0;
  if (capacity == null) return -10;
  const ratio = capacity / guests;
  if (ratio <= 1.6) return 12;
  if (ratio <= 2.5) return 6;
  return ratio > 4 ? -8 : 0;
}

/**
 * Garde les fiches prévues pour ce type d’événement. Une fiche qui en liste d’autres
 * n’est gardée que si son poste n’a rien de mieux.
 */
export function keepMatchingEventType<T extends { category: string; eventMatch: 'exact' | 'unknown' | 'no' }>(rows: T[]): T[] {
  const covered = new Set(rows.filter((row) => row.eventMatch !== 'no').map((row) => row.category));
  return rows.filter((row) => row.eventMatch !== 'no' || !covered.has(row.category));
}
