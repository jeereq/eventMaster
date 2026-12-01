'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_CINEMA_TINT, tintFromPixels, type CinemaTint } from '@/lib/cinemaTint';

const cache = new Map<string, Promise<CinemaTint | null>>();

/** Lit l'affiche en petit sur un canevas. Une affiche d'un autre site sans CORS reste illisible : null. */
function readPosterTint(url: string): Promise<CinemaTint | null> {
  const known = cache.get(url);
  if (known) return known;
  const promise = new Promise<CinemaTint | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 36;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(tintFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  cache.set(url, promise);
  return promise;
}

/** Coque de l'onglet Cinéma du tableau de bord, et fiche publique d'un film. */
const TINT_TARGETS = '.em-cinema, [data-cinema-tint]';

function applyTint(tint: CinemaTint) {
  document.querySelectorAll<HTMLElement>(TINT_TARGETS).forEach((el) => {
    el.style.setProperty('--cinema-tint', tint.tint);
    el.style.setProperty('--cinema-accent', tint.accent);
  });
}

/**
 * Teinte l'onglet Cinéma (barre latérale, bandeau, programme, boutons) ou la fiche publique d'un film
 * aux couleurs de l'affiche du film présenté ; la transition est portée par le CSS.
 * Sans affiche, la teinte par défaut revient.
 */
export function useCinemaTint(posterUrl: string | null | undefined) {
  useEffect(() => {
    let cancelled = false;
    if (!posterUrl) {
      applyTint(DEFAULT_CINEMA_TINT);
      return;
    }
    void readPosterTint(posterUrl).then((tint) => {
      if (!cancelled) applyTint(tint ?? DEFAULT_CINEMA_TINT);
    });
    return () => {
      cancelled = true;
    };
  }, [posterUrl]);
}

/**
 * Teinte d'une affiche ou d'une photo, pour colorer un seul élément. La précédente reste le temps de
 * lire la suivante (la transition CSS enchaîne) ; null sans image, ou si elle est illisible.
 */
export function usePosterTint(url: string | null | undefined): CinemaTint | null {
  const [tint, setTint] = useState<CinemaTint | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void readPosterTint(url).then((next) => {
      if (!cancelled) setTint(next);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return url ? tint : null;
}
