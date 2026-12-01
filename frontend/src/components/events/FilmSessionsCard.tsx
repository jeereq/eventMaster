'use client';

import React from 'react';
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
 */
export default function FilmSessionsCard({
  title,
  coverUrl,
  sessions,
  layout = 'grid',
  onOpenSession,
}: {
  title: string;
  coverUrl?: string | null;
  sessions: Session[];
  layout?: 'grid' | 'list';
  onOpenSession: (id: string) => void;
}) {
  const upcoming = sessions.filter((s) => !isPast(s.date));
  // Les séances passées ne s'affichent que s'il n'en reste aucune à venir.
  const shown = (upcoming.length ? upcoming : sessions).slice(0, 6);
  const hidden = (upcoming.length ? upcoming : sessions).length - shown.length;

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
      {hidden > 0 ? <li className="self-center text-xs text-white/70">+{hidden}</li> : null}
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

  if (layout === 'list') {
    return (
      <article className="flex items-center gap-4 rounded-[var(--radius-card)] border border-border bg-[#141416] p-3 text-white sm:gap-5">
        <div className="aspect-[2/3] h-24 shrink-0 overflow-hidden rounded-md">{poster}</div>
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="truncate text-base font-semibold">{title}</h3>
          {chips}
        </div>
      </article>
    );
  }

  return (
    <article className="relative aspect-[2/3] overflow-hidden rounded-[var(--radius-card)] border border-border bg-[#141416] text-white">
      <div className="absolute inset-0">{poster}</div>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black via-black/80 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 space-y-2 p-3">
        <h3 className="line-clamp-2 text-base font-bold leading-tight">{title}</h3>
        {chips}
      </div>
    </article>
  );
}
