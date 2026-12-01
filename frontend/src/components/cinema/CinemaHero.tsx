'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import AgeBadge from './AgeBadge';
import LandingLoopVideo from '@/components/landing/LandingLoopVideo';
import { Button } from '@/components/ui';
import { ChevronLeft, ChevronRight, ExternalLink, Plus } from '@/components/icons';
import { useCinemaTint } from './useCinemaTint';
import { directVideoUrl, filmPublicHref, formatDuration, nextSessionLabel, wallFilms, type OrganizerFilm } from '@/lib/cinema';

/* Vidéo Pexels 7986777, auteur Tima Miroshnichenko : voir public/videos/cinema/SOURCES.md. */
const HERO_VIDEO = { src: '/videos/cinema/salle.mp4', poster: '/videos/cinema/salle.jpg' };

/** Durée d'affichage d'un film à la une avant le suivant. */
const ROTATE_MS = 8000;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const roundShape =
  'h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';
const roundButton = `inline-flex ${roundShape}`;
/** Flèches du défilé : écran large seulement ; sur téléphone, les points suffisent. */
const arrowButton = `hidden sm:inline-flex ${roundShape} absolute top-1/2 z-20 -translate-y-1/2`;

/**
 * Bandeau de l'onglet Cinéma, à la manière d'une plateforme de films : la salle en vidéo au fond,
 * le film à la une en grand (titre, résumé, prochaine séance, actions) et son affiche à droite.
 * Les films défilent seuls ; le défilement s'arrête au survol, au clavier ou dès qu'on choisit un film.
 */
export default function CinemaHero({
  films,
  onOpenFilm,
  onNewFilm,
}: {
  films: OrganizerFilm[] | null;
  onOpenFilm: (id: string) => void;
  onNewFilm: () => void;
}) {
  const featured = wallFilms(films ?? []).slice(0, 5);
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const [manual, setManual] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => true,
  );
  const count = featured.length;
  const current = count ? featured[index % count] : null;
  useCinemaTint(current?.posterUrl);
  // Le film à la une joue sa propre bande-annonce s'il en a une en fichier vidéo ; sinon, la salle.
  const ownVideo = directVideoUrl(current?.trailerUrl);
  // L'image d'attente reste celle de la salle : l'affiche du film peut venir d'un site que
  // l'optimiseur d'images n'autorise pas (ou porter des paramètres), ce qui ferait planter la page.
  const heroVideo = ownVideo ? { src: ownVideo, poster: HERO_VIDEO.poster } : HERO_VIDEO;

  useEffect(() => {
    if (count < 2 || held || manual || reducedMotion) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [index, count, held, manual, reducedMotion]);

  const go = (next: number) => {
    setManual(true);
    setIndex(((next % count) + count) % count);
  };

  const meta = current
    ? [formatDuration(current.durationMin), current.genre].filter(Boolean).join(' · ')
    : '';
  const next = current ? nextSessionLabel(current.events) : null;

  return (
    <section
      aria-label="Films à la une"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="relative flex min-h-[23rem] items-end overflow-hidden rounded-[var(--radius-card)] bg-[#0e0e10] text-white sm:min-h-[27rem] sm:items-center"
    >
      <LandingLoopVideo
        key={heroVideo.src}
        src={heroVideo.src}
        poster={heroVideo.poster}
        alt=""
        sizes="(min-width: 1024px) 1100px, 100vw"
        pauseClassName="right-3 top-3 sm:bottom-3 sm:top-auto"
        overlay={
          <>
            {/* Teinte de l'affiche côté texte, puis fondu du bas vers le fond de la page. */}
            <span
              aria-hidden
              className="absolute inset-0"
              style={{
                backgroundImage:
                  'linear-gradient(to right, var(--cinema-tint) 0%, color-mix(in srgb, var(--cinema-tint) 82%, transparent) 45%, color-mix(in srgb, var(--cinema-tint) 22%, transparent) 100%)',
              }}
            />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#0e0e10] via-[#0e0e10]/10 to-[#0e0e10]/45" />
          </>
        }
      />

      {current ? (
        <div
          key={current.id}
          className="relative z-10 grid w-full items-center gap-8 px-5 pb-14 pt-8 animate-in fade-in duration-500 motion-reduce:animate-none sm:grid-cols-[minmax(0,1fr)_auto] sm:px-16 sm:py-10"
        >
          <div className="min-w-0 max-w-xl">
            <h2 className="text-balance text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">{current.title}</h2>
            {meta || current.ageRating ? (
              <p className="mt-3 flex items-center gap-2.5 text-sm text-white/80">
                {meta}
                <AgeBadge age={current.ageRating} size="md" />
              </p>
            ) : null}
            {current.synopsis ? <p className="mt-3 line-clamp-2 text-base leading-relaxed text-white/90">{current.synopsis}</p> : null}
            <p className="mt-3 text-sm font-semibold tabular-nums text-[#f0c15c]">
              {next ? `Prochaine séance : ${next}` : current.isPublished ? 'Aucune séance à venir' : 'Brouillon'}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button onClick={() => onOpenFilm(current.id)}>Programmer des séances</Button>
              <button type="button" onClick={onNewFilm} aria-label="Nouveau film" title="Nouveau film" className={roundButton}>
                <Plus className="h-5 w-5" aria-hidden />
              </button>
              {current.isPublished ? (
                <a
                  href={filmPublicHref(current.slug)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Page publique de ${current.title}`}
                  title="Page publique"
                  className={roundButton}
                >
                  <ExternalLink className="h-5 w-5" aria-hidden />
                </a>
              ) : null}
            </div>
          </div>

          {current.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.posterUrl}
              alt={`Affiche de ${current.title}`}
              className="hidden aspect-[2/3] h-[17rem] rounded-xl object-cover shadow-[0_24px_60px_-20px_rgba(0,0,0,.9)] sm:block lg:h-[21rem]"
            />
          ) : null}
        </div>
      ) : (
        <div className="relative z-10 px-5 pb-10 pt-8 sm:px-16">
          <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Films et séances</h2>
          {films !== null ? (
            <Button className="mt-5" leftIcon={<Plus className="w-4 h-4" />} onClick={onNewFilm}>
              Nouveau film
            </Button>
          ) : null}
        </div>
      )}

      {count > 1 ? (
        <>
          <button type="button" onClick={() => go(index - 1)} aria-label="Film précédent" className={`${arrowButton} left-2`}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label="Film suivant" className={`${arrowButton} right-2`}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
          <div className="absolute inset-x-0 bottom-1 z-20 flex justify-center">
            {featured.map((film, i) => (
              <button
                key={film.id}
                type="button"
                onClick={() => go(i)}
                aria-label={`Afficher ${film.title}`}
                aria-current={i === index % count}
                className="group flex h-11 w-7 items-center justify-center focus-visible:outline-none"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all group-focus-visible:ring-2 group-focus-visible:ring-white ${
                    i === index % count ? 'w-5 bg-white' : 'w-1.5 bg-white/45 group-hover:bg-white/80'
                  }`}
                />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
