import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { getPostgresSslConfig } from '../../config/security';
import {
  decodeEnvelope,
  encodeEnvelope,
  type RealtimeEnvelope,
  type RealtimeMessage,
} from './realtimePolicy';

/**
 * Bus temps réel.
 *
 * - Dans une instance : un EventEmitter distribue chaque message aux flux SSE abonnés au sujet.
 * - Entre instances (l'API tourne sur plusieurs instances) : PostgreSQL LISTEN/NOTIFY sur le
 *   canal `eventmaster_realtime`. Aucune infrastructure en plus (pas de Redis) : la base existe déjà.
 *
 * Si le pont PostgreSQL est indisponible, le bus reste local (les écrans gardent leur
 * rafraîchissement périodique de secours) et retente la connexion avec un délai croissant.
 * `REALTIME_PG_BRIDGE=off` coupe le pont (une seule instance, ou base derrière un pooler en mode transaction).
 */

const CHANNEL = 'eventmaster_realtime';
const INSTANCE_ID = randomUUID();
const emitter = new EventEmitter();
// Un écouteur par flux SSE ouvert : pas de limite artificielle.
emitter.setMaxListeners(0);

type Listener = (message: RealtimeMessage) => void;

let bridge: pg.Client | null = null;
let bridgeReady = false;
let bridgeStarting = false;
let reconnectDelayMs = 2_000;
let stopped = false;

function deliverLocally(topics: string[], message: RealtimeMessage) {
  for (const topic of new Set(topics)) emitter.emit(topic, message);
}

function bridgeEnabled(): boolean {
  const flag = process.env.REALTIME_PG_BRIDGE?.trim().toLowerCase();
  if (flag === 'off' || flag === 'false' || flag === '0') return false;
  return Boolean(process.env.REALTIME_DATABASE_URL || process.env.DATABASE_URL);
}

function scheduleReconnect() {
  if (stopped) return;
  const delay = reconnectDelayMs;
  reconnectDelayMs = Math.min(reconnectDelayMs * 2, 60_000);
  setTimeout(() => void startRealtimeBridge(), delay).unref();
}

/** Ouvre la connexion LISTEN (dédiée, hors du pool Prisma). Sans effet si déjà ouverte. */
export async function startRealtimeBridge(): Promise<void> {
  if (!bridgeEnabled() || bridgeReady || bridgeStarting || stopped) return;
  bridgeStarting = true;
  const client = new pg.Client({
    connectionString: process.env.REALTIME_DATABASE_URL || process.env.DATABASE_URL,
    ssl: getPostgresSslConfig(),
    keepAlive: true,
  });
  let failed = false;
  const fail = (err: unknown) => {
    // « error » puis « end » arrivent souvent ensemble : une seule reconnexion.
    if (failed) return;
    failed = true;
    if (bridge === client) {
      bridge = null;
      bridgeReady = false;
    }
    console.warn('[Realtime] pont PostgreSQL indisponible, diffusion locale seulement:', (err as Error)?.message || err);
    client.removeAllListeners();
    void client.end().catch(() => undefined);
    scheduleReconnect();
  };
  try {
    client.on('error', fail);
    client.on('end', () => {
      if (bridge === client && !stopped) fail(new Error('connexion fermée'));
    });
    client.on('notification', (msg) => {
      if (msg.channel !== CHANNEL) return;
      const envelope = decodeEnvelope(msg.payload);
      if (envelope) deliverLocally(envelope.topics, envelope.message);
    });
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
    bridge = client;
    bridgeReady = true;
    reconnectDelayMs = 2_000;
    console.log('[Realtime] pont PostgreSQL LISTEN/NOTIFY actif.');
  } catch (err) {
    fail(err);
  } finally {
    bridgeStarting = false;
  }
}

export async function stopRealtimeBridge(): Promise<void> {
  stopped = true;
  const client = bridge;
  bridge = null;
  bridgeReady = false;
  if (client) {
    client.removeAllListeners();
    await client.end().catch(() => undefined);
  }
}

/**
 * Diffuse un message aux sujets donnés, sur toutes les instances.
 * Ne lève jamais : le temps réel ne doit pas faire échouer l'action métier qui l'a déclenché.
 */
export function publishRealtime(topics: Array<string | null | undefined>, message: RealtimeMessage): void {
  const clean = [...new Set(topics.filter((t): t is string => Boolean(t)))];
  if (clean.length === 0) return;
  try {
    const client = bridge;
    if (client && bridgeReady) {
      const envelope: RealtimeEnvelope = { o: INSTANCE_ID, topics: clean, message };
      const payload = encodeEnvelope(envelope);
      if (payload) {
        // Le NOTIFY revient aussi à cette instance : la livraison locale se fait à réception,
        // une seule fois, dans le même ordre que pour les autres instances.
        client.query('SELECT pg_notify($1, $2)', [CHANNEL, payload]).catch((err: Error) => {
          console.warn('[Realtime] NOTIFY échoué, diffusion locale:', err.message);
          deliverLocally(clean, message);
        });
        return;
      }
    }
    deliverLocally(clean, message);
  } catch (err) {
    console.warn('[Realtime] diffusion impossible:', (err as Error)?.message || err);
  }
}

/** Abonne un écouteur à des sujets ; renvoie la fonction de désabonnement. */
export function subscribeRealtime(topics: string[], listener: Listener): () => void {
  const unique = [...new Set(topics)];
  // Un message adressé à plusieurs sujets du même flux (ex. compte + organisation) n'est remis qu'une fois :
  // la diffusion passe le même objet à chaque sujet, l'un après l'autre.
  let last: RealtimeMessage | null = null;
  const once: Listener = (message) => {
    if (message === last) return;
    last = message;
    listener(message);
  };
  for (const topic of unique) emitter.on(topic, once);
  return () => {
    for (const topic of unique) emitter.off(topic, once);
  };
}

export function realtimeBridgeStatus() {
  return { instanceId: INSTANCE_ID, bridge: bridgeReady ? 'postgres' : 'local' };
}
