import { prisma } from '../db';
import {
  buildFlexPayMetadataUpdate,
  checkFlexPayCardOrder,
  isFlexPayCardConfigured,
  type FlexPayCheckResult,
  type FlexPayMetadataUpdate,
} from './flexPayCardService';
import {
  PAY_IN_RECONCILE_MAX_AGE_MS,
  PAY_IN_RECONCILE_MIN_AGE_MS,
  decidePayIn,
  isFlexPayAmountShort,
  knownFlexPayOrderNumbers,
  pickFlexPayOrderNumberToVerify,
  withPreviousFlexPayOrderNumber,
} from './flexPayPayInPolicy';
import { reportFlexPayPaymentAnomaly } from './flexPayPaymentAnomalyService';
import { fulfillTicketOrder, TicketSoldOutAfterPaymentError } from './ticketOrderService';
import { notifyTicketPaymentFailed } from './paymentTraceService';
import { activateSubscriptionRequest } from './subscriptionActivationService';
import { statusAfterFailedQuotedPayment } from './subscriptionDiscountQuoteService';
import { verifyAndFinalizeAiTokenOrder } from './aiTokenFlexPayService';

/**
 * Règlement des paiements FlexPay (pay-in) des billets, dons et forfaits.
 *
 * Un même point d'entrée pour le callback FlexPay, le retour navigateur, la vérification lancée
 * par l'app et le rattrapage périodique : le statut annoncé par un callback n'est jamais cru,
 * seule compte la vérification serveur auprès de FlexPay.
 */

export type PayInSettlementStatus = 'PAID' | 'FAILED' | 'PENDING' | 'REFUNDED' | 'NOT_FOUND';

function metadataFromCheck(checked: FlexPayCheckResult): FlexPayMetadataUpdate {
  return buildFlexPayMetadataUpdate({
    channel: checked.channel,
    amountCustomer: checked.amountCustomer,
    providerReference: checked.providerReference,
  });
}

async function safeCheck(orderNumber: string): Promise<FlexPayCheckResult | null> {
  try {
    return await checkFlexPayCardOrder(orderNumber);
  } catch (err) {
    console.warn('[FlexPay] vérification impossible:', err);
    return null;
  }
}

// ── Billets et dons ─────────────────────────────────────────────────────────

/** Retrouve une commande de billet par numéro FlexPay (courant ou ancien) ou par référence. */
export async function findTicketOrderIdForFlexPay(opts: { reference?: string | null; orderNumber?: string | null }): Promise<string | null> {
  const orderNumber = String(opts.orderNumber || '').trim();
  const reference = String(opts.reference || '').trim();
  if (orderNumber) {
    const byNumber = await prisma.ticketOrder.findFirst({
      where: { OR: [{ flexPayOrderNumber: orderNumber }, { flexPayPreviousOrderNumbers: { has: orderNumber } }] },
      select: { id: true },
    });
    if (byNumber) return byNumber.id;
  }
  if (reference) {
    const byRef = await prisma.ticketOrder.findFirst({
      where: { OR: [{ id: reference }, { flexPayReference: reference }] },
      select: { id: true },
    });
    if (byRef) return byRef.id;
  }
  return null;
}

export type TicketSettlement = {
  status: PayInSettlementStatus;
  orderId: string;
  channel: string | null;
  /** Statut FlexPay brut quand il n'est pas définitif (pending / unknown). */
  flexPayStatus?: string;
};

/**
 * Vérifie auprès de FlexPay et règle une commande de billet ou de don.
 * `hintOrderNumber` : numéro annoncé par un callback (retenu seulement s'il appartient à la commande).
 */
