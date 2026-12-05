// Texte de partage d'un film et de toutes ses séances (WhatsApp, SMS…). Module sans dépendance,
// testé avec node --test : jours et heures à Kinshasa.

const TZ = 'Africa/Kinshasa';

export interface ShareableSession {
  date: string;
  /** Séance masquée, annulée ou complète : hors du texte. */
  hidden?: boolean;
  remaining?: number | null;
}

function dayKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function time(d: Date): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(d)
    .replace(':', ' h ')
    .replace(' h 00', ' h');
}

function dayName(d: Date, now: Date): string {
  const key = dayKey(d);
  if (key === dayKey(now)) return 'Aujourd’hui';
  if (key === dayKey(new Date(now.getTime() + 86_400_000))) return 'Demain';
  const s = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « Samedi 6 décembre : 15 h, 18 h, 21 h », jour par jour, au plus `maxDays` jours. */
export function sessionLines(sessions: ShareableSession[], now: Date = new Date(), maxDays = 7): { lines: string[]; moreDays: number } {
  const upcoming = sessions
    .filter((s) => !s.hidden && s.remaining !== 0)
    .map((s) => new Date(s.date))
    .filter((d) => !Number.isNaN(d.getTime()) && d.getTime() >= now.getTime() - 15 * 60_000)
    .sort((a, b) => a.getTime() - b.getTime());
  const byDay = new Map<string, Date[]>();
  for (const d of upcoming) {
    const k = dayKey(d);
    const list = byDay.get(k);
    if (list) list.push(d);
    else byDay.set(k, [d]);
  }
  const days = [...byDay.values()];
  const lines = days.slice(0, maxDays).map((list) => `${dayName(list[0], now)} : ${[...new Set(list.map(time))].join(', ')}`);
  return { lines, moreDays: Math.max(0, days.length - maxDays) };
}

/** Message complet : titre, cinéma, toutes les séances à venir, puis l'invitation à réserver. */
export function filmSessionsShareText(
  film: { title: string; cinema?: string | null; place?: string | null },
  sessions: ShareableSession[],
  now: Date = new Date(),
): string {
  const where = [film.cinema, film.place].filter(Boolean).join(', ');
  const { lines, moreDays } = sessionLines(sessions, now);
  const head = `🎬 ${film.title}${where ? ` · ${where}` : ''}`;
  if (!lines.length) return `${head}\nProgramme et réservations en ligne :`;
  return [
    head,
    'Séances :',
    ...lines.map((l) => `• ${l}`),
    ...(moreDays ? [`• et ${moreDays} autre${moreDays > 1 ? 's' : ''} jour${moreDays > 1 ? 's' : ''} de séances`] : []),
    'Choisissez votre place et payez en ligne :',
  ].join('\n');
}
