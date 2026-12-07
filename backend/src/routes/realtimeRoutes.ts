import { Router, type Request, type Response } from 'express';
import { prisma } from '../db';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { canAccessEvent } from '../services/permissionsService';
import { resolveSharedProtocolTenant } from '../services/sharedEventProtocolService';
import { decideFeedReadAccess } from '../services/feedReadPolicy';
import { subscribeRealtime } from '../services/realtime/realtimeBus';
import {
  createConnectionCounter,
  eventTopic,
  feedTopic,
  formatSseFrame,
  formatSseHeartbeat,
  isPublicPaymentKind,
  isValidRealtimeId,
  paymentTopic,
  parseEventIdsParam,
  REALTIME_HEARTBEAT_MS,
  REALTIME_MAX_PUBLIC_STREAMS_PER_IP,
  REALTIME_MAX_STREAMS_PER_USER,
  REALTIME_RETRY_MS,
  STAFF_PAYMENTS_TOPIC,
  tenantTopic,
  userTopic,
  type RealtimeMessage,
} from '../services/realtime/realtimePolicy';

/**
 * Flux temps réel (Server-Sent Events).
 *
 * Le navigateur ouvre une seule connexion HTTP longue ; le serveur y écrit un message à chaque
 * changement. Aucun contenu n'est poussé : seulement le type de changement et des identifiants,
 * l'écran relit ensuite l'API REST qui contrôle les droits comme d'habitude.
 */

const router = Router();
const userStreams = createConnectionCounter(REALTIME_MAX_STREAMS_PER_USER);
const publicStreams = createConnectionCounter(REALTIME_MAX_PUBLIC_STREAMS_PER_IP);
const openResponses = new Set<Response>();

/** Arrêt de l'instance : ferme les flux, les navigateurs se reconnectent ailleurs. */
export function closeAllRealtimeStreams() {
  for (const res of openResponses) {
    try {
      res.end();
    } catch {
      /* déjà fermé */
    }
  }
  openResponses.clear();
}

function openStream(
  req: Request,
  res: Response,
  topics: string[],
  hello: Record<string, unknown>,
  onClose: () => void,
) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  // Nginx / proxys : ne pas mettre la réponse en tampon.
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  req.socket.setKeepAlive(true);
  req.socket.setNoDelay(true);
  req.socket.setTimeout(0);

  openResponses.add(res);
  let seq = 0;
  const write = (chunk: string) => {
    if (!res.writableEnded) res.write(chunk);
  };
  write(`retry: ${REALTIME_RETRY_MS}\n\n`);
  write(formatSseFrame({ type: 'ready', data: { ...hello, at: new Date().toISOString() } }));

  const unsubscribe = subscribeRealtime(topics, (message: RealtimeMessage) => {
    seq += 1;
    write(formatSseFrame(message, String(seq)));
  });
  const heartbeat = setInterval(() => write(formatSseHeartbeat()), REALTIME_HEARTBEAT_MS);

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    openResponses.delete(res);
    clearInterval(heartbeat);
    unsubscribe();
    onClose();
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
}

/** L'utilisateur peut-il suivre cet événement (son organisation, ou salle avec accès protocole partagé) ? */
async function canFollowEvent(userId: string, tenantId: string, eventId: string): Promise<boolean> {
  try {
    if (await canAccessEvent(userId, tenantId, eventId)) return true;
    return Boolean(await resolveSharedProtocolTenant(userId, tenantId, eventId));
  } catch {
    return false;
  }
}

/**
 * GET /api/realtime/stream?events=<id>,<id>
 * Compte connecté : ses notifications, son organisation active, et les événements demandés auxquels il a accès.
 */
