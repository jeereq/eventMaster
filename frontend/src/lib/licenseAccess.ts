/**
 * État de la licence côté interface (même règles que backend/src/services/licenseAccessPolicy.ts).
 * - active : rien à signaler ;
 * - inactive : licence désactivée par un admin, espace bloqué ;
 * - grace : expirée depuis moins de 7 jours, lecture seule et accueil des invités ouverts ;
 * - expired : au-delà, seul l'accueil des événements proches (jour J) reste ouvert.
 */

export const LICENSE_GRACE_DAYS = 7;

export type LicenseUiState =
  | { kind: 'active' }
  | { kind: 'inactive' }
  | { kind: 'grace'; expiredOn: Date; graceEndsAt: Date }
  | { kind: 'expired'; expiredOn: Date };

export function resolveLicenseUiState(
  tenant: { licenseActive?: boolean; licenseExpiresAt?: string | null } | null | undefined,
  now: Date = new Date(),
): LicenseUiState {
  if (!tenant) return { kind: 'active' };
  if (tenant.licenseActive === false) return { kind: 'inactive' };
  if (!tenant.licenseExpiresAt) return { kind: 'active' };
  const expiredOn = new Date(tenant.licenseExpiresAt);
  if (Number.isNaN(expiredOn.getTime()) || expiredOn.getTime() >= now.getTime()) return { kind: 'active' };
  const graceEndsAt = new Date(expiredOn.getTime() + LICENSE_GRACE_DAYS * 24 * 3_600_000);
  if (now.getTime() < graceEndsAt.getTime()) return { kind: 'grace', expiredOn, graceEndsAt };
  return { kind: 'expired', expiredOn };
}

/** Pages du desk d'accueil, laissées ouvertes après la grâce (le serveur décide par événement). */
export function isEventDeskPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname.startsWith('/dashboard/events') || pathname.startsWith('/dashboard/protocol');
}

export function licenseBannerText(state: LicenseUiState): string | null {
  const fmt = (d: Date) => d.toLocaleDateString('fr-FR');
  if (state.kind === 'grace') {
    return `Votre licence a expiré le ${fmt(state.expiredOn)}. Jusqu’au ${fmt(state.graceEndsAt)}, vos données restent consultables et l’accueil des invités reste ouvert. Renouvelez pour créer, modifier ou envoyer.`;
  }
  if (state.kind === 'expired') {
    return `Votre licence a expiré le ${fmt(state.expiredOn)}. Seul l’accueil des invités des événements des 3 prochains jours reste ouvert. Renouvelez votre abonnement pour retrouver tout votre espace.`;
  }
  return null;
}
