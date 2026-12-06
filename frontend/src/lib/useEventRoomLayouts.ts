'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { eventRoomLayoutsApi, type EventRoomLayoutOption } from '@/lib/eventRoomLayouts';

type Loaded = { key: string; options: EventRoomLayoutOption[]; error: string | null };

/** Dispositions d'une salle proposées à l'import dans un événement, et chargement de leur plan à la demande. */
export function useEventRoomLayouts(roomId: string | null | undefined, eventId?: string | null, enabled = true) {
  const key = roomId && enabled ? `${roomId}:${eventId ?? ''}` : '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!key || !roomId) return;
    let cancelled = false;
    eventRoomLayoutsApi
      .list(roomId, eventId)
      .then((options) => {
        if (!cancelled) setLoaded({ key, options, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoaded({
          key,
          options: [],
          error: err instanceof Error && err.message ? err.message : 'Impossible de charger les dispositions de la salle.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [key, roomId, eventId]);

  // Un cache par salle : les plans déjà ouverts ne sont pas rechargés.
  const cacheRef = useRef<{ key: string; plans: Map<string, Promise<RoomLayoutBlueprint>> }>({ key: '', plans: new Map() });

  const loadBlueprint = useCallback(
    (layoutId: string): Promise<RoomLayoutBlueprint> => {
      if (!roomId) return Promise.reject(new Error('Aucune salle liée.'));
      if (cacheRef.current.key !== key) cacheRef.current = { key, plans: new Map() };
      const plans = cacheRef.current.plans;
      let pending = plans.get(layoutId);
      if (!pending) {
        pending = eventRoomLayoutsApi.blueprint(roomId, layoutId, eventId);
        pending.catch(() => plans.delete(layoutId));
        plans.set(layoutId, pending);
      }
      return pending;
    },
    [key, roomId, eventId],
  );

  const current = loaded && loaded.key === key ? loaded : null;
  return {
    options: current?.options ?? [],
    loading: Boolean(key) && !current,
    error: current?.error ?? null,
    loadBlueprint,
  };
}
