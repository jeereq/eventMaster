/**
 * Dépassement de forfait après une rétrogradation : le client archive ce qui dépasse
 * (salles, prestations, modèles). Un élément archivé reste consultable, ne compte plus
 * dans le quota et ne peut plus être modifié ni publié tant qu'il n'est pas réactivé.
 */

import { isUnlimitedQuota } from '../config/quotaLimits.ts';

export const OVERAGE_KINDS = ['rooms', 'services', 'templates'] as const;
export type OverageKind = (typeof OVERAGE_KINDS)[number];

export function parseOverageKind(value: unknown): OverageKind | null {
  return typeof value === 'string' && (OVERAGE_KINDS as readonly string[]).includes(value) ? (value as OverageKind) : null;
}

/** Combien d'éléments actifs faut-il archiver pour revenir dans le forfait ? */
export function excessCount(active: number, max: number): number {
  if (isUnlimitedQuota(max) || max < 0) return 0;
  return Math.max(0, active - max);
}

/** Réactiver un élément archivé n'est possible que s'il reste de la place dans le forfait. */
export function unarchiveError(active: number, max: number, label: string): string | null {
  // label : « salles », « prestations », « modèles ».
  if (isUnlimitedQuota(max)) return null;
  if (active >= max) {
    return `Votre forfait inclut ${max} ${label} et vous en utilisez déjà ${active}. Archivez-en un autre ou passez à un forfait supérieur.`;
  }
  return null;
}
