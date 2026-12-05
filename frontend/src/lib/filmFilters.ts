// Filtres des films à l'affiche (marketplace, Explorer). Module sans dépendance pour rester
// testable avec node --test : les heures et les jours sont ceux de Kinshasa.

const TZ = 'Africa/Kinshasa';

export type FilmCurrency = 'CDF' | 'USD';

/** Séance à venir telle que renvoyée par GET /public/films. */
export interface FilmListSession {
  slug?: string | null;
  date: string;
  priceFc: number | null;
  zoned?: boolean;
  /** Devise imposée par la séance ; null = au choix du payeur. */
  currency?: FilmCurrency | null;
  rate?: number | null;
  room?: string | null;
  remaining?: number | null;
}

export interface FilterableFilm {
  title: string;
  genre: string | null;
  ageRating: number | null;
  durationMin?: number | null;
  cinema: string;
  place?: { city: string | null; commune: string | null; neighborhood: string | null } | null;
  nextSession?: { date: string; priceFc: number | null; currency?: FilmCurrency | null; rate?: number | null } | null;
  sessions?: FilmListSession[];
}

export type FilmDayFilter = '' | 'weekend' | string; // AAAA-MM-JJ
export type FilmMomentFilter = '' | 'afternoon' | 'evening';
export type FilmAudienceFilter = '' | 'family' | 'teen' | 'adult';
export type FilmPriceFilter = '' | 'free' | '5000' | '10000' | '20000';
export type FilmSort = 'next' | 'title' | 'price';

export interface FilmFilters {
  q: string;
  day: FilmDayFilter;
  moment: FilmMomentFilter;
  genre: string;
  audience: FilmAudienceFilter;
  cinema: string;
  area: string;
  price: FilmPriceFilter;
  currency: '' | FilmCurrency;
  sort: FilmSort;
}

export const EMPTY_FILM_FILTERS: FilmFilters = {
  q: '',
  day: '',
  moment: '',
  genre: '',
  audience: '',
  cinema: '',
  area: '',
  price: '',
  currency: '',
  sort: 'next',
};

export const FILM_MOMENT_OPTIONS: Array<{ id: Exclude<FilmMomentFilter, ''>; label: string; hint: string }> = [
  { id: 'afternoon', label: 'Journée', hint: 'avant 17 h' },
  { id: 'evening', label: 'Soirée', hint: 'dès 17 h' },
];

export const FILM_AUDIENCE_OPTIONS: Array<{ id: Exclude<FilmAudienceFilter, ''>; label: string; hint: string }> = [
  { id: 'family', label: 'En famille', hint: 'tous publics et 10 ans et +' },
  { id: 'teen', label: 'Ados', hint: 'jusqu’à 12 ans et +' },
  { id: 'adult', label: 'Adultes', hint: '16 ans et +' },
];

export const FILM_PRICE_OPTIONS: Array<{ id: Exclude<FilmPriceFilter, ''>; label: string }> = [
  { id: 'free', label: 'Gratuit' },
  { id: '5000', label: 'Jusqu’à 5 000 FC' },
  { id: '10000', label: 'Jusqu’à 10 000 FC' },
  { id: '20000', label: 'Jusqu’à 20 000 FC' },
];

export const FILM_SORT_OPTIONS: Array<{ id: FilmSort; label: string }> = [
  { id: 'next', label: 'Prochaine séance' },
  { id: 'title', label: 'Titre (A à Z)' },
  { id: 'price', label: 'Prix le plus bas' },
];

const FILTER_KEYS = ['q', 'day', 'moment', 'genre', 'audience', 'cinema', 'area', 'price', 'currency', 'sort'] as const;

// ── Dates à l'heure de Kinshasa ─────────────────────────────────────────────

function parts(d: Date) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(d)) out[p.type] = p.value;
  return out;
}

/** AAAA-MM-JJ à Kinshasa. */
export function filmDayKey(iso: string | Date): string {
  const p = parts(typeof iso === 'string' ? new Date(iso) : iso);
  return `${p.year}-${p.month}-${p.day}`;
}

function kinshasaHour(iso: string): number {
  return Number(parts(new Date(iso)).hour);
}