export async function settleTicketOrderPayment(orderId: string, opts: { hintOrderNumber?: string | null } = {}): Promise<TicketSettlement> {
  const order = await prisma.ticketOrder.findUnique({
    where: { id: orderId },
    include: { event: { select: { id: true, title: true, tenantId: true } } },
  });
  if (!order) return { status: 'NOT_FOUND', orderId, channel: null };
  const base = { orderId: order.id, channel: order.flexPayChannel };
  if (order.status === 'REFUNDED') return { status: 'REFUNDED', ...base };

  const orderNumber = pickFlexPayOrderNumberToVerify(opts.hintOrderNumber, order.flexPayOrderNumber, order.flexPayPreviousOrderNumbers);
  const isPaid = order.status === 'PAID';
  const paidWith = order.stripePaymentIntentId;
  if (!orderNumber || (isPaid && (!paidWith || paidWith === orderNumber))) {
    return { status: isPaid ? 'PAID' : order.status === 'CANCELLED' ? 'FAILED' : 'PENDING', ...base };
  }

  const checked = await safeCheck(orderNumber);
  if (!checked || !checked.found) {
    return { status: isPaid ? 'PAID' : order.status === 'CANCELLED' ? 'FAILED' : 'PENDING', ...base, flexPayStatus: 'unknown' };
  }
  const meta = metadataFromCheck(checked);
  const channel = checked.channel || order.flexPayChannel;
  const decision = decidePayIn({
    orderPaid: isPaid,
    paidOrderNumber: paidWith,
    verifiedOrderNumber: orderNumber,
    currentOrderNumber: order.flexPayOrderNumber,
    status: checked.status,
  });
  const isDonation = order.pricingZoneId === 'donation';
  const label = `${isDonation ? 'don' : `${order.quantity} billet${order.quantity > 1 ? 's' : ''}`} « ${order.event.title} » — ${order.buyerName}`;

  if (decision === 'already_paid') return { status: 'PAID', ...base, channel };

  if (decision === 'duplicate') {
    await reportFlexPayPaymentAnomaly({
      reason: 'duplicate',
      target: 'ticket',
      targetId: order.id,
      orderNumber,
      expectedFc: order.amountFc,
      checkedAmount: checked.amount,
      checkedCurrency: checked.currency,
      payerEmail: order.buyerEmail,
      payerPhone: order.buyerPhone,
      label,
      tenantId: order.event.tenantId,
    });
    return { status: 'PAID', ...base, channel };
  }

  if (decision === 'pay') {
    if (isFlexPayAmountShort({ expectedFc: order.amountFc, checkedAmount: checked.amount, checkedCurrency: checked.currency })) {
      await reportFlexPayPaymentAnomaly({
        reason: 'amount_short',
        target: 'ticket',
        targetId: order.id,
        orderNumber,
        expectedFc: order.amountFc,
        checkedAmount: checked.amount,
        checkedCurrency: checked.currency,
        payerEmail: order.buyerEmail,
        payerPhone: order.buyerPhone,
        label,
        tenantId: order.event.tenantId,
      });
      await prisma.ticketOrder.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'CANCELLED', ...meta } });
      return { status: 'FAILED', ...base, channel };
    }
    if (Object.keys(meta).length) {
      await prisma.ticketOrder.update({ where: { id: order.id }, data: meta });
    }
    try {
      await fulfillTicketOrder(order.id, { id: orderNumber, payment_intent: orderNumber });
    } catch (err) {
      if (err instanceof TicketSoldOutAfterPaymentError) return { status: 'REFUNDED', ...base, channel };
      throw err;
    }
    return { status: 'PAID', ...base, channel };
  }

  if (decision === 'fail') {
    const cancelled = await prisma.ticketOrder.updateMany({
      where: { id: order.id, status: 'PENDING', flexPayOrderNumber: orderNumber },
      data: { status: 'CANCELLED', ...meta },
    });
    if (cancelled.count === 1) {
      void notifyTicketPaymentFailed({
        id: order.id,
        tenantId: order.event.tenantId,
        eventId: order.event.id,
        eventTitle: order.event.title,
        buyerName: order.buyerName,
        buyerEmail: order.buyerEmail,
        amountFc: order.amountFc,
        quantity: order.quantity,
        isDonation,
      });
    }
    return { status: 'FAILED', ...base, channel };
  }

  // 'ignore' (ancienne tentative refusée) ou 'pending'
  if (decision === 'pending' && orderNumber === order.flexPayOrderNumber && Object.keys(meta).length) {
    await prisma.ticketOrder.update({ where: { id: order.id }, data: meta });
  }
  return {
    status: order.status === 'CANCELLED' ? 'FAILED' : 'PENDING',
    ...base,
    channel,
    flexPayStatus: decision === 'pending' ? checked.status : undefined,
  };
}

// ── Forfaits ────────────────────────────────────────────────────────────────

