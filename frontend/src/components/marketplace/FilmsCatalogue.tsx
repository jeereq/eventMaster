'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Pagination, usePageSize, usePaginateItems } from '@/components/ui';
import CatalogueFilterBar, {
  CatalogueChoicePills,
  CatalogueFilterField,
  CatalogueGeoFields,
  type CatalogueFilterChip,
} from '@/components/CatalogueFilterBar';
import { CatalogueResultsSkeleton } from '@/components/CatalogueResults';
import CatalogueResults from '@/components/CatalogueResults';
import { useCatalogueView } from '@/components/CatalogueViewToggle';
import { useCatalogueQueryState } from '@/lib/catalogueQuery';
import {
  EMPTY_CATALOGUE_GEO,
  catalogueGeoChips,
  catalogueItemMatchesGeo,
  catalogueItemToMapMarker,
  clearCatalogueGeoChip,
  dashboardFilmHref,
  resolveCatalogueGeo,
  sortCatalogueByDistance,
  withCatalogueDistance,
  type CatalogueGeoState,
  type CatalogueItem,
} from '@/lib/marketplace';
import { filmPublicHref, placeArea, type PublicFilmCard } from '@/lib/cinema';
import {
  EMPTY_FILM_FILTERS,
  FILM_AUDIENCE_OPTIONS,
  FILM_MOMENT_OPTIONS,
  FILM_SORT_OPTIONS,
  filmDayKey,
  filmDayLabel,
  filmFacets,
  filterFilms,
  splitGenres,
  type FilmAudienceFilter,
  type FilmFilters,
  type FilmListSession,
  type FilmMomentFilter,
  type FilmSort,
} from '@/lib/filmFilters';
import FilmTicketCard from './FilmTicketCard';

/** Mêmes raccourcis que ceux de la page Événements (« Ce soir », « Ce week-end »…). */
export const FILM_CHIP_CLASS =
  'shrink-0 min-h-11 px-4 rounded-full border-[1.5px] text-sm font-semibold transition touch-manipulation whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export function filmChipTone(active: boolean) {
  return active
    ? 'border-primary-solid bg-[#e3f3ec] text-[#275a3d] dark:bg-primary/15 dark:text-primary'
    : 'border-border bg-surface text-foreground hover:border-primary/40';
}

/** Filtres de la liste des films : ceux du catalogue (ville, commune, prix, proximité) et ceux du cinéma. */
export type FilmCatalogueFilters = CatalogueGeoState & {
  day: string;
  moment: FilmMomentFilter;
  genre: string;
  audience: FilmAudienceFilter;
  cinema: string;
  currency: '' | 'CDF' | 'USD';
  sort: FilmSort;
};

const FILM_KEYS = ['day', 'moment', 'genre', 'audience', 'cinema', 'currency', 'sort'] as const;
const EMPTY_EXTRA = { day: '', moment: '', genre: '', audience: '', cinema: '', currency: '', sort: '' };

