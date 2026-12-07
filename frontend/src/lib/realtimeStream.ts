/**
 * Temps réel — lecture d'un flux Server-Sent Events via fetch.
 *
 * On n'utilise pas `EventSource` : il ne peut pas envoyer l'en-tête `Authorization`, et mettre
 * le jeton de session dans l'URL l'exposerait dans les journaux. `fetch` + lecture en continu
 * du corps permet d'envoyer les mêmes en-têtes que le reste de l'API.
 */

export type RealtimeServerMessage = {
  type: string;
  data: Record<string, unknown>;
  id?: string;
};

/** Changements d'un événement, tels que le serveur les classe. */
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

/** Émis côté client après une reconnexion : des messages ont pu être manqués, chaque écran relit ses données. */
export const REALTIME_RESYNC = 'resync';

/**
 * Découpe un flux SSE en messages. Garde en mémoire la fin incomplète du dernier morceau reçu.
 * Implémente la partie utile de la norme : champs `event`, `data` (multi-lignes), `id`, `retry`, commentaires.
 */
export function createSseParser(onMessage: (message: RealtimeServerMessage) => void, onRetry?: (ms: number) => void) {
  let buffer = '';
  let eventType = '';
  let dataLines: string[] = [];
  let lastId: string | undefined;

  const dispatch = () => {
    if (dataLines.length === 0 && !eventType) return;
    const raw = dataLines.join('\n');
    const type = eventType || 'message';
    eventType = '';
    dataLines = [];
    let data: Record<string, unknown> = {};
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
      } catch {
        return;
      }
    }
    onMessage({ type, data, ...(lastId ? { id: lastId } : {}) });
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      let index: number;
      while ((index = buffer.search(/\r\n|\r|\n/)) !== -1) {
        const line = buffer.slice(0, index);
        const sepLength = buffer.startsWith('\r\n', index) ? 2 : 1;
        // Un « \r » en toute fin de morceau peut précéder un « \n » du morceau suivant.
        if (buffer[index] === '\r' && index + 1 === buffer.length) break;
        buffer = buffer.slice(index + sepLength);
        if (line === '') {
          dispatch();
          continue;
        }
        if (line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon === -1 ? line : line.slice(0, colon);
        let value = colon === -1 ? '' : line.slice(colon + 1);
        if (value.startsWith(' ')) value = value.slice(1);
        if (field === 'event') eventType = value;
        else if (field === 'data') dataLines.push(value);
        else if (field === 'id') lastId = value || undefined;
        else if (field === 'retry') {
          const ms = Number.parseInt(value, 10);
          if (Number.isFinite(ms) && ms >= 0) onRetry?.(ms);
        }
      }
    },
  };
}

/** Délai avant la n-ième tentative de reconnexion : croissant, plafonné, avec un peu d'aléa. */
export function reconnectDelayMs(attempt: number, baseMs = 2_000, maxMs = 60_000, random = Math.random): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(exp * (0.75 + random() * 0.5));
}

export class RealtimeHttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`Flux temps réel refusé (${status}).`);
    this.status = status;
  }
}

/**
 * Ouvre un flux et lit les messages jusqu'à sa fermeture.
 * La promesse se résout quand le serveur ferme proprement, et se rejette sur erreur réseau ou HTTP.
 */
export async function readRealtimeStream(opts: {
  url: string;
  headers?: Record<string, string>;
  signal: AbortSignal;
  onMessage: (message: RealtimeServerMessage) => void;
  onOpen?: () => void;
  onRetry?: (ms: number) => void;
}): Promise<void> {
  const response = await fetch(opts.url, {
    method: 'GET',
    headers: { Accept: 'text/event-stream', ...(opts.headers || {}) },
    cache: 'no-store',
    signal: opts.signal,
  });
  if (!response.ok || !response.body) {
    throw new RealtimeHttpError(response.status);
  }
  opts.onOpen?.();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(opts.onMessage, opts.onRetry);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) parser.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.releaseLock();
  }
}