export async function findSubscriptionRequestIdForFlexPay(opts: { reference?: string | null; orderNumber?: string | null }): Promise<string | null> {
  const orderNumber = String(opts.orderNumber || '').trim();
  const reference = String(opts.reference || '').trim();
  if (orderNumber) {
    const byNumber = await prisma.subscriptionRequest.findFirst({
      where: { OR: [{ flexPayOrderNumber: orderNumber }, { flexPayPreviousOrderNumbers: { has: orderNumber } }] },
      select: { id: true },
    });
    if (byNumber) return byNumber.id;
  }
  if (reference) {
    const byRef = await prisma.subscriptionRequest.findFirst({
      where: { OR: [{ id: reference }, { flexPayReference: reference }] },
      select: { id: true },
    });
    if (byRef) return byRef.id;
  }
  return null;
}

export type SubscriptionSettlement = {
  status: PayInSettlementStatus;
  requestId: string;
  channel: string | null;
  flexPayStatus?: string;
};

/**
 * Vérifie auprès de FlexPay et règle une demande de forfait.
 * Une demande approuvée garde dans `flexPayOrderNumber` le numéro qui l'a payée.
 */
export async function settleSubscriptionPayment(requestId: string, opts: { hintOrderNumber?: string | null } = {}): Promise<SubscriptionSettlement> {
  const request = await prisma.subscriptionRequest.findUnique({
    where: { id: requestId },
    include: { tenant: { select: { name: true } } },
  });
  if (!request) return { status: 'NOT_FOUND', requestId, channel: null };
  const base = { requestId: request.id, channel: request.flexPayChannel };
  const isPaid = request.status === 'APPROVED';
  const settledStatus = (): PayInSettlementStatus => (isPaid ? 'PAID' : request.status === 'REJECTED' ? 'FAILED' : 'PENDING');

  const orderNumber = pickFlexPayOrderNumberToVerify(opts.hintOrderNumber, request.flexPayOrderNumber, request.flexPayPreviousOrderNumbers);
  if (!orderNumber || (isPaid && orderNumber === request.flexPayOrderNumber)) {
    return { status: settledStatus(), ...base };
  }

  const checked = await safeCheck(orderNumber);
  if (!checked || !checked.found) return { status: settledStatus(), ...base, flexPayStatus: 'unknown' };

  const meta = metadataFromCheck(checked);
  const channel = checked.channel || request.flexPayChannel;
  const decision = decidePayIn({
    orderPaid: isPaid,
    paidOrderNumber: request.flexPayOrderNumber,
    verifiedOrderNumber: orderNumber,
    currentOrderNumber: request.flexPayOrderNumber,
    status: checked.status,
  });
  const expectedFc = Math.round(Number(request.approvedAmount) || 0);
  const label = `forfait ${request.requestedPlan} (${request.durationDays} jours) — ${request.tenant?.name || 'organisation'}`;

  if (decision === 'already_paid') return { status: 'PAID', ...base, channel };

  if (decision === 'duplicate') {
    await reportFlexPayPaymentAnomaly({
      reason: 'duplicate',
      target: 'subscription',
      targetId: request.id,
      orderNumber,
      expectedFc,
      checkedAmount: checked.amount,
      checkedCurrency: checked.currency,
      label,
      tenantId: request.tenantId,
    });
    return { status: 'PAID', ...base, channel };
  }

  if (decision === 'pay') {
    if (expectedFc > 0 && isFlexPayAmountShort({ expectedFc, checkedAmount: checked.amount, checkedCurrency: checked.currency })) {
      await reportFlexPayPaymentAnomaly({
        reason: 'amount_short',
        target: 'subscription',
        targetId: request.id,
        orderNumber,
        expectedFc,
        checkedAmount: checked.amount,
        checkedCurrency: checked.currency,
        label,
        tenantId: request.tenantId,
      });
      return { status: settledStatus(), ...base, channel };
    }
    // Payée par une ancienne tentative : ce numéro devient le numéro de la demande.
    const swap =
      orderNumber !== request.flexPayOrderNumber
        ? {
            flexPayOrderNumber: orderNumber,
            flexPayPreviousOrderNumbers: withPreviousFlexPayOrderNumber(
              request.flexPayPreviousOrderNumbers.filter((n) => n !== orderNumber),
              request.flexPayOrderNumber,
            ),
          }
        : {};
    // Refusée après l'échec d'une autre tentative, mais celle-ci est payée : le forfait est dû.
    const reopen = request.status === 'REJECTED' ? { status: 'PENDING' as const } : {};
    if (Object.keys(meta).length || Object.keys(swap).length || Object.keys(reopen).length) {
      await prisma.subscriptionRequest.update({ where: { id: request.id }, data: { ...meta, ...swap, ...reopen } });
    }
    await activateSubscriptionRequest(request.id, {
      approvedAmount: request.approvedAmount ?? undefined,
      markPaid: true,
    });
    return { status: 'PAID', ...base, channel };
  }

  if (decision === 'fail') {
    if (request.status === 'PENDING' || request.status === 'QUOTED') {
      await prisma.subscriptionRequest.updateMany({
        where: { id: request.id, status: request.status, flexPayOrderNumber: orderNumber },
        data: { status: statusAfterFailedQuotedPayment(request.status), ...meta },
      });
    }
    return { status: 'FAILED', ...base, channel };
  }

  if (decision === 'pending' && orderNumber === request.flexPayOrderNumber && Object.keys(meta).length) {
    await prisma.subscriptionRequest.update({ where: { id: request.id }, data: meta });
  }
  return { status: settledStatus(), ...base, channel, flexPayStatus: decision === 'pending' ? checked.status : undefined };
}