const EMPTY_FILTERS: FilmCatalogueFilters = {
  ...EMPTY_CATALOGUE_GEO,
  day: '',
  moment: '',
  genre: '',
  audience: '',
  cinema: '',
  currency: '',
  sort: 'next',
};

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T | ''): T | '' {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

const QUERY_OPTS = {
  extraKeys: [...FILM_KEYS],
  emptyExtra: EMPTY_EXTRA,
  merge: (geo: CatalogueGeoState, extra: Record<string, string>): FilmCatalogueFilters => ({
    ...geo,
    day: extra.day === 'weekend' || /^\d{4}-\d{2}-\d{2}$/.test(extra.day || '') ? extra.day : '',
    moment: oneOf(extra.moment, ['afternoon', 'evening'] as const, ''),
    genre: (extra.genre || '').slice(0, 60),
    audience: oneOf(extra.audience, ['family', 'teen', 'adult'] as const, ''),
    cinema: (extra.cinema || '').slice(0, 120),
    currency: oneOf(extra.currency, ['CDF', 'USD'] as const, ''),
    sort: (oneOf(extra.sort, ['next', 'title', 'price'] as const, 'next') || 'next') as FilmSort,
  }),
  split: (f: FilmCatalogueFilters) => ({
    day: f.day,
    moment: f.moment,
    genre: f.genre,
    audience: f.audience,
    cinema: f.cinema,
    currency: f.currency,
    sort: f.sort === 'next' ? '' : f.sort,
  }),
};

function toFilmFilters(f: FilmCatalogueFilters, q: string): FilmFilters {
  return { ...EMPTY_FILM_FILTERS, q, day: f.day, moment: f.moment, genre: f.genre, audience: f.audience, cinema: f.cinema, currency: f.currency, sort: f.sort };
}

function dayValueLabel(day: string, now: Date): string {
  return day === 'weekend' ? 'Ce week-end' : filmDayLabel(day, now).long;
}

function filmChips(f: FilmCatalogueFilters, now: Date): CatalogueFilterChip[] {
  const out: CatalogueFilterChip[] = [];
  if (f.day) out.push({ id: 'day', label: 'Jour', value: dayValueLabel(f.day, now), tone: 'event' });
  if (f.moment) out.push({ id: 'moment', label: 'Moment', value: FILM_MOMENT_OPTIONS.find((o) => o.id === f.moment)?.label || f.moment });
  if (f.genre) out.push({ id: 'genre', label: 'Genre', value: f.genre });
  if (f.audience) out.push({ id: 'audience', label: 'Public', value: FILM_AUDIENCE_OPTIONS.find((o) => o.id === f.audience)?.label || f.audience });
  if (f.cinema) out.push({ id: 'cinema', label: 'Cinéma', value: f.cinema });
  if (f.currency) out.push({ id: 'currency', label: 'Payer en', value: f.currency === 'USD' ? 'Dollars' : 'Francs congolais' });
  if (f.sort !== 'next') out.push({ id: 'sort', label: 'Tri', value: FILM_SORT_OPTIONS.find((o) => o.id === f.sort)?.label || f.sort });
  return out;
}

function clearChip(f: FilmCatalogueFilters, id: string): FilmCatalogueFilters {
  if (id === 'sort') return { ...f, sort: 'next' };
  if ((FILM_KEYS as readonly string[]).includes(id)) return { ...f, [id]: '' };
  return clearCatalogueGeoChip(f, id);
}

/** Fiche du catalogue (vue liste, carte) pour un film et ses séances retenues. */
function filmToCatalogueItem(film: PublicFilmCard, sessions: FilmListSession[], dashboard: boolean): CatalogueItem {
  const prices = sessions.map((s) => s.priceFc || 0);
  const min = prices.length ? Math.min(...prices) : 0;
  const varies = sessions.some((s) => s.zoned || (s.priceFc || 0) !== min);
  const first = sessions[0];
  const when = first ? `${filmDayLabel(filmDayKey(first.date)).short} ${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Kinshasa', hour: '2-digit', minute: '2-digit' }).format(new Date(first.date))}` : '';
  const area = placeArea(film.place);
  return {
    kind: 'event',
    id: `film:${film.slug}`,
    slug: film.slug,
    href: dashboard ? dashboardFilmHref(film.slug) : filmPublicHref(film.slug),
    title: film.title,
    orgName: film.cinema,
    categoryLabel: [splitGenres(film.genre)[0], when].filter(Boolean).join(' · ') || 'Film',
    location: [film.place?.location, area].filter(Boolean).join(', '),
    address: area,
    coverUrl: film.posterUrl,
    photos: film.posterUrl ? [film.posterUrl] : [],
    priceFromFc: min > 0 ? min : null,
    priceUnitLabel: min > 0 ? (varies ? 'à partir de' : '/ place') : 'Entrée libre',
    latitude: film.place?.latitude ?? null,
    longitude: film.place?.longitude ?? null,
    eventDate: first?.date ?? null,
  };
}

/** État partagé de la liste des films : chargement, filtres dans l'adresse, résultats, puces et marqueurs. */
export function useFilmsCatalogue({
  dashboard = false,
  initial = null,
}: { dashboard?: boolean; initial?: PublicFilmCard[] | null } = {}) {
  const view = useCatalogueView('grid', dashboard ? 'em-films-view-dashboard' : 'em-films-view');
  const query = useCatalogueQueryState(QUERY_OPTS);
  const [pageSize, setPageSize] = usePageSize(dashboard ? 'dashboard-films' : 'marketplace-films', 12);
  // Liste déjà rendue par le serveur (page publique) : affichée tout de suite, puis rafraîchie.
  const [films, setFilms] = useState<PublicFilmCard[]>(initial ?? []);
  const [loading, setLoading] = useState(!initial);
  const hadInitial = Boolean(initial);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const now = useMemo(() => new Date(), []);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/public/films')
      .then((data) => {
        if (!cancelled) setFilms(data?.films || []);
      })
      .catch((err: unknown) => {
        if (!cancelled && !hadInitial) setError(err instanceof Error ? err.message : 'Impossible de charger les films.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hadInitial]);

  const { applied, searchQ } = query;
  const facets = useMemo(() => filmFacets(films, now), [films, now]);

  const results = useMemo(() => {
    const rows = filterFilms(films, toFilmFilters(applied, searchQ), now);
    const sessionsBySlug = new Map(rows.map((r) => [r.film.slug, r]));
    let items = rows
      .map((r) => withCatalogueDistance(filmToCatalogueItem(r.film, r.sessions, dashboard), applied.lat, applied.lng))
      .filter((item) => catalogueItemMatchesGeo(item, applied));
    if (applied.proximity) items = sortCatalogueByDistance(items);
    return { items, rowsBySlug: sessionsBySlug };
  }, [films, applied, searchQ, now, dashboard]);

  const markers = useMemo(
    () => results.items.filter((i) => i.latitude != null && i.longitude != null).map(catalogueItemToMapMarker),
    [results.items],
  );

  const chips = useMemo(() => catalogueGeoChips(applied, filmChips(applied, now)), [applied, now]);

  const searchCenter = applied.proximity && applied.lat != null && applied.lng != null ? { lat: applied.lat, lng: applied.lng } : null;

  const renderFilters = (variant: 'card' | 'site' | 'float') => (
    <CatalogueFilterBar
      variant={variant}
      hideViewToggle={variant === 'float'}
      compactToggle={variant === 'float'}
      hideMap={dashboard || markers.length === 0}
      search={query.q}
      onSearchChange={query.setQ}
      searchPlaceholder="Titre, genre, cinéma, commune…"
      view={view.mode}
      onViewChange={view.setView}
      gridCols={view.gridCols}
      onGridColsChange={view.setGridCols}
      chips={chips}
      resultLabel={!loading ? `${results.items.length} film${results.items.length > 1 ? 's' : ''}` : undefined}
      onRemoveChip={(id) => query.applyFilters(clearChip(applied, id))}
      onClearChips={() => query.applyFilters(EMPTY_FILTERS)}
      onOpen={() => {
        query.setDraft(applied);
        setFilterError('');
      }}
      onApply={async () => {
        const draft = query.draft;
        try {
          const geo = await resolveCatalogueGeo(draft);
          query.applyFilters({ ...draft, ...geo });
        } catch (err: unknown) {
          setFilterError(err instanceof Error ? err.message : 'Filtre de proximité impossible.');
          throw err;
        }
      }}
      modalTitle="Filtrer les films"
      filters={<FilmFilterFields value={query.draft} onChange={query.setDraft} facets={facets} now={now} error={filterError} />}
    />
  );

  return {
    ...view,
    ...query,
    films,
    loading,
    error,
    now,
    facets,
    items: results.items,
    rowsBySlug: results.rowsBySlug,
    markers,
    searchCenter,
    pageSize,
    setPageSize,
    renderFilters,
  };
}

/** Champs de la fenêtre « Filtrer les films », dans le même style que les autres catalogues. */
function FilmFilterFields({
  value,
  onChange,
  facets,
  now,
  error,
}: {
  value: FilmCatalogueFilters;
  onChange: (next: FilmCatalogueFilters) => void;
  facets: ReturnType<typeof filmFacets>;
  now: Date;
  error?: string;
}) {
  const set = (patch: Partial<FilmCatalogueFilters>) => onChange({ ...value, ...patch });
  const dayOptions = [
    { id: '', label: 'Tous les jours' },
    ...facets.days.slice(0, 10).map((d) => ({ id: d.value, label: filmDayLabel(d.value, now).short })),
    ...(facets.hasWeekend ? [{ id: 'weekend', label: 'Ce week-end' }] : []),
  ];
  return (
    <>
      <CatalogueFilterField label="Jour">
        <CatalogueChoicePills options={dayOptions} value={value.day} onChange={(id) => set({ day: id })} ariaLabel="Jour" />
      </CatalogueFilterField>
      <CatalogueFilterField label="Moment">
        <CatalogueChoicePills
          options={[{ id: '', label: 'Toute la journée' }, ...FILM_MOMENT_OPTIONS.map((o) => ({ id: o.id, label: `${o.label} (${o.hint})` }))]}
          value={value.moment}
          onChange={(id) => set({ moment: id as FilmMomentFilter })}
          ariaLabel="Moment"
        />
      </CatalogueFilterField>
      {facets.genres.length ? (
        <CatalogueFilterField label="Genre">
          <CatalogueChoicePills
            options={[{ id: '', label: 'Tous' }, ...facets.genres.map((g) => ({ id: g.value, label: g.value }))]}
            value={value.genre}
            onChange={(id) => set({ genre: id })}
            ariaLabel="Genre"
          />
        </CatalogueFilterField>
      ) : null}
      <CatalogueFilterField label="Public">
        <CatalogueChoicePills
          options={[{ id: '', label: 'Tous' }, ...FILM_AUDIENCE_OPTIONS.map((o) => ({ id: o.id, label: o.label }))]}
          value={value.audience}
          onChange={(id) => set({ audience: id as FilmAudienceFilter })}
          ariaLabel="Public"
        />
      </CatalogueFilterField>
      {facets.cinemas.length > 1 ? (
        <CatalogueFilterField label="Cinéma">
          <CatalogueChoicePills
            options={[{ id: '', label: 'Tous' }, ...facets.cinemas.map((c) => ({ id: c.value, label: c.value }))]}
            value={value.cinema}
            onChange={(id) => set({ cinema: id })}
            ariaLabel="Cinéma"
          />
        </CatalogueFilterField>
      ) : null}
      {facets.currencies.length ? (
        <CatalogueFilterField label="Payer en" hint="Certaines séances n’acceptent qu’une devise.">
          <CatalogueChoicePills
            options={[
              { id: '', label: 'FC ou $' },
              { id: 'CDF', label: 'Francs congolais' },
              { id: 'USD', label: 'Dollars' },
            ]}
            value={value.currency}
            onChange={(id) => set({ currency: id as FilmCatalogueFilters['currency'] })}
            ariaLabel="Devise"
          />
        </CatalogueFilterField>
      ) : null}
      <CatalogueFilterField label="Trier par">
        <CatalogueChoicePills
          options={FILM_SORT_OPTIONS.map((o) => ({ id: o.id === 'next' ? '' : o.id, label: o.label }))}
          value={value.sort === 'next' ? '' : value.sort}
          onChange={(id) => set({ sort: (id || 'next') as FilmSort })}
          ariaLabel="Tri"
        />
      </CatalogueFilterField>
      <CatalogueGeoFields value={value} onChange={(geo) => onChange({ ...value, ...geo })} error={error} showAvailability={false} />
    </>
  );
}

/** Raccourcis de jour au-dessus des résultats, comme « Ce soir · Ce week-end » sur la page Événements. */
export function FilmDayChips({
  value,
  onChange,
  facets,
  now,
  extra,
}: {
  value: string;
  onChange: (day: string) => void;
  facets: ReturnType<typeof filmFacets>;
  now: Date;
  extra?: React.ReactNode;
}) {
  const today = filmDayKey(now);
  const options = [
    ...facets.days.slice(0, 7).map((d) => ({ id: d.value, label: d.value === today ? 'Aujourd’hui' : filmDayLabel(d.value, now).short })),
    ...(facets.hasWeekend ? [{ id: 'weekend', label: 'Ce week-end' }] : []),
  ];
  if (!options.length && !extra) return null;
  return (
    <div role="group" aria-label="Quand" className="flex gap-2 overflow-x-auto scrollbar-none -mx-[var(--em-gutter,0.75rem)] px-[var(--em-gutter,0.75rem)] sm:mx-0 sm:px-0 sm:flex-wrap">
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? '' : o.id)}
            className={cn(FILM_CHIP_CLASS, filmChipTone(active), 'first-letter:uppercase')}
          >
            {o.label}
          </button>
        );
      })}
      {extra}
    </div>
  );
}

