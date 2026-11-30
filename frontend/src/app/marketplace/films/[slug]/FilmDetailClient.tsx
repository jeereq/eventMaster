'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import PublicPageShell from '@/components/PublicPageShell';
import { Alert } from '@/components/ui';
import { ArrowLeft, Armchair, Clapperboard, Clock, ExternalLink, MapPin, Play, Ticket, X } from '@/components/icons';
import { eventPublicHref } from '@/lib/safeAppPath';
import {
  formatDuration,
  formatFc,
  groupSessionsByDay,
  kinshasaTime,
  placeArea,
  placeMapLinks,
  trailerEmbedUrl,
  type PublicFilm,
  type PublicFilmSession,
} from '@/lib/cinema';

/** Petite carte OpenStreetMap centrée sur le cinéma, avec son repère. */
function osmEmbedUrl(lat: number, lng: number): string {
  const dLat = 0.004;
  const dLng = 0.006;
  const bbox = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((n) => n.toFixed(5)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
}

const MAP_LINK_CLASS =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border px-3 text-xs font-semibold text-foreground hover:bg-surface-muted';

/** Fiche publique d'un film : affiche, infos, lieu sur la carte, puis séances par jour. Un clic sur l'heure mène au choix du siège. */
export default function FilmDetailClient() {
  const params = useParams();
  const slug = String(params.slug || '');
  const [film, setFilm] = useState<PublicFilm | null>(null);
  const [sessions, setSessions] = useState<PublicFilmSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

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
  const place = film?.place || null;
  const area = placeArea(place);
  const links = place ? placeMapLinks(place) : null;
  const hasPoint = place?.latitude != null && place?.longitude != null;
  const embed = trailerEmbedUrl(film?.trailerUrl);
  const prices = sessions.map((s) => s.priceFc || 0);
  const minPrice = prices.length ? Math.min(...prices) : null;
  const next = sessions.find((s) => s.remaining !== 0) || null;

  const chips = film
    ? [formatDuration(film.durationMin), film.genre, film.ageRating ? `${film.ageRating} ans et +` : 'Tous publics'].filter(Boolean)
    : [];

  return (
    <PublicPageShell faqHref="/faq">
      <div className="page-container w-full max-w-6xl pt-4 pb-16 sm:pt-8">
        <Link href="/marketplace/evenements" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Événements et cinéma
        </Link>

        {loading ? <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" /> : null}
        {!loading && (error || !film) ? <Alert variant="error">{error || 'Film introuvable.'}</Alert> : null}

        {film ? (
          <div className="space-y-6">
            {/* En-tête : affiche sur fond flouté, comme le haut des cartes « billet » */}
            <header className="relative overflow-hidden rounded-2xl bg-[#1f4a33] text-white">
              {film.posterUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={film.posterUrl} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl" />
              ) : null}
              <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/35 to-black/10" />
              <div className="relative flex flex-col gap-5 p-4 sm:flex-row sm:items-end sm:gap-7 sm:p-7">
                {film.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={film.posterUrl}
                    alt={`Affiche de ${film.title}`}
                    className="aspect-[2/3] w-32 shrink-0 rounded-xl object-cover shadow-2xl ring-1 ring-white/20 sm:w-48"
                  />
                ) : (
                  <div className="flex aspect-[2/3] w-32 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:w-48">
                    <Clapperboard className="w-10 h-10 opacity-60" />
                  </div>
                )}
                <div className="min-w-0 space-y-3">
                  <p className="font-display text-xs uppercase tracking-[0.16em] text-amber-200">{film.cinema}</p>
                  <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">{film.title}</h1>
                  <ul className="flex flex-wrap gap-2" aria-label="Informations">
                    {chips.map((c) => (
                      <li key={c} className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold backdrop-blur-sm">{c}</li>
                    ))}
                  </ul>
                  {place ? (
                    <p className="flex items-start gap-1.5 text-sm text-white/90">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span>
                        {place.location}
                        {area ? <span className="text-white/70"> · {area}</span> : null}
                      </span>
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {days.length > 0 ? (
                      <a
                        href="#film-sessions"
                        className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] bg-white px-4 text-sm font-semibold text-[#1e1f21] hover:bg-white/90"
                      >
                        <Ticket className="h-4 w-4" aria-hidden />
                        {minPrice ? `Réserver · dès ${formatFc(minPrice)}` : 'Réserver une place'}
                      </a>
                    ) : null}
                    {film.trailerUrl ? (
                      embed ? (
                        <button
                          type="button"
                          onClick={() => setTrailerOpen((v) => !v)}
                          aria-expanded={trailerOpen}
                          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] border border-white/40 px-4 text-sm font-semibold hover:bg-white/10"
                        >
                          {trailerOpen ? <X className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
                          {trailerOpen ? 'Fermer la bande-annonce' : 'Bande-annonce'}
                        </button>
                      ) : (
                        <a
                          href={film.trailerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] border border-white/40 px-4 text-sm font-semibold hover:bg-white/10"
                        >
                          <Play className="h-4 w-4" aria-hidden /> Bande-annonce
                        </a>
                      )
                    ) : null}
                  </div>
                </div>
              </div>
            </header>

            {trailerOpen && embed ? (
              <div className="aspect-video overflow-hidden rounded-2xl bg-black">
                <iframe
                  src={embed}
                  title={`Bande-annonce de ${film.title}`}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            ) : null}

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-6">
                {film.synopsis ? (
                  <section className="space-y-2" aria-labelledby="film-synopsis">
                    <h2 id="film-synopsis" className="font-display text-lg font-semibold text-foreground">Synopsis</h2>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-foreground sm:text-base">{film.synopsis}</p>
                  </section>
                ) : null}

                <section id="film-sessions" className="scroll-mt-24 space-y-3" aria-labelledby="film-sessions-title">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="film-sessions-title" className="font-display text-lg font-semibold text-foreground">Séances</h2>
                    {next ? (
                      <span className="text-sm text-muted first-letter:uppercase">Prochaine : {next.label}</span>
                    ) : null}
                  </div>
                  {days.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted">Aucune séance à venir pour l’instant.</p>
                  ) : (
                    <>
                      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 scrollbar-none sm:mx-0 sm:px-0" role="tablist" aria-label="Jour">
                        {days.map((d) => {
                          const on = d.day === current?.day;
                          return (
                            <button
                              key={d.day}
                              type="button"
                              role="tab"
                              aria-selected={on}
                              onClick={() => setDay(d.day)}
                              className={cn(
                                'min-h-[44px] shrink-0 rounded-full border px-4 text-sm capitalize transition',
                                on ? 'border-primary bg-primary text-primary-foreground font-semibold' : 'border-border bg-surface text-foreground hover:border-primary/40',
                              )}
                            >
                              {d.label}
                              <span className={cn('ml-1.5 text-xs', on ? 'opacity-80' : 'text-muted')}>{d.sessions.length}</span>
                            </button>
                          );
                        })}
                      </div>
                      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {current?.sessions.map((s) => {
                          const full = s.remaining === 0;
                          const few = !full && s.remaining != null && s.remaining <= 20;
                          const body = (
                            <>
                              <span className="flex items-center justify-between gap-2">
                                <span className="font-display text-2xl font-bold tabular-nums text-primary-solid">{kinshasaTime(s.date)}</span>
                                {s.room ? <span className="truncate text-xs text-muted">{s.room}</span> : null}
                              </span>
                              <span className="mt-2 flex items-baseline justify-between gap-2 border-t border-dashed border-border pt-2">
                                <span className="text-sm font-semibold tabular-nums">
                                  {full ? 'Complet' : s.priceFc ? `${s.zoned ? 'Dès ' : ''}${formatFc(s.priceFc)}` : 'Gratuit'}
                                </span>
                                {few ? (
                                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Plus que {s.remaining}</span>
                                ) : !full && s.remaining != null ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-muted">
                                    <Armchair className="h-3.5 w-3.5" aria-hidden /> {s.remaining}
                                  </span>
                                ) : null}
                              </span>
                            </>
                          );
                          return (
                            <li key={s.id}>
                              {full || !s.slug ? (
                                <div className="rounded-2xl border border-border bg-surface-muted p-3 opacity-60">{body}</div>
                              ) : (
                                <Link
                                  href={eventPublicHref(s.slug)}
                                  aria-label={`Séance de ${kinshasaTime(s.date)}, choisir mon siège`}
                                  className="block rounded-2xl border border-border bg-surface p-3 transition hover:border-primary/40 hover:shadow-[0_12px_28px_-18px_rgba(16,41,28,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                  {body}
                                </Link>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        <Clock className="h-3.5 w-3.5" aria-hidden /> Choisissez une heure, puis votre siège sur le plan de la salle, et payez par Mobile Money ou carte.
                      </p>
                    </>
                  )}
                </section>
              </div>

              {place ? (
                <aside className="lg:sticky lg:top-24 lg:self-start" aria-labelledby="film-place">
                  <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                    {hasPoint ? (
                      <iframe
                        src={osmEmbedUrl(place.latitude as number, place.longitude as number)}
                        title={`Carte : ${film.cinema}`}
                        loading="lazy"
                        className="block h-52 w-full border-0 bg-surface-muted"
                      />
                    ) : null}
                    <div className="space-y-3 p-4">
                      <div>
                        <h2 id="film-place" className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Où voir le film</h2>
                        <p className="mt-1 font-semibold text-foreground">{film.cinema}</p>
                        <p className="text-sm text-foreground">{place.location}</p>
                        {area ? <p className="text-xs text-muted">{area}</p> : null}
                      </div>
                      {links ? (
                        <div className="flex flex-wrap gap-2">
                          <a href={links.google} target="_blank" rel="noreferrer" className={MAP_LINK_CLASS}>
                            Google Maps <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                          </a>
                          <a href={links.waze} target="_blank" rel="noreferrer" className={MAP_LINK_CLASS}>
                            Waze <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                          </a>
                          {links.osm ? (
                            <a href={links.osm} target="_blank" rel="noreferrer" className={MAP_LINK_CLASS}>
                              OpenStreetMap <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                            </a>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </aside>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </PublicPageShell>
  );
}
