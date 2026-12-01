'use client';

import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';

const SLIDE_MS = 3500;

/**
 * Pastille qui alterne entre une information (date, « Jour J »…) et les photos d’un événement.
 * Un clic passe à la suivante ; le défilement s’arrête au survol, au focus et si l’utilisateur
 * réduit les animations. La première face donne sa taille à la pastille.
 */
export default function AlternatingTile({
  front,
  frontLabel,
  frontClassName,
  images,
  className,
}: {
  front: React.ReactNode;
  /** Texte de la première face, pour les lecteurs d’écran. */
  frontLabel: string;
  frontClassName?: string;
  images: string[];
  className?: string;
}) {
  const [broken, setBroken] = useState<string[]>([]);
  const slides = images.filter((url) => !broken.includes(url));
  const count = slides.length + 1;

  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const current = step % count;

  useEffect(() => {
    if (paused || count < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setStep((n) => n + 1), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [step, paused, count]);

  const slide = (index: number) =>
    cn(
      'transition-[opacity,translate] duration-700 ease-out motion-reduce:transition-none',
      current === index ? 'translate-x-0 opacity-100' : index < current ? '-translate-x-full opacity-0' : 'translate-x-full opacity-0',
    );

  return (
    <button
      type="button"
      onClick={() => setStep((n) => n + 1)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-label={current === 0 ? `${frontLabel} — voir la photo` : `Photo de l’événement — voir ${frontLabel}`}
      className={cn(
        'relative grid overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        className,
      )}
    >
      <span className={cn(slide(0), frontClassName)}>{front}</span>
      {slides.map((url, index) => (
        <span key={url} className={cn('absolute inset-0', slide(index + 1))}>
          {/* eslint-disable-next-line @next/next/no-img-element -- les photos viennent d’hébergeurs variés. */}
          <img
            src={url}
            alt=""
            className="h-full w-full object-cover object-[center_25%]"
            onError={() => setBroken((list) => [...list, url])}
          />
        </span>
      ))}
      {/* Repères de position. */}
      {count > 1 ? (
        <span aria-hidden className="absolute inset-x-0 bottom-1.5 flex justify-center gap-1">
          {Array.from({ length: count }).map((_, index) => (
            <span
              key={index}
              className={cn(
                'h-1.5 rounded-full shadow-[0_0_3px_rgba(0,0,0,0.35)] transition-all duration-300',
                current === index ? 'w-3.5' : 'w-1.5 opacity-60',
                current === 0 ? 'bg-primary' : 'bg-white',
              )}
            />
          ))}
        </span>
      ) : null}
    </button>
  );
}
