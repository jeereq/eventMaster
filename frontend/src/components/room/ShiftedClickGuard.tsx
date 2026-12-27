'use client';

import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/**
 * Sur téléphone, choisir un meuble ouvre la barre d’outils et la vue descend sous le doigt : le
 * relâcher tombait alors sur le sol et annulait le choix. Quand la vue a bougé entre l’appui et le
 * relâcher, le clic ne désigne plus rien et on l’ignore.
 */
export function ShiftedClickGuard() {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    let at: { left: number; top: number } | null = null;
    const mine = (e: Event) => e.target === canvas;
    const down = (e: Event) => {
      at = mine(e) ? canvas.getBoundingClientRect() : null;
    };
    const click = (e: Event) => {
      if (!at || !mine(e)) return;
      const now = canvas.getBoundingClientRect();
      if (Math.abs(now.top - at.top) > 4 || Math.abs(now.left - at.left) > 4) e.stopPropagation();
      at = null;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('click', click, true);
    };
  }, [canvas]);
  return null;
}
