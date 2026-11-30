import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * File d'attente virtuelle à l'ouverture des ventes d'un grand événement.
 *
 * Chaque visiteur du formulaire d'achat prend un numéro. Les BURST premiers (60) passent tout de suite,
 * puis la file avance de RATE numéros par minute (900). Ces valeurs se règlent d'après le test de charge
 * « ouverture de billetterie » : la file doit avancer moins vite que le serveur ne crée de commandes. Tant que la demande reste sous BURST,
 * personne n'attend. Le numéro est signé : on ne peut pas le choisir soi-même.
 *
 * L'état est en mémoire : après un redémarrage, la file repart de zéro et les numéros
 * déjà signés restent acceptés.
 */
export type SalesQueueConfig = { burst: number; ratePerMinute: number; idleResetMs: number; ticketTtlMs: number };

export type SalesQueueState = { startedAt: number; lastJoinAt: number; next: number };

function envInt(name: string, fallback: number): number {
  const n = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function salesQueueConfig(): SalesQueueConfig {
  return {
    burst: envInt('SALES_QUEUE_BURST', 60),
    ratePerMinute: envInt('SALES_QUEUE_RATE_PER_MINUTE', 900),
    idleResetMs: 30 * 60 * 1000,
    ticketTtlMs: 2 * 60 * 60 * 1000,
  };
}

/** Plus grand numéro (exclu) autorisé à acheter à cet instant. */
export function admittedUpTo(state: SalesQueueState, now: number, config: SalesQueueConfig): number {
  const elapsed = Math.max(0, now - state.startedAt);
  return config.burst + Math.floor((config.ratePerMinute * elapsed) / 60000);
}

/** Prend un numéro ; une file restée calme longtemps repart de zéro. */
export function joinState(
  state: SalesQueueState | undefined,
  now: number,
  config: SalesQueueConfig,
): { state: SalesQueueState; seq: number } {
  const fresh = !state || (now - state.lastJoinAt > config.idleResetMs && state.next <= admittedUpTo(state, now, config));
  const base: SalesQueueState = fresh ? { startedAt: now, lastJoinAt: now, next: 0 } : state!;
  return { state: { ...base, lastJoinAt: now, next: base.next + 1 }, seq: base.next };
}

export function queuePosition(
  state: SalesQueueState | undefined,
  seq: number,
  now: number,
  config: SalesQueueConfig,
): { admitted: boolean; position: number; etaSeconds: number } {
  if (!state) return { admitted: true, position: 0, etaSeconds: 0 };
  const limit = admittedUpTo(state, now, config);
  if (seq < limit) return { admitted: true, position: 0, etaSeconds: 0 };
  const ahead = seq - limit + 1;
  return { admitted: false, position: ahead, etaSeconds: Math.ceil((ahead * 60) / config.ratePerMinute) };
}

// ── Numéro signé ────────────────────────────────────────────────────────────

function sign(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

export function signQueueTicket(secret: string, eventId: string, seq: number, issuedAt: number): string {
  const body = `${eventId}.${seq}.${issuedAt}`;
  return `${seq}.${issuedAt}.${sign(secret, body)}`;
}

export function verifyQueueTicket(
  secret: string,
  ticket: unknown,
  eventId: string,
  now: number,
  config: SalesQueueConfig,
): { seq: number; issuedAt: number } | null {
  if (typeof ticket !== 'string') return null;
  const [seqRaw, iatRaw, sig] = ticket.split('.');
  const seq = Number(seqRaw);
  const issuedAt = Number(iatRaw);
  if (!Number.isInteger(seq) || seq < 0 || !Number.isInteger(issuedAt) || !sig) return null;
  if (now - issuedAt > config.ticketTtlMs || issuedAt > now + 60000) return null;
  const expected = Buffer.from(sign(secret, `${eventId}.${seq}.${issuedAt}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { seq, issuedAt };
}

// ── État du processus ───────────────────────────────────────────────────────

const queues = new Map<string, SalesQueueState>();

export function joinSalesQueue(eventId: string, now = Date.now()) {
  const config = salesQueueConfig();
  const { state, seq } = joinState(queues.get(eventId), now, config);
  queues.set(eventId, state);
  return { seq, ...queuePosition(state, seq, now, config) };
}

export function salesQueueStatus(eventId: string, seq: number, now = Date.now()) {
  return queuePosition(queues.get(eventId), seq, now, salesQueueConfig());
}

/** La file ne bloque l'achat que si la demande a dépassé le passage immédiat. */
export function salesQueueIsBusy(eventId: string, now = Date.now()): boolean {
  const state = queues.get(eventId);
  if (!state) return false;
  return state.next > admittedUpTo(state, now, salesQueueConfig());
}
