/**
 * Session de l'utilisateur dans le navigateur.
 *
 * - L'onglet garde sa propre session (sessionStorage) : deux onglets peuvent rester ouverts sur
 *   deux organisations différentes.
 * - Une copie durable (localStorage) permet de rester connecté après avoir fermé l'onglet, le
 *   navigateur ou l'application installée. Un nouvel onglet repart de cette copie.
 * - Une session support (admin dans l'espace d'un client) ne quitte jamais son onglet.
 */
const TAB_TOKEN_KEY = 'token';
/** Clé distincte de l'ancienne clé locale « token », que les onglets ouverts avant la mise à jour effacent. */
export const PERSISTENT_TOKEN_KEY = 'em-auth-token';
const SUPPORT_KEY = 'em-support-backup';

export const SESSION_PROFILE_KEYS = ['user', 'tenant', 'access', 'organizations'] as const;
export type SessionProfileKey = (typeof SESSION_PROFILE_KEYS)[number];
export type SessionProfile = Partial<Record<SessionProfileKey, unknown>>;

type TokenClaims = { userId?: string; tenantId?: string | null; at?: string; exp?: number };

function decodeToken(token: string): TokenClaims | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part)) as TokenClaims;
  } catch {
    return null;
  }
}

function isExpired(token: string): boolean {
  const exp = decodeToken(token)?.exp;
  return typeof exp === 'number' && exp * 1000 <= Date.now();
}

/** Même compte et même organisation active. */
function sameIdentity(a: string, b: string): boolean {
  if (a === b) return true;
  const left = decodeToken(a);
  const right = decodeToken(b);
  if (!left?.userId || !right?.userId) return false;
  return left.userId === right.userId && (left.at ?? left.tenantId ?? null) === (right.at ?? right.tenantId ?? null);
}

const tabStore = () => window.sessionStorage;
const durableStore = () => window.localStorage;

function writeRaw(store: Storage, key: string, value: string | null): void {
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    // Stockage plein ou bloqué : l'autre copie suffit pour cette visite.
  }
}

function writeProfile(store: Storage, key: SessionProfileKey, value: unknown): void {
  writeRaw(store, key, value === null || value === undefined ? null : JSON.stringify(value));
}

export function isSupportTab(): boolean {
  return typeof window !== 'undefined' && tabStore().getItem(SUPPORT_KEY) !== null;
}

/** Cet onglet tient-il à jour la copie durable ? Non si elle a été effacée ou appartient à une autre session. */
function ownsDurableCopy(): boolean {
  if (isSupportTab()) return false;
  const tab = tabStore().getItem(TAB_TOKEN_KEY);
  const durable = durableStore().getItem(PERSISTENT_TOKEN_KEY);
  if (!tab) return false;
  // Onglet connecté avant la mise à jour (profil absent de l'onglet) : sa session devient durable.
  if (!durable) return tabStore().getItem('user') === null;
  return sameIdentity(tab, durable);
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  const tab = tabStore().getItem(TAB_TOKEN_KEY);
  if (tab && (!isExpired(tab) || isSupportTab())) return tab;

  const durable = durableStore().getItem(PERSISTENT_TOKEN_KEY);
  if (!durable || isExpired(durable)) return tab;
  // Onglet resté en veille : il ne reprend la copie durable que si c'est bien la même session.
  if (tab && !sameIdentity(tab, durable)) return tab;

  writeRaw(tabStore(), TAB_TOKEN_KEY, durable);
  if (!tab) {
    for (const key of SESSION_PROFILE_KEYS) writeRaw(tabStore(), key, durableStore().getItem(key));
  }
  return durable;
}

export function readSessionProfile<T>(key: SessionProfileKey): T | null {
  if (typeof window === 'undefined') return null;
  const tab = tabStore();
  // Onglet ouvert avant la mise à jour : jeton dans l'onglet, profil encore dans le stockage local.
  const store = tab.getItem('user') === null ? durableStore() : tab;
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Nouvelle connexion : remplace la session de l'onglet et la copie durable. */
export function startAuthSession(token: string, profile: SessionProfile): void {
  if (typeof window === 'undefined') return;
  writeRaw(tabStore(), SUPPORT_KEY, null);
  for (const store of [tabStore(), durableStore()]) {
    for (const key of SESSION_PROFILE_KEYS) writeProfile(store, key, profile[key]);
  }
  writeRaw(tabStore(), TAB_TOKEN_KEY, token);
  writeRaw(durableStore(), PERSISTENT_TOKEN_KEY, token);
}

/** Jeton renouvelé (rafraîchissement, changement d'organisation ou de mot de passe). */
export function renewAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  const durable = ownsDurableCopy();
  writeRaw(tabStore(), TAB_TOKEN_KEY, token);
  if (durable) writeRaw(durableStore(), PERSISTENT_TOKEN_KEY, token);
}

export function saveSessionProfile(key: SessionProfileKey, value: unknown): void {
  if (typeof window === 'undefined') return;
  writeProfile(tabStore(), key, value);
  if (ownsDurableCopy()) writeProfile(durableStore(), key, value);
}

/** Session support : dans cet onglet seulement, la session de l'admin reste intacte ailleurs. */
export function startSupportTab(token: string, profile: SessionProfile): void {
  if (typeof window === 'undefined') return;
  if (!isSupportTab()) {
    const own = [TAB_TOKEN_KEY, ...SESSION_PROFILE_KEYS].map((key) => [key, tabStore().getItem(key)]);
    writeRaw(tabStore(), SUPPORT_KEY, JSON.stringify(own));
  }
  for (const key of SESSION_PROFILE_KEYS) writeProfile(tabStore(), key, profile[key]);
  writeRaw(tabStore(), TAB_TOKEN_KEY, token);
}

/** Fin de la session support : l'onglet retrouve la session de l'admin. Faux s'il n'en reste aucune. */
export function endSupportTab(): boolean {
  if (typeof window === 'undefined') return false;
  let own: unknown = null;
  try {
    own = JSON.parse(tabStore().getItem(SUPPORT_KEY) ?? 'null');
  } catch {
    // Sauvegarde illisible : on repart de la copie durable.
  }
  clearTabSession();
  if (Array.isArray(own)) {
    for (const [key, value] of own as [string, string | null][]) writeRaw(tabStore(), key, value);
  }
  return getAuthToken() !== null;
}

/** Efface la session de cet onglet, sans toucher à la copie durable. */
export function clearTabSession(): void {
  if (typeof window === 'undefined') return;
  for (const key of [TAB_TOKEN_KEY, SUPPORT_KEY, ...SESSION_PROFILE_KEYS]) writeRaw(tabStore(), key, null);
}

/** Déconnexion : onglet et copie durable. Les autres onglets sont prévenus par l'événement « storage ». */
export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  clearTabSession();
  for (const key of [TAB_TOKEN_KEY, ...SESSION_PROFILE_KEYS, PERSISTENT_TOKEN_KEY]) writeRaw(durableStore(), key, null);
}

/** L'événement « storage » signale-t-il une déconnexion faite dans un autre onglet ? */
export function isSignOutFromOtherTab(event: { key: string | null; newValue: string | null }): boolean {
  return event.key === null || (event.key === PERSISTENT_TOKEN_KEY && event.newValue === null);
}
