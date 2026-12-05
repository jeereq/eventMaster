/**
 * Devise imposée par événement.
 *
 * L'organisateur peut fixer une devise obligatoire (CDF ou USD) pour un événement.
 * Dans ce cas, billets, dons et paiements (Mobile Money comme carte) de cet
 * événement sont débités uniquement dans cette devise. `null` = au choix du payeur
 * (comportement historique : FC ou $ en Mobile Money, FC à la carte).
 *
 * Les prix restent stockés en FC (unité comptable : commissions, reversements,
 * cumuls). Pour un événement en dollars, le taux est figé au moment du choix
 * (`currencyRateCdf`) : un billet saisi à 20 $ reste à 20 $ même si le taux du
 * jour de la plateforme change.
 */
import {
  parseFlexPayChargeCurrency,
  resolveUsdExchangeRateCdf,
  type FlexPayChargeCurrency,
} from './flexPayChargeCurrency.ts';

export type EventCurrency = FlexPayChargeCurrency;

export interface EventCurrencyFields {
  currency?: string | null;
  currencyRateCdf?: number | null;
}

/** '' / null / 'FREE' / inconnu → null (au choix du payeur). */
export function parseEventCurrency(raw: unknown): EventCurrency | null {
  const value = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (value === 'USD') return 'USD';
  if (value === 'CDF' || value === 'FC') return 'CDF';
  return null;
}

/** Devise imposée de l'événement, ou null. */
export function eventImposedCurrency(event: EventCurrencyFields | null | undefined): EventCurrency | null {
  return parseEventCurrency(event?.currency);
}

/** Taux FC pour 1 $ à appliquer à l'événement : figé s'il est en dollars, sinon celui du jour. */
export function eventUsdRate(event: EventCurrencyFields | null | undefined, platformRate: unknown): number {
  if (eventImposedCurrency(event) === 'USD' && Number(event?.currencyRateCdf) > 0) {
    return Math.round(Number(event?.currencyRateCdf));
  }
  return resolveUsdExchangeRateCdf(platformRate);
}

/**
 * Devise de débit d'un billet : la devise imposée si l'événement en a une
 * (Mobile Money et carte), sinon le choix du payeur (carte = FC).
 */
export function resolveEventChargeCurrency(
  event: EventCurrencyFields | null | undefined,
  requested: unknown,
  method: 'mobile' | 'card',
): EventCurrency {
  return eventImposedCurrency(event) ?? parseFlexPayChargeCurrency(requested, method);
}

/** Corps de requête d'un don avec la devise imposée par l'événement (s'il y en a une). */
export function withEventDonationCurrency(
  body: Record<string, unknown> | null | undefined,
  event: EventCurrencyFields | null | undefined,
): Record<string, unknown> {
  const imposed = eventImposedCurrency(event);
  const base = body || {};
  if (!imposed) return base;
  return { ...base, currency: imposed, donationCurrency: imposed };
}

export type EventCurrencyUpdate =
  | { ok: true; data: { currency: EventCurrency | null; currencyRateCdf: number | null } | null }
  | { ok: false; error: string };

/**
 * Nouvelle devise demandée par l'organisateur.
 * - `raw` absent (undefined) → inchangé ;
 * - même devise → inchangé (le taux figé est conservé) ;
 * - changement refusé dès qu'un paiement a été reçu (cumuls et reversements cohérents) ;
 * - USD → taux du jour figé ; CDF / libre → pas de taux.
 */
export function resolveEventCurrencyUpdate(input: {
  raw: unknown;
  existing: EventCurrencyFields | null | undefined;
  paidOrdersCount: number;
  platformRate: unknown;
}): EventCurrencyUpdate {
  if (input.raw === undefined) return { ok: true, data: null };
  const next = parseEventCurrency(input.raw);
  const current = eventImposedCurrency(input.existing);
  if (next === current) return { ok: true, data: null };
  if (input.paidOrdersCount > 0) {
    return {
      ok: false,
      error:
        'La devise de cet événement ne peut plus changer : des billets ou des dons ont déjà été payés.',
    };
  }
  return {
    ok: true,
    data: {
      currency: next,
      currencyRateCdf: next === 'USD' ? resolveUsdExchangeRateCdf(input.platformRate) : null,
    },
  };
}
