import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { prisma } from '../db';
import { canAccessRoom, canManageEvent, resolveOrgAccess } from '../services/permissionsService';
import { computeLayoutStats } from '../services/venueLayoutStats';
import { MAIN_LAYOUT_ID } from '../services/venueLayoutInput';
import {
  mainLayoutSource,
  parseEventLayoutChoice,
  type EventLayoutSource,
} from '../services/eventRoomLayoutChoice';

/**
 * Dispositions d'une salle proposées à l'import dans un événement :
 * la principale (le plan de la salle) puis les dispositions enregistrées.
 */

/** Plan d'une disposition de la salle, ou `null` si la salle ou la disposition n'existe pas pour l'organisation. */
export async function loadEventLayoutBlueprint(
  tenantId: string,
  roomId: string,
  rawLayoutId: unknown,
): Promise<{ blueprint: unknown; source: EventLayoutSource } | null> {
  const room = await prisma.organizationRoom.findFirst({
    where: { id: roomId, tenantId },
    select: { id: true, layoutBlueprint: true, layoutName: true },
  });
  if (!room) return null;
  const layoutId = parseEventLayoutChoice(rawLayoutId);
  if (layoutId === MAIN_LAYOUT_ID) {
    if (!room.layoutBlueprint) return null;
    return { blueprint: room.layoutBlueprint, source: mainLayoutSource(room.layoutName) };
  }
  const layout = await prisma.venueLayout.findFirst({
    where: { id: layoutId, roomId: room.id, tenantId },
    select: { id: true, name: true, blueprint: true },
  });
  if (!layout) return null;
  return { blueprint: layout.blueprint, source: { id: layout.id, name: layout.name } };
}

/** Peut choisir une disposition de cette salle pour un événement (création, ou plan d'un événement qu'il gère). */
async function canChooseRoomLayout(
  userId: string,
  tenantId: string,
  roomId: string,
  eventId: string | null,
): Promise<boolean> {
  const room = await prisma.organizationRoom.findFirst({ where: { id: roomId, tenantId }, select: { id: true } });
  if (!room) return false;
  const access = await resolveOrgAccess(userId, tenantId);
  if (access.canCreateEvents || access.canManageAllEvents) return true;
  if (await canAccessRoom(userId, tenantId, roomId)) return true;
  if (!eventId) return false;
  const event = await prisma.event.findFirst({ where: { id: eventId, tenantId }, select: { roomId: true } });
  if (!event || event.roomId !== roomId) return false;
  return canManageEvent(userId, tenantId, eventId);
}

function requestContext(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.user?.tenantId;
  const userId = req.user?.id;
  if (!tenantId || !userId) {
    res.status(403).json({ error: 'Tenant non identifié' });
    return null;
  }
  const eventId = typeof req.query.eventId === 'string' && req.query.eventId ? req.query.eventId : null;
  return { tenantId, userId, roomId: String(req.params.roomId || ''), eventId };
}

export async function listEventRoomLayouts(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = requestContext(req, res);
    if (!ctx) return;
    if (!(await canChooseRoomLayout(ctx.userId, ctx.tenantId, ctx.roomId, ctx.eventId))) {
      return res.status(404).json({ error: 'Salle introuvable.' });
    }
    const [room, layouts] = await Promise.all([
      prisma.organizationRoom.findFirst({
        where: { id: ctx.roomId, tenantId: ctx.tenantId },
        select: { layoutBlueprint: true, layoutName: true },
      }),
      prisma.venueLayout.findMany({
        where: { roomId: ctx.roomId, tenantId: ctx.tenantId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, capacityMax: true, areaM2: true, thumbnailUrl: true },
      }),
    ]);
    if (!room) return res.status(404).json({ error: 'Salle introuvable.' });
    const mainStats = computeLayoutStats(room.layoutBlueprint);
    const main = room.layoutBlueprint
      ? [{
          ...mainLayoutSource(room.layoutName),
          capacityMax: mainStats.capacityMax || null,
          areaM2: mainStats.areaM2,
          thumbnailUrl: null,
          isMain: true,
        }]
      : [];
    return res.json({
      layouts: [...main, ...layouts.map((layout) => ({ ...layout, isMain: false }))],
    });
  } catch (error) {
    console.error('listEventRoomLayouts:', error);
    return res.status(500).json({ error: 'Impossible de charger les dispositions de la salle.' });
  }
}

export async function getEventRoomLayout(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = requestContext(req, res);
    if (!ctx) return;
    if (!(await canChooseRoomLayout(ctx.userId, ctx.tenantId, ctx.roomId, ctx.eventId))) {
      return res.status(404).json({ error: 'Salle introuvable.' });
    }
    const found = await loadEventLayoutBlueprint(ctx.tenantId, ctx.roomId, req.params.layoutId);
    if (!found) return res.status(404).json({ error: 'Disposition introuvable.' });
    return res.json({ ...found.source, blueprint: found.blueprint });
  } catch (error) {
    console.error('getEventRoomLayout:', error);
    return res.status(500).json({ error: 'Impossible de charger la disposition.' });
  }
}
