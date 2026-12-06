/**
 * Accès à l'espace de travail selon l'état de la licence (pur, testable).
 *
 * - Licence désactivée par un admin : tout est bloqué (cas de fraude ou d'impayé traité à la main).
 * - Licence expirée depuis moins de `LICENSE_GRACE_DAYS` jours : lecture seule, plus l'accueil
 *   (scan, check-in, notes protocole) ; les créations, modifications et envois sont bloqués.
 * - Au-delà : seul l'accueil des événements proches reste ouvert (fenêtre « jour J », de
 *   `EVENT_DAY_WINDOW_BEFORE_HOURS` avant à `EVENT_DAY_WINDOW_AFTER_HOURS` après l'événement),
 *   pour qu'un renouvellement oublié ne bloque jamais les invités à l'entrée.
 */

export const LICENSE_GRACE_DAYS = 7;
export const EVENT_DAY_WINDOW_BEFORE_HOURS = 72;
export const EVENT_DAY_WINDOW_AFTER_HOURS = 24;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Route d'événement, vue sous l'angle de la licence. */
export type EventRouteClass =
  /** Lecture ou action d'accueil liée à un événement précis. */
  | { kind: 'event-desk'; eventId: string }
  /** Lecture d'une liste nécessaire au desk (liste des événements, billetterie, stats). */
  | { kind: 'desk-list' }
  | { kind: 'other' };

/** Segments réservés montés sous /events qui ne sont pas des identifiants d'événement. */
const NON_EVENT_SEGMENTS = new Set(['tasks', 'workspace-stats', 'room-layouts', 'ticketing']);

const DESK_POST_PATTERNS: RegExp[] = [
  /^\/([^/]+)\/protocol\/(scan|offline-sync)\/?$/,
  /^\/([^/]+)\/guests\/[^/]+\/(check-in|verify-seat|protocol-notes)\/?$/,
];

/**
 * Classe une requête du routeur `/events` (chemin relatif au routeur).
 * Les autres routeurs ne passent pas par ici : tout y est « other ».
 */
export function classifyEventRoute(method: string, path: string): EventRouteClass {
  const verb = method.toUpperCase();
  const clean = (path.split('?')[0] || '/').replace(/\/+$/, '') || '/';

  if (verb === 'GET' || verb === 'HEAD') {
    if (clean === '/' || clean === '/workspace-stats' || clean === '/tasks/inbox' || clean.startsWith('/ticketing/')) {
      return { kind: 'desk-list' };
    }
    const first = clean.split('/')[1];
    if (first && !NON_EVENT_SEGMENTS.has(first)) return { kind: 'event-desk', eventId: first };
    return { kind: 'other' };
  }

  if (verb === 'POST') {
    for (const pattern of DESK_POST_PATTERNS) {
      const match = pattern.exec(clean);
      if (match && !NON_EVENT_SEGMENTS.has(match[1])) return { kind: 'event-desk', eventId: match[1] };
    }
  }
  return { kind: 'other' };
}

/** Vrai si une requête est une action d'accueil (écriture autorisée pendant la grâce). */
export function isDeskWrite(method: string, route: EventRouteClass): boolean {
  const verb = method.toUpperCase();
  return route.kind === 'event-desk' && verb !== 'GET' && verb !== 'HEAD';
}

/** L'événement est-il dans la fenêtre « jour J » ? */
export function isWithinEventDayWindow(
  event: { date: Date | string; endsAt?: Date | string | null },
  now: Date = new Date(),
): boolean {
  const start = new Date(event.date).getTime();
  const end = event.endsAt ? new Date(event.endsAt).getTime() : start;
  if (!Number.isFinite(start)) return false;
  const t = now.getTime();
  return t >= start - EVENT_DAY_WINDOW_BEFORE_HOURS * HOUR_MS && t <= Math.max(start, end) + EVENT_DAY_WINDOW_AFTER_HOURS * HOUR_MS;
}

/** Fin de la période de grâce, ou null si la licence n'a pas de date d'expiration. */
export function licenseGraceEndsAt(licenseExpiresAt: Date | string | null | undefined): Date | null {
  if (!licenseExpiresAt) return null;
  const expiry = new Date(licenseExpiresAt).getTime();
  if (!Number.isFinite(expiry)) return null;
  return new Date(expiry + LICENSE_GRACE_DAYS * DAY_MS);
}

export type LicenseAccessDecision =
  | { allow: true; mode: 'active' | 'grace' | 'event-day' }
  | { allow: false; licenseError: 'INACTIVE' | 'EXPIRED'; needsEventDayCheck: boolean };

/**
 * Décision sans accès base. Quand la licence est expirée au-delà de la grâce et que la route
 * relève de l'accueil, `needsEventDayCheck` indique qu'un événement proche peut encore l'ouvrir :
 * l'appelant vérifie alors la fenêtre jour J et autorise en mode « event-day ».
 */
export function decideLicenseAccess(params: {
  licenseActive: boolean;
  licenseExpiresAt: Date | string | null | undefined;
  method: string;
  route: EventRouteClass;
  now?: Date;
}): LicenseAccessDecision {
  const now = params.now ?? new Date();
  if (!params.licenseActive) return { allow: false, licenseError: 'INACTIVE', needsEventDayCheck: false };
  if (!params.licenseExpiresAt || new Date(params.licenseExpiresAt).getTime() >= now.getTime()) {
    return { allow: true, mode: 'active' };
  }

  const verb = params.method.toUpperCase();
  const isRead = verb === 'GET' || verb === 'HEAD';
  const graceEnd = licenseGraceEndsAt(params.licenseExpiresAt);
  if (graceEnd && now.getTime() < graceEnd.getTime() && (isRead || isDeskWrite(verb, params.route))) {
    return { allow: true, mode: 'grace' };
  }

  const deskRoute = params.route.kind === 'desk-list' ? isRead : params.route.kind === 'event-desk';
  return { allow: false, licenseError: 'EXPIRED', needsEventDayCheck: deskRoute };
}
