/**
 * Cinéma : création des séances en série (« tous les jours à 18 h et 21 h pendant 2 semaines »).
 * Les heures sont saisies à l'heure de Kinshasa (UTC+1, sans heure d'été).
 */
export const KINSHASA_OFFSET_MIN = 60;
export const MAX_SESSIONS_PER_BATCH = 300;
export const MAX_BATCH_DAYS = 62;

export type SessionScheduleInput = {
  /** Premier jour, AAAA-MM-JJ. */
  from: string;
  /** Dernier jour inclus, AAAA-MM-JJ. */
  to: string;
  /** Heures au format HH:MM. */
  times: string[];
  /** Jours de la semaine retenus, 0 = dimanche … 6 = samedi. Vide = tous les jours. */
  weekdays?: number[];
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseDay(value: string): Date | null {
  if (!DAY.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value ? d : null;
}

/** Dates (UTC) des séances, triées, sans doublon. */
export function buildSessionDates(
  input: SessionScheduleInput,
  now: Date = new Date(),
): { ok: true; dates: Date[] } | { ok: false; error: string } {
  const from = parseDay(input.from);
  const to = parseDay(input.to);
  if (!from || !to) return { ok: false, error: 'Dates de début et de fin invalides (AAAA-MM-JJ).' };
  if (to < from) return { ok: false, error: 'La date de fin précède la date de début.' };
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
  if (days > MAX_BATCH_DAYS) return { ok: false, error: `Créez au plus ${MAX_BATCH_DAYS} jours de séances à la fois.` };

  const times = [...new Set((input.times || []).map((t) => String(t).trim()))];
  if (times.length === 0) return { ok: false, error: 'Indiquez au moins une heure de séance.' };
  const parsedTimes: Array<[number, number]> = [];
  for (const t of times) {
    const m = TIME.exec(t);
    if (!m) return { ok: false, error: `Heure invalide : « ${t} » (format HH:MM).` };
    parsedTimes.push([Number(m[1]), Number(m[2])]);
  }

  const weekdays = new Set((input.weekdays || []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  const dates: Date[] = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(from.getTime() + i * 86_400_000);
    if (weekdays.size > 0 && !weekdays.has(day.getUTCDay())) continue;
    for (const [h, min] of parsedTimes) {
      const at = new Date(day.getTime() + (h * 60 + min - KINSHASA_OFFSET_MIN) * 60_000);
      if (at.getTime() > now.getTime()) dates.push(at);
    }
  }
  dates.sort((a, b) => a.getTime() - b.getTime());
  if (dates.length === 0) return { ok: false, error: 'Aucune séance à venir dans cette période.' };
  if (dates.length > MAX_SESSIONS_PER_BATCH) {
    return { ok: false, error: `Cela ferait ${dates.length} séances : créez-en au plus ${MAX_SESSIONS_PER_BATCH} à la fois.` };
  }
  return { ok: true, dates };
}

/** « mar. 2 déc. · 18 h 00 », à l'heure de Kinshasa. */
export function sessionLabel(date: Date): string {
  const local = new Date(date.getTime() + KINSHASA_OFFSET_MIN * 60_000);
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(local);
  const hh = String(local.getUTCHours()).padStart(2, '0');
  const mm = String(local.getUTCMinutes()).padStart(2, '0');
  return `${day} · ${hh} h ${mm}`;
}

/** Fin estimée de la séance (durée du film + 20 min de publicités et de sortie). */
export function sessionEnd(start: Date, durationMin: number | null | undefined): Date | null {
  if (!durationMin || durationMin <= 0) return null;
  return new Date(start.getTime() + (durationMin + 20) * 60_000);
}

/**
 * Champs d'une séance qui viennent du film : posés à la création des séances,
 * puis recopiés sur les séances à venir quand le film est modifié.
 */
export function sessionFieldsFromFilm(
  film: { title: string; synopsis: string | null; posterUrl: string | null; durationMin: number | null },
  date: Date,
) {
  return {
    title: `${film.title} · ${sessionLabel(date)}`,
    description: film.synopsis,
    endsAt: sessionEnd(date, film.durationMin),
    photos: film.posterUrl ? [film.posterUrl] : [],
  };
}

export type FilmInput = {
  title: string;
  synopsis: string | null;
  posterUrl: string | null;
  trailerUrl: string | null;
  durationMin: number | null;
  ageRating: number | null;
  genre: string | null;
  isPublished: boolean;
};

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

function url(v: unknown): string | null {
  const t = text(v, 1000);
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function intIn(v: unknown, min: number, max: number): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number.parseInt(String(v), 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/** Lit la fiche film envoyée par l'organisateur. */
export function parseFilmInput(body: unknown): { ok: true; film: FilmInput } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const title = text(b.title, 160);
  if (!title) return { ok: false, error: 'Le titre du film est obligatoire.' };
  if (b.trailerUrl && !url(b.trailerUrl)) return { ok: false, error: 'Lien de bande-annonce invalide.' };
  if (b.posterUrl && !url(b.posterUrl)) return { ok: false, error: 'Lien d’affiche invalide.' };
  return {
    ok: true,
    film: {
      title,
      synopsis: text(b.synopsis, 4000),
      posterUrl: url(b.posterUrl),
      trailerUrl: url(b.trailerUrl),
      durationMin: intIn(b.durationMin, 1, 600),
      ageRating: intIn(b.ageRating, 0, 21),
      genre: text(b.genre, 60),
      isPublished: b.isPublished === true,
    },
  };
}

/**
 * Modification d'une séance : nouvelle date et heure (heure de Kinshasa), prix unique, visibilité.
 * Champs absents = inchangés. Le prix ne change pas une séance au prix par zone.
 */
export function parseSessionUpdate(
  body: unknown,
  now: Date = new Date(),
): { ok: true; date: Date | null; priceFc: number | null; isPublic: boolean | null } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  let date: Date | null = null;
  if (b.day != null || b.time != null) {
    const day = parseDay(String(b.day || ''));
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(b.time || '').trim());
    if (!day || !m || Number(m[1]) > 23 || Number(m[2]) > 59) return { ok: false, error: 'Date ou heure invalide.' };
    date = new Date(day.getTime() + (Number(m[1]) * 60 + Number(m[2]) - KINSHASA_OFFSET_MIN) * 60_000);
    if (date.getTime() < now.getTime()) return { ok: false, error: 'La nouvelle date est déjà passée.' };
  }
  let priceFc: number | null = null;
  if (b.priceFc != null && b.priceFc !== '') {
    const p = Math.round(Number(b.priceFc));
    if (!Number.isFinite(p) || p < 0 || p > 10_000_000) return { ok: false, error: 'Prix invalide.' };
    priceFc = p;
  }
  const isPublic = typeof b.isPublic === 'boolean' ? b.isPublic : null;
  return { ok: true, date, priceFc, isPublic };
}
