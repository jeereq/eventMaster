import React from 'react';
import { formatDuration, type OrganizerFilm } from '@/lib/cinema';

/** Dégradés des films sans affiche, choisis d'après le titre pour rester stables d'un affichage à l'autre. */
const FALLBACK_GRADIENTS = [
  'from-[#8a1a2b] to-[#2a0b12]',
  'from-[#7a4a12] to-[#24160a]',
  'from-[#1f3a5c] to-[#0e1622]',
  'from-[#4a2a66] to-[#170e22]',
];

function fallbackGradient(title: string) {
  let sum = 0;
  for (let i = 0; i < title.length; i += 1) sum += title.charCodeAt(i);
  return FALLBACK_GRADIENTS[sum % FALLBACK_GRADIENTS.length];
}

/**
 * Rangée de films qui défile de gauche à droite. L'affiche occupe la carte ;
 * le titre et la prochaine séance se lisent sur un dégradé sombre en bas.
 */
export default function CinemaRail({
  id,
  title,
  films,
  selectedId,
  onSelectFilm,
  action,
}: {
  id: string;
  title: string;
  films: OrganizerFilm[];
  selectedId?: string | null;
  onSelectFilm: (id: string) => void;
  action?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-bold text-foreground">
          {title} <span className="font-normal tabular-nums text-muted">{films.length}</span>
        </h2>
        {action}
      </div>
      <ul className="-mx-1 mt-3 flex snap-x gap-3 overflow-x-auto px-1 pb-1 sm:gap-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {films.map((film) => {
          const meta = [formatDuration(film.durationMin), film.genre].filter(Boolean).join(' · ');
          const active = film.id === selectedId;
          return (
            <li key={film.id} className="w-36 shrink-0 snap-start sm:w-44">
              <button
                type="button"
                onClick={() => onSelectFilm(film.id)}
                aria-pressed={active}
                className={`group relative block aspect-[2/3] w-full overflow-hidden rounded-[var(--radius-card)] border-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
                  active ? 'border-primary' : 'border-transparent hover:border-border-subtle'
                }`}
              >
                {film.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={film.posterUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                ) : (
                  <span aria-hidden className={`absolute inset-0 bg-gradient-to-br ${fallbackGradient(film.title)}`} />
                )}
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black via-black/75 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 block p-3">
                  <span className="line-clamp-2 block text-[15px] font-bold leading-tight text-white">{film.title}</span>
                  {meta ? <span className="mt-0.5 block truncate text-xs text-white/80">{meta}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
