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
