import type { FlexPayChargeCurrency } from './flexPayCurrency';

// Formats identiques à `formatFc` et `formatUsdAmount`, recopiés ici pour garder
// ce module sans dépendance (testable avec node --test).
function formatFc(amount: number): string {
  return `${amount.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0')} FC`;
}

function formatUsdAmount(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  const isWhole = Math.abs(n - Math.round(n)) < 0.005;
  return `${n
    .toLocaleString('fr-FR', { minimumFractionDigits: isWhole ? 0 : 2, maximumFractionDigits: 2 })
    .replace(/\u202f/g, '\u00a0')} $`;
}

/**
 * Devise imposée par l'organisateur pour un événement (CDF ou USD).
 * null = au choix du payeur. Les prix restent stockés en FC ; pour un événement
 * en dollars, ils sont saisis et affichés en $ au taux figé de l'événement.
 */
export type EventCurrency = FlexPayChargeCurrency;

export const EVENT_CURRENCY_OPTIONS: Array<{ id: EventCurrency | null; label: string; hint: string }> = [
  { id: null, label: 'Au choix du payeur', hint: 'FC ou $ en Mobile Money, FC à la carte' },
  { id: 'CDF', label: 'Francs congolais', hint: 'Tout en FC (CDF)' },
  { id: 'USD', label: 'Dollars US', hint: 'Tout en $ (USD)' },
];

export function parseEventCurrency(raw: unknown): EventCurrency | null {
  const value = String(raw ?? '').trim().toUpperCase();
  if (value === 'USD') return 'USD';
  if (value === 'CDF' || value === 'FC') return 'CDF';
  return null;
}

function validRate(rate: number | null | undefined): number {
  return typeof rate === 'number' && rate > 0 ? rate : 2800;
}

/** Montant FC → dollars (2 décimales) au taux de l'événement. */
export function fcToEventUsd(amountFc: number, rate: number | null | undefined): number {
  if (!(amountFc > 0)) return 0;
  return Math.round((amountFc / validRate(rate)) * 100) / 100;
}

/** Prix stocké en FC, affiché dans la devise de l'événement. */
export function formatEventPrice(
  amountFc: number | null | undefined,
  currency: EventCurrency | null | undefined,
  rate: number | null | undefined,
): string {
  const fc = Math.max(0, Math.round(Number(amountFc) || 0));
  return currency === 'USD' ? formatUsdAmount(fcToEventUsd(fc, rate)) : formatFc(fc);
}

/** Valeur d'un champ prix (FC stockés → saisie dans la devise de l'événement). */
export function priceInputFromFc(
  amountFc: number | null | undefined,
  currency: EventCurrency | null | undefined,
  rate: number | null | undefined,
): string {
  const fc = Math.max(0, Math.round(Number(amountFc) || 0));
  if (fc <= 0) return '';
  return currency === 'USD' ? String(fcToEventUsd(fc, rate)) : String(fc);
}

/** Saisie dans la devise de l'événement → FC stockés. */
export function priceFcFromInput(
  raw: string | number | null | undefined,
  currency: EventCurrency | null | undefined,
  rate: number | null | undefined,
): number {
  const n = Number(String(raw ?? '').replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return currency === 'USD' ? Math.round(n * validRate(rate)) : Math.round(n);
}

/** Symbole court pour les libellés (« Prix du billet ($) »). */
export function eventCurrencySymbol(currency: EventCurrency | null | undefined): string {
  return currency === 'USD' ? '$' : 'FC';
}

/** Montant débité pour un événement à devise imposée (affichage du paiement). */
export function eventFixedCharge(
  amountFc: number,
  currency: EventCurrency,
  rate: number | null | undefined,
): { currency: EventCurrency; amount: number; label: string } {
  const amount = currency === 'USD' ? fcToEventUsd(amountFc, rate) : Math.max(0, Math.round(amountFc));
  return { currency, amount, label: formatEventPrice(amountFc, currency, rate) };
}
