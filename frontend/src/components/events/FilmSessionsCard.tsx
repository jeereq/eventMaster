'use client';

import React, { useState } from 'react';
import { Clapperboard } from '@/components/icons';
import { cn } from '@/lib/cn';
import { dayChip, kinshasaTime } from '@/lib/cinema';

interface Session {
  id: string;
  date: string;
}

/** Séance commencée depuis plus de 3 h : considérée comme passée. */
function isPast(iso: string, now = Date.now()) {
  return new Date(iso).getTime() < now - 3 * 3600_000;
}

/**
 * Un film et ses séances sur une seule carte (liste des événements, desk protocole).
 * Chaque heure ouvre sa propre séance : billets, accueil et scan restent séance par séance.
 * Le reste de la carte ouvre la page du film (toutes ses séances), quand onOpenFilm est fourni.
 */
export default function FilmSessionsCard({
  title,
  coverUrl,
  sessions,
  layout = 'grid',
  onOpenSession,
  onOpenFilm,
}: {
  title: string;
  coverUrl?: string | null;
  sessions: Session[];
  layout?: 'grid' | 'list';
  onOpenSession: (id: string) => void;
  onOpenFilm?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const upcoming = sessions.filter((s) => !isPast(s.date));
  // Repliée : les 6 prochaines séances (ou les passées s'il n'en reste aucune à venir).
  // « +N » déplie toutes les séances de la carte, passées comprises, pour n'en cacher aucune.
  const shown = expanded ? sessions : (upcoming.length ? upcoming : sessions).slice(0, 6);
  const hidden = sessions.length - shown.length;

  const chips = (
    <ul className="flex flex-wrap gap-1.5" aria-label={`Séances de ${title}`}>
      {shown.map((s) => {
        const day = dayChip(s.date);
        const past = isPast(s.date);
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSession(s.id);
              }}
              aria-label={`Ouvrir la séance ${day.short} ${day.date} à ${kinshasaTime(s.date)}`}
              className={cn(
                'inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-button)] px-2.5 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                past ? 'bg-white/10 text-white/60' : 'bg-white/90 text-[#141416] hover:bg-white',
              )}
            >
              <span className="font-normal first-letter:uppercase">{day.short}</span>
              {kinshasaTime(s.date)}
            </button>
          </li>
        );
      })}
      {hidden > 0 || expanded ? (
        <li>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            aria-expanded={expanded}
            className="inline-flex min-h-9 items-center rounded-[var(--radius-button)] px-2.5 text-xs font-semibold text-white/80 underline-offset-2 transition hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {expanded ? 'Réduire' : `+${hidden} séance${hidden > 1 ? 's' : ''}`}
          </button>
        </li>
      ) : null}
    </ul>
  );

  const poster = coverUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={coverUrl} alt={`Affiche de ${title}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-white/10">
      <Clapperboard className="h-8 w-8 text-white/60" aria-hidden />
    </span>
  );

  // Toute la carte ouvre le film ; les boutons d'heure passent au-dessus de ce lien.
  const openFilm = onOpenFilm ? (
    <button
      type="button"
      onClick={onOpenFilm}
      aria-label={`Ouvrir le film ${title} et toutes ses séances`}
      className="absolute inset-0 z-0 cursor-pointer rounded-[var(--radius-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
    />
  ) : null;

  if (layout === 'list') {
    return (
      <article className="relative flex items-center gap-4 rounded-[var(--radius-card)] border border-border bg-[#141416] p-3 text-white transition hover:border-white/30 sm:gap-5">
        {openFilm}
        <div className="pointer-events-none aspect-[2/3] h-24 shrink-0 overflow-hidden rounded-md">{poster}</div>
        <div className="pointer-events-none relative z-10 min-w-0 flex-1 space-y-2 [&_button]:pointer-events-auto">
          <h3 className="truncate text-base font-semibold">{title}</h3>
          {chips}
        </div>
      </article>
    );
  }

  return (
    <article className="group relative aspect-[2/3] overflow-hidden rounded-[var(--radius-card)] border border-border bg-[#141416] text-white">
      <div className="pointer-events-none absolute inset-0 transition duration-300 group-hover:scale-[1.02]">{poster}</div>
      <span aria-hidden className={cn('pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent', expanded ? 'h-full' : 'h-3/5')} />
      {openFilm}
      {/* Dépliée, la zone des séances défile : elle capte alors le pointeur. */}
      <div className={cn('absolute inset-x-0 bottom-0 z-10 max-h-full space-y-2 overflow-y-auto p-3 [&_button]:pointer-events-auto', expanded ? 'pointer-events-auto' : 'pointer-events-none')}>
        <h3 className="line-clamp-2 text-base font-bold leading-tight">{title}</h3>
        {chips}
      </div>
    </article>
  );
}