/** Le message dit-il que l'événement `eventId` a changé, pour l'une des familles voulues ? */
export function isEventChange(
  message: RealtimeServerMessage,
  eventId: string | null | undefined,
  kinds?: readonly EventChangeKind[],
): boolean {
  if (message.type !== 'event.changed' || !eventId) return false;
  if (message.data.eventId !== eventId) return false;
  if (!kinds || kinds.length === 0) return true;
  return kinds.includes(message.data.kind as EventChangeKind);
}

/** Paiements dont le serveur signale chaque changement de statut. */
export type RealtimePaymentKind = 'ticket' | 'subscription' | 'ai_tokens' | 'deposit' | 'commission' | 'sms';

/** Le statut d'un paiement a changé (payé, échoué, annulé) ; filtre facultatif par type et identifiant. */
export function isPaymentChange(
  message: RealtimeServerMessage,
  kind?: RealtimePaymentKind | readonly RealtimePaymentKind[],
  id?: string | null,
): boolean {
  if (message.type !== 'payment.changed') return false;
  if (kind) {
    const kinds = Array.isArray(kind) ? kind : [kind];
    if (!kinds.includes(message.data.kind as RealtimePaymentKind)) return false;
  }
  if (id !== undefined && message.data.id !== id) return false;
  return true;
}

/** Nouvelle notification d'un des types voulus (ex. devis, réservation). */
export function isNotificationOf(message: RealtimeServerMessage, types: readonly string[]): boolean {
  return message.type === 'notification.created' && types.includes(String(message.data.type || ''));
}

/** Identifiant référencé par la notification (ex. `inquiryId`, `bookingId`). */
export function notificationRef(message: RealtimeServerMessage, key: string): string | null {
  const metadata = message.data.metadata;
  if (!metadata || typeof metadata !== 'object') return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

export type RealtimeStatus = 'off' | 'connecting' | 'live' | 'reconnecting' | 'denied';

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

/**
 * Garde un flux ouvert : reconnexion automatique avec délai croissant, arrêt sur 401/403/404
 * (session expirée ou accès retiré). Après une coupure, `onMessage` reçoit `resync`.
 */
export async function runRealtimeLoop(opts: {
  url: string;
  headers?: () => Record<string, string> | null;
  signal: AbortSignal;
  onMessage: (message: RealtimeServerMessage) => void;
  onStatus?: (status: RealtimeStatus) => void;
  /** Vrai si une coupure précède cette ouverture (ex. onglet mis en veille) : relire dès l'ouverture. */
  resyncOnFirstOpen?: boolean;
}): Promise<void> {
  let attempt = 0;
  let needsResync = Boolean(opts.resyncOnFirstOpen);
  let serverRetryMs: number | null = null;
  while (!opts.signal.aborted) {
    const headers = opts.headers ? opts.headers() : {};
    if (headers === null) {
      opts.onStatus?.('off');
      return;
    }
    opts.onStatus?.(attempt === 0 && !needsResync ? 'connecting' : 'reconnecting');
    try {
      await readRealtimeStream({
        url: opts.url,
        headers,
        signal: opts.signal,
        onRetry: (ms) => {
          serverRetryMs = ms;
        },
        onOpen: () => {
          attempt = 0;
          opts.onStatus?.('live');
          if (needsResync) {
            needsResync = false;
            opts.onMessage({ type: REALTIME_RESYNC, data: {} });
          }
        },
        onMessage: opts.onMessage,
      });
    } catch (error) {
      if (opts.signal.aborted) return;
      if (error instanceof RealtimeHttpError && [401, 403, 404].includes(error.status)) {
        opts.onStatus?.('denied');
        return;
      }
    }
    if (opts.signal.aborted) return;
    needsResync = true;
    const wait = attempt === 0 && serverRetryMs != null ? serverRetryMs : reconnectDelayMs(attempt);
    attempt += 1;
    await sleep(wait, opts.signal);
  }
}
