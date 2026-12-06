/**
 * Hiérarchie d'équipe (pure, testable) : propriétaire > managers > protocole.
 * - Le propriétaire gère tout le monde (sauf lui-même, protégé ailleurs).
 * - Un manager gère seulement les agents protocole : il ne crée, ne promeut, ne rétrograde
 *   ni ne supprime aucun manager.
 */

export type TeamActor = { isOwner: boolean; canManageTeam: boolean; isSupportSession?: boolean };

export const MANAGER_ONLY_OWNER_ERROR =
  'Seul le propriétaire de l’organisation peut ajouter, modifier ou retirer un manager.';

/**
 * Message d'erreur si l'acteur ne peut pas agir sur ce membre, sinon null.
 * `targetRole` : rôle actuel du membre (null pour une création) ; `nextRole` : rôle visé (création ou changement).
 */
export function teamActionError(
  actor: TeamActor,
  targetRole: string | null,
  nextRole: string | null,
): string | null {
  if (!actor.canManageTeam) return 'Seuls le propriétaire et les managers peuvent gérer l’équipe.';
  if (actor.isOwner || actor.isSupportSession) return null;
  if (targetRole === 'MANAGER' || nextRole === 'MANAGER') return MANAGER_ONLY_OWNER_ERROR;
  return null;
}