function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Jours du week-end à venir (ou en cours) : vendredi, samedi, dimanche. */
export function weekendDays(now: Date = new Date()): string[] {
  const today = filmDayKey(now);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = dimanche
  const toFriday = dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow;
  const friday = addDays(today, toFriday);
  return [friday, addDays(friday, 1), addDays(friday, 2)].filter((k) => k >= today);
}

/** « Aujourd’hui », « Demain », puis « sam. 6 déc. ». */
export function filmDayLabel(key: string, now: Date = new Date()): { short: string; long: string } {
  const today = filmDayKey(now);
  const date = new Date(`${key}T12:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...o }).format(date);
  if (key === today) return { short: 'Aujourd’hui', long: 'Aujourd’hui' };
  if (key === addDays(today, 1)) return { short: 'Demain', long: 'Demain' };
  const long = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
  const short = fmt({ weekday: 'short', day: 'numeric' }).replace('.', '');
  return { short: short.charAt(0).toUpperCase() + short.slice(1), long: long.charAt(0).toUpperCase() + long.slice(1) };
}

export function filmTime(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(iso))
    .replace(':', ' h ')
    .replace(' h 00', ' h');
}

// ── Données ─────────────────────────────────────────────────────────────────

/** Séances connues d'un film (anciennes réponses : seulement la prochaine). */
export function filmSessions(film: FilterableFilm): FilmListSession[] {
  if (film.sessions && film.sessions.length) return film.sessions;
  return film.nextSession ? [{ ...film.nextSession }] : [];
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** « Action, Science-fiction » → ['Action', 'Science-fiction']. */
export function splitGenres(genre: string | null | undefined): string[] {
  if (!genre) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of genre.split(/\s*(?:,|\/|·|\||;| et )\s*/i)) {
    const g = raw.trim();
    if (!g) continue;
    const key = normalize(g);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(g.charAt(0).toUpperCase() + g.slice(1));
  }
  return out;
}

/** Commune (sinon ville) d'un film, pour le filtre « Où ». */
export function filmArea(film: FilterableFilm): string {
  return (film.place?.commune || film.place?.city || '').trim();
}

function countFacet(values: string[]): Array<{ value: string; count: number }> {
  const byKey = new Map<string, { value: string; count: number }>();
  for (const v of values) {
    const key = normalize(v);
    if (!key) continue;
    const hit = byKey.get(key);
    if (hit) hit.count += 1;
    else byKey.set(key, { value: v, count: 1 });
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'fr'));
}

/** Valeurs proposées par les filtres, tirées des films à l'affiche (avec leur nombre de films). */
export function filmFacets(films: FilterableFilm[], now: Date = new Date()) {
  const days = new Map<string, number>();
  for (const f of films) {
    const seen = new Set<string>();
    for (const s of filmSessions(f)) {
      if (new Date(s.date).getTime() < now.getTime() - 15 * 60_000) continue;
      const k = filmDayKey(s.date);
      if (seen.has(k)) continue;
      seen.add(k);
      days.set(k, (days.get(k) || 0) + 1);
    }
  }
  const currencies = new Set<FilmCurrency>();
  for (const f of films) for (const s of filmSessions(f)) if (s.currency) currencies.add(s.currency);
  return {
    genres: countFacet(films.flatMap((f) => splitGenres(f.genre))),
    cinemas: countFacet(films.map((f) => f.cinema).filter(Boolean)),
    areas: countFacet(films.map(filmArea).filter(Boolean)),
    days: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([value, count]) => ({ value, count })),
    hasWeekend: weekendDays(now).some((k) => days.has(k)),
    currencies: [...currencies].sort(),
  };
}

function matchesAudience(age: number | null, audience: FilmAudienceFilter): boolean {
  if (!audience) return true;
  if (audience === 'family') return age == null || age <= 10;
  if (audience === 'teen') return age == null || age <= 12;
  return age != null && age >= 16;
}

function sessionMatches(s: FilmListSession, f: FilmFilters, weekend: string[]): boolean {
  if (f.day) {
    const key = filmDayKey(s.date);
    if (f.day === 'weekend' ? !weekend.includes(key) : key !== f.day) return false;
  }
  if (f.moment) {
    const h = kinshasaHour(s.date);
    if (f.moment === 'afternoon' ? h >= 17 : h < 17) return false;
  }
  if (f.price) {
    const p = s.priceFc || 0;
    if (f.price === 'free' ? p > 0 : p > Number(f.price)) return false;
  }
  // Une séance sans devise imposée accepte les deux.
  if (f.currency && s.currency && s.currency !== f.currency) return false;
  return true;
}

/** Séances d'un film qui répondent aux filtres de jour, d'heure, de prix et de devise. */
export function matchingSessions(film: FilterableFilm, f: FilmFilters, now: Date = new Date()): FilmListSession[] {
  const weekend = f.day === 'weekend' ? weekendDays(now) : [];
  return filmSessions(film).filter((s) => sessionMatches(s, f, weekend));
}

export function filmMatches(film: FilterableFilm, f: FilmFilters, now: Date = new Date()): boolean {
  const q = normalize(f.q);
  if (q) {
    const hay = normalize([film.title, film.genre, film.cinema, film.place?.commune, film.place?.neighborhood, film.place?.city].filter(Boolean).join(' '));
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  if (f.genre && !splitGenres(film.genre).some((g) => normalize(g) === normalize(f.genre))) return false;
  if (!matchesAudience(film.ageRating, f.audience)) return false;
  if (f.cinema && normalize(film.cinema) !== normalize(f.cinema)) return false;
  if (f.area && normalize(filmArea(film)) !== normalize(f.area)) return false;
  return matchingSessions(film, f, now).length > 0;
}

function minPrice(sessions: FilmListSession[]): number {
  return sessions.length ? Math.min(...sessions.map((s) => s.priceFc || 0)) : Infinity;
}

/** Films filtrés puis triés, chacun avec ses séances retenues. */
export function filterFilms<T extends FilterableFilm>(films: T[], f: FilmFilters, now: Date = new Date()): Array<{ film: T; sessions: FilmListSession[] }> {
  const rows = films.filter((film) => filmMatches(film, f, now)).map((film) => ({ film, sessions: matchingSessions(film, f, now) }));
  const next = (r: (typeof rows)[number]) => (r.sessions[0] ? new Date(r.sessions[0].date).getTime() : Infinity);
  if (f.sort === 'title') rows.sort((a, b) => a.film.title.localeCompare(b.film.title, 'fr', { sensitivity: 'base' }));
  else if (f.sort === 'price') rows.sort((a, b) => minPrice(a.sessions) - minPrice(b.sessions) || next(a) - next(b));
  else rows.sort((a, b) => next(a) - next(b));
  return rows;
}

/** Nombre de filtres actifs (le tri et la recherche ne comptent pas). */
export function activeFilmFilterCount(f: FilmFilters): number {
  return (['day', 'moment', 'genre', 'audience', 'cinema', 'area', 'price', 'currency'] as const).filter((k) => Boolean(f[k])).length;
}

// ── URL ─────────────────────────────────────────────────────────────────────

const ONE_OF = {
  moment: ['afternoon', 'evening'],
  audience: ['family', 'teen', 'adult'],
  price: ['free', '5000', '10000', '20000'],
  currency: ['CDF', 'USD'],
  sort: ['next', 'title', 'price'],
} as const;

export function filmFiltersFromParams(params: { get(name: string): string | null }): FilmFilters {
  const pick = <K extends keyof typeof ONE_OF>(k: K, fallback: string) => {
    const v = params.get(k) || '';
    return ((ONE_OF[k] as readonly string[]).includes(v) ? v : fallback) as never;
  };
  const day = params.get('day') || '';
  return {
    q: (params.get('q') || '').slice(0, 80),
    day: day === 'weekend' || /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '',
    moment: pick('moment', ''),
    genre: (params.get('genre') || '').slice(0, 60),
    audience: pick('audience', ''),
    cinema: (params.get('cinema') || '').slice(0, 120),
    area: (params.get('area') || '').slice(0, 80),
    price: pick('price', ''),
    currency: pick('currency', ''),
    sort: pick('sort', 'next'),
  };
}

export function filmFiltersToParams(f: FilmFilters): URLSearchParams {
  const p = new URLSearchParams();
  for (const k of FILTER_KEYS) {
    const v = f[k].trim();
    if (!v || (k === 'sort' && v === 'next')) continue;
    p.set(k, v);
  }
  return p;
}