/** Grille des films par jour de leur prochaine séance retenue, avec les mêmes titres que la page Événements. */
export function FilmGroupedGrid({
  items,
  rowsBySlug,
  withDay,
  now,
  hrefFor,
  grouped = true,
}: {
  /** false : une seule grille (tri par titre ou par prix, recherche autour de moi). */
  grouped?: boolean;
  items: CatalogueItem[];
  rowsBySlug: Map<string, { film: PublicFilmCard; sessions: FilmListSession[] }>;
  withDay: boolean;
  now: Date;
  hrefFor?: (slug: string) => string;
}) {
  const groups: Array<{ title: string; rows: Array<{ film: PublicFilmCard; sessions: FilmListSession[] }> }> = [];
  for (const item of items) {
    const row = rowsBySlug.get(item.slug);
    if (!row) continue;
    const key = row.sessions[0] ? filmDayKey(row.sessions[0].date) : '';
    const title = !grouped ? '' : key ? filmDayLabel(key, now).long : 'Date à venir';
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.rows.push(row);
    else groups.push({ title, rows: [row] });
  }
  return (
    <div className="space-y-8">
      {groups.map((group, gi) => (
        <section key={`${gi}-${group.title}`} className="space-y-3 sm:space-y-4" aria-label={group.title || 'Films'}>
          {group.title ? <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.01em] text-foreground">{group.title}</h2>
            <span className="text-sm text-muted">
              {group.rows.length} film{group.rows.length > 1 ? 's' : ''}
            </span>
          </div> : null}
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
            {group.rows.map(({ film, sessions }, index) => (
              <FilmTicketCard key={film.id} film={film} sessions={sessions} withDay={withDay} eager={index < 2} href={hrefFor?.(film.slug)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Liste des films dans Explorer (tableau de bord) : même barre de filtres, mêmes cartes, même pagination. */
export default function FilmsCatalogue({ dashboard = false }: { dashboard?: boolean }) {
  const c = useFilmsCatalogue({ dashboard });
  const visible = usePaginateItems(c.items, c.page, c.pageSize);
  return (
    <div className="space-y-3 md:space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.01em] text-foreground">Au cinéma</h1>
        <p className="text-sm text-muted">Films à l’affiche et leurs séances, à l’heure de Kinshasa.</p>
      </div>
      {c.renderFilters('card')}
      <FilmDayChips value={c.applied.day} onChange={(day) => c.applyFilters({ ...c.applied, day })} facets={c.facets} now={c.now} />
      {c.error ? <p className="text-sm text-danger" role="alert">{c.error}</p> : null}
      {c.loading ? (
        <CatalogueResultsSkeleton mode="grid" count={4} gridCols={4} />
      ) : c.mode === 'list' || visible.length === 0 ? (
        <CatalogueResults
          items={visible}
          mode="list"
          gridCols={c.gridCols}
          emptyTitle="Aucun film"
          emptyDescription={c.films.length ? 'Essayez un autre jour ou retirez un filtre.' : 'Aucun film à l’affiche pour le moment.'}
        />
      ) : (
        <FilmGroupedGrid
          items={visible}
          rowsBySlug={c.rowsBySlug}
          withDay={Boolean(c.applied.day)}
          now={c.now}
          grouped={c.applied.sort === 'next' && !c.applied.proximity}
          hrefFor={dashboard ? dashboardFilmHref : undefined}
        />
      )}
      <Pagination
        page={c.page}
        pageSize={c.pageSize}
        total={c.items.length}
        onPageChange={c.setPage}
        onPageSizeChange={c.setPageSize}
        itemLabel="films"
        loading={c.loading}
      />
    </div>
  );
}
