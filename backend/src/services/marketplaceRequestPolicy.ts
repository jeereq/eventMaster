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
 * Base facturée avant commission : par jour × jours, par personne × invités,
 * à l’heure ou à la minute × durée totale, sinon forfait.
 * Renvoie une erreur lisible quand le nombre d’invités ou la durée manque.
 */
export function bookingBaseAmount(input: {
  priceFc: number;
  priceUnit: string | null | undefined;
  dayCount: number;
  guestCount: number | null;
  /** Durée totale demandée (heures ou minutes selon le tarif). */
  durationCount?: number | null;
}): { amountFc: number } | { error: string } {
  const days = Math.max(1, input.dayCount);
  if (input.priceUnit === 'HOUR' || input.priceUnit === 'MINUTE') {
    const max = input.priceUnit === 'HOUR' ? MAX_BOOKING_HOURS : MAX_BOOKING_MINUTES;
    const count = input.durationCount ?? 0;
    if (!Number.isInteger(count) || count < 1 || count > max) {
      return {
        error: input.priceUnit === 'HOUR'
          ? `Ce tarif est à l’heure : indiquez la durée totale (1 à ${max} heures).`
          : `Ce tarif est à la minute : indiquez la durée totale (1 à ${max} minutes).`,
      };
    }
    return { amountFc: Math.round(input.priceFc * count) };
  }
  if (input.priceUnit === 'PERSON') {
    if (!input.guestCount || input.guestCount < 1) {
      return { error: 'Ce tarif est par personne : indiquez le nombre d’invités.' };
    }
    return { amountFc: Math.round(input.priceFc * input.guestCount) };
  }
  if (input.priceUnit === 'DAY') return { amountFc: Math.round(input.priceFc * days) };
  return { amountFc: Math.round(input.priceFc) };
}

/** Plafonds de durée pour un tarif horaire (31 jours) ou à la minute (une semaine). */
export const MAX_BOOKING_HOURS = 744;
export const MAX_BOOKING_MINUTES = 10080;

/** Libellé lisible d’une durée, repris dans la note de la réservation. */
export function durationLabel(priceUnit: string | null | undefined, count: number): string | null {
  if (priceUnit === 'HOUR') return `${count} heure${count > 1 ? 's' : ''}`;
  if (priceUnit === 'MINUTE') return `${count} minute${count > 1 ? 's' : ''}`;
  return null;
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
