/**
 * Liste des événements : les séances d'un même film (cinéma) sont regroupées sur une seule carte,
 * à la place de la première d'entre elles ; les autres événements restent un par un, dans l'ordre.
 * Module sans React, testé par eventGroups.test.ts.
 */

export interface GroupableEvent {
  id: string;
  title: string;
  date: string;
  filmId?: string | null;
}

export type EventListItem<T extends GroupableEvent> =
  | { kind: 'event'; key: string; event: T }
  | { kind: 'film'; key: string; filmId: string; title: string; sessions: T[] };

/** Titre du film d'une séance : « Film · mar. 1 déc. · 18 h 00 » → « Film ». */
export function filmTitleOf(sessionTitle: string): string {
  return sessionTitle.split(' · ')[0].trim() || sessionTitle;
}

export function groupFilmSessions<T extends GroupableEvent>(events: T[]): EventListItem<T>[] {
  const items: EventListItem<T>[] = [];
  const byFilm = new Map<string, Extract<EventListItem<T>, { kind: 'film' }>>();
  for (const event of events) {
    if (!event.filmId) {
      items.push({ kind: 'event', key: event.id, event });
      continue;
    }
    const group = byFilm.get(event.filmId);
    if (group) {
      group.sessions.push(event);
      continue;
    }
    const created = { kind: 'film' as const, key: `film-${event.filmId}`, filmId: event.filmId, title: filmTitleOf(event.title), sessions: [event] };
    byFilm.set(event.filmId, created);
    items.push(created);
  }
  for (const group of byFilm.values()) group.sessions.sort((a, b) => a.date.localeCompare(b.date));
  return items;
}

/** Un événement est « en cours » jusqu'à sa fin, ou 6 h après son début si la fin n'est pas connue. */
const ONGOING_WITHOUT_END_MS = 6 * 3600_000;

/**
 * Visuels à faire défiler sur la carte « Forfait actuel » : l'événement en cours, puis les suivants
 * par date, chaque visuel une seule fois (les séances d'un film partagent leur affiche).
 * S'il n'y a rien à venir, les derniers événements passés, du plus récent au plus ancien.
 */
export function eventCoverRotation<T extends { date: string; endsAt?: string | null; cover?: string | null }>(
  events: T[],
  now: Date = new Date(),
  max = 8,
): string[] {
  const t = now.getTime();
  const dated = events.flatMap((e) => {
    const start = new Date(e.date).getTime();
    if (!e.cover || Number.isNaN(start)) return [];
    const end = e.endsAt ? new Date(e.endsAt).getTime() : start + ONGOING_WITHOUT_END_MS;
    return [{ cover: e.cover, start, end }];
  });
  const ongoing = dated.filter((e) => e.start <= t && t < e.end).sort((a, b) => b.start - a.start);
  const upcoming = dated.filter((e) => e.start > t).sort((a, b) => a.start - b.start);
  const current = [...ongoing, ...upcoming];
  const list = current.length > 0 ? current : [...dated].sort((a, b) => b.start - a.start);
  return [...new Set(list.map((e) => e.cover))].slice(0, max);
}

/**
 * Événement à mettre en avant : celui en cours s'il y en a un, sinon le prochain à venir.
 * Seuls comptent ceux qui ont un visuel ; null s'il n'en reste aucun.
 */
export function pickCurrentEvent<T extends { date: string; endsAt?: string | null; cover?: string | null }>(
  events: T[],
  now: Date = new Date(),
): T | null {
  const t = now.getTime();
  let ongoing: T | null = null;
  let next: T | null = null;
  for (const e of events) {
    if (!e.cover) continue;
    const start = new Date(e.date).getTime();
    if (Number.isNaN(start)) continue;
    const end = e.endsAt ? new Date(e.endsAt).getTime() : start + ONGOING_WITHOUT_END_MS;
    if (start <= t && t < end) {
      if (!ongoing || start > new Date(ongoing.date).getTime()) ongoing = e;
    } else if (start > t && (!next || start < new Date(next.date).getTime())) {
      next = e;
    }
  }
  return ongoing ?? next;
}

/** Filtre « Dates » de la liste des événements. */
export type EventDateFilter = '' | 'today' | 'tomorrow' | 'week' | 'month' | 'upcoming' | 'past' | 'custom';

export const EVENT_DATE_FILTER_LABELS: Record<Exclude<EventDateFilter, ''>, string> = {
  today: "Aujourd'hui",
  tomorrow: 'Demain',
  week: '7 prochains jours',
  month: 'Ce mois-ci',
  upcoming: 'À venir',
  past: 'Passés',
  custom: 'Période',
};

export function isEventDateFilter(id: string): id is EventDateFilter {
  return id === '' || id in EVENT_DATE_FILTER_LABELS;
}

/** Jour local au format AAAA-MM-JJ (même format qu'un champ <input type="date">). */
export function localDayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * L'événement (ou la séance) tombe-t-il dans le filtre de dates choisi ?
 * « Période » : du jour `from` au jour `to` inclus, l'une ou l'autre borne pouvant manquer.
 */
export function matchesEventDateFilter(
  iso: string,
  filter: EventDateFilter,
  range: { from?: string; to?: string } = {},
  now: Date = new Date(),
): boolean {
  if (!filter) return true;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const day = localDayKey(date);
  const today = localDayKey(now);
  const plusDays = (n: number) => localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  switch (filter) {
    case 'today':
      return day === today;
    case 'tomorrow':
      return day === plusDays(1);
    case 'week':
      return day >= today && day <= plusDays(6);
    case 'month':
      return day.slice(0, 7) === today.slice(0, 7);
    case 'upcoming':
      return date.getTime() >= now.getTime();
    case 'past':
      return date.getTime() < now.getTime();
    case 'custom':
      return (!range.from || day >= range.from) && (!range.to || day <= range.to);
    default:
      return true;
  }
}
