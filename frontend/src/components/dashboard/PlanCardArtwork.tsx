'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/cn';
import { useEventCovers } from './useEventCovers';

const SLIDE_MS = 5000;
/** Sans événement illustré : la photo de calendrier. */
const FALLBACK = '/images/events-hero.png';

/**
 * Visuel de la carte « Forfait actuel » : il fait défiler les affiches et photos des événements,
 * en commençant par celui en cours (ou le prochain). Fondu vers le texte et le bouton.
 * Pas de défilement si l'utilisateur réduit les animations.
 */
export default function PlanCardArtwork({ enabled }: { enabled: boolean }) {
  const covers = useEventCovers(enabled);
  const [broken, setBroken] = useState<string[]>([]);
  const [step, setStep] = useState(0);

  const usable = covers.filter((src) => !broken.includes(src));
  const slides = usable.length > 0 ? usable : [FALLBACK];
  const count = slides.length;
  const current = step % count;

  useEffect(() => {
    if (count < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setStep((n) => n + 1), SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [count]);

  // Seuls l'image affichée, la précédente (fondu) et la suivante (préchargée) sont montées.
  const mounted = new Set([current, (current + 1) % count, (current - 1 + count) % count]);

  return (
    <div aria-hidden className="pointer-events-none absolute right-0 top-0 h-[3.75rem] w-2/5 mask-l-from-35% mask-b-from-70% dark:opacity-50">
      {slides.map((src, index) =>
        mounted.has(index) ? (
          <Image
            key={src}
            src={src}
            alt=""
            fill
            unoptimized
            onError={() => setBroken((list) => (list.includes(src) ? list : [...list, src]))}
            className={cn(
              'select-none object-cover transition-opacity duration-1000 motion-reduce:transition-none',
              src === FALLBACK ? 'object-[85%_center]' : 'object-[center_25%]',
              index === current ? 'opacity-100' : 'opacity-0',
            )}
          />
        ) : null,
      )}
    </div>
  );
}
