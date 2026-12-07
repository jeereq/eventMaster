'use client';

import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '@/lib/api';
import { getAuthToken } from '@/lib/authSession';
import {
  REALTIME_RESYNC,
  runRealtimeLoop,
  type RealtimeStatus,
} from '@/lib/realtimeStream';

/**
 * Fil d'actualité d'un événement en temps réel, pour le portail invité (hors tableau de bord).
 * Mêmes droits que la lecture du fil : événement public, ou invité muni de son lien personnel.
 * `onChange` est appelé (regroupé) à chaque publication, commentaire, mention « j'aime » ou partage.
 */
export function useEventFeedStream(
  eventId: string | null | undefined,
  opts: { guestToken?: string; enabled?: boolean; onChange: () => void; debounceMs?: number },
): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>('off');
  const onChangeRef = useRef(opts.onChange);
  useEffect(() => {
    onChangeRef.current = opts.onChange;
  });
  const enabled = opts.enabled ?? true;
  const guestToken = opts.guestToken || '';
  const debounceMs = opts.debounceMs ?? 800;

  useEffect(() => {
    if (!eventId || !enabled || typeof ReadableStream === 'undefined') return;
    const controller = new AbortController();
    let timer: number | null = null;
    const schedule = () => {
      if (timer != null) return;
      timer = window.setTimeout(() => {
        timer = null;
        onChangeRef.current();
      }, debounceMs);
    };
    void runRealtimeLoop({
      url: `${API_BASE_URL}/realtime/events/${encodeURIComponent(eventId)}/feed`,
      headers: () => {
        const headers: Record<string, string> = {};
        if (guestToken) headers['X-Guest-Token'] = guestToken;
        const session = getAuthToken();
        if (session) headers.Authorization = `Bearer ${session}`;
        return headers;
      },
      signal: controller.signal,
      onStatus: setStatus,
      onMessage: (message) => {
        if (message.type === 'event.changed' || message.type === REALTIME_RESYNC) schedule();
      },
    });
    return () => {
      controller.abort();
      if (timer != null) window.clearTimeout(timer);
    };
  }, [eventId, enabled, guestToken, debounceMs]);

  return eventId && enabled ? status : 'off';
}
