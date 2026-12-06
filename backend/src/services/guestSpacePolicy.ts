/**
 * Espace invité : l'invité se connecte avec un code reçu sur son numéro et retrouve
 * toutes ses invitations et billets, quelle que soit l'organisation qui l'a invité.
 */

/** Délai minimal entre deux envois de code au même numéro. */
export const GUEST_SPACE_RESEND_MS = 60 * 1000;
/** Durée de validité d'un code. */
export const GUEST_SPACE_OTP_TTL_MS = 10 * 60 * 1000;
/** Saisies erronées tolérées avant qu'un nouveau code soit nécessaire. */
export const GUEST_SPACE_MAX_ATTEMPTS = 5;
/** Nombre maximal d'invitations renvoyées. */
export const GUEST_SPACE_MAX_ITEMS = 200;

/**
 * Formes sous lesquelles un même numéro a pu être enregistré sur une fiche invité :
 * E.164 (+243812345678), sans « + », national avec 0 et national seul.
 */
export function phoneLookupVariants(e164: string): string[] {
  const digits = e164.replace(/[^\d]/g, '');
  if (digits.length < 8) return [];
  const variants = new Set<string>([`+${digits}`, digits]);
  const countryCodes = ['243', '242', '33', '32', '1', '225', '237', '250', '257', '244', '27'];
  const cc = countryCodes.find((code) => digits.startsWith(code) && digits.length - code.length >= 7);
  if (cc) {
    const national = digits.slice(cc.length);
    variants.add(national);
    variants.add(`0${national}`);
  }
  return [...variants];
}

/** Numéro masqué pour l'affichage (+243 ••• ••• 678). */
export function maskGuestPhone(e164: string): string {
  const digits = e164.replace(/[^\d]/g, '');
  if (digits.length < 6) return '•••';
  return `+${digits.slice(0, 3)} ••• ••• ${digits.slice(-3)}`;
}

export type GuestSpaceItem = {
  eventDate: Date;
  eventPassed: boolean;
};

/** À venir d'abord (la plus proche en tête), puis passées (la plus récente en tête). */
export function orderGuestSpaceItems<T extends GuestSpaceItem>(items: T[]): T[] {
  const upcoming = items.filter((i) => !i.eventPassed).sort((a, b) => a.eventDate.getTime() - b.eventDate.getTime());
  const past = items.filter((i) => i.eventPassed).sort((a, b) => b.eventDate.getTime() - a.eventDate.getTime());
  return [...upcoming, ...past];
}

/** Un nouveau code peut-il partir vers ce numéro ? */
export function canSendGuestSpaceCode(lastSentAt: Date | null | undefined, now: Date): boolean {
  if (!lastSentAt) return true;
  return now.getTime() - lastSentAt.getTime() >= GUEST_SPACE_RESEND_MS;
}
