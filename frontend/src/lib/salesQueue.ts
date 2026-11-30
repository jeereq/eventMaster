'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

/**
 * File d'attente virtuelle d'un grand événement, côté acheteur.
 * Le visiteur prend un numéro à l'ouverture du formulaire ; tant que son tour n'est pas
 * venu, le bouton de paiement attend et la position se met à jour toute seule.
 */
export type SalesQueueView = {
  ticket: string | null;
  admitted: boolean;
  position: number;
  etaSeconds: number;
  error: string | null;
};

type QueueResponse = { active: boolean; ticket?: string | null; admitted: boolean; position: number; etaSeconds: number };

const POLL_MS = 5000;

/** Durée d'attente lisible : « moins d'une minute », « environ 3 minutes ». */
export function formatQueueEta(seconds: number): string {
  if (seconds < 60) return 'moins d’une minute';
  const minutes = Math.round(seconds / 60);
  return `environ ${minutes} minute${minutes > 1 ? 's' : ''}`;
}

export function useSalesQueue(slug: string, enabled: boolean) {
  const [view, setView] = useState<SalesQueueView>({ ticket: null, admitted: !enabled, position: 0, etaSeconds: 0, error: null });
  const ticketRef = useRef<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!enabled || !slug) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const res: QueueResponse = await api.get(
          `/public/events/${slug}/queue?ticket=${encodeURIComponent(ticketRef.current || '')}`,
        );
        if (cancelled) return;
        setView((v) => ({ ...v, admitted: res.admitted, position: res.position, etaSeconds: res.etaSeconds, error: null }));
        if (!res.admitted) timer = window.setTimeout(poll, POLL_MS);
      } catch {
        if (!cancelled) timer = window.setTimeout(poll, POLL_MS * 2);
      }
    };

    api
      .post(`/public/events/${slug}/queue`, {})
      .then((res: QueueResponse) => {
        if (cancelled) return;
        ticketRef.current = res.ticket ?? null;
        setView({
          ticket: res.ticket ?? null,
          admitted: res.admitted,
          position: res.position,
          etaSeconds: res.etaSeconds,
          error: null,
        });
        if (res.active && !res.admitted) timer = window.setTimeout(poll, POLL_MS);
      })
      .catch(() => {
        // File indisponible : on laisse acheter, le serveur reste juge.
        if (!cancelled) setView((v) => ({ ...v, admitted: true, error: null }));
      });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [slug, enabled, round]);

  /** Le serveur a refusé le numéro (expiré ou tour pas venu) : on en reprend un. */
  const rejoin = useCallback(() => setRound((r) => r + 1), []);

  return { ...view, rejoin };
}
