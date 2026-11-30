/** Message d'alerte quand un billet déjà validé est présenté une seconde fois (heure de Kinshasa). */
export function alreadyCheckedInMessage(checkedInAt: Date | null, byName: string | null): string {
  if (!checkedInAt) return 'Billet déjà utilisé : entrée déjà validée.';
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kinshasa',
  }).format(checkedInAt);
  return `Déjà entré à ${time}${byName ? ` (validé par ${byName})` : ''}. Billet déjà utilisé : refusez l'entrée.`;
}

/** Message quand le billet présenté est valable pour une autre séance ou un autre événement. */
export function wrongSessionMessage(input: {
  name: string;
  isFilmSession: boolean;
  title: string;
  date: Date;
  room: string | null;
}): string {
  const when = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kinshasa',
  }).format(input.date);
  const where = input.room ? `, ${input.room}` : '';
  return input.isFilmSession
    ? `Mauvaise séance : le billet de ${input.name} est pour « ${input.title} », ${when}${where}. Refusez l'entrée.`
    : `Billet d'un autre événement : ${input.name} est inscrit à « ${input.title} » (${when}${where}). Refusez l'entrée.`;
}
