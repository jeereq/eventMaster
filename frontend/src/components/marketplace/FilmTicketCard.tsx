'use client';

import React from 'react';
import AgeBadge from '@/components/cinema/AgeBadge';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Clapperboard, MapPin } from '@/components/icons';
import { listingSrcSet, sizedMediaUrl } from '@/lib/marketplace';
import { formatEventPrice } from '@/lib/eventCurrency';
import {
  KINSHASA_TZ,
  filmPublicHref,
  formatDuration,
  placeArea,
  sessionsCountLabel,
  type PublicFilmCard,
} from '@/lib/cinema';
import { filmDayKey, filmDayLabel, filmSessions, filmTime, splitGenres, type FilmListSession } from '@/lib/filmFilters';

const POSTER_WIDTHS = [160, 240, 360] as const;

/** Pastille de date de la prochaine séance, à l'heure de Kinshasa (comme les cartes d'événements). */
function nextSessionParts(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: KINSHASA_TZ, ...opts }).format(d);
  return {
    dow: fmt({ weekday: 'short' }).replace('.', ''),
    day: fmt({ day: 'numeric' }),
    mon: fmt({ month: 'short' }).replace('.', ''),
  };
}

/** Âge conseillé en clair, à côté du badge PG / R de l'affiche. */
function ageText(age: number | null | undefined): string {
  return age ? `${age} ans et +` : 'Tous publics';
}

/** « Dès 3 000 FC », « Dès 4 $ », « Gratuit » : la séance la moins chère, dans sa devise. */
function cheapestText(sessions: FilmListSession[]): string {
  if (!sessions.length) return '';
  const cheapest = sessions.reduce((a, b) => ((b.priceFc || 0) < (a.priceFc || 0) ? b : a));
  if (!cheapest.priceFc) return 'Gratuit';
  const varies = sessions.some((s) => s.zoned || (s.priceFc || 0) !== cheapest.priceFc);
  return `${varies ? 'Dès ' : ''}${formatEventPrice(cheapest.priceFc, cheapest.currency, cheapest.rate)}`;
}

const MAX_TIMES = 4;

/**
 * Carte « billet » d'un film à l'affiche : même langage que EventTicketCard (pastille de date,
 * souche pointillée, prix en pied de carte, même format paysage), avec l'affiche entière à droite.
 */
