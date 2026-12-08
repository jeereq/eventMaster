/**
 * Périmètre des commerciaux plateforme sur les données des organisations : règles pures.
 * Un commercial ne voit et ne modifie que les organisations qu'il a apportées
 * (`Tenant.referredByCommercialId`), et seulement avec le droit délégué correspondant.
 */

export type ScopedActor = { id: string; role: string };

/**
 * Filtre Prisma sur `Tenant` : `null` = aucune restriction (Super Admin),
 * sinon restreint aux organisations parrainées par ce commercial.
 */
export function commercialTenantScope(actor: ScopedActor): { referredByCommercialId: string } | null {
  if (actor.role === 'SUPER_ADMIN') return null;
  return { referredByCommercialId: actor.id };
}

/** Le personnel plateforme peut-il agir sur l'organisation donnée ? */
export function canActOnTenant(actor: ScopedActor, tenant: { referredByCommercialId: string | null } | null): boolean {
  if (actor.role === 'SUPER_ADMIN') return true;
  if (actor.role !== 'COMMERCIAL' || !tenant) return false;
  return tenant.referredByCommercialId === actor.id;
}

export const OUT_OF_SCOPE_ERROR = 'Cette organisation ne fait pas partie de votre portefeuille.';

/** Refus des contrôleurs délégués : le droit précis est vérifié par la route (`requireAdminOrCommercialPerm`). */
export const PLATFORM_STAFF_ONLY_ERROR = 'Accès refusé. Réservé au personnel plateforme.';
