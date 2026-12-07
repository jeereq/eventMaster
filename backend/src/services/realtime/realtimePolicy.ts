/**
 * Temps réel — règles pures (sans Prisma ni Express) pour être testables.
 *
 * Le serveur ne pousse jamais de données sensibles : chaque message dit seulement
 * « telle chose a changé » (type + identifiants). L'écran concerné relit ensuite
 * l'API REST habituelle, qui applique déjà tous les contrôles d'accès.
 */

/** Familles de changements sur un événement, pour que chaque écran ne recharge que ce qui le concerne. */
export type EventChangeKind =
  | 'guests'
  | 'protocol'
  | 'feed'
  | 'tasks'
  | 'invitations'
  | 'staff'
  | 'tickets'
  | 'donations'
  | 'event';

export type RealtimeMessage = {
  /** Ex. `notification.created`, `event.changed`, `feed.changed`. */
  type: string;
  data?: Record<string, unknown>;
};

export const REALTIME_TOPIC_PREFIX = {
  user: 'user:',
  tenant: 'tenant:',
  event: 'event:',
  feed: 'feed:',
} as const;

export const userTopic = (userId: string) => `${REALTIME_TOPIC_PREFIX.user}${userId}`;
export const tenantTopic = (tenantId: string) => `${REALTIME_TOPIC_PREFIX.tenant}${tenantId}`;
export const eventTopic = (eventId: string) => `${REALTIME_TOPIC_PREFIX.event}${eventId}`;
/** Paiements suivis en temps réel (signal émis par la base à chaque changement de statut). */
export const REALTIME_PAYMENT_KINDS = ['ticket', 'subscription', 'ai_tokens', 'deposit', 'commission', 'sms'] as const;
export type RealtimePaymentKind = (typeof REALTIME_PAYMENT_KINDS)[number];
/**
 * Paiements qu'on peut suivre sans session : billets et dons (acheteur anonyme), jetons IA achetés
 * depuis le simulateur public. Leur vérification est déjà publique avec le même identifiant.
 */
export const PUBLIC_PAYMENT_KINDS: readonly RealtimePaymentKind[] = ['ticket', 'ai_tokens'];

export function isPublicPaymentKind(value: unknown): value is RealtimePaymentKind {
  return typeof value === 'string' && (PUBLIC_PAYMENT_KINDS as readonly string[]).includes(value);
}

export const paymentTopic = (kind: RealtimePaymentKind, id: string) => `payment:${kind}:${id}`;
/** Tous les paiements, pour le suivi de l'équipe plateforme (super-admin). */
export const STAFF_PAYMENTS_TOPIC = 'staff:payments';

/** Fil d'un événement, ouvert aussi aux invités munis de leur lien. */
export const feedTopic = (eventId: string) => `${REALTIME_TOPIC_PREFIX.feed}${eventId}`;

/** Battement envoyé sur chaque flux : garde la connexion ouverte derrière les proxys (Render coupe vers 100 s). */
export const REALTIME_HEARTBEAT_MS = 25_000;
/** Délai de reconnexion conseillé au navigateur après une coupure. */
export const REALTIME_RETRY_MS = 3_000;
/** Événements suivis au plus par connexion (tableau de bord + protocole d'un ou deux événements). */
export const REALTIME_MAX_EVENTS_PER_STREAM = 10;
/** Connexions ouvertes au plus par compte (onglets, téléphones de l'équipe d'accueil). */
export const REALTIME_MAX_STREAMS_PER_USER = 12;
/** Flux publics de fil d'actualité au plus par adresse IP. */
export const REALTIME_MAX_PUBLIC_STREAMS_PER_IP = 20;
/** Limite d'une charge NOTIFY PostgreSQL (8000 octets) avec de la marge. */
export const REALTIME_MAX_PAYLOAD_BYTES = 7_000;

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isValidRealtimeId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

