'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Clapperboard } from '@/components/icons';
import { type PublicFilmCard } from '@/lib/cinema';
import FilmTicketCard from './FilmTicketCard';

/** Rangée « Au cinéma » au-dessus des événements de la marketplace : rien s'il n'y a pas de film à l'affiche. */
export default function FilmsStrip() {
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
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
        <Clapperboard className="w-5 h-5 text-primary" aria-hidden /> Au cinéma
        <span className="text-sm font-normal text-muted">
          · {films.length} film{films.length > 1 ? 's' : ''} à l’affiche
        </span>
      </h2>
      <ul className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-2 scrollbar-none snap-x sm:mx-0 sm:gap-4 sm:px-0">
        {films.map((f, i) => (
          <li key={f.id} className="w-40 shrink-0 snap-start sm:w-48">
            <FilmTicketCard film={f} eager={i < 2} />
          </li>
        ))}
      </ul>
    </section>
  );
}
