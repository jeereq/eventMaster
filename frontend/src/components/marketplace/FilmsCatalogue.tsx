'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Alert } from '@/components/ui';
import { ArrowLeft, Clapperboard, Search, X } from '@/components/icons';
import { type PublicFilmCard } from '@/lib/cinema';
import { dashboardFilmHref } from '@/lib/marketplace';
import {
  EMPTY_FILM_FILTERS,
  FILM_AUDIENCE_OPTIONS,
  FILM_MOMENT_OPTIONS,
  FILM_PRICE_OPTIONS,
  FILM_SORT_OPTIONS,
  activeFilmFilterCount,
  filmDayLabel,
  filmFacets,
  filmFiltersFromParams,
  filmFiltersToParams,
  filterFilms,
  type FilmFilters,
} from '@/lib/filmFilters';
import FilmTicketCard from './FilmTicketCard';

export const FILM_CHIP_CLASS =
  'shrink-0 min-h-10 px-3.5 rounded-full border-[1.5px] text-sm font-semibold transition touch-manipulation whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export function filmChipTone(active: boolean) {
  return active
    ? 'border-primary-solid bg-[#e3f3ec] text-[#275a3d] dark:bg-primary/15 dark:text-primary'
    : 'border-border bg-surface text-foreground hover:border-primary/40';
}

