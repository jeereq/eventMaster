'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ChevronRight, Clapperboard } from '@/components/icons';
import { type PublicFilmCard } from '@/lib/cinema';
import { EMPTY_FILM_FILTERS, filmDayKey, filmFacets, filmFiltersToParams, filterFilms, type FilmFilters } from '@/lib/filmFilters';
import FilmTicketCard from './FilmTicketCard';
import { FILM_CHIP_CLASS, filmChipTone } from './FilmsCatalogue';

/**
 * Rangée « Au cinéma » au-dessus des événements de la marketplace : rien s'il n'y a pas de film à l'affiche.
 * Raccourcis de jour et de genre, et un lien vers tous les films avec leurs filtres.
 */
export default function FilmsStrip({ hrefFor, allHref = '/marketplace/films' }: { hrefFor?: (slug: string) => string; allHref?: string } = {}) {
  const [films, setFilms] = useState<PublicFilmCard[]>([]);
  const [filters, setFilters] = useState<FilmFilters>(EMPTY_FILM_FILTERS);

  useEffect(() => {
    api
      .get('/public/films')
      .then((data) => setFilms(data?.films || []))
      .catch(() => setFilms([]));
  }, []);

  const now = useMemo(() => new Date(), []);
  const facets = useMemo(() => filmFacets(films, now), [films, now]);
  const rows = useMemo(() => filterFilms(films, filters, now), [films, filters, now]);

  if (films.length === 0) return null;

  const today = filmDayKey(now);
  const tomorrow = filmDayKey(new Date(now.getTime() + 86_400_000));
  const dayOptions = [
    facets.days.some((d) => d.value === today) ? { id: today, label: 'Aujourd’hui' } : null,
    facets.days.some((d) => d.value === tomorrow) ? { id: tomorrow, label: 'Demain' } : null,
    facets.hasWeekend ? { id: 'weekend', label: 'Ce week-end' } : null,
  ].filter((o): o is { id: string; label: string } => Boolean(o));
  const genres = facets.genres.length > 1 ? facets.genres.slice(0, 5) : [];
  const qs = filmFiltersToParams(filters).toString();
  const seeAll = `${allHref}${qs ? `?${qs}` : ''}`;

  return (
    <section aria-label="Au cinéma" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="flex flex-wrap items-center gap-x-2 font-display text-xl sm:text-2xl font-semibold tracking-[-0.01em] text-foreground">
          <Clapperboard className="w-5 h-5 text-primary" aria-hidden /> Au cinéma
          <span className="text-sm font-normal text-muted">
            · {films.length} film{films.length > 1 ? 's' : ''} à l’affiche
          </span>
        </h2>
        <Link href={seeAll} className="inline-flex min-h-10 items-center gap-0.5 text-sm font-semibold text-primary-solid hover:underline">
          Tous les films et filtres <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      {dayOptions.length + genres.length > 1 ? (
        <div role="group" aria-label="Filtrer les films" className="flex gap-2 overflow-x-auto scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0">
          {dayOptions.map((o) => {
            const on = filters.day === o.id;
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on}
                onClick={() => setFilters((f) => ({ ...f, day: on ? '' : o.id }))}
                className={cn(FILM_CHIP_CLASS, filmChipTone(on))}
              >
                {o.label}
              </button>
            );
          })}
          {dayOptions.length && genres.length ? <span aria-hidden className="my-2 w-px shrink-0 bg-border" /> : null}
          {genres.map((g) => {
            const on = filters.genre === g.value;
            return (
              <button
                key={g.value}
                type="button"
                aria-pressed={on}
                onClick={() => setFilters((f) => ({ ...f, genre: on ? '' : g.value }))}
                className={cn(FILM_CHIP_CLASS, filmChipTone(on))}
              >
                {g.value}
              </button>
            );
          })}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
          Aucun film pour ce choix.{' '}
          <button type="button" onClick={() => setFilters(EMPTY_FILM_FILTERS)} className="font-semibold text-primary-solid hover:underline">
            Voir tous les films
          </button>
        </p>
      ) : (
        // Même largeur de colonne que la grille des événements en dessous ; défile s'il y a plus de films.
        <ul className="flex gap-3 overflow-x-auto pb-2 scrollbar-none snap-x sm:gap-5">
          {rows.map(({ film, sessions }, i) => (
            <li
              key={film.id}
              className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] xl:w-[calc((100%-3.75rem)/4)]"
            >
              <FilmTicketCard film={film} sessions={sessions} withDay={Boolean(filters.day)} eager={i < 2} href={hrefFor?.(film.slug)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
