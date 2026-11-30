import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { TICKET_TX_OPTIONS } from '../config/database';
import { countTenantGuestsForQuota } from './tenantPeriodService';
import { holdKey, isSeatBookable, planTables } from './seatSelectionPlan';
import {
  PENDING_TICKET_HOLD_MS,
  pendingHoldCutoff,
  ticketQuotaAllows,
  ticketsRemainingWithHolds,
  zoneFullMessage,
  zoneRemaining,
} from './ticketQuotaHoldPolicy';

export class TicketHoldError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const NOT_DONATION: Prisma.TicketOrderWhereInput = {
  OR: [{ pricingZoneId: null }, { pricingZoneId: { not: 'donation' } }],
};

/**
 * Crée la commande de billets sous un verrou par organisation : le quota d'invités et le stock
 * de billets sont vérifiés en comptant les commandes encore en attente de paiement, puis la
 * commande est créée dans la même transaction. Deux achats simultanés ne peuvent donc plus
 * dépasser le quota, et une commande payée a toujours sa place.
 */
export async function createTicketOrderWithHold(input: {
  tenantId: string;
  event: { id: string; ticketsTotal: number | null; ticketsSold: number; bigEventCapacity?: number | null; filmId?: string | null };
  quantity: number;
  maxGuests: number;
  /** Zone tarifaire à capacité limitée (achat sans choix de place). */
  zoneCap?: { zoneId: string; zoneName: string; maxSeats: number } | null;
  /** Sièges choisis : réservés sous le même verrou, un siège ne part qu'à un seul acheteur. */
  seats?: Array<{ tableId: string; seatIndex: number }>;
  data: Prisma.TicketOrderUncheckedCreateInput;
}) {
  const cutoff = pendingHoldCutoff();
  // Pass Grand événement et séances de cinéma : hors quota d'invités de l'organisation.
  const outOfGuestQuota = input.event.bigEventCapacity != null || input.event.filmId != null;
  return prisma.$transaction(async (tx) => {
    // Pass Grand événement : hors quota de l'organisation, un verrou par événement suffit
    // (les ventes de deux événements ne s'attendent plus l'une l'autre).
    const lockKey =
      input.event.bigEventCapacity != null ? `ticket-hold:event:${input.event.id}` : `ticket-hold:${input.tenantId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const [held, heldForEvent, freshEvent] = await Promise.all([
      tx.ticketOrder.aggregate({
        _sum: { quantity: true },
        where: {
          status: 'PENDING',
          createdAt: { gte: cutoff },
          event: { tenantId: input.tenantId, bigEventCapacity: null, filmId: null },
          ...NOT_DONATION,
        },
      }),
      tx.ticketOrder.aggregate({
        _sum: { quantity: true },
        where: { status: 'PENDING', createdAt: { gte: cutoff }, eventId: input.event.id, ...NOT_DONATION },
      }),
      tx.event.findUnique({ where: { id: input.event.id }, select: { ticketsTotal: true, ticketsSold: true } }),
    ]);

    const remaining = ticketsRemainingWithHolds(freshEvent ?? input.event, heldForEvent._sum.quantity ?? 0);
    if (remaining != null && remaining < input.quantity) {
      throw new TicketHoldError(
        remaining === 0
          ? 'Complet (des places sont en cours de paiement, réessayez dans quelques minutes).'
          : `Il ne reste que ${remaining} place${remaining > 1 ? 's' : ''}.`,
        400,
      );
    }

    if (input.zoneCap) {
      const zoneTaken = await tx.ticketOrder.aggregate({
        _sum: { quantity: true },
        where: {
          eventId: input.event.id,
          pricingZoneId: input.zoneCap.zoneId,
          OR: [{ status: 'PAID' }, { status: 'PENDING', createdAt: { gte: cutoff } }],
        },
      });
      const left = zoneRemaining(input.zoneCap.maxSeats, zoneTaken._sum.quantity ?? 0);
      if (left != null && left < input.quantity) {
        throw new TicketHoldError(zoneFullMessage(input.zoneCap.zoneName, left), 400);
      }
    }

    // Pass Grand événement : billets hors quota mensuel (le stock de l'événement suffit).
    const { periodGuests } = outOfGuestQuota
      ? { periodGuests: 0 }
      : await countTenantGuestsForQuota(input.tenantId);
    if (
      !outOfGuestQuota &&
      !ticketQuotaAllows({
        periodGuests,
        heldByPendingOrders: held._sum.quantity ?? 0,
        quantity: input.quantity,
        maxGuests: input.maxGuests,
      })
    ) {
      throw new TicketHoldError(
        'Plus de places du côté de l’organisateur (quota d’invités atteint pour la période en cours).',
        403,
      );
    }

    const seats = input.seats ?? [];
    const seatKeys = new Set(seats.map((s) => holdKey(s.tableId, s.seatIndex)));
    if (seatKeys.size !== seats.length) {
      throw new TicketHoldError('Le même siège est demandé deux fois.', 400);
    }
    if (seats.length > 0) {
      const now = new Date();
      await tx.seatHold.deleteMany({ where: { eventId: input.event.id, expiresAt: { lt: now } } });
      const [planRow, holds] = await Promise.all([
        tx.event.findUnique({ where: { id: input.event.id }, select: { tablePlan: true } }),
        tx.seatHold.findMany({
          where: { eventId: input.event.id, OR: seats.map((s) => ({ tableId: s.tableId, seatIndex: s.seatIndex })) },
          select: { tableId: true, seatIndex: true },
        }),
      ]);
      const tables = planTables(planRow?.tablePlan);
      const held = new Set(holds.map((h) => holdKey(h.tableId, h.seatIndex)));
      for (const seat of seats) {
        const table = tables.find((t) => t.id === seat.tableId);
        if (!table || !isSeatBookable(table, seat.seatIndex, held).ok) {
          throw new TicketHoldError('Ce siège vient d’être pris par un autre acheteur : choisissez-en un autre.', 409);
        }
      }
    }

    const order = await tx.ticketOrder.create({ data: input.data });
    if (seats.length > 0) {
      // Réservation du siège pendant le paiement ; l'index unique (événement, rang, siège) empêche tout doublon.
      await tx.seatHold.createMany({
        data: seats.map((s) => ({
          eventId: input.event.id,
          tableId: s.tableId,
          seatIndex: s.seatIndex,
          buyerEmail: String(input.data.buyerEmail || ''),
          orderId: order.id,
          expiresAt: new Date(Date.now() + PENDING_TICKET_HOLD_MS),
        })),
      });
    }
    return order;
  }, TICKET_TX_OPTIONS);
}
