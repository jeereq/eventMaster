'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import PublicPageShell from '@/components/PublicPageShell';
import { Alert, Button } from '@/components/ui';
import { Clapperboard, Play, ArrowLeft } from '@/components/icons';
import { eventPublicHref } from '@/lib/safeAppPath';
import {
  formatDuration,
  formatFc,
  groupSessionsByDay,
  kinshasaTime,
  type PublicFilm,
  type PublicFilmSession,
} from '@/lib/cinema';

/** Fiche publique d'un film : affiche, infos, puis séances par jour. Un clic sur l'heure mène au choix du siège. */
export default function FilmDetailClient() {
  const params = useParams();
  const slug = String(params.slug || '');
  const [film, setFilm] = useState<PublicFilm | null>(null);
  const [sessions, setSessions] = useState<PublicFilmSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/public/films/${encodeURIComponent(slug)}`)
      .then((data) => {
        if (cancelled) return;
        setFilm(data.film);
        setSessions(data.sessions || []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Film introuvable.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const days = useMemo(() => groupSessionsByDay(sessions), [sessions]);
  const current = days.find((d) => d.day === day) || days[0] || null;

  return (
    <PublicPageShell faqHref="/faq">
      <div className="page-container w-full max-w-4xl pt-4 pb-16 sm:pt-8">
        <Link href="/marketplace/evenements" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Événements et cinéma
        </Link>

        {loading ? <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-surface-muted" /> : null}
        {!loading && (error || !film) ? <Alert variant="error">{error || 'Film introuvable.'}</Alert> : null}

        {film ? (
          <div className="space-y-6">
            <div className="flex gap-4 sm:gap-6">
              {film.posterUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={film.posterUrl}
                  alt={`Affiche de ${film.title}`}
                  className="h-44 w-30 shrink-0 rounded-[var(--radius-card)] object-cover shadow sm:h-64 sm:w-44"
                />
              ) : (
                <div className="flex h-44 w-30 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-surface-muted sm:h-64 sm:w-44">
                  <Clapperboard className="w-10 h-10 text-muted" />
                </div>
              )}
              <div className="min-w-0 space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">{film.cinema}</p>
                <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{film.title}</h1>
                <p className="text-sm text-muted">
                  {[formatDuration(film.durationMin), film.genre, film.ageRating ? `Dès ${film.ageRating} ans` : 'Tous publics']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {film.trailerUrl ? (
                  <a href={film.trailerUrl} target="_blank" rel="noreferrer" className="inline-flex">
                    <Button size="sm" variant="secondary" leftIcon={<Play className="w-4 h-4" />}>Bande-annonce</Button>
                  </a>
                ) : null}
              </div>
            </div>

            {film.synopsis ? <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">{film.synopsis}</p> : null}

            <section className="space-y-3" aria-labelledby="film-sessions">
              <h2 id="film-sessions" className="text-lg font-bold text-foreground">Séances</h2>
              {days.length === 0 ? (
                <p className="text-sm text-muted">Aucune séance à venir pour l’instant.</p>
              ) : (
                <>
                  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Jour">
                    {days.map((d) => {
                      const on = d.day === current?.day;
                      return (
                        <button
                          key={d.day}
                          type="button"
                          role="tab"
                          aria-selected={on}
                          onClick={() => setDay(d.day)}
                          className={`min-h-[44px] shrink-0 rounded-[var(--radius-button)] border px-4 text-sm capitalize ${
                            on ? 'border-primary bg-primary text-primary-foreground font-semibold' : 'border-border bg-surface text-foreground'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {current?.sessions.map((s) => {
                      const full = s.remaining === 0;
                      const body = (
                        <>
                          <span className="block font-display text-xl font-bold tabular-nums text-primary-solid">{kinshasaTime(s.date)}</span>
                          <span className="block text-xs text-muted">{s.room || ''}</span>
                          <span className="mt-1 block text-sm font-semibold">
                            {full ? 'Complet' : s.priceFc ? formatFc(s.priceFc) : 'Gratuit'}
                          </span>
                          {!full && s.remaining != null && s.remaining <= 20 ? (
                            <span className="block text-xs font-semibold text-amber-700 dark:text-amber-300">Plus que {s.remaining} places</span>
                          ) : null}
                        </>
                      );
                      return (
                        <li key={s.id}>
                          {full || !s.slug ? (
                            <div className="rounded-2xl border border-border bg-surface-muted p-3 opacity-60">{body}</div>
                          ) : (
                            <Link
                              href={eventPublicHref(s.slug)}
                              className="block rounded-2xl border border-border bg-surface p-3 transition hover:border-primary/40 hover:shadow-[0_12px_28px_-18px_rgba(16,41,28,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              {body}
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <p className="text-xs text-muted">Choisissez une heure : vous choisissez ensuite votre siège, puis vous payez.</p>
                </>
              )}
            </section>
          </div>
        ) : null}
      </div>
    </PublicPageShell>
  );
}
