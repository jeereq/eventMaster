/**
 * Famille Cinéma : types partagés et petites fonctions pures (regroupement des séances par jour,
 * formulaire de séances en série). Module sans React, testé par cinema.test.ts.
 */

export const KINSHASA_TZ = 'Africa/Kinshasa';

export interface FilmSessionRow {
  id: string;
  slug: string | null;
  date: string;
  endsAt?: string | null;
  ticketPriceFc: number | null;
  ticketsTotal: number | null;
  ticketsSold: number;
  isPublic: boolean;
  room: { id: string; name: string } | null;
}

export interface OrganizerFilm {
  id: string;
  slug: string;
  title: string;
  synopsis: string | null;
  posterUrl: string | null;
  trailerUrl: string | null;
  durationMin: number | null;
  ageRating: number | null;
  genre: string | null;
  isPublished: boolean;
  events: FilmSessionRow[];
  _count: { events: number };
}

export interface PublicFilmSession {
  id: string;
  slug: string | null;
  date: string;
  label: string;
  room: string | null;
  priceFc: number | null;
  remaining: number | null;
}

export interface PublicFilm {
  id: string;
  slug: string;
  title: string;
  synopsis: string | null;
  posterUrl: string | null;
  trailerUrl: string | null;
  durationMin: number | null;
  ageRating: number | null;
  genre: string | null;
  cinema: string;
}

export interface PublicFilmCard {
  id: string;
  slug: string;
  title: string;
  posterUrl: string | null;
  durationMin: number | null;
  ageRating: number | null;
  genre: string | null;
  cinema: string;
  sessionsCount?: number;
  nextSession: { date: string; label: string; priceFc: number | null } | null;
}

/** Jours de la semaine dans l'ordre du formulaire (lundi d'abord), valeurs de Date.getDay(). */
export const WEEKDAYS: Array<{ value: number; short: string }> = [
  { value: 1, short: 'Lun' },
  { value: 2, short: 'Mar' },
  { value: 3, short: 'Mer' },
  { value: 4, short: 'Jeu' },
  { value: 5, short: 'Ven' },
  { value: 6, short: 'Sam' },
  { value: 0, short: 'Dim' },
];

/** « 1 h 45 » pour 105 minutes. */
export function formatDuration(min: number | null | undefined): string {
  if (!min || min <= 0) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Clé de jour (AAAA-MM-JJ) à l'heure de Kinshasa. */
export function kinshasaDayKey(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: KINSHASA_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(iso),
  );
}

export function kinshasaTime(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: KINSHASA_TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function kinshasaDayLabel(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: KINSHASA_TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(iso),
  );
}

/** Regroupe les séances par jour (heure de Kinshasa), jours et heures dans l'ordre. */
export function groupSessionsByDay<T extends { date: string }>(sessions: T[]): Array<{ day: string; label: string; sessions: T[] }> {
  const byDay = new Map<string, T[]>();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = kinshasaDayKey(s.date);
    const list = byDay.get(key);
    if (list) list.push(s);
    else byDay.set(key, [s]);
  }
  return [...byDay.entries()].map(([day, list]) => ({ day, label: kinshasaDayLabel(list[0].date), sessions: list }));
}

/** « 18:00, 20:30 » ou « 18h, 20h30 » : heures valides, triées, sans doublon. */
export function parseTimesInput(raw: string): { ok: true; times: string[] } | { ok: false; error: string } {
  const parts = raw
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { ok: false, error: 'Indiquez au moins un horaire, par exemple 18:00.' };
  const times = new Set<string>();
  for (const p of parts) {
    const m = /^(\d{1,2})(?:[:hH](\d{2})?)?$/.exec(p);
    const h = m ? Number(m[1]) : NaN;
    const min = m && m[2] ? Number(m[2]) : 0;
    if (!m || h > 23 || min > 59) return { ok: false, error: `Horaire invalide : « ${p} ». Écrivez par exemple 18:00.` };
    times.add(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }
  return { ok: true, times: [...times].sort() };
}

/** Nombre de séances que le formulaire va créer (aperçu avant envoi). */
export function countPlannedSessions(input: { from: string; to: string; times: string[]; weekdays: number[] }): number {
  if (!input.from || !input.to || input.times.length === 0 || input.weekdays.length === 0) return 0;
  const start = new Date(`${input.from}T00:00:00Z`);
  const end = new Date(`${input.to}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  const days = new Set(input.weekdays);
  let n = 0;
  for (let d = start; d <= end; d = new Date(d.getTime() + 86_400_000)) {
    if (days.has(d.getUTCDay())) n += input.times.length;
  }
  return n;
}

export function seatsLeft(s: { ticketsTotal: number | null; ticketsSold: number }): number | null {
  return s.ticketsTotal == null ? null : Math.max(0, s.ticketsTotal - s.ticketsSold);
}

export function fillRate(s: { ticketsTotal: number | null; ticketsSold: number }): number {
  if (!s.ticketsTotal) return 0;
  return Math.min(100, Math.round((s.ticketsSold / s.ticketsTotal) * 100));
}

export function formatFc(n: number | null | undefined): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0)).replace(/ | /g, ' ')} FC`;
}

/** Âges proposés dans la fiche film (null = tous publics). */
export const AGE_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Tous publics' },
  { value: 10, label: '10 ans et +' },
  { value: 12, label: '12 ans et +' },
  { value: 16, label: '16 ans et +' },
  { value: 18, label: '18 ans et +' },
];

export const GENRE_SUGGESTIONS = [
  'Action',
  'Animation',
  'Aventure',
  'Comédie',
  'Documentaire',
  'Drame',
  'Famille',
  'Horreur',
  'Musical',
  'Romance',
  'Science-fiction',
  'Thriller',
];

/** 105 → { h: '1', m: '45' } pour les deux champs heures / minutes du formulaire. */
export function splitDuration(min: number | null | undefined): { h: string; m: string } {
  if (!min || min <= 0) return { h: '', m: '' };
  return { h: String(Math.floor(min / 60)), m: String(min % 60) };
}

/** Champs heures / minutes → minutes (null si vide ou nul). */
export function joinDuration(h: string, m: string): number | null {
  const total = (Number(h) || 0) * 60 + (Number(m) || 0);
  return total > 0 ? Math.round(total) : null;
}

/** Lien YouTube ou Vimeo reconnu pour la bande-annonce. */
export function trailerHost(url: string): 'youtube' | 'vimeo' | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') return 'youtube';
    if (host === 'vimeo.com' || host === 'player.vimeo.com') return 'vimeo';
    return null;
  } catch {
    return null;
  }
}

/** Fiche publique d'un film, dans la marketplace. */
export function filmPublicHref(slug: string): string {
  return `/marketplace/films/${encodeURIComponent(slug)}`;
}

/** « 1 séance » / « 12 séances » ; vide si le nombre est inconnu. */
export function sessionsCountLabel(n: number | null | undefined): string {
  if (!n || n <= 0) return '';
  return `${n} séance${n > 1 ? 's' : ''}`;
}
