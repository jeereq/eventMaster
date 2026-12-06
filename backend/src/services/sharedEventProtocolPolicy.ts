/**
 * Protocole de la salle sur un événement partagé : l'organisateur autorise l'équipe
 * de la salle réservée à scanner ses invités le jour J. Seuls les réservations de salle
 * confirmées ou terminées s'y prêtent, et seuls le propriétaire, les managers, les agents
 * protocole de la salle (ou de l'organisation de la salle) y ont accès.
 */

const SCANNABLE_STATUSES = new Set(['CONFIRMED', 'COMPLETED']);

export type ProtocolShareBooking = {
  status: string;
  eventId: string | null;
  listingId: string | null;
  eventProtocolShareEnabled?: boolean;
};

/** Raison de refuser l'activation du partage protocole, sinon null. */
export function protocolShareError(booking: ProtocolShareBooking): string | null {
  if (!booking.listingId) return 'Seule la salle réservée peut recevoir l’accès protocole.';
  if (!booking.eventId) return 'Liez d’abord un événement à cette réservation.';
  if (!SCANNABLE_STATUSES.has(booking.status)) return 'L’accès protocole n’est possible qu’une fois la réservation confirmée.';
  return null;
}

/** Le membre de l'organisation de la salle peut-il scanner les invités de cet événement ? */
export function canScanSharedEvent(params: {
  booking: ProtocolShareBooking | null;
  vendorRights: { canManageRooms: boolean; canProtocolAllEvents: boolean };
  isRoomStaff: boolean;
}): boolean {
  const { booking, vendorRights, isRoomStaff } = params;
  if (!booking || !booking.eventProtocolShareEnabled) return false;
  if (protocolShareError(booking)) return false;
  return vendorRights.canManageRooms || vendorRights.canProtocolAllEvents || isRoomStaff;
}
