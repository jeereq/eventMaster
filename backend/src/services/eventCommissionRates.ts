import { prisma } from '../db';
import { eventPayoutRates } from './eventPayoutService';
import { resolveEventCommissionRates, type CommissionKind } from './commissionRates';

/** Champs à sélectionner sur un événement pour résoudre ses commissions. */
export const EVENT_COMMISSION_SELECT = {
  ticketCommissionRate: true,
  donationCommissionRate: true,
  tenant: { select: { ticketCommissionRate: true, donationCommissionRate: true } },
} as const;

type EventCommissionRow = {
  ticketCommissionRate?: number | null;
  donationCommissionRate?: number | null;
  tenant?: { ticketCommissionRate?: number | null; donationCommissionRate?: number | null } | null;
};

/** Taux effectifs (billets, dons) d'un événement déjà chargé avec EVENT_COMMISSION_SELECT. */
export function eventCommissionRatesFor(row: EventCommissionRow) {
  return resolveEventCommissionRates({
    event: row,
    tenant: row.tenant ?? null,
    platform: eventPayoutRates(),
  });
}

/** Taux effectifs d'un événement, lus en base. */
export async function loadEventCommissionRates(eventId: string) {
  const row = await prisma.event.findUnique({ where: { id: eventId }, select: EVENT_COMMISSION_SELECT });
  return eventCommissionRatesFor(row ?? {});
}

/** Taux à figer sur une commande (don ou billet). */
export async function commissionRateForNewOrder(eventId: string, kind: CommissionKind): Promise<number> {
  const rates = await loadEventCommissionRates(eventId);
  return kind === 'donation' ? rates.donation.rate : rates.ticket.rate;
}
