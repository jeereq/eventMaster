'use client';

import React, { useMemo, useState } from 'react';
import { Clapperboard } from '@/components/icons';
import { buildProgramme, fillRate, formatDuration, formatFc, kinshasaTime, type FilmSessionRow, type OrganizerFilm } from '@/lib/cinema';

/** Places restantes d'une séance ; null si la jauge est inconnue. */
function seatsLeft(s: FilmSessionRow): number | null {
  if (!s.ticketsTotal) return null;
  return Math.max(0, s.ticketsTotal - s.ticketsSold);
}

/**
 * Programme du cinéma : un jour à la fois, chaque film avec son affiche et ses séances.
 * Chaque séance montre l'heure, la salle, le prix et le remplissage de la salle.
 * Toucher un film ouvre sa page.
 */
export default function CinemaProgramme({
  films,
  selectedId,
  onSelectFilm,
}: {
  films: OrganizerFilm[];
  selectedId?: string | null;
  onSelectFilm: (id: string) => void;
}) {
  const days = useMemo(() => buildProgramme(films), [films]);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const current = days.find((d) => d.day === dayKey) ?? days[0];

  return (
    <section aria-labelledby="cinema-programme-title" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
      <div className="em-cinema-band px-4 pb-4 pt-4 sm:px-6">
        <h2 id="cinema-programme-title" className="text-xl font-bold text-foreground">
          Programme
          {current ? (
            <span className="ml-2 text-sm font-normal tabular-nums text-muted">
              {current.sessionCount} séance{current.sessionCount > 1 ? 's' : ''}
            </span>
          ) : null}
        </h2>

        {days.length > 0 ? (
          <div role="group" aria-label="Jour du programme" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
            {days.map((d) => {
              const active = d.day === current?.day;
              return (
                <button
                  key={d.day}
                  type="button"
                  aria-pressed={active}
                  aria-label={d.label}
                  onClick={() => setDayKey(d.day)}
                  className={`flex min-h-14 min-w-[4.5rem] shrink-0 flex-col items-center justify-center rounded-[var(--radius-card)] border px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                    active
                      ? 'border-transparent bg-[var(--primary)] text-[#17171a] shadow-[0_8px_24px_-12px_rgba(240,193,92,.8)]'
                      : 'border-border bg-surface/60 text-foreground hover:border-primary'
                  }`}
                >
                  <span className={`text-xs first-letter:uppercase ${active ? 'font-semibold' : 'text-muted'}`}>{d.short}</span>
                  <span className="text-base font-bold tabular-nums">{d.date}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {!current ? (
        <p className="px-4 pb-5 text-sm text-muted sm:px-6">Aucune séance à venir.</p>
      ) : (
        <ul className="divide-y divide-border">
          {current.films.map((film) => {
            const meta = [formatDuration(film.durationMin), film.genre].filter(Boolean).join(' · ');
            return (
              <li key={film.id} className="flex gap-4 px-4 py-4 sm:gap-5 sm:px-6">
                <button
                  type="button"
                  onClick={() => onSelectFilm(film.id)}
                  aria-label={`Ouvrir la page de ${film.title}`}
                  className={`group relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-md border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:w-24 ${
                    film.id === selectedId ? 'border-primary' : 'border-transparent'
                  }`}
                >
                  {film.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={film.posterUrl}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-surface-muted">
                      <Clapperboard className="h-6 w-6 text-muted" aria-hidden />
                    </span>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSelectFilm(film.id)}
                    className="block max-w-full truncate text-left text-lg font-bold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                  >
                    {film.title}
                  </button>
                  <p className="flex items-center gap-2 text-sm text-muted">
                    {[meta, film.isPublished ? null : 'Brouillon'].filter(Boolean).join(' · ')}
                  </p>

                  <ul className="mt-3 flex flex-wrap gap-3">
                    {film.sessions.map((s) => {
                      const left = seatsLeft(s);
                      const full = left === 0;
                      const rate = fillRate(s);
                      const where = [s.room?.name, s.isPublic ? null : 'Non publiée'].filter(Boolean).join(' · ');
                      return (
                        // Billet : l'heure à gauche, le prix et les places à droite, séparés par une perforation.
                        <li
                          key={s.id}
                          className={`relative flex w-full min-w-0 overflow-hidden rounded-[var(--radius-card)] sm:w-auto sm:min-w-[15rem] ${
                            full ? 'bg-surface-muted opacity-70' : 'em-cinema-ticket'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3">
                            <span className={`text-2xl font-extrabold leading-none tabular-nums ${full ? 'text-muted line-through' : 'text-[var(--primary)]'}`}>
                              {kinshasaTime(s.date)}
                            </span>
                            {where ? <span className="mt-1.5 truncate text-xs text-muted">{where}</span> : null}
                          </div>

                          <div aria-hidden className="relative w-0 border-l-2 border-dashed border-[#0e0e10]/80">
                            <span className="absolute -left-[9px] -top-2 h-4 w-4 rounded-full bg-surface" />
                            <span className="absolute -bottom-2 -left-[9px] h-4 w-4 rounded-full bg-surface" />
                          </div>

                          <div className="flex shrink-0 flex-col items-end justify-center gap-1 px-4 py-3 text-right">
                            <span className="text-base font-bold tabular-nums text-foreground">
                              {s.ticketPriceFc ? formatFc(s.ticketPriceFc) : 'Gratuit'}
                            </span>
                            {left != null ? (
                              <span className={`text-xs font-semibold tabular-nums ${full ? 'text-danger' : 'text-muted'}`}>
                                {full ? 'Complet' : `${left} place${left > 1 ? 's' : ''}`}
                              </span>
                            ) : null}
                          </div>

                          {s.ticketsTotal ? (
                            <div
                              role="img"
                              aria-label={`Salle remplie à ${rate} %`}
                              className="absolute inset-x-0 bottom-0 h-1 bg-black/30"
                            >
                              <div className={`h-full ${full ? 'bg-danger' : 'bg-[var(--primary)]'}`} style={{ width: `${rate}%` }} />
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
