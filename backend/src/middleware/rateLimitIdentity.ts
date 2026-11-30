import jwt from 'jsonwebtoken';

export type RateLimitIdentity =
  | { kind: 'user'; key: string }
  | { kind: 'ip' };

/**
 * Qui compte pour le limiteur global : le compte connecté (jeton valide) plutôt que son IP.
 * Ainsi, les agents d'accueil d'une même porte (même Wi-Fi ou même IP opérateur) ont chacun
 * leur propre compteur. Vérification de signature seulement (pas de base) : un jeton révoqué
 * mais signé reste limité par compte, ce qui suffit pour un limiteur.
 */
export function rateLimitIdentity(authorization: string | undefined, secret: string): RateLimitIdentity {
  if (!authorization?.startsWith('Bearer ')) return { kind: 'ip' };
  const token = authorization.slice('Bearer '.length).trim();
  if (!token) return { kind: 'ip' };
  try {
    const payload = jwt.verify(token, secret) as { userId?: unknown };
    if (typeof payload?.userId === 'string' && payload.userId) {
      return { kind: 'user', key: `user:${payload.userId}` };
    }
  } catch {
    /* jeton invalide ou expiré : on retombe sur l'IP */
  }
  return { kind: 'ip' };
}
