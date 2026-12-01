import { prisma } from '../db';
import { verifyCommercialFlexPayPayout } from './commercialFlexPayPayoutService';
import { findEventPayoutTransfer, verifyEventFlexPayPayout } from './eventFlexPayPayoutService';
import { findDepositPayoutForFlexPay, verifyDepositPayout } from './marketplaceDepositService';
import { findTicketRefundForFlexPay, verifyTicketRefund } from './ticketRefundService';

/**
 * Notification Payout FlexPay (callback). Son contenu sert uniquement à retrouver notre
 * versement : le statut retenu vient toujours de l'API « Check transaction », interrogée
 * avec le numéro FlexPay que nous avons enregistré à l'envoi.
 *
 * Renvoie null si aucun versement ne correspond.
 */
export async function processFlexPayPayoutNotification(opts: {
  reference?: string | null;
  orderNumber?: string | null;
}) {
  const eventTransfer = await findEventPayoutTransfer(opts);
  if (eventTransfer) {
    const result = await verifyEventFlexPayPayout(eventTransfer.id);
    return { kind: 'event_payout' as const, transferId: eventTransfer.id, status: result.status ?? 'PENDING' };
  }

  const or = [
    opts.orderNumber ? { flexPayOrderNumber: opts.orderNumber } : null,
    opts.reference ? { flexPayReference: opts.reference } : null,
  ].filter((c): c is NonNullable<typeof c> => c !== null);
  const commercialTransfer = or.length
    ? await prisma.commercialPayoutTransfer.findFirst({ where: { OR: or } })
    : null;
  if (commercialTransfer) {
    const result = await verifyCommercialFlexPayPayout(commercialTransfer.id);
    const status = 'status' in result ? result.status : 'PENDING';
    return { kind: 'payout' as const, transferId: commercialTransfer.id, status };
  }

  const depositPayout = await findDepositPayoutForFlexPay(opts);
  if (depositPayout) {
    const result = await verifyDepositPayout(depositPayout.id);
    return { kind: 'marketplace_deposit_payout' as const, transferId: depositPayout.id, status: result.status };
  }

  const ticketRefund = await findTicketRefundForFlexPay(opts);
  if (ticketRefund) {
    const result = await verifyTicketRefund(ticketRefund.id);
    return { kind: 'ticket_refund' as const, transferId: ticketRefund.id, status: result.status };
  }

  return null;
}
