'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Clapperboard } from '@/components/icons';
import { type PublicFilmCard } from '@/lib/cinema';
import FilmTicketCard from './FilmTicketCard';

/** Rangée « Au cinéma » au-dessus des événements de la marketplace : rien s'il n'y a pas de film à l'affiche. */
export default function FilmsStrip({ hrefFor }: { hrefFor?: (slug: string) => string } = {}) {
  const [films, setFilms] = useState<PublicFilmCard[]>([]);

  useEffect(() => {
    api
      .get('/public/films')
      .then((data) => setFilms(data?.films || []))
      .catch(() => setFilms([]));
  }, []);

  if (films.length === 0) return null;

  return (
    <section aria-label="Au cinéma" className="space-y-2.5">
      <h2 className="flex flex-wrap items-center gap-x-2 font-display text-xl sm:text-2xl font-semibold tracking-[-0.01em] text-foreground">
        <Clapperboard className="w-5 h-5 text-primary" aria-hidden /> Au cinéma
        <span className="text-sm font-normal text-muted">
          · {films.length} film{films.length > 1 ? 's' : ''} à l’affiche
        </span>
      </h2>
      {/* Même largeur de colonne que la grille des événements en dessous ; défile s'il y a plus de films. */}
      <ul className="flex gap-3 overflow-x-auto pb-2 scrollbar-none snap-x sm:gap-5">
        {films.map((f, i) => (
          <li
            key={f.id}
            className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] xl:w-[calc((100%-3.75rem)/4)]"
          >
            <FilmTicketCard film={f} eager={i < 2} href={hrefFor?.(f.slug)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
