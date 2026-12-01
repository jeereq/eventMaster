'use client';

import { useCallback, useMemo, useState } from 'react';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';

/** Vue 3D réduite (largeur en px) gardée pour la carte d'une salle. */
const THUMB_WIDTH = 720;

interface ThumbRoom {
  id: string;
  updatedAt?: string;
  layoutBlueprint?: unknown;
}

function storageKey(room: ThumbRoom) {
  return `em-room-card-3d-v4:${room.id}:${room.updatedAt ?? ''}`;
}

function readStored(room: ThumbRoom): string | null {
  try {
    return window.localStorage.getItem(storageKey(room));
  } catch {
    return null;
  }
}

/** Réduit la capture (PNG plein format) en JPEG léger pour la garder dans le navigateur. */
function shrink(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, THUMB_WIDTH / img.naturalWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Vues 3D des salles pour leurs cartes : rendues une à une hors écran (LayoutThumbnailCapture),
 * puis gardées dans ce navigateur jusqu'à la prochaine modification de la salle.
 * `pending` est la salle à rendre maintenant ; `thumbs` donne la vue 3D déjà prête de chaque salle.
 */
export function useRoomCardThumbs(rooms: ThumbRoom[]) {
  const [captured, setCaptured] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, true>>({});

  // Vues déjà gardées dans le navigateur (les salles n'arrivent qu'après le chargement, côté navigateur).
  const stored = useMemo(() => {
    const found: Record<string, string> = {};
    if (typeof window === 'undefined') return found;
    for (const room of rooms) {
      const value = readStored(room);
      if (value) found[room.id] = value;
    }
    return found;
  }, [rooms]);

  const thumbs = useMemo(() => ({ ...stored, ...captured }), [stored, captured]);

  const pending = useMemo(
    () => rooms.find((r) => r.layoutBlueprint && !thumbs[r.id] && !failed[r.id]) ?? null,
    [rooms, thumbs, failed],
  );

  const onCaptured = useCallback(async (room: ThumbRoom, dataUrl: string) => {
    const small = await shrink(dataUrl);
    try {
      const key = storageKey(room);
      // Les anciennes vues de cette salle (autre version ou autre modification) ne servent plus.
      for (const k of Object.keys(window.localStorage)) {
        if (k.startsWith('em-room-card-3d') && k.includes(`:${room.id}:`) && k !== key) window.localStorage.removeItem(k);
      }
      window.localStorage.setItem(key, small);
    } catch {
      /* Stockage plein ou bloqué : la vue reste affichée pour cette visite. */
    }
    setCaptured((prev) => ({ ...prev, [room.id]: small }));
  }, []);

  const onFailed = useCallback((room: ThumbRoom) => {
    setFailed((prev) => ({ ...prev, [room.id]: true }));
  }, []);

  return {
    thumbs,
    pending: pending as (ThumbRoom & { layoutBlueprint: RoomLayoutBlueprint }) | null,
    onCaptured,
    onFailed,
  };
}
