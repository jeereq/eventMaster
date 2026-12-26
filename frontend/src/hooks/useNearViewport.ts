'use client';

import { useEffect, useState, type RefObject } from 'react';

/** Passe à `true` quand l'élément approche de l'écran : les données lourdes ne sont demandées qu'à ce moment. */
export function useNearViewport(ref: RefObject<Element | null>, rootMargin = '600px'): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, near, rootMargin]);
  return near;
}