/** `?events=a,b,c` → identifiants valides, sans doublon, bornés. */
export function parseEventIdsParam(raw: unknown, max = REALTIME_MAX_EVENTS_PER_STREAM): string[] {
  const values = Array.isArray(raw) ? raw : [raw];
  const ids: string[] = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    for (const part of value.split(',')) {
      const id = part.trim();
      if (isValidRealtimeId(id) && !ids.includes(id)) ids.push(id);
      if (ids.length >= max) return ids;
    }
  }
  return ids;
}

/**
 * Une requête qui modifie un événement (`/api/events/:eventId/<sous-chemin>`) → famille du changement.
 * `null` pour une lecture : rien à diffuser.
 */
export function classifyEventMutation(method: string, subPath: string): EventChangeKind | null {
  const verb = method.toUpperCase();
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') return null;
  const segments = subPath.split('?')[0].split('/').filter(Boolean);
  const [first, , third] = segments;
  switch (first) {
    case undefined:
    case 'import-room-layout':
    case 'import-venue-layout':
    case 'big-event-pass':
    case 'seating':
    case 'layout':
      return 'event';
    case 'protocol':
      return 'protocol';
    case 'guests':
      if (third === 'check-in' || third === 'verify-seat' || third === 'protocol-notes') return 'protocol';
      return 'guests';
    case 'feed':
    case 'shares':
      return 'feed';
    case 'tasks':
      return 'tasks';
    case 'invitations':
      return 'invitations';
    case 'staff':
      return 'staff';
    case 'tickets':
    case 'ticket-orders':
    case 'ticketing':
      return 'tickets';
    case 'donations':
      return 'donations';
    default:
      return 'event';
  }
}

/** Trame Server-Sent Events. Le JSON ne contient jamais de saut de ligne : une seule ligne `data:`. */
export function formatSseFrame(message: RealtimeMessage, id?: string): string {
  const lines: string[] = [];
  if (id) lines.push(`id: ${id}`);
  lines.push(`event: ${message.type.replace(/[\r\n]/g, '')}`);
  lines.push(`data: ${JSON.stringify(message.data ?? {})}`);
  return `${lines.join('\n')}\n\n`;
}

/** Commentaire SSE : ignoré par le client, il garde la connexion vivante. */
export function formatSseHeartbeat(): string {
  return `: ping ${Date.now()}\n\n`;
}

export type RealtimeEnvelope = {
  /** Instance d'origine. */
  o: string;
  topics: string[];
  message: RealtimeMessage;
};

/** Charge NOTIFY ; `null` si trop grosse (on ne diffuse alors que localement, sans les données). */
export function encodeEnvelope(envelope: RealtimeEnvelope): string | null {
  const text = JSON.stringify(envelope);
  if (Buffer.byteLength(text, 'utf8') <= REALTIME_MAX_PAYLOAD_BYTES) return text;
  const slim = JSON.stringify({ ...envelope, message: { type: envelope.message.type } });
  return Buffer.byteLength(slim, 'utf8') <= REALTIME_MAX_PAYLOAD_BYTES ? slim : null;
}

export function decodeEnvelope(raw: string | undefined | null): RealtimeEnvelope | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RealtimeEnvelope>;
    if (!parsed || typeof parsed.o !== 'string' || !Array.isArray(parsed.topics)) return null;
    const message = parsed.message;
    if (!message || typeof message.type !== 'string') return null;
    const topics = parsed.topics.filter((t): t is string => typeof t === 'string');
    if (topics.length === 0) return null;
    return { o: parsed.o, topics, message };
  } catch {
    return null;
  }
}

/** Compteur de connexions par clé (compte ou IP), pour borner les flux ouverts. */
export function createConnectionCounter(max: number) {
  const counts = new Map<string, number>();
  return {
    tryAcquire(key: string): boolean {
      const current = counts.get(key) ?? 0;
      if (current >= max) return false;
      counts.set(key, current + 1);
      return true;
    },
    release(key: string) {
      const current = counts.get(key) ?? 0;
      if (current <= 1) counts.delete(key);
      else counts.set(key, current - 1);
    },
    count(key: string) {
      return counts.get(key) ?? 0;
    },
  };
}
