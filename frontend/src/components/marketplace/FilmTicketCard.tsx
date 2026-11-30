'use client';

import React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Clapperboard, MapPin } from '@/components/icons';
import { listingSrcSet, sizedMediaUrl } from '@/lib/marketplace';
import {
  KINSHASA_TZ,
  filmPublicHref,
  formatDuration,
  formatFc,
  kinshasaTime,
  placeArea,
  sessionsCountLabel,
  type PublicFilmCard,
} from '@/lib/cinema';

const POSTER_WIDTHS = [240, 360, 480] as const;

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
    when: `${fmt({ weekday: 'short', day: 'numeric', month: 'short' })} · ${kinshasaTime(iso)}`,
  };
}

/**
 * Carte « billet » d'un film à l'affiche : même langage que EventTicketCard (pastille de date,
 * souche pointillée, prix en pied de carte), avec l'affiche en format portrait.
 */
export default function FilmTicketCard({ film, eager = false }: { film: PublicFilmCard; eager?: boolean }) {
  const parts = nextSessionParts(film.nextSession?.date);
  const meta = [film.genre, formatDuration(film.durationMin)].filter(Boolean).join(' · ');
  const price = film.nextSession?.priceFc;
  const priceText = price ? `Dès ${formatFc(price)}` : 'Entrée libre';
  const count = sessionsCountLabel(film.sessionsCount);
  const area = placeArea(film.place ? { ...film.place, city: null } : null) || film.place?.city || '';

  return (
    <Link
      href={filmPublicHref(film.slug)}
      className={cn(
        'group flex h-full flex-col rounded-2xl border border-border bg-surface overflow-hidden text-foreground transition',
        'hover:border-primary/40 hover:shadow-[0_12px_28px_-18px_rgba(16,41,28,0.45)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
    >
      <div className="relative aspect-[3/4] bg-[#1f4a33] text-white p-3 sm:p-3.5 flex flex-col justify-between">
        {film.posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary/Unsplash srcset, comme les autres cartes du catalogue
          <img
            src={sizedMediaUrl(film.posterUrl, 360)}
            srcSet={listingSrcSet(film.posterUrl, [...POSTER_WIDTHS])}
            sizes="(min-width: 640px) 192px, 160px"
            alt=""
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
            className="absolute inset-0 w-full h-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <Clapperboard aria-hidden className="absolute left-1/2 top-1/2 w-10 h-10 -translate-x-1/2 -translate-y-1/2 opacity-40" />
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/5 to-black/55" />

        <div className="relative flex items-start justify-between gap-2">
          {parts ? (
            <span className="rounded-[10px] bg-white text-[#1e1f21] px-2 sm:px-2.5 pt-1.5 pb-1 text-center leading-[1.1] min-w-[46px] shadow-sm">
              <span className="block text-xs font-semibold uppercase tracking-[0.06em] text-amber-700">{parts.dow}</span>
              <span className="block font-display text-xl sm:text-2xl font-bold">{parts.day}</span>
              <span className="block text-xs font-semibold uppercase tracking-[0.06em]">{parts.mon}</span>
            </span>
          ) : <span />}
          <span className="rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold">
            {film.ageRating ? `${film.ageRating}+` : 'Tous publics'}
          </span>
        </div>
        <span className="relative font-display text-xs sm:text-sm uppercase tracking-[0.14em] opacity-90 line-clamp-1">{film.cinema}</span>

        {/* Encoches de la souche du billet */}
        <span aria-hidden className="absolute -left-[9px] -bottom-[9px] w-[18px] h-[18px] rounded-full bg-background" />
        <span aria-hidden className="absolute -right-[9px] -bottom-[9px] w-[18px] h-[18px] rounded-full bg-background" />
      </div>

      <div className="border-t-2 border-dashed border-border px-3 sm:px-4 pt-3 pb-3.5 flex flex-col gap-1 flex-1 min-w-0">
        {parts ? <span className="text-xs sm:text-sm font-semibold text-primary-solid first-letter:uppercase">{parts.when}</span> : null}
        <h3 className="font-display text-base sm:text-lg font-semibold leading-snug line-clamp-2">{film.title}</h3>
        {meta ? <span className="text-xs sm:text-sm text-muted line-clamp-1">{meta}</span> : null}
        {area ? (
          <span className="flex items-center gap-1 text-xs sm:text-sm text-muted min-w-0">
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span className="truncate">{area}</span>
          </span>
        ) : null}
        <div className="mt-auto pt-2.5 border-t border-border/70 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="text-sm sm:text-base font-semibold tabular-nums">{priceText}</span>
          {count ? <span className="text-xs sm:text-sm font-semibold text-muted">{count}</span> : null}
        </div>
      </div>
    </Link>
  );
}
