'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { coverFromPhotos } from '@/components/ui';
import { eventCoverRotation } from '@/lib/eventGroups';

/** Relecture périodique : l'événement en cours change au fil de la journée. */
const REFRESH_MS = 5 * 60_000;
const NO_COVERS: string[] = [];

interface ListedEvent {
  date: string;
  endsAt?: string | null;
  photos?: unknown;
}

/**
 * Visuels des événements de l'organisation, pour la carte « Forfait actuel » de la barre latérale.
 * Liste vide tant que rien n'est chargé, ou s'il n'y a aucun événement avec visuel.
 */
export function useEventCovers(enabled: boolean): string[] {
  const [covers, setCovers] = useState<string[]>(NO_COVERS);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () =>
      api
        .get('/events')
        .then((data: { events?: ListedEvent[] }) => {
          if (cancelled) return;
          const next = eventCoverRotation(
            (data.events || []).map((e) => ({ ...e, cover: coverFromPhotos(e.photos) ?? null })),
          );
          // Même liste : on garde l'ancienne, pour ne pas relancer le défilement.
          setCovers((previous) => (previous.join('\n') === next.join('\n') ? previous : next));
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

  return enabled ? covers : NO_COVERS;
}
