import { prisma } from '../db';
import { resolveOrgAccess } from './permissionsService';
import { canScanSharedEvent } from './sharedEventProtocolPolicy';

/**
 * Si l'utilisateur appartient à la salle réservée pour un événement d'une autre organisation,
 * et que l'organisateur a ouvert l'accès protocole, renvoie l'organisation de l'événement.
 * Sinon null : les routes protocole restent limitées à l'organisation de l'utilisateur.
 */
export async function resolveSharedProtocolTenant(
  userId: string,
  ownTenantId: string,
  eventId: string,
): Promise<string | null> {
  if (!userId || !ownTenantId || !eventId) return null;
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { tenantId: true } });
  if (!event || event.tenantId === ownTenantId) return null;

  const bookings = await prisma.marketplaceBooking.findMany({
    where: { eventId, vendorTenantId: ownTenantId, eventProtocolShareEnabled: true },
    select: {
      status: true,
      eventId: true,
      listingId: true,
      eventProtocolShareEnabled: true,
      listing: { select: { roomId: true } },
    },
  });
  if (bookings.length === 0) return null;

  const access = await resolveOrgAccess(userId, ownTenantId);
  for (const booking of bookings) {
    const roomId = booking.listing?.roomId;
    const isRoomStaff = roomId
      ? Boolean(await prisma.roomStaff.findFirst({ where: { roomId, userId }, select: { id: true } }))
      : false;
    if (canScanSharedEvent({ booking, vendorRights: access, isRoomStaff })) return event.tenantId;
  }
  return null;
}
