/**
 * Invitations d'équipe et transfert de propriété : règles pures (testables, sans Prisma).
 */

/** Durée de validité d'un lien d'invitation d'équipe. */
export const TEAM_INVITE_TTL = '7d';
export const TEAM_INVITE_PURPOSE = 'team-invite';
export const PASSWORD_RESET_PURPOSE = 'password-reset';

/** Un lien de la page « nouveau mot de passe » sert à la réinitialisation ou à une invitation. */
export function isPasswordSetupPurpose(purpose: unknown): purpose is 'password-reset' | 'team-invite' {
  return purpose === PASSWORD_RESET_PURPOSE || purpose === TEAM_INVITE_PURPOSE;
}

/** Un code de transfert vaut 15 minutes. */
export const OWNERSHIP_TRANSFER_TTL_MS = 15 * 60 * 1000;

export type TransferTarget = {
  id: string;
  orgRole: string | null;
  isEmailVerified: boolean;
  invitedAt: Date | null;
};

/** Raison de refuser le membre visé par un transfert de propriété, sinon null. */
export function ownershipTransferTargetError(target: TransferTarget | null, currentOwnerId: string): string | null {
  if (!target) return 'Membre introuvable dans votre organisation.';
  if (target.id === currentOwnerId) return 'Vous êtes déjà propriétaire de l’organisation.';
  if (target.orgRole !== 'MANAGER') {
    return 'La propriété ne peut être transférée qu’à un manager. Promouvez d’abord ce membre.';
  }
  if (!target.isEmailVerified || target.invitedAt) {
    return 'Ce membre n’a pas encore activé son compte : il doit d’abord accepter son invitation.';
  }
  return null;
}

export type PendingTransfer = {
  toId: string | null;
  codeHash: string | null;
  expiresAt: Date | null;
  attempts: number;
};

/** État d'un transfert en attente au moment de la confirmation. */
export function pendingTransferError(pending: PendingTransfer, maxAttempts: number, now: Date = new Date()): string | null {
  if (!pending.toId || !pending.codeHash || !pending.expiresAt) {
    return 'Aucun transfert de propriété en attente. Recommencez la demande.';
  }
  if (pending.expiresAt.getTime() < now.getTime()) {
    return 'Le code a expiré. Recommencez la demande de transfert.';
  }
  if (pending.attempts >= maxAttempts) {
    return 'Trop de codes erronés. Recommencez la demande de transfert.';
  }
  return null;
}

/**
 * Rôles après le transfert : le nouveau propriétaire n'occupe plus de place de manager
 * (la propriété passe par `managerId`), l'ancien devient manager.
 */
export function rolesAfterTransfer(): { newOwnerOrgRole: null; previousOwnerOrgRole: 'MANAGER' } {
  return { newOwnerOrgRole: null, previousOwnerOrgRole: 'MANAGER' };
}

/**
 * Nombre maximal de membres d'équipe qui reçoivent des jetons IA de bienvenue, par organisation :
 * on ne peut pas créer des comptes à la chaîne pour cumuler des jetons.
 */
export const TEAM_WELCOME_GRANTS_PER_TENANT = 5;
