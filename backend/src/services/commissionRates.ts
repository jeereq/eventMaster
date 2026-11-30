/**
 * Commissions de la plateforme sur la billetterie et les dons.
 *
 * Règle : toujours entre 3 et 10 %. Le taux le plus précis l'emporte :
 * celui de l'événement, sinon celui de l'organisation, sinon celui de la plateforme.
 * Seul l'admin règle les taux d'organisation et d'événement. Les prestations obtenues
 * via la marketplace ne sont pas concernées (0 %, voir marketplaceRates).
 */
export const COMMISSION_RATE_MIN = 0.03;
export const COMMISSION_RATE_MAX = 0.1;

export type CommissionKind = 'ticket' | 'donation';

export type CommissionRateSource = 'event' | 'organization' | 'platform';

/** Borne un taux dans la fourchette 3–10 %. Accepte 0,05 ou 5 (pourcentage). */
export function clampCommissionRate(value: number): number {
  const rate = value > 1 ? value / 100 : value;
  const clamped = Math.min(COMMISSION_RATE_MAX, Math.max(COMMISSION_RATE_MIN, rate));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Lit un taux saisi par l'admin. null / '' = retirer le taux propre (retour au niveau supérieur).
 * Renvoie une erreur lisible si la valeur sort de la fourchette.
 */
export function parseAdminCommissionRate(
  value: unknown,
): { ok: true; rate: number | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === '') return { ok: true, rate: null };
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return { ok: false, error: 'Taux de commission invalide.' };
  const rate = n > 1 ? n / 100 : n;
  if (rate < COMMISSION_RATE_MIN - 1e-9 || rate > COMMISSION_RATE_MAX + 1e-9) {
    return { ok: false, error: 'La commission doit être comprise entre 3 et 10 %.' };
  }
  return { ok: true, rate: Math.round(rate * 10000) / 10000 };
}

export type CommissionRateLevels = {
  event?: { ticketCommissionRate?: number | null; donationCommissionRate?: number | null } | null;
  tenant?: { ticketCommissionRate?: number | null; donationCommissionRate?: number | null } | null;
  platform: { ticketRate: number; donationRate: number };
};

function pick(kind: CommissionKind, row?: CommissionRateLevels['event']): number | null {
  if (!row) return null;
  const v = kind === 'ticket' ? row.ticketCommissionRate : row.donationCommissionRate;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Taux effectif et le niveau qui l'impose. */
export function resolveCommissionRate(
  kind: CommissionKind,
  levels: CommissionRateLevels,
): { rate: number; source: CommissionRateSource } {
  const ev = pick(kind, levels.event);
  if (ev != null) return { rate: clampCommissionRate(ev), source: 'event' };
  const org = pick(kind, levels.tenant);
  if (org != null) return { rate: clampCommissionRate(org), source: 'organization' };
  const base = kind === 'ticket' ? levels.platform.ticketRate : levels.platform.donationRate;
  return { rate: clampCommissionRate(base), source: 'platform' };
}

/** Les deux taux effectifs (billets, dons) d'un événement. */
export function resolveEventCommissionRates(levels: CommissionRateLevels) {
  return {
    ticket: resolveCommissionRate('ticket', levels),
    donation: resolveCommissionRate('donation', levels),
  };
}

export function commissionRateToPercent(rate: number): number {
  return Math.round(rate * 1000) / 10;
}