router.get('/stream', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const requested = parseEventIdsParam(req.query.events);
  const allowed: string[] = [];
  if (user.tenantId) {
    const checks = await Promise.all(
      requested.map(async (id) => ((await canFollowEvent(user.id, user.tenantId!, id)) ? id : null)),
    );
    for (const id of checks) if (id) allowed.push(id);
  }

  if (!userStreams.tryAcquire(user.id)) {
    return res.status(429).json({ error: 'Trop de connexions temps réel ouvertes pour ce compte.' });
  }

  const topics = [
    userTopic(user.id),
    ...(user.tenantId ? [tenantTopic(user.tenantId)] : []),
    ...allowed.map(eventTopic),
    ...(user.role === 'SUPER_ADMIN' && !user.impersonatedBy ? [STAFF_PAYMENTS_TOPIC] : []),
  ];
  openStream(
    req,
    res,
    topics,
    { events: allowed, refused: requested.filter((id) => !allowed.includes(id)) },
    () => userStreams.release(user.id),
  );
});

/**
 * GET /api/realtime/events/:eventId/feed
 * Fil d'actualité d'un événement : mêmes règles de lecture que le fil lui-même
 * (événement public, membre de l'organisation, ou invité muni de son lien via X-Guest-Token).
 */
router.get('/events/:eventId/feed', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  const eventId = String(req.params.eventId || '');
  if (!isValidRealtimeId(eventId)) return res.status(404).json({ error: 'Événement introuvable.' });

  const guestHeader = req.headers['x-guest-token'];
  const decision = await decideFeedReadAccess(
    {
      eventId,
      user: req.user ? { id: req.user.id, tenantId: req.user.tenantId ?? null } : undefined,
      guestToken: Array.isArray(guestHeader) ? guestHeader[0] : guestHeader,
    },
    {
      findEvent: (id) => prisma.event.findUnique({ where: { id }, select: { isPublic: true } }),
      canAccessEvent,
      guestBelongsToEvent: async (id, evId) => (await prisma.guest.count({ where: { id, eventId: evId } })) > 0,
    },
  ).catch(() => 'denied' as const);
  if (decision === 'not_found') return res.status(404).json({ error: 'Événement introuvable.' });
  if (decision !== 'allowed') {
    return res.status(403).json({ error: 'Ouvrez votre lien d’invitation personnel pour suivre ce fil.' });
  }

  const counter = req.user?.id ? userStreams : publicStreams;
  const counterKey = req.user?.id ? req.user.id : `ip:${req.ip || 'inconnu'}`;
  if (!counter.tryAcquire(counterKey)) {
    return res.status(429).json({ error: 'Trop de connexions temps réel ouvertes.' });
  }
  openStream(req, res, [feedTopic(eventId)], { eventId }, () => counter.release(counterKey));
});

/**
 * GET /api/realtime/payments/:kind/:id
 * Écran « paiement en cours » d'un acheteur, connecté ou non : un seul message quand le statut
 * change (payé, échoué, annulé). Réservé aux paiements dont la vérification est déjà publique
 * avec ce même identifiant (billets, dons, jetons IA) ; les autres arrivent par le flux du compte.
 */
router.get('/payments/:kind/:id', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  const kind = String(req.params.kind || '');
  const id = String(req.params.id || '');
  if (!isPublicPaymentKind(kind) || !isValidRealtimeId(id)) {
    return res.status(404).json({ error: 'Paiement introuvable.' });
  }
  const exists = await (kind === 'ticket'
    ? prisma.ticketOrder.count({ where: { id } })
    : prisma.aiTokenOrder.count({ where: { id } })
  ).catch(() => 0);
  if (!exists) return res.status(404).json({ error: 'Paiement introuvable.' });

  const counter = req.user?.id ? userStreams : publicStreams;
  const counterKey = req.user?.id ? req.user.id : `ip:${req.ip || 'inconnu'}`;
  if (!counter.tryAcquire(counterKey)) {
    return res.status(429).json({ error: 'Trop de connexions temps réel ouvertes.' });
  }
  openStream(req, res, [paymentTopic(kind, id)], { kind, id }, () => counter.release(counterKey));
});

export default router;
