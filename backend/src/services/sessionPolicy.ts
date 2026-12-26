/**
 * Validation d'une session JWT contre l'état courant de l'utilisateur, sans dépendance à Prisma.
 *
 * Le JWT ne sert qu'à identifier l'utilisateur : le rôle et l'organisation viennent toujours de la
 * base, et `tokenVersion` permet de révoquer d'un coup toutes les sessions (reset ou changement de
 * mot de passe, changement de rôle, suppression).
 */

export type SessionRole = 'SUPER_ADMIN' | 'COMMERCIAL' | 'USER';

/**
 * Durée de validité d'une session. Le jeton est renouvelé à chaque ouverture de l'application :
 * c'est donc la durée d'absence au-delà de laquelle il faut se reconnecter.
 * - utilisateur : 30 jours ;
 * - équipe de la plateforme (accès à toutes les organisations) : 7 jours ;
 * - session support : 2 h, même quand elle est rafraîchie.
 */
export function sessionDuration(session: { role: SessionRole; impersonatedBy?: string }): '30d' | '7d' | '2h' {
  if (session.impersonatedBy) return '2h';
  return session.role === 'USER' ? '30d' : '7d';
}

export type SessionUserState = {
  role: SessionRole;
  /** Organisation d'origine du compte. */
  tenantId: string | null;
  tokenVersion: number;
  /** Autres organisations dont l'utilisateur est membre (multi-organisation). */
  memberTenantIds?: string[];
};

export type SessionClaims = {
  userId: string;
  tokenVersion: number;
  impersonatedBy?: string;
  /** Organisation active choisie par l'utilisateur (claim « at »), si ce n'est pas celle d'origine. */
  activeTenantId?: string;
};

/**
 * Lit les champs utiles d'un JWT vérifié. Refuse les jetons à usage spécifique (réinitialisation
 * de mot de passe, accès invité…) signés avec le même secret : ils ne sont pas des sessions.
 */
export function parseSessionClaims(payload: unknown): SessionClaims | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as Record<string, unknown>;
  if (raw.purpose !== undefined) return null;
  if (typeof raw.userId !== 'string' || !raw.userId) return null;
  const tokenVersion = raw.tv === undefined ? 0 : raw.tv;
  if (typeof tokenVersion !== 'number' || !Number.isInteger(tokenVersion)) return null;
  const claims: SessionClaims = {
    userId: raw.userId,
    tokenVersion,
    impersonatedBy: typeof raw.impersonatedBy === 'string' && raw.impersonatedBy ? raw.impersonatedBy : undefined,
  };
  if (typeof raw.at === 'string' && raw.at) claims.activeTenantId = raw.at;
  return claims;
}

/** Utilisateur de la requête, ou null si la session est révoquée ou l'utilisateur supprimé. */
export function resolveSessionUser(claims: SessionClaims, state: SessionUserState | null) {
  if (!state) return null;
  if (claims.tokenVersion !== state.tokenVersion) return null;
  // L'organisation active n'est retenue que si l'appartenance existe toujours en base ;
  // sinon (membre retiré entre-temps) la session revient à l'organisation d'origine.
  const active =
    claims.activeTenantId && state.role === 'USER' && (state.memberTenantIds || []).includes(claims.activeTenantId)
      ? claims.activeTenantId
      : state.tenantId;
  return {
    id: claims.userId,
    tenantId: active,
    role: state.role,
    impersonatedBy: claims.impersonatedBy,
  };
}
