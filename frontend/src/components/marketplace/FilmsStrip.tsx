'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ArrowRight, Clapperboard } from '@/components/icons';
import { type PublicFilmCard } from '@/lib/cinema';

/** Bandeau « Au cinéma » au-dessus des événements : affiches des films publiés, rien s'il n'y en a pas. */
export default function FilmsStrip() {
  const [films, setFilms] = useState<PublicFilmCard[]>([]);

  useEffect(() => {
    api
      .get('/public/films')
      .then((data) => setFilms((data?.films || []).slice(0, 12)))
      .catch(() => setFilms([]));
  }, []);

  if (films.length === 0) return null;

  return (
    <section aria-label="Au cinéma" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Clapperboard className="w-4 h-4 text-primary" aria-hidden /> Au cinéma
        </h2>
        <Link href="/films" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
          Tous les films <ArrowRight className="w-4 h-4" aria-hidden />
        </Link>
      </div>
      <ul className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-1 scrollbar-none sm:mx-0 sm:px-0">
        {films.map((f) => (
          <li key={f.id} className="w-24 shrink-0 sm:w-28">
            <Link href={`/films/${f.slug}`} className="group block space-y-1">
              {f.posterUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.posterUrl} alt="" loading="lazy" className="aspect-[2/3] w-full rounded-[var(--radius-button)] object-cover" />
              ) : (
                <span className="flex aspect-[2/3] w-full items-center justify-center rounded-[var(--radius-button)] bg-surface-muted">
                  <Clapperboard className="w-6 h-6 text-muted" aria-hidden />
                </span>
              )}
              <span className="block truncate text-xs font-semibold text-foreground group-hover:text-primary">{f.title}</span>
              {f.nextSession ? <span className="block truncate text-[11px] text-muted">{f.nextSession.label}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
