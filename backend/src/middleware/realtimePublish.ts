import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../db';
import type { AuthenticatedRequest } from './auth';
import { publishRealtime } from '../services/realtime/realtimeBus';
import {
  classifyEventMutation,
  eventTopic,
  feedTopic,
  isValidRealtimeId,
  tenantTopic,
  type EventChangeKind,
} from '../services/realtime/realtimePolicy';

/**
 * Diffusion temps réel des changements, branchée au niveau des routes : la logique métier
 * des contrôleurs n'est pas modifiée. Après une réponse réussie (2xx/3xx) d'une requête
 * qui modifie quelque chose, on signale « l'événement X a changé (famille Y) ».
 */

function onSuccess(res: Response, fn: () => void | Promise<void>) {
  res.once('finish', () => {
    if (res.statusCode >= 400) return;
    Promise.resolve()
      .then(fn)
      .catch((err) => console.warn('[Realtime] diffusion après réponse:', (err as Error)?.message || err));
  });
}

export function publishEventChange(
  eventId: string,
  kind: EventChangeKind,
  extra?: { tenantId?: string | null; by?: string | null },
) {
  publishRealtime(
    [
      eventTopic(eventId),
      kind === 'feed' ? feedTopic(eventId) : null,
      // Listes d'événements de l'organisation (tableau de bord) : seulement les changements de fiche.
      kind === 'event' && extra?.tenantId ? tenantTopic(extra.tenantId) : null,
    ],
    { type: 'event.changed', data: { eventId, kind, by: extra?.by ?? null } },
  );
}

/** À monter sur `/api/events/:eventId` : toute écriture réussie sur un événement est diffusée. */
export function publishEventMutations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const eventId = String(req.params.eventId || '');
  const kind = classifyEventMutation(req.method, req.path);
  if (kind && isValidRealtimeId(eventId)) {
    const by = req.user?.id ?? null;
    onSuccess(res, async () => {
      let tenantId: string | null = null;
      if (kind === 'event') {
        // Après une suppression la fiche n'existe plus : on retombe sur l'organisation du compte.
        const row = await prisma.event.findUnique({ where: { id: eventId }, select: { tenantId: true } });
        tenantId = row?.tenantId ?? req.user?.tenantId ?? null;
      }
      publishEventChange(eventId, kind, { tenantId, by });
    });
  }
  next();
}

/** Création d'un événement (`POST /api/events`) : la liste de l'organisation se met à jour. */
export function publishEventCreation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.method === 'POST' && (req.path === '/' || req.path === '') && req.user?.tenantId) {
    const tenantId = req.user.tenantId;
    onSuccess(res, () => {
      publishRealtime([tenantTopic(tenantId)], { type: 'event.changed', data: { kind: 'event', created: true } });
    });
  }
  next();
}

/**
 * Portail invité (`/api/rsvp`) : réponse à l'invitation, dons, partages et commentaires
 * apparaissent aussitôt chez l'organisateur et l'équipe d'accueil.
 */
export function publishGuestPortalMutations(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'POST' && req.method !== 'PUT') return next();
  const segments = req.path.split('/').filter(Boolean);

  // /feed/post/:postId/(comment|like)
  if (segments[0] === 'feed' && segments[1] === 'post' && isValidRealtimeId(segments[2])) {
    const postId = segments[2];
    onSuccess(res, async () => {
      const post = await prisma.eventPost.findUnique({ where: { id: postId }, select: { eventId: true } });
      if (post?.eventId) publishEventChange(post.eventId, 'feed');
    });
    return next();
  }

  // /:guestId, /:guestId/share, /:guestId/donations, /:guestId/legal-accept, /:guestId/notifications
  const guestId = segments[0];
  const action = segments[1];
  const kind: EventChangeKind | null =
    action === undefined ? 'guests'
      : action === 'share' ? 'feed'
        : action === 'donations' ? 'donations'
          : null;
  if (kind && isValidRealtimeId(guestId) && guestId !== 'event' && guestId !== 'feed') {
    onSuccess(res, async () => {
      const guest = await prisma.guest.findUnique({ where: { id: guestId }, select: { eventId: true } });
      if (guest?.eventId) publishEventChange(guest.eventId, kind);
    });
  }
  return next();
}
