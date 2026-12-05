/**
 * Famille Cinéma : types partagés et petites fonctions pures (regroupement des séances par jour,
 * formulaire de séances en série). Module sans React, testé par cinema.test.ts.
 */

import type { EventCurrency } from './eventCurrency';
import type { FilmListSession } from './filmFilters';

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
  /** Prix par zone : priceFc est le moins cher. */
  zoned?: boolean;
  /** Devise imposée par la séance (null = au choix du payeur). Les prix restent en FC. */
  currency?: EventCurrency | null;
  rate?: number | null;
  remaining: number | null;
}

/** Lieu du cinéma, repris par toutes ses séances. */
export interface CinemaPlace {
  location: string;
  city: string | null;
  commune: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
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
  place?: (CinemaPlace & { mapsUrl?: string }) | null;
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
  place?: {
    location?: string | null;
    city: string | null;
    commune: string | null;
    neighborhood: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
  nextSession: { date: string; label: string; priceFc: number | null; currency?: EventCurrency | null; rate?: number | null } | null;
  /** Prochaines séances (jusqu'à 40), pour filtrer par jour, heure, prix et devise. */
  sessions?: FilmListSession[];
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

/** Libellés d'un jour pour un sélecteur en deux lignes : « Auj. » / « Dem. » / « mer. », puis « 2 déc. ». */
export function dayChip(iso: string, now: Date = new Date()): { short: string; date: string } {
  const day = kinshasaDayKey(iso);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: KINSHASA_TZ, ...o }).format(new Date(iso));
  const short =
    day === kinshasaDayKey(now.toISOString())
      ? 'Auj.'
      : day === kinshasaDayKey(new Date(now.getTime() + 86_400_000).toISOString())
        ? 'Dem.'
        : fmt({ weekday: 'short' });
  return { short, date: fmt({ day: 'numeric', month: 'short' }) };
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

/**
 * Classification américaine (MPA) d'un âge minimum de la fiche film :
 * 10 → PG, 12 → PG-13, 16 → R, 18 → NC-17. Sans âge (tous publics) : rien.
 */
export function mpaRating(age: number | null | undefined): 'PG' | 'PG-13' | 'R' | 'NC-17' | null {
  if (!age || age <= 0) return null;
  if (age >= 18) return 'NC-17';
  if (age >= 16) return 'R';
  if (age >= 12) return 'PG-13';
  return 'PG';
}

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
/** Page d'un film dans le tableau de bord (fiche, séances, ventes). */
export function cinemaFilmHref(id: string): string {
  return `/dashboard/cinema/${encodeURIComponent(id)}`;
}

export function filmPublicHref(slug: string): string {
  return `/marketplace/films/${encodeURIComponent(slug)}`;
}

/** « 1 séance » / « 12 séances » ; vide si le nombre est inconnu. */
export function sessionsCountLabel(n: number | null | undefined): string {
  if (!n || n <= 0) return '';
  return `${n} séance${n > 1 ? 's' : ''}`;
}

/** « Quartier, Commune, Ville » sans doublon ni case vide. */
export function placeArea(place: { city?: string | null; commune?: string | null; neighborhood?: string | null } | null | undefined): string {
  if (!place) return '';
  const seen = new Set<string>();
  return [place.neighborhood, place.commune, place.city]
    .map((p) => (p || '').trim())
    .filter((p) => {
      const key = p.toLowerCase();
      if (!p || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(', ');
}

/** Liens d'ouverture du lieu : Google Maps, Waze, OpenStreetMap (ce dernier seulement avec un point GPS). */
export function placeMapLinks(place: Pick<CinemaPlace, 'location' | 'city' | 'latitude' | 'longitude'>): {
  google: string;
  waze: string;
  osm: string | null;
} {
  const hasPoint = place.latitude != null && place.longitude != null;
  const q = hasPoint ? `${place.latitude},${place.longitude}` : [place.location, place.city].filter(Boolean).join(', ');
  return {
    google: hasPoint
      ? `https://www.google.com/maps/dir/?api=1&destination=${q}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
    waze: hasPoint ? `https://waze.com/ul?ll=${q}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`,
    osm: hasPoint
      ? `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`
      : null,
  };
}

/** Lecteur intégré de la bande-annonce YouTube ou Vimeo ; null pour un autre lien (ouvert à part). */
/**
 * Bande-annonce en fichier vidéo direct (.mp4, .webm, .mov) : elle peut tourner en fond, muette,
 * dans le bandeau du film. Renvoie l'adresse, ou null pour un lien YouTube, Vimeo ou une page.
 */
export function directVideoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, 'http://localhost');
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return /\.(mp4|webm|mov)$/i.test(u.pathname) ? url : null;
  } catch {
    return null;
  }
}

export function trailerEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] || null;
    else if (host === 'youtube.com' || host === 'm.youtube.com') {
      id = u.searchParams.get('v') || /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(u.pathname)?.[1] || null;
    }
    if (id && /^[\w-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const vid = /(\d{5,12})/.exec(u.pathname)?.[1];
      if (vid) return `https://player.vimeo.com/video/${vid}?autoplay=1`;
    }
    return null;
  } catch {
    return null;
  }
}

