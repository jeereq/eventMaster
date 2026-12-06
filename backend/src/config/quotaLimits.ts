/**
 * Seuil unique « illimité » pour tous les quotas de forfait (événements, invités, modèles,
 * salles, prestations, managers). La base peut stocker 9999 ou 99999 : les deux valent illimité.
 */
export const UNLIMITED_QUOTA_THRESHOLD = 9999;

export function isUnlimitedQuota(max: number): boolean {
  return max >= UNLIMITED_QUOTA_THRESHOLD;
}

/** Le quota est-il dépassé une fois `adding` éléments ajoutés à `used` ? */
export function exceedsQuota(used: number, adding: number, max: number): boolean {
  if (isUnlimitedQuota(max)) return false;
  return max <= 0 || used + adding > max;
}