// ── Rattrapage périodique (callback perdu, page fermée) ─────────────────────

/** Nombre de tentatives vérifiées par commande lors du rattrapage. */
const RECONCILE_ATTEMPTS_PER_ORDER = 3;

export async function reconcilePendingPayIns(now = Date.now()) {
  if (!isFlexPayCardConfigured()) return;
  const window = { lt: new Date(now - PAY_IN_RECONCILE_MIN_AGE_MS), gte: new Date(now - PAY_IN_RECONCILE_MAX_AGE_MS) };

  const tickets = await prisma.ticketOrder.findMany({
    where: { status: 'PENDING', flexPayOrderNumber: { not: null }, amountFc: { gt: 0 }, createdAt: window },
    select: { id: true, flexPayOrderNumber: true, flexPayPreviousOrderNumbers: true },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const row of tickets) {
    for (const n of knownFlexPayOrderNumbers(row.flexPayOrderNumber, row.flexPayPreviousOrderNumbers).slice(0, RECONCILE_ATTEMPTS_PER_ORDER)) {
      const settled = await settleTicketOrderPayment(row.id, { hintOrderNumber: n }).catch((err) => {
        console.error('[FlexPay] rattrapage billet:', err);
        return null;
      });
      if (!settled || settled.status !== 'PENDING') break;
    }
  }

  const subscriptions = await prisma.subscriptionRequest.findMany({
    where: {
      status: { in: ['PENDING', 'QUOTED'] },
      flexPayOrderNumber: { not: null },
      paymentProvider: { startsWith: 'flexpay' },
      createdAt: { gte: window.gte },
      updatedAt: { lt: window.lt },
    },
    select: { id: true, flexPayOrderNumber: true, flexPayPreviousOrderNumbers: true },
    orderBy: { updatedAt: 'asc' },
    take: 50,
  });
  for (const row of subscriptions) {
    for (const n of knownFlexPayOrderNumbers(row.flexPayOrderNumber, row.flexPayPreviousOrderNumbers).slice(0, RECONCILE_ATTEMPTS_PER_ORDER)) {
      const settled = await settleSubscriptionPayment(row.id, { hintOrderNumber: n }).catch((err) => {
        console.error('[FlexPay] rattrapage forfait:', err);
        return null;
      });
      if (!settled || settled.status !== 'PENDING') break;
    }
  }

  const aiOrders = await prisma.aiTokenOrder.findMany({
    where: { status: 'PENDING', flexPayOrderNumber: { not: null }, createdAt: window },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const row of aiOrders) {
    await verifyAndFinalizeAiTokenOrder(row.id).catch((err) => console.error('[FlexPay] rattrapage jetons IA:', err));
  }
}

export function startFlexPayPayInReconcileWorker() {
  const run = () => {
    reconcilePendingPayIns().catch((error) => console.error('[FlexPay] Rattrapage des paiements en attente :', error));
  };
  setTimeout(run, 90_000);
  setInterval(run, 15 * 60 * 1000);
}