// ── Billetterie par zone des séances ─────────────────────────────────────────

/** Rangée du plan de la salle (de l'écran vers le fond), telle que renvoyée par l'API. */
export interface SeatRow {
  key: string;
  label: string;
  seats: number;
  tableIds: string[];
}

export interface ZoneDraft {
  id: string;
  name: string;
  priceFc: string;
  color: string;
}

export const ZONE_COLORS = ['#2563eb', '#d97706', '#7c3aed', '#059669', '#dc2626', '#0891b2'];

export function defaultZones(): ZoneDraft[] {
  return [
    { id: 'standard', name: 'Standard', priceFc: '8000', color: ZONE_COLORS[0] },
    { id: 'confort', name: 'Confort', priceFc: '15000', color: ZONE_COLORS[1] },
  ];
}

/**
 * Zone de chaque rangée : celle de la dernière grille de prix si elle existe, sinon la première zone
 * devant et la deuxième pour le dernier tiers (les meilleures places au cinéma sont au fond).
 */
export function defaultRowZones(
  rows: SeatRow[],
  zones: ZoneDraft[],
  previous?: Record<string, string> | null,
): Record<string, string> {
  const ids = new Set(zones.map((z) => z.id));
  const out: Record<string, string> = {};
  const backFrom = Math.ceil((rows.length * 2) / 3);
  rows.forEach((row, i) => {
    const prev = previous ? row.tableIds.map((id) => previous[id]).find((z) => z && ids.has(z)) : undefined;
    out[row.key] = prev || (zones.length > 1 && i >= backFrom ? zones[1].id : zones[0]?.id || '');
  });
  return out;
}

/** Zone de chaque élément du plan, à envoyer au serveur. */
export function expandRowZones(rows: SeatRow[], rowZones: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    const zone = rowZones[row.key];
    if (zone) for (const id of row.tableIds) out[id] = zone;
  }
  return out;
}

/**
 * Zone de chaque rangée d'une séance déjà créée, à partir de la zone de chaque élément du plan :
 * la zone du premier élément de la rangée qui en a une, sinon la première zone.
 */
export function rowZonesFromTableZones(rows: SeatRow[], tableZones: Record<string, string>, zones: ZoneDraft[]): Record<string, string> {
  const ids = new Set(zones.map((z) => z.id));
  const out: Record<string, string> = {};
  for (const row of rows) {
    out[row.key] = row.tableIds.map((id) => tableZones[id]).find((z) => z && ids.has(z)) || zones[0]?.id || '';
  }
  return out;
}

/** La grille a-t-elle changé (zones, noms, prix, couleur ou zone d'une rangée) ? */
export function zoneGridChanged(
  before: { zones: ZoneDraft[]; rowZones: Record<string, string> },
  after: { zones: ZoneDraft[]; rowZones: Record<string, string> },
): boolean {
  const zoneKey = (zones: ZoneDraft[]) => JSON.stringify(zones.map((z) => [z.id, z.name.trim(), Number(z.priceFc) || 0, z.color]));
  if (zoneKey(before.zones) !== zoneKey(after.zones)) return true;
  const keys = new Set([...Object.keys(before.rowZones), ...Object.keys(after.rowZones)]);
  for (const k of keys) if ((before.rowZones[k] || '') !== (after.rowZones[k] || '')) return true;
  return false;
}

/** Places par zone (pour l'aperçu sous le plan). */
export function seatsByZone(rows: SeatRow[], rowZones: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const zone = rowZones[row.key];
    if (zone) out[zone] = (out[zone] || 0) + row.seats;
  }
  return out;
}

/** Films du mur « À l'affiche » : publiés d'abord, brouillons ensuite, ordre d'origine conservé. */
export function wallFilms<T extends { isPublished: boolean }>(films: T[]): T[] {
  return [...films.filter((f) => f.isPublished), ...films.filter((f) => !f.isPublished)];
}

