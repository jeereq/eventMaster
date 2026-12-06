import { api } from '@/lib/api';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import type { EventRoomLayoutOption } from '@/lib/eventRoomLayoutChoice';

export * from '@/lib/eventRoomLayoutChoice';

const base = (roomId: string) => `/events/room-layouts/${encodeURIComponent(roomId)}`;
const query = (eventId?: string | null) => (eventId ? `?eventId=${encodeURIComponent(eventId)}` : '');

export const eventRoomLayoutsApi = {
  list: async (roomId: string, eventId?: string | null): Promise<EventRoomLayoutOption[]> => {
    const res = (await api.get(`${base(roomId)}${query(eventId)}`)) as { layouts?: EventRoomLayoutOption[] };
    return Array.isArray(res?.layouts) ? res.layouts : [];
  },
  blueprint: async (roomId: string, layoutId: string, eventId?: string | null): Promise<RoomLayoutBlueprint> => {
    const res = (await api.get(`${base(roomId)}/${encodeURIComponent(layoutId)}${query(eventId)}`)) as {
      blueprint: RoomLayoutBlueprint;
    };
    return res.blueprint;
  },
};
