import React from 'react';
import { cn } from '@/lib/cn';
import { mpaRating } from '@/lib/cinema';

/**
 * Âge minimum d'un film, affiché avec la classification américaine (PG, PG-13, R, NC-17) :
 * lettres blanches dans un rectangle noir aux coins arrondis, lisible sur une affiche comme sur fond clair.
 * Rien n'est affiché pour un film tous publics.
 */
export default function AgeBadge({ age, size = 'sm', className }: { age: number | null | undefined; size?: 'sm' | 'md'; className?: string }) {
  const rating = mpaRating(age);
  if (!rating) return null;
  const label = `Classé ${rating} : interdit aux moins de ${age} ans`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[4px] bg-black font-bold leading-none tracking-wide text-white ring-1 ring-white/40 whitespace-nowrap',
        size === 'md' ? 'h-7 px-2 text-[13px]' : 'h-5 px-1.5 text-[10px]',
        className,
      )}
    >
      {rating}
    </span>
  );
}
