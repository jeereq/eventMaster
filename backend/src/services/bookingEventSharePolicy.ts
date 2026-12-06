/**
 * Partage d'un événement avec le prestataire d'une réservation du catalogue (salle, traiteur…).
 * L'organisateur l'active ; le prestataire voit alors les effectifs, les repas et les allergies
 * (regroupés), jamais les noms, téléphones ni e-mails des invités.
 */

const SHAREABLE_STATUSES = new Set(['CONFIRMED', 'COMPLETED']);

export type ShareableBooking = { status: string; eventId: string | null };

/** Raison de refuser le partage, sinon null. */
export function eventShareError(booking: ShareableBooking): string | null {
  if (!booking.eventId) return 'Liez d’abord un événement à cette réservation.';
  if (!SHAREABLE_STATUSES.has(booking.status)) {
    return 'Le partage n’est possible qu’une fois la réservation confirmée.';
  }
  return null;
}

export type SharedGuest = {
  rsvp: string;
  checkedInAt: Date | null;
  preferences: unknown;
};

export type SharedEventSummary = {
  guests: { total: number; accepted: number; declined: number; pending: number; checkedIn: number };
  /** Repas particuliers demandés par les invités qui viennent, regroupés et comptés. */
  meals: { label: string; count: number }[];
  /** Allergies signalées par les invités qui viennent, regroupées et comptées (sans nom). */
  allergies: { label: string; count: number }[];
};

function prefString(preferences: unknown, key: string): string | null {
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) return null;
  const value = (preferences as Record<string, unknown>)[key];
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text && text.toLowerCase() !== 'aucune' && text.toLowerCase() !== 'standard' ? text : null;
}

export function summarizeGuestsForVendor(guests: SharedGuest[]): SharedEventSummary {
  const counts = { total: guests.length, accepted: 0, declined: 0, pending: 0, checkedIn: 0 };
  const meals = new Map<string, { label: string; count: number }>();
  const allergies = new Map<string, { label: string; count: number }>();
  const add = (map: Map<string, { label: string; count: number }>, label: string) => {
    const key = label.toLowerCase();
    const current = map.get(key) || { label, count: 0 };
    current.count += 1;
    map.set(key, current);
  };
  const sorted = (map: Map<string, { label: string; count: number }>) =>
    [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  for (const g of guests) {
    if (g.rsvp === 'ACCEPTED') counts.accepted += 1;
    else if (g.rsvp === 'DECLINED') counts.declined += 1;
    else counts.pending += 1;
    if (g.checkedInAt) counts.checkedIn += 1;
    if (g.rsvp !== 'ACCEPTED') continue;
    const meal = prefString(g.preferences, 'specialMeal');
    if (meal) add(meals, meal);
    const allergy = prefString(g.preferences, 'allergies');
    if (allergy) add(allergies, allergy);
  }
  return {
    guests: counts,
    meals: sorted(meals),
    allergies: sorted(allergies),
  };
}