const SELECT_CLASS =
  'h-10 w-full min-w-0 rounded-[var(--radius-button)] border border-border bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  allLabel?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      <select className={cn(SELECT_CLASS, value && 'border-primary-solid font-semibold')} value={value} onChange={(e) => onChange(e.target.value)}>
        {allLabel != null ? <option value="">{allLabel}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Tous les films à l'affiche avec leurs filtres : jour, moment, genre, public, cinéma, commune,
 * prix et devise. Les filtres vivent dans l'adresse pour pouvoir partager une recherche.
 */
export default function FilmsCatalogue({ dashboard = false }: { dashboard?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [films, setFilms] = useState<PublicFilmCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const filters = useMemo(() => filmFiltersFromParams(searchParams), [searchParams]);
  const [q, setQ] = useState(filters.q);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/public/films')
      .then((data) => {
        if (!cancelled) setFilms(data?.films || []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Impossible de charger les films.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (patch: Partial<FilmFilters>) => {
    const qs = filmFiltersToParams({ ...filters, ...patch }).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // La recherche suit la frappe, avec un court délai pour ne pas réécrire l'adresse à chaque lettre.
  useEffect(() => {
    if (q === filters.q) return;
    const t = setTimeout(() => update({ q }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const now = useMemo(() => new Date(), []);
  const facets = useMemo(() => filmFacets(films, now), [films, now]);
  const rows = useMemo(() => filterFilms(films, filters, now), [films, filters, now]);
  const active = activeFilmFilterCount(filters);
  const dayChips = facets.days.slice(0, 7);
  const dayInChips = !filters.day || filters.day === 'weekend' || dayChips.some((d) => d.value === filters.day);

  const toggleDay = (value: string) => update({ day: filters.day === value ? '' : value });

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        {dashboard ? (
          <Link href="/dashboard/catalogue" className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
            <ArrowLeft className="w-4 h-4" aria-hidden /> Explorer
          </Link>
        ) : (
          <Link href="/marketplace/evenements" className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
            <ArrowLeft className="w-4 h-4" aria-hidden /> Événements et cinéma
          </Link>
        )}
        <h1 className="flex items-center gap-2 font-display text-2xl sm:text-3xl font-semibold tracking-[-0.01em] text-foreground">
          <Clapperboard className="w-6 h-6 text-primary" aria-hidden /> Au cinéma
        </h1>
        <p className="text-sm text-muted">
          Choisissez un jour, un genre ou un cinéma, puis réservez votre place. Horaires à l’heure de Kinshasa.
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-3 sm:p-4">
        <label className="relative block">
          <span className="sr-only">Rechercher un film</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Titre, genre, cinéma, commune…"
            className="h-11 w-full rounded-[var(--radius-button)] border border-border bg-background pl-9 pr-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        </label>

        <div role="group" aria-label="Jour" className="flex gap-2 overflow-x-auto scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
          <button type="button" aria-pressed={!filters.day} onClick={() => update({ day: '' })} className={cn(FILM_CHIP_CLASS, filmChipTone(!filters.day))}>
            Tous les jours
          </button>
          {dayChips.map((d) => (
            <button
              key={d.value}
              type="button"
              aria-pressed={filters.day === d.value}
              onClick={() => toggleDay(d.value)}
              className={cn(FILM_CHIP_CLASS, filmChipTone(filters.day === d.value), 'first-letter:uppercase')}
            >
              {filmDayLabel(d.value, now).short}
            </button>
          ))}
          {facets.hasWeekend ? (
            <button
              type="button"
              aria-pressed={filters.day === 'weekend'}
              onClick={() => toggleDay('weekend')}
              className={cn(FILM_CHIP_CLASS, filmChipTone(filters.day === 'weekend'))}
            >
              Ce week-end
            </button>
          ) : null}
          {!dayInChips ? (
            <button type="button" aria-pressed onClick={() => update({ day: '' })} className={cn(FILM_CHIP_CLASS, filmChipTone(true), 'first-letter:uppercase')}>
              {filmDayLabel(filters.day, now).short}
            </button>
          ) : null}
        </div>

        {facets.genres.length > 1 ? (
          <div role="group" aria-label="Genre" className="flex gap-2 overflow-x-auto scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
            {facets.genres.map((g) => {
              const on = filters.genre.toLowerCase() === g.value.toLowerCase();
              return (
                <button
                  key={g.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ genre: on ? '' : g.value })}
                  className={cn(FILM_CHIP_CLASS, filmChipTone(on))}
                >
                  {g.value} <span className="font-normal text-muted">{g.count}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <FilterSelect
            label="Public"
            value={filters.audience}
            allLabel="Tous"
            onChange={(v) => update({ audience: v as FilmFilters['audience'] })}
            options={FILM_AUDIENCE_OPTIONS.map((o) => ({ value: o.id, label: `${o.label} (${o.hint})` }))}
          />
          <FilterSelect
            label="Moment"
            value={filters.moment}
            allLabel="Toute la journée"
            onChange={(v) => update({ moment: v as FilmFilters['moment'] })}
            options={FILM_MOMENT_OPTIONS.map((o) => ({ value: o.id, label: `${o.label} (${o.hint})` }))}
          />
          <FilterSelect
            label="Prix"
            value={filters.price}
            allLabel="Tous les prix"
            onChange={(v) => update({ price: v as FilmFilters['price'] })}
            options={FILM_PRICE_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
          />
          {facets.cinemas.length > 1 ? (
            <FilterSelect
              label="Cinéma"
              value={filters.cinema}
              allLabel="Tous les cinémas"
              onChange={(v) => update({ cinema: v })}
              options={facets.cinemas.map((c) => ({ value: c.value, label: `${c.value} (${c.count})` }))}
            />
          ) : null}
          {facets.areas.length > 1 ? (
            <FilterSelect
              label="Commune"
              value={filters.area}
              allLabel="Partout"
              onChange={(v) => update({ area: v })}
              options={facets.areas.map((a) => ({ value: a.value, label: `${a.value} (${a.count})` }))}
            />
          ) : null}
          {facets.currencies.length ? (
            <FilterSelect
              label="Payer en"
              value={filters.currency}
              allLabel="FC ou $"
              onChange={(v) => update({ currency: v as FilmFilters['currency'] })}
              options={[
                { value: 'CDF', label: 'Francs congolais (FC)' },
                { value: 'USD', label: 'Dollars ($)' },
              ]}
            />
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground" aria-live="polite">
          {loading ? 'Chargement des films…' : `${rows.length} film${rows.length > 1 ? 's' : ''} à l’affiche`}
          {!loading && filters.day ? (
            <span className="font-normal text-muted"> · {filters.day === 'weekend' ? 'ce week-end' : filmDayLabel(filters.day, now).long.toLowerCase()}</span>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
        {active > 0 || filters.q ? (
          <button
            type="button"
            onClick={() => {
              setQ('');
              update({ ...EMPTY_FILM_FILTERS, sort: filters.sort });
            }}
            className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-primary-solid hover:bg-surface-muted"
          >
            <X className="h-4 w-4" aria-hidden /> Effacer les filtres{active ? ` (${active})` : ''}
          </button>
        ) : null}
          <label className="flex items-center gap-2 text-sm text-muted">
            Trier par
            <select
              className={cn(SELECT_CLASS, 'w-auto font-semibold')}
              value={filters.sort}
              onChange={(e) => update({ sort: e.target.value as FilmFilters['sort'] })}
            >
              {FILM_SORT_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-surface-muted" />
          ))}
        </div>
      ) : rows.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map(({ film, sessions }, i) => (
            <li key={film.id}>
              <FilmTicketCard
                film={film}
                sessions={sessions}
                eager={i < 2}
                href={dashboard ? dashboardFilmHref(film.slug) : undefined}
                withDay={Boolean(filters.day)}
              />
            </li>
          ))}
        </ul>
      ) : !error ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
          <p className="font-semibold text-foreground">{films.length ? 'Aucun film ne correspond' : 'Aucun film à l’affiche pour le moment'}</p>
          {films.length ? <p className="mt-1 text-sm text-muted">Essayez un autre jour ou retirez un filtre.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
