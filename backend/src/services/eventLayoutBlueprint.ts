import { prisma } from '../db';
import { MAIN_LAYOUT_ID } from './venueLayoutInput';
import { eventPlanFallbackBlueprint } from './eventVenuePlan';

/** Disposition de la salle dont le plan de l'événement a été importé (`null` = la principale). */
export function eventLayoutSourceId(tablePlan: unknown): string | null {
  if (!tablePlan || typeof tablePlan !== 'object') return null;
  const id = (tablePlan as { roomLayoutSource?: { id?: unknown } }).roomLayoutSource?.id;
  return typeof id === 'string' && id && id !== MAIN_LAYOUT_ID ? id : null;
}

/**
 * Plan de salle de référence d'un événement : la disposition importée si l'organisateur en a choisi une
 * autre que la principale (décor, scène, murs), sinon le plan principal de la salle.
 */
export async function resolveEventRoomBlueprint(
  roomId: string | null | undefined,
  tablePlan: unknown,
  mainBlueprint: unknown,
): Promise<unknown> {
  const sourceId = eventLayoutSourceId(tablePlan);
  if (!roomId || !sourceId) return mainBlueprint;
  const layout = await prisma.venueLayout.findFirst({
    where: { id: sourceId, roomId },
    select: { blueprint: true },
  });
  return layout?.blueprint ?? mainBlueprint;
}

/** Remplace `room.layoutBlueprint` d'un événement par le plan de la disposition importée. */
export async function withEventRoomBlueprint<
  T extends { roomId?: string | null; tablePlan?: unknown; room?: { layoutBlueprint?: unknown } | null },
>(event: T): Promise<T> {
  if (!event.room || !eventLayoutSourceId(event.tablePlan)) return event;
  const blueprint = await resolveEventRoomBlueprint(event.roomId, event.tablePlan, event.room.layoutBlueprint);
  if (blueprint === event.room.layoutBlueprint) return event;
  return { ...event, room: { ...event.room, layoutBlueprint: blueprint } };
}

/**
 * Plan de référence d'un événement, y compris quand il n'a pas de salle de l'organisation
 * mais a repris le plan d'une salle publique (préparatifs, simulation).
 */
export async function resolveEventPlanBlueprint(event: {
  roomId?: string | null;
  tablePlan?: unknown;
  room?: { layoutBlueprint?: unknown } | null;
  eventPrep?: unknown;
}): Promise<unknown> {
  if (event.room) return resolveEventRoomBlueprint(event.roomId, event.tablePlan, event.room.layoutBlueprint);
  return eventPlanFallbackBlueprint(event);
}