/** Prochaine séance d'un film : « Aujourd’hui 20:30 », « Demain 16:00 », « mer. 2 déc. 19:00 » ; null s'il n'y en a pas. */
export function nextSessionLabel(sessions: { date: string }[] | undefined, now: Date = new Date()): string | null {
  const next = [...(sessions || [])]
    .filter((s) => new Date(s.date).getTime() >= now.getTime())
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return null;
  const day = kinshasaDayKey(next.date);
  const time = kinshasaTime(next.date);
  if (day === kinshasaDayKey(now.toISOString())) return `Aujourd’hui ${time}`;
  if (day === kinshasaDayKey(new Date(now.getTime() + 86_400_000).toISOString())) return `Demain ${time}`;
  const short = new Intl.DateTimeFormat('fr-FR', { timeZone: KINSHASA_TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(next.date),
  );
  return `${short} ${time}`;
}

export interface ProgrammeFilm {
  id: string;
  title: string;
  posterUrl: string | null;
  durationMin: number | null;
  genre: string | null;
  ageRating: number | null;
  isPublished: boolean;
  sessions: FilmSessionRow[];
}

export interface ProgrammeDay {
  /** Jour à Kinshasa, AAAA-MM-JJ. */
  day: string;
  /** « Aujourd’hui », « Demain », puis « vendredi 4 décembre ». */
  label: string;
  /** Pour le sélecteur de jours : « Auj. », « Dem. », puis « ven. ». */
  short: string;
  /** Pour le sélecteur de jours : « 4 déc. ». */
  date: string;
  films: ProgrammeFilm[];
  sessionCount: number;
}

/**
 * Programme du cinéma : séances d'aujourd'hui et des jours suivants, rangées par jour puis par film
 * (le film qui passe le plus tôt d'abord). Les séances des jours passés sont écartées.
 */
export function buildProgramme(films: OrganizerFilm[], now: Date = new Date(), maxDays = 7): ProgrammeDay[] {
  const today = kinshasaDayKey(now.toISOString());
  const tomorrow = kinshasaDayKey(new Date(now.getTime() + 86_400_000).toISOString());
  const days = new Map<string, Map<string, ProgrammeFilm>>();
  for (const film of films) {
    for (const session of film.events || []) {
      const day = kinshasaDayKey(session.date);
      if (day < today) continue;
      let byFilm = days.get(day);
      if (!byFilm) days.set(day, (byFilm = new Map()));
      let entry = byFilm.get(film.id);
      if (!entry) {
        entry = {
          id: film.id,
          title: film.title,
          posterUrl: film.posterUrl,
          durationMin: film.durationMin,
          genre: film.genre,
          ageRating: film.ageRating,
          isPublished: film.isPublished,
          sessions: [],
        };
        byFilm.set(film.id, entry);
      }
      entry.sessions.push(session);
    }
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, maxDays)
    .map(([day, byFilm]) => {
      const list = [...byFilm.values()];
      for (const f of list) f.sessions.sort((a, b) => a.date.localeCompare(b.date));
      list.sort((a, b) => a.sessions[0].date.localeCompare(b.sessions[0].date) || a.title.localeCompare(b.title));
      return {
        day,
        label: day === today ? 'Aujourd’hui' : day === tomorrow ? 'Demain' : kinshasaDayLabel(list[0].sessions[0].date),
        ...dayChip(list[0].sessions[0].date, now),
        films: list,
        sessionCount: list.reduce((n, f) => n + f.sessions.length, 0),
      };
    });
}

/** Date (AAAA-MM-JJ) et heure (HH:MM) d'une séance à l'heure de Kinshasa, pour le formulaire de modification. */
export function kinshasaDayAndTime(iso: string): { day: string; time: string } {
  return { day: kinshasaDayKey(iso), time: kinshasaTime(iso).replace(/\s/g, '').replace('h', ':') };
}

export interface SessionOrderRow {
  id: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string | null;
  quantity: number;
  amountFc: number;
  status: 'PAID' | 'REFUNDED' | string;
  paidAt: string | null;
  paidBy: string | null;
  checkedIn: boolean;
  refund: { id: string; status: string; method: string; amountFc: number; lastMessage: string | null; label: string } | null;
}

/** Résumé d'une annulation renvoyé par le serveur, en une phrase. */
export function cancelSummaryText(s: { orders: number; mobileMoney: number; manual: number; failed: number }, refund: 'all' | 'none'): string {
  if (s.orders === 0) return 'Séance annulée. Aucun billet n’était vendu.';
  if (refund === 'none') return `Séance annulée. ${s.orders} acheteur${s.orders > 1 ? 's' : ''} prévenu${s.orders > 1 ? 's' : ''}, sans remboursement.`;
  const parts = [
    s.mobileMoney ? `${s.mobileMoney} remboursement${s.mobileMoney > 1 ? 's' : ''} Mobile Money en cours` : '',
    s.manual ? `${s.manual} à rembourser par EventMaster` : '',
    s.failed ? `${s.failed} refusé${s.failed > 1 ? 's' : ''} (à relancer)` : '',
  ].filter(Boolean);
  return `Séance annulée : ${parts.join(', ')}.`;
}
