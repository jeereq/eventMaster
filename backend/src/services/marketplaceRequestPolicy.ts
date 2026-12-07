/**
 * Règles communes aux demandes de devis et aux réservations marketplace.
 * Pures (sans base) pour être testées : dates passées, prix par personne,
 * transitions de statut autorisées.
 */

/** Clé AAAA-MM-JJ du jour courant à Kinshasa (UTC+1). */
export function kinshasaTodayKey(now = new Date()): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Vrai si le jour demandé est avant aujourd’hui (heure de Kinshasa). */
export function isPastDateKey(key: string | null | undefined, now = new Date()): boolean {
  if (!key) return false;
  return key < kinshasaTodayKey(now);
}

/** Lit une date de demande (AAAA-MM-JJ ou ISO). Renvoie null si absente, 'invalid' si illisible. */
export function parseInquiryDate(raw: unknown): Date | null | 'invalid' {
  if (raw == null || raw === '') return null;
  const text = String(raw).trim();
  const keyMatch = text.match(/^(\d{4}-\d{2}-\d{2})$/);
  const date = keyMatch ? new Date(`${keyMatch[1]}T12:00:00.000Z`) : new Date(text);
  return Number.isNaN(date.getTime()) ? 'invalid' : date;
}

/**
 * Base facturée avant commission : par jour × jours, par personne × invités, sinon forfait.
 * Renvoie une erreur lisible quand le nombre d’invités manque pour un tarif par personne.
 */
export function bookingBaseAmount(input: {
  priceFc: number;
  priceUnit: string | null | undefined;
  dayCount: number;
  guestCount: number | null;
}): { amountFc: number } | { error: string } {
  const days = Math.max(1, input.dayCount);
  if (input.priceUnit === 'PERSON') {
    if (!input.guestCount || input.guestCount < 1) {
      return { error: 'Ce tarif est par personne : indiquez le nombre d’invités.' };
    }
    return { amountFc: Math.round(input.priceFc * input.guestCount) };
  }
  if (input.priceUnit === 'DAY') return { amountFc: Math.round(input.priceFc * days) };
  return { amountFc: Math.round(input.priceFc) };
}

export type BookingStatus = 'REQUESTED' | 'ACCEPTED' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
export type BookingParty = 'VENDOR' | 'ORGANIZER';

/**
 * Refus (message) d’un refus ou d’une annulation avant confirmation ; null si permis.
 * Seul le prestataire refuse une demande ; chacun peut annuler tant que ce n’est pas confirmé.
 */
export function preConfirmationCancelError(
  action: 'decline' | 'cancel',
  party: BookingParty,
  status: BookingStatus,
): string | null {
  if (status === 'CANCELLED') return 'Cette réservation est déjà annulée.';
  if (status === 'CONFIRMED' || status === 'COMPLETED') {
    return 'Une réservation confirmée ne peut plus être annulée ici.';
  }
  if (action === 'decline') {
    if (party !== 'VENDOR') return 'Seul le professionnel peut refuser une demande. Utilisez « Annuler ».';
    if (status !== 'REQUESTED') return 'Cette demande a déjà été acceptée : utilisez « Annuler » et indiquez le motif.';
  }
  return null;
}

/** Une demande de devis ne peut plus être chiffrée ni déclinée quand une réservation active en découle. */
export function inquiryLockedByBooking(bookingStatus: BookingStatus | null | undefined): boolean {
  return Boolean(bookingStatus && bookingStatus !== 'CANCELLED');
}

/** Fenêtre pendant laquelle une seconde demande identique et encore ouverte est refusée. */
export const DUPLICATE_INQUIRY_WINDOW_MS = 24 * 60 * 60 * 1000;
