'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE_URL } from '@/lib/api';
import { getAuthToken } from '@/lib/authSession';
import { useAuth } from '@/context/AuthContext';
import {
  REALTIME_RESYNC,
  runRealtimeLoop,
  type RealtimeServerMessage,
  type RealtimeStatus,
} from '@/lib/realtimeStream';

/**
 * Temps réel du tableau de bord : une seule connexion par onglet, partagée par tous les écrans.
 *
 * Le serveur signale « ceci a changé » (notification reçue, invité arrivé, devis répondu…) et
 * chaque écran relit ses données. Si la connexion tombe, les écrans gardent leur
 * rafraîchissement périodique de secours et relisent tout à la reconnexion.
 */

type Listener = (message: RealtimeServerMessage) => void;

type RealtimeContextValue = {
  status: RealtimeStatus;
  subscribe: (listener: Listener) => () => void;
  /** Suivre un événement précis (accueil, invités, fil…) tant que l'écran est affiché. */
  followEvent: (eventId: string) => () => void;
};

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

/** Onglet caché plus longtemps que ça : on ferme le flux, on le rouvre au retour (et on relit). */
const HIDDEN_DISCONNECT_MS = 2 * 60_000;
/** Regroupe les abonnements des écrans qui s'affichent ensemble avant de (re)connecter. */
const FOLLOW_DEBOUNCE_MS = 250;

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [status, setStatus] = useState<RealtimeStatus>('off');
  const listenersRef = useRef(new Set<Listener>());
  const followCountsRef = useRef(new Map<string, number>());
  const [eventsKey, setEventsKey] = useState('');
  const [awake, setAwake] = useState(true);
  const wasPausedRef = useRef(false);
  const followTimerRef = useRef<number | null>(null);

  const emit = useCallback((message: RealtimeServerMessage) => {
    for (const listener of [...listenersRef.current]) {
      try {
        listener(message);
      } catch (error) {
        console.error('[Realtime] écouteur:', error);
      }
    }
  }, []);

  const recomputeEvents = useCallback(() => {
    if (followTimerRef.current != null) window.clearTimeout(followTimerRef.current);
    followTimerRef.current = window.setTimeout(() => {
      followTimerRef.current = null;
      const ids = [...followCountsRef.current.keys()].sort().slice(0, 10);
      setEventsKey(ids.join(','));
    }, FOLLOW_DEBOUNCE_MS);
  }, []);

  const subscribe = useCallback((listener: Listener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const followEvent = useCallback((eventId: string) => {
    const counts = followCountsRef.current;
    counts.set(eventId, (counts.get(eventId) ?? 0) + 1);
    recomputeEvents();
    return () => {
      const n = (counts.get(eventId) ?? 1) - 1;
      if (n <= 0) counts.delete(eventId);
      else counts.set(eventId, n);
      recomputeEvents();
    };
  }, [recomputeEvents]);

  // Mise en veille quand l'onglet reste caché, réveil au retour.
  useEffect(() => {
    let hiddenTimer: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenTimer = window.setTimeout(() => setAwake(false), HIDDEN_DISCONNECT_MS);
      } else {
        if (hiddenTimer != null) window.clearTimeout(hiddenTimer);
        hiddenTimer = null;
        setAwake(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (hiddenTimer != null) window.clearTimeout(hiddenTimer);
    };
  }, []);

  useEffect(() => {
    if (!token || !awake || typeof window === 'undefined' || typeof ReadableStream === 'undefined') {
      if (!awake) wasPausedRef.current = true;
      return;
    }
    const controller = new AbortController();
    const query = eventsKey ? `?events=${encodeURIComponent(eventsKey)}` : '';
    const resync = wasPausedRef.current;
    wasPausedRef.current = false;
    void runRealtimeLoop({
      url: `${API_BASE_URL}/realtime/stream${query}`,
      headers: () => {
        const current = getAuthToken();
        return current ? { Authorization: `Bearer ${current}` } : null;
      },
      signal: controller.signal,
      onMessage: emit,
      onStatus: setStatus,
      resyncOnFirstOpen: resync,
    });
    return () => controller.abort();
  }, [token, awake, eventsKey, emit]);

  // Pas de session ou onglet en veille : le flux est fermé, quel que soit le dernier état connu.
  const effectiveStatus: RealtimeStatus = token && awake ? status : 'off';
  const value = useMemo<RealtimeContextValue>(
    () => ({ status: effectiveStatus, subscribe, followEvent }),
    [effectiveStatus, subscribe, followEvent],
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

/** État de la connexion temps réel (`off` hors du tableau de bord). */
export function useRealtimeStatus(): RealtimeStatus {
  return useContext(RealtimeContext)?.status ?? 'off';
}

/**
 * Reçoit chaque message temps réel. Avec `eventId`, l'événement est suivi tant que l'écran est monté.
 * Sans effet hors du `RealtimeProvider` (pages publiques).
 */
export function useRealtime(handler: Listener, opts?: { eventId?: string | null }) {
  const ctx = useContext(RealtimeContext);
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  const subscribe = ctx?.subscribe;
  const followEvent = ctx?.followEvent;
  const eventId = opts?.eventId || null;

  useEffect(() => {
    if (!subscribe) return;
    return subscribe((message) => handlerRef.current(message));
  }, [subscribe]);

  useEffect(() => {
    if (!followEvent || !eventId) return;
    return followEvent(eventId);
  }, [followEvent, eventId]);
}

/**
 * Relit des données quand un message pertinent arrive (ou après une reconnexion).
 * Les rafales (ex. 30 scans en une minute à l'entrée) sont regroupées : une relecture au plus
 * toutes les `debounceMs`.
 */
export function useRealtimeRefresh(
  matches: (message: RealtimeServerMessage) => boolean,
  refresh: () => void | Promise<unknown>,
  opts?: { eventId?: string | null; debounceMs?: number; enabled?: boolean },
) {
  const refreshRef = useRef(refresh);
  const matchesRef = useRef(matches);
  useEffect(() => {
    refreshRef.current = refresh;
    matchesRef.current = matches;
  });
  const timerRef = useRef<number | null>(null);
  const debounceMs = opts?.debounceMs ?? 600;
  const enabled = opts?.enabled ?? true;

  useEffect(() => () => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
  }, []);

  useRealtime(
    (message) => {
      if (!enabled) return;
      if (message.type !== REALTIME_RESYNC && !matchesRef.current(message)) return;
      if (timerRef.current != null) return;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void Promise.resolve(refreshRef.current()).catch(() => undefined);
      }, debounceMs);
    },
    { eventId: enabled ? opts?.eventId : null },
  );
}

/** Intervalle de secours : plus lent quand le temps réel est actif. */
export function useFallbackPollInterval(liveMs: number, offlineMs: number): number {
  return useRealtimeStatus() === 'live' ? liveMs : offlineMs;
}
