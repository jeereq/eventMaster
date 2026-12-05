'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import AgeBadge from '@/components/cinema/AgeBadge';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import PublicPageShell from '@/components/PublicPageShell';
import { Alert } from '@/components/ui';
import { ArrowLeft, Clapperboard, ExternalLink, MapPin, Play, Ticket, X } from '@/components/icons';
import { eventPublicHref } from '@/lib/safeAppPath';
import { dashboardEventHref } from '@/lib/marketplace';
import { catalogueReturnBackLabel, getCatalogueReturn } from '@/lib/catalogueQuery';
import { useCinemaTint } from '@/components/cinema/useCinemaTint';
import { formatEventPrice } from '@/lib/eventCurrency';
import ShareButton from '@/components/ShareButton';
import { filmSessionsShareText } from '@/lib/filmShare';
import { splitGenres } from '@/lib/filmFilters';
import {
  dayChip,
  filmPublicHref,
  formatDuration,
  groupSessionsByDay,
  kinshasaTime,
  placeArea,
  placeMapLinks,
  trailerEmbedUrl,
  type PublicFilm,
  type PublicFilmSession,
} from '@/lib/cinema';

const noopSubscribe = () => () => {};

/** Petite carte OpenStreetMap centrée sur le cinéma, avec son repère. */
function osmEmbedUrl(lat: number, lng: number): string {
  const dLat = 0.004;
  const dLng = 0.006;
  const bbox = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((n) => n.toFixed(5)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
}

const MAP_LINK_CLASS =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border px-3 text-xs font-semibold text-foreground hover:bg-surface-muted';

/** Hors du tableau de bord, la fiche vit dans la coque publique (en-tête, pied de page). */
function Shell({ dashboard, children }: { dashboard: boolean; children: React.ReactNode }) {
  return dashboard ? <>{children}</> : <PublicPageShell faqHref="/faq">{children}</PublicPageShell>;
}

/** Fiche publique d'un film : affiche, infos, lieu sur la carte, puis séances par jour. Un clic sur l'heure mène au choix du siège. */
export default function FilmDetailClient({
  dashboard = false,
  initial = null,
}: { dashboard?: boolean; initial?: { film: PublicFilm; sessions: PublicFilmSession[] } | null } = {}) {
  const params = useParams();
  const router = useRouter();
  // Dans l'espace connecté (Explorer), on reste dans le tableau de bord : retour au catalogue, séances en version dashboard.
  const sessionHref = (sessionSlug: string) => (dashboard ? dashboardEventHref(sessionSlug) : eventPublicHref(sessionSlug));
  const slug = String(params.slug || '');
  const [film, setFilm] = useState<PublicFilm | null>(initial?.film ?? null);
  const [sessions, setSessions] = useState<PublicFilmSession[]>(initial?.sessions ?? []);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState('');
  // Jour choisi dans la liste des films (?jour=AAAA-MM-JJ) : la fiche s'ouvre sur ses horaires.
  // Lu après l'hydratation : le HTML serveur (sans ?jour) et le premier rendu navigateur restent identiques.
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('jour');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation unique avec l'URL au montage
    if (fromUrl) setDay(fromUrl);
  }, []);
  const [trailerOpen, setTrailerOpen] = useState(false);

  // Fiche déjà rendue par le serveur : le rafraîchissement n'affiche pas d'erreur s'il échoue.
  const hadInitial = Boolean(initial);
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
        if (!cancelled && !hadInitial) setError(err instanceof Error ? err.message : 'Film introuvable.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, hadInitial]);

  const days = useMemo(() => groupSessionsByDay(sessions), [sessions]);
  const current = days.find((d) => d.day === day) || days[0] || null;
  const place = film?.place || null;
  const area = placeArea(place);
  const links = place ? placeMapLinks(place) : null;
  const hasPoint = place?.latitude != null && place?.longitude != null;
  const embed = trailerEmbedUrl(film?.trailerUrl);
  const cheapest = sessions.length ? sessions.reduce((a, b) => ((b.priceFc || 0) < (a.priceFc || 0) ? b : a)) : null;
  const minPrice = cheapest?.priceFc || null;
  const price = (s: { priceFc: number | null; currency?: PublicFilmSession['currency']; rate?: number | null }) =>
    formatEventPrice(s.priceFc, s.currency, s.rate);
  const next = sessions.find((s) => s.remaining !== 0) || null;
  useCinemaTint(film?.posterUrl);
  // Toujours le lien public de la fiche, même depuis Explorer.
  const shareUrl = film ? filmPublicHref(film.slug) : undefined;
  const backHref = dashboard ? '/dashboard/catalogue' : '/marketplace/evenements';
  // Libellé de la liste d'origine (Films, Événements, Explorer…), lu côté navigateur.
  const storedLabel = useSyncExternalStore(
    noopSubscribe,
    () => catalogueReturnBackLabel(getCatalogueReturn(backHref, dashboard ? '/dashboard' : '/marketplace')),
    () => null,
  );
  const backLabel = storedLabel && storedLabel !== 'Retour' ? storedLabel : dashboard ? 'Explorer' : 'Événements et cinéma';

  const chips = film
    ? [formatDuration(film.durationMin), ...splitGenres(film.genre), film.ageRating ? `${film.ageRating} ans et +` : 'Tous publics'].filter(Boolean)
    : [];

  return (
    <Shell dashboard={dashboard}>
      <div data-cinema-tint className={cn('w-full max-w-6xl pb-16', dashboard ? 'mx-auto' : 'page-container pt-4 sm:pt-8')}>
        <Link
          href={backHref}
          onClick={(e) => {
            // Retrouve la liste et ses filtres laissés avant d'ouvrir le film.
            e.preventDefault();
            router.push(getCatalogueReturn(backHref, dashboard ? '/dashboard' : '/marketplace'));
          }}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4" /> {backLabel}
        </Link>

        {loading ? <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" /> : null}
        {!loading && (error || !film) ? <Alert variant="error">{error || 'Film introuvable.'}</Alert> : null}

        {film ? (
          <div className="space-y-6">
            {/* En-tête aux couleurs de l'affiche du film. */}
            <header className="em-film-hero relative overflow-hidden rounded-2xl text-white">
              <div className="relative flex flex-col gap-5 p-4 sm:flex-row sm:items-end sm:gap-8 sm:p-8">
                {film.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={film.posterUrl}
                    alt={`Affiche de ${film.title}`}
                    className="aspect-[2/3] w-36 shrink-0 rounded-xl object-cover shadow-[0_30px_60px_-24px_rgba(0,0,0,.9)] sm:w-52"
                  />
                ) : (
                  <div className="flex aspect-[2/3] w-36 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:w-52">
                    <Clapperboard className="w-10 h-10 opacity-60" />
                  </div>
                )}
                <div className="min-w-0 space-y-3">
                  <h1 className="font-display text-balance text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">{film.title}</h1>
                  <ul className="flex flex-wrap items-center gap-2" aria-label="Informations">
                    {film.ageRating ? (
                      <li>
                        <AgeBadge age={film.ageRating} size="md" />
                      </li>
                    ) : null}
                    {chips.map((c) => (
                      <li key={c} className="flex items-center rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">{c}</li>
                    ))}
                  </ul>
                  {place ? (
                    <p className="flex items-start gap-1.5 text-sm text-white/90">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span>
                        <span className="font-semibold">{film.cinema}</span>
                        <span className="text-white/75"> · {[place.location, area].filter(Boolean).join(' · ')}</span>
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
                        {minPrice && cheapest ? `Réserver · dès ${price(cheapest)}` : 'Réserver une place'}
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
                    <ShareButton
                      variant="button"
                      showLabel
                      label="Partager le film"
                      title={film.title}
                      text={[film.title, film.cinema, area].filter(Boolean).join(' · ')}
                      url={shareUrl}
                      className="min-h-11 border-white/40 bg-transparent px-4 text-sm text-white hover:bg-white/10"
                    />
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <h2 id="film-sessions-title" className="font-display text-lg font-semibold text-foreground">Séances</h2>
                      {next?.label ? (
                        <span className="text-sm text-muted first-letter:uppercase">Prochaine : {next.label}</span>
                      ) : null}
                    </div>
                    {days.length > 0 ? (
                      // Toutes les séances à venir en un message, avec le lien de la fiche pour réserver.
                      <ShareButton
                        variant="button"
                        showLabel
                        copyText
                        label="Partager toutes les séances"
                        copiedLabel="Séances copiées"
                        title={`${film.title} : les séances`}
                        text={filmSessionsShareText({ title: film.title, cinema: film.cinema, place: area }, sessions)}
                        url={shareUrl}
                      />
                    ) : null}
                  </div>
                  {days.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted">Aucune séance à venir pour l’instant.</p>
                  ) : (
                    <>
                      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 scrollbar-none sm:mx-0 sm:px-0" role="tablist" aria-label="Jour">
                        {days.map((d) => {
                          const on = d.day === current?.day;
                          const chip = dayChip(d.sessions[0].date);
                          return (
                            <button
                              key={d.day}
                              type="button"
                              role="tab"
                              aria-selected={on}
                              aria-label={`${d.label}, ${d.sessions.length} séance${d.sessions.length > 1 ? 's' : ''}`}
                              onClick={() => setDay(d.day)}
                              className={cn(
                                'flex min-h-14 min-w-[4.75rem] shrink-0 flex-col items-center justify-center rounded-2xl border px-3 py-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                                on ? 'border-transparent text-white' : 'border-border bg-surface text-foreground hover:border-foreground/30',
                              )}
                              style={on ? { backgroundColor: 'var(--cinema-accent)' } : undefined}
                            >
                              <span className={cn('text-xs first-letter:uppercase', on ? 'text-white/85' : 'text-muted')}>{chip.short}</span>
                              <span className="text-base font-bold tabular-nums">{chip.date}</span>
                            </button>
                          );
                        })}
                      </div>
                      <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3">
                        {current?.sessions.map((s) => {
                          const full = s.remaining === 0;
                          const few = !full && s.remaining != null && s.remaining <= 20;
                          const body = (
                            // Billet : l'heure à gauche, le prix et les places à droite, séparés par une perforation.
                            <span className="flex items-stretch">
                              <span className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3">
                                <span className="font-display text-2xl font-extrabold leading-none tabular-nums text-[#f6d58c]">{kinshasaTime(s.date)}</span>
                                {s.room ? <span className="mt-1.5 truncate text-xs text-white/70">{s.room}</span> : null}
                              </span>
                              <span aria-hidden className="relative w-0 border-l-2 border-dashed border-white/25">
                                <span className="absolute -left-[9px] -top-2 h-4 w-4 rounded-full bg-background" />
                                <span className="absolute -bottom-2 -left-[9px] h-4 w-4 rounded-full bg-background" />
                              </span>
                              <span className="flex shrink-0 flex-col items-end justify-center gap-1 px-4 py-3 text-right">
                                <span className="text-sm font-bold tabular-nums">
                                  {full ? 'Complet' : s.priceFc ? `${s.zoned ? 'Dès ' : ''}${price(s)}` : 'Gratuit'}
                                </span>
                                {few ? (
                                  <span className="text-xs font-semibold text-[#f6d58c]">Plus que {s.remaining}</span>
                                ) : !full && s.remaining != null ? (
                                  <span className="text-xs tabular-nums text-white/70">
                                    {s.remaining} place{s.remaining > 1 ? 's' : ''}
                                  </span>
                                ) : null}
                              </span>
                            </span>
                          );
                          return (
                            <li key={s.id}>
                              {full || !s.slug ? (
                                <div className="em-film-ticket overflow-hidden rounded-2xl text-white opacity-45 grayscale">{body}</div>
                              ) : (
                                <Link
                                  href={sessionHref(s.slug)}
                                  aria-label={`Séance de ${kinshasaTime(s.date)}, choisir mon siège`}
                                  className="em-film-ticket block overflow-hidden rounded-2xl text-white shadow-[0_14px_30px_-18px_rgba(0,0,0,.7)] transition hover:-translate-y-0.5 hover:shadow-[0_20px_36px_-18px_rgba(0,0,0,.8)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                                >
                                  {body}
                                </Link>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      <p className="text-xs text-muted">Touchez une heure pour choisir votre siège, puis payez par Mobile Money ou carte.</p>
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
                        <h2 id="film-place" className="font-display text-lg font-semibold text-foreground">Où voir le film</h2>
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
    </Shell>
  );
}
