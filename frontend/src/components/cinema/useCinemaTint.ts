'use client';

import { useEffect } from 'react';
import { DEFAULT_CINEMA_TINT, tintFromPixels, type CinemaTint } from '@/lib/cinemaTint';

const cache = new Map<string, Promise<CinemaTint>>();

/** Lit l'affiche en petit sur un canevas. Une affiche d'un autre site sans CORS reste illisible : teinte par défaut. */
function readPosterTint(url: string): Promise<CinemaTint> {
  const known = cache.get(url);
  if (known) return known;
  const promise = new Promise<CinemaTint>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 36;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(DEFAULT_CINEMA_TINT);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(tintFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data) ?? DEFAULT_CINEMA_TINT);
      } catch {
        resolve(DEFAULT_CINEMA_TINT);
      }
    };
    img.onerror = () => resolve(DEFAULT_CINEMA_TINT);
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
      if (!cancelled) applyTint(tint);
    });
    return () => {
      cancelled = true;
    };
  }, [posterUrl]);
}
