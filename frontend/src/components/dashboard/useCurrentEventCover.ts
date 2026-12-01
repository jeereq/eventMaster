'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { coverFromPhotos } from '@/components/ui';
import { pickCurrentEvent } from '@/lib/eventGroups';

/** Relecture périodique : l'événement en cours change au fil de la journée. */
const REFRESH_MS = 5 * 60_000;

interface ListedEvent {
  date: string;
  endsAt?: string | null;
  photos?: unknown;
}

/**
 * Visuel de l'événement en cours (ou du prochain) de l'organisation, pour la carte « Forfait actuel »
 * de la barre latérale. null tant que rien n'est chargé, ou s'il n'y a aucun événement avec visuel.
 */
export function useCurrentEventCover(enabled: boolean): string | null {
  const [cover, setCover] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () =>
      api
        .get('/events')
        .then((data: { events?: ListedEvent[] }) => {
          if (cancelled) return;
          const withCover = (data.events || []).map((e) => ({ ...e, cover: coverFromPhotos(e.photos) ?? null }));
          setCover(pickCurrentEvent(withCover)?.cover ?? null);
        })
        .catch(() => {
          /* Visuel par défaut : rien à signaler à l'utilisateur. */
        });
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return enabled ? cover : null;
}