export default function FilmTicketCard({
  film,
  eager = false,
  href,
  sessions: shown,
  withDay = false,
}: {
  film: PublicFilmCard;
  eager?: boolean;
  /** Lien de la carte ; par défaut la fiche publique du film. */
  href?: string;
  /** Séances retenues par les filtres ; par défaut toutes les prochaines séances du film. */
  sessions?: FilmListSession[];
  /** Ouvre la fiche sur le jour des horaires montrés (quand un jour est filtré). */
  withDay?: boolean;
}) {
  const sessions = shown ?? filmSessions(film);
  const first = sessions[0] || null;
  const parts = nextSessionParts(first?.date);
  // Horaires du premier jour affiché : « Aujourd’hui · 14 h · 18 h 30 · 21 h ».
  const dayKey = first ? filmDayKey(first.date) : '';
  const sameDay = first ? sessions.filter((s) => filmDayKey(s.date) === dayKey) : [];
  const times = sameDay.slice(0, MAX_TIMES);
  const moreTimes = sameDay.length - times.length;
  const dayName = dayKey ? filmDayLabel(dayKey).long : '';
  const genres = splitGenres(film.genre).slice(0, 2);
  const meta = [formatDuration(film.durationMin), ageText(film.ageRating)].filter(Boolean).join(' · ');
  const allFull = sessions.length > 0 && sessions.every((s) => s.remaining === 0);
  const priceText = allFull ? 'Complet' : cheapestText(sessions) || 'Entrée libre';
  const count = sessionsCountLabel(shown ? shown.length : film.sessionsCount);
  const area = placeArea(film.place ? { ...film.place, city: null } : null) || film.place?.city || '';
  const base = href || filmPublicHref(film.slug);
  const target = withDay && dayKey ? `${base}${base.includes('?') ? '&' : '?'}jour=${dayKey}` : base;

  return (
    <Link
      href={target}
      className={cn(
        'group flex h-full flex-col rounded-2xl border border-border bg-surface overflow-hidden text-foreground transition',
        'hover:border-primary/40 hover:shadow-[0_12px_28px_-18px_rgba(16,41,28,0.45)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-[#1f4a33] text-white">
        {film.posterUrl ? (
          // Fond : l'affiche floutée remplit le format paysage des cartes d'événements.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sizedMediaUrl(film.posterUrl, 240)}
            alt=""
            aria-hidden
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-xl"
          />
        ) : null}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/25 to-black/10" />

        {/* Affiche entière, à droite */}
        <div className="absolute right-3 top-3 bottom-3 aspect-[2/3] overflow-hidden rounded-lg shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6)] ring-1 ring-white/20 sm:right-3.5 sm:top-3.5 sm:bottom-3.5">
          {film.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Cloudinary/Unsplash srcset, comme les autres cartes du catalogue
            <img
              src={sizedMediaUrl(film.posterUrl, 360)}
              srcSet={listingSrcSet(film.posterUrl, [...POSTER_WIDTHS])}
              sizes="(min-width: 1280px) 12vw, (min-width: 1024px) 16vw, 25vw"
              alt={`Affiche de ${film.title}`}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-white/10">
              <Clapperboard aria-hidden className="h-7 w-7 opacity-60" />
            </span>
          )}
          <AgeBadge age={film.ageRating} className="absolute right-1.5 top-1.5 shadow-md" />
        </div>

        <div className="relative flex h-full flex-col justify-between p-3 pr-0 sm:p-3.5 sm:pr-0">
          {parts ? (
            // em-light-island : la pastille reste blanche en mode sombre, comme sur un vrai billet.
            <span className="em-light-island self-start rounded-[10px] bg-white text-[#1e1f21] px-2 sm:px-2.5 pt-1.5 pb-1 text-center leading-[1.1] min-w-[46px] shadow-sm">
              <span className="block text-xs font-semibold uppercase tracking-[0.06em] text-amber-700">{parts.dow}</span>
              <span className="block font-display text-xl sm:text-2xl font-bold">{parts.day}</span>
              <span className="block text-xs font-semibold uppercase tracking-[0.06em]">{parts.mon}</span>
            </span>
          ) : <span />}
          <span className="hidden sm:block max-w-[52%] font-display text-xs uppercase tracking-[0.14em] opacity-90 line-clamp-2">{film.cinema}</span>
        </div>

        {/* Encoches de la souche du billet */}
        <span aria-hidden className="absolute -left-[9px] -bottom-[9px] w-[18px] h-[18px] rounded-full bg-background" />
        <span aria-hidden className="absolute -right-[9px] -bottom-[9px] w-[18px] h-[18px] rounded-full bg-background" />
      </div>

      <div className="border-t-2 border-dashed border-border px-3 sm:px-4 pt-3 pb-3.5 flex flex-col gap-1 flex-1 min-w-0">
        <h3 className="font-display text-base sm:text-lg font-semibold leading-snug line-clamp-2">{film.title}</h3>
        {genres.length ? (
          <ul aria-label="Genre" className="flex flex-wrap gap-1">
            {genres.map((g) => (
              <li key={g} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-muted sm:text-xs">{g}</li>
            ))}
          </ul>
        ) : null}
        {meta ? <span className="text-xs sm:text-sm text-muted line-clamp-1">{meta}</span> : null}
        <span className="flex items-center gap-1 text-xs sm:text-sm text-muted min-w-0">
          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span className="truncate">{[film.cinema, area].filter(Boolean).join(' · ')}</span>
        </span>
        {times.length ? (
          <div className="mt-1 space-y-1">
            <span className="block text-xs font-semibold text-primary-solid">{dayName}</span>
            <ul aria-label={`Horaires ${dayName.toLowerCase()}`} className="flex flex-wrap gap-1">
              {times.map((s) => (
                <li
                  key={s.date}
                  className={cn(
                    'rounded-md border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                    s.remaining === 0 ? 'border-border text-muted line-through' : 'border-primary/40 text-foreground',
                  )}
                >
                  {filmTime(s.date)}
                </li>
              ))}
              {moreTimes > 0 ? <li className="px-1 py-0.5 text-xs font-semibold text-muted">+{moreTimes}</li> : null}
            </ul>
          </div>
        ) : null}
        <div className="mt-auto pt-2.5 border-t border-border/70 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className={cn('text-sm sm:text-base font-semibold tabular-nums', allFull && 'text-muted')}>{priceText}</span>
          {count ? <span className="text-xs sm:text-sm font-semibold text-muted">{count}</span> : null}
        </div>
      </div>
    </Link>
  );
}
