/**
 * Règles d'approbation des abonnements par le personnel plateforme (sans dépendance Prisma, testable).
 *
 * - Un commercial ne peut pas accorder, au-delà du tarif par défaut (promo ou remise annuelle),
 *   une remise supérieure au plafond `COMMERCIAL_MAX_DISCOUNT_PERCENT` (15 % par défaut).
 * - Une approbation manuelle par un commercial n'est pas un encaissement : la facture reste
 *   « envoyée » (non payée) et aucune commission n'est due tant que le paiement n'est pas confirmé
 *   (FlexPay ou Super Admin).
 */

export const DEFAULT_COMMERCIAL_MAX_DISCOUNT_PERCENT = 15;

/** Plafond de remise supplémentaire qu'un commercial peut accorder seul (0–100). */
export function commercialMaxDiscountPercent(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.COMMERCIAL_MAX_DISCOUNT_PERCENT);
  if (!Number.isFinite(raw) || raw < 0) return DEFAULT_COMMERCIAL_MAX_DISCOUNT_PERCENT;
  return Math.min(100, raw);
}

/**
 * Remise supplémentaire (en %) accordée par rapport au tarif par défaut.
 * 0 si le montant proposé est égal ou supérieur au tarif par défaut.
 */
export function extraDiscountPercent(defaultFinalAmount: number, proposedFinalAmount: number): number {
  const reference = Math.max(0, defaultFinalAmount);
  if (reference <= 0) return 0;
  const proposed = Math.max(0, proposedFinalAmount);
  if (proposed >= reference) return 0;
  return Math.round(((reference - proposed) / reference) * 1000) / 10;
}

/** Message d'erreur si la remise dépasse le plafond d'un commercial, sinon null. */
export function commercialDiscountError(params: {
  role: string | undefined;
  defaultFinalAmount: number;
  proposedFinalAmount: number;
  maxPercent?: number;
}): string | null {
  if (params.role !== 'COMMERCIAL') return null;
  const max = params.maxPercent ?? commercialMaxDiscountPercent();
  const extra = extraDiscountPercent(params.defaultFinalAmount, params.proposedFinalAmount);
  if (extra <= max) return null;
  return `Remise de ${extra} % au-delà du tarif normal : un commercial peut accorder au plus ${max} %. Demandez la validation d’un Super Admin.`;
}

/**
 * Une approbation manuelle vaut paiement uniquement si un Super Admin la fait.
 * Pour un commercial, la licence est activée mais la facture reste à encaisser.
 */
export function manualApprovalCountsAsPaid(role: string | undefined): boolean {
  return role === 'SUPER_ADMIN';
}
