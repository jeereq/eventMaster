'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import PublicPageShell from '@/components/PublicPageShell';
import { Clapperboard } from '@/components/icons';
import { formatDuration, formatFc, type PublicFilmCard } from '@/lib/cinema';

/** Films à l'affiche : tous les films publiés qui ont une séance à venir. */
export default function PublicFilmsPage() {
  const [films, setFilms] = useState<PublicFilmCard[] | null>(null);

  useEffect(() => {
    api
      .get('/public/films')
      .then((data) => setFilms(data.films || []))
      .catch(() => setFilms([]));
  }, []);

  return (
    <PublicPageShell faqHref="/faq">
      <div className="page-container w-full pt-6 pb-16 sm:pt-10 space-y-6">
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Films à l’affiche</h1>
        {films === null ? <p className="text-sm text-muted">Chargement…</p> : null}
        {films?.length === 0 ? <p className="text-sm text-muted">Aucun film à l’affiche pour l’instant.</p> : null}
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {films?.map((f) => (
            <li key={f.id}>
              <Link href={`/films/${f.slug}`} className="group block space-y-2">
                {f.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.posterUrl} alt="" loading="lazy" className="aspect-[2/3] w-full rounded-[var(--radius-card)] object-cover" />
                ) : (
                  <span className="flex aspect-[2/3] w-full items-center justify-center rounded-[var(--radius-card)] bg-surface-muted">
                    <Clapperboard className="w-10 h-10 text-muted" />
                  </span>
                )}
                <span className="block font-semibold text-foreground group-hover:text-primary">{f.title}</span>
                <span className="block text-xs text-muted">
                  {[f.cinema, formatDuration(f.durationMin)].filter(Boolean).join(' · ')}
                </span>
                {f.nextSession ? (
                  <span className="block text-xs text-foreground">
                    {f.nextSession.label}
                    {f.nextSession.priceFc ? ` · ${formatFc(f.nextSession.priceFc)}` : ''}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </PublicPageShell>
  );
}
