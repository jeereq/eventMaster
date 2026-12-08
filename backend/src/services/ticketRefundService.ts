import { randomUUID } from 'crypto';
import { prisma } from '../db';
import { normalizeFlexPayPhone } from './flexPayCardService';
import { FlexPayPayoutError, getFlexPayPayoutClient, isFlexPayPayoutConfigured } from './flexPayPayoutClient';
import { flexPayPayoutCallbackUrl } from './eventFlexPayPayoutService';
import { computeEventPayoutAmounts } from './eventPayoutAmounts';
import { eventPayoutRates } from './eventPayoutService';
import { sendRealEmail } from './notificationService';
import { chooseRefundMethod, freeSeatsInPlan } from './ticketRefundPolicy';
import { toPrismaJson } from '../utils/prismaJson';
import { orgBrandFromTenant, wrapBrandedEmail } from '../utils/brandedMessaging';
import { escapeHtml } from '../utils/brandingUtils';

/**
 * Remboursement d'un billet : la commande passe à REFUNDED, ses billets sont désactivés
 * (invités DECLINED, refusés au contrôle d'entrée) et ses sièges libérés, puis l'argent est
 * renvoyé au spectateur par FlexPay Pay Out (Mobile Money) ou laissé à l'équipe (MANUAL).
 * La commande n'étant plus PAID, la recette à reverser à l'organisateur baisse d'autant.
 */

type TicketRefundRow = NonNullable<Awaited<ReturnType<typeof prisma.ticketRefund.findUnique>>>;

function buildRefundReference(): string {
  return `rfd${randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

function formatFc(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n)).replace(/ | /g, ' ')} FC`;
}

export type RefundOutcome =
  | { ok: true; refund: TicketRefundRow; why: string | null }
  | { ok: false; error: string; status: number };

/** Envoie (ou renvoie) un remboursement Mobile Money en attente. Ne lève jamais. */
async function sendRefund(refund: TicketRefundRow, description: string): Promise<TicketRefundRow> {
  if (refund.method !== 'MOBILE_MONEY' || !refund.phone) return refund;
  try {
    const sent = await getFlexPayPayoutClient().sendMobileMoney({
      reference: refund.flexPayReference,
      amount: refund.amountFc,
      currency: 'CDF',
      customer: refund.phone,
      description: description.slice(0, 120),
      callbackUrl: flexPayPayoutCallbackUrl(),
    });
    return prisma.ticketRefund.update({
      where: { id: refund.id },
      data: { flexPayOrderNumber: sent.orderNumber, lastMessage: sent.message || null },
    });
  } catch (err) {
    const message = (err instanceof Error ? err.message : 'Erreur FlexPay.').slice(0, 500);
    // Refus certain : en échec, l'organisateur peut relancer. Issue inconnue : on reste en attente
    // pour ne jamais envoyer deux fois le même argent.
    const definitive = err instanceof FlexPayPayoutError && err.definitive;
    return prisma.ticketRefund.update({
      where: { id: refund.id },
      data: definitive ? { status: 'FAILED', lastMessage: message } : { lastMessage: message },
    });
  }
}

async function notifyBuyer(params: {
  order: { buyerName: string; buyerEmail: string };
  event: { title: string; tenant: { name: string; branding: unknown } };
  amountFc: number;
  method: string;
  reason: string | null;
  cancelled: boolean;
  /** Paiement reçu sans billet émis (événement complet). */
  unfulfilled?: boolean;
}) {
  const brand = orgBrandFromTenant(params.event.tenant);
  const how =
    params.method === 'MOBILE_MONEY'
      ? `Le montant de ${formatFc(params.amountFc)} est renvoyé sur votre numéro Mobile Money.`
      : `Le montant de ${formatFc(params.amountFc)} vous sera remboursé par l’équipe EventMaster, qui vous contactera.`;
  const head = params.unfulfilled
    ? `Votre paiement pour « ${params.event.title} » vous est remboursé : aucun billet n’a pu être émis.`
    : params.cancelled
      ? `La séance « ${params.event.title} » est annulée.`
      : `Votre billet pour « ${params.event.title} » est remboursé.`;
  const subject = params.cancelled ? `Séance annulée — ${params.event.title}` : `Remboursement — ${params.event.title}`;
  const validity = params.unfulfilled ? '' : 'Votre billet n’est plus valable.';
  const text = `Bonjour ${params.order.buyerName},\n\n${head}${params.reason ? `\nRaison : ${params.reason}` : ''}\n\n${how}${validity ? `\n${validity}` : ''}\n\n${brand.orgName}`;
  const html = wrapBrandedEmail({
    branding: brand.branding,
    orgName: brand.orgName,
    title: params.unfulfilled ? 'Paiement remboursé' : params.cancelled ? 'Séance annulée' : 'Billet remboursé',
    eyebrow: params.event.title,
    innerHtml: `
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Bonjour <strong>${escapeHtml(params.order.buyerName)}</strong>,</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(head)}</p>
      ${params.reason ? `<p style="margin:0 0 16px;font-size:14px;color:#475569;">Raison : ${escapeHtml(params.reason)}</p>` : ''}
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(how)}</p>
      ${params.unfulfilled ? '' : '<p style="margin:0;font-size:14px;color:#475569;">Votre billet n’est plus valable à l’entrée.</p>'}
    `,
    footerNote: 'Message envoyé par EventMaster pour le compte de l’organisateur.',
  });
  await sendRealEmail(params.order.buyerEmail, subject, text, html).catch(() => undefined);
}

/**
 * Rembourse une commande payée d'un événement de l'organisation.
 * `phone` remplace le numéro de l'acheteur (ex. numéro de paiement différent).
 */
export async function refundTicketOrder(params: {
  orderId: string;
  eventId: string;
  tenantId: string;
  actorId: string;
  reason: string | null;
  phone?: string | null;
  /** Séance annulée : le message au spectateur le dit. */
  cancelled?: boolean;
}): Promise<RefundOutcome> {
  const order = await prisma.ticketOrder.findFirst({
    where: { id: params.orderId, eventId: params.eventId },
    select: {
      id: true,
      status: true,
      amountFc: true,
      buyerName: true,
      buyerEmail: true,
      buyerPhone: true,
      paymentProvider: true,
      pricingZoneId: true,
      quantity: true,
      guests: { select: { id: true } },
      event: {
        select: {
          id: true,
          title: true,
          tenantId: true,
          eventPrep: true,
          tenant: { select: { name: true, branding: true } },
          ticketOrders: { where: { status: 'PAID' }, select: { amountFc: true, pricingZoneId: true, commissionRate: true } },
        },
      },
    },
  });
  if (!order || order.event.tenantId !== params.tenantId) return { ok: false, error: 'Billet introuvable.', status: 404 };
  if (order.status !== 'PAID') return { ok: false, error: 'Ce billet n’est pas payé ou est déjà remboursé.', status: 409 };
  if (order.pricingZoneId === 'donation') return { ok: false, error: 'Les dons ne se remboursent pas ici.', status: 400 };

  const { ticketRate, donationRate } = eventPayoutRates();
  const amounts = computeEventPayoutAmounts({
    orders: order.event.ticketOrders,
    eventPrep: order.event.eventPrep,
    ticketRate,
    donationRate,
  });
  const phone = normalizeFlexPayPhone(params.phone?.trim() || order.buyerPhone || '');
  const { method, why } = chooseRefundMethod({
    paymentProvider: order.paymentProvider,
    phone,
    payoutConfigured: isFlexPayPayoutConfigured(),
    alreadyPaidOutFc: amounts.alreadySettledFc,
  });

  const guestIds = order.guests.map((g) => g.id);
  const refund = await prisma.$transaction(async (tx) => {
    // Une seule demande par commande, même si deux clics arrivent en même temps.
    const claimed = await tx.ticketOrder.updateMany({ where: { id: order.id, status: 'PAID' }, data: { status: 'REFUNDED' } });
    if (claimed.count !== 1) return null;
    await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${order.event.id} FOR UPDATE`;
    const ev = await tx.event.findUnique({ where: { id: order.event.id }, select: { tablePlan: true, ticketsSold: true } });
    const plan = ev?.tablePlan && typeof ev.tablePlan === 'object' ? (ev.tablePlan as { tables?: Array<{ id: string; seats?: Record<string, string | null> }> }) : null;
    const freed = plan ? freeSeatsInPlan(plan, guestIds) : null;
    await tx.event.update({
      where: { id: order.event.id },
      data: {
        ticketsSold: Math.max(0, (ev?.ticketsSold ?? 0) - order.quantity),
        ...(freed && freed.freed > 0 ? { tablePlan: toPrismaJson(freed.plan) } : {}),
      },
    });
    if (guestIds.length) await tx.guest.updateMany({ where: { id: { in: guestIds } }, data: { rsvp: 'DECLINED' } });
    return tx.ticketRefund.create({
      data: {
        orderId: order.id,
        eventId: order.event.id,
        tenantId: params.tenantId,
        amountFc: order.amountFc,
        method,
        phone,
        status: method === 'MANUAL' ? 'MANUAL' : 'PENDING',
        reason: params.reason?.slice(0, 300) || null,
        lastMessage: why,
        flexPayReference: buildRefundReference(),
        initiatedByUserId: params.actorId,
      },
    });
  });
  if (!refund) return { ok: false, error: 'Ce billet est déjà remboursé.', status: 409 };

  const sent = await sendRefund(refund, `Remboursement EventMaster - ${order.event.title}`);
  void notifyBuyer({
    order,
    event: order.event,
    amountFc: order.amountFc,
    method,
    reason: params.reason,
    cancelled: Boolean(params.cancelled),
  });
  return { ok: true, refund: sent, why };
}

/**
 * Rembourse une commande payée qui n'a pas pu être honorée (événement complet au moment de la
 * confirmation du paiement). Aucun billet n'a été émis : rien à désactiver ni à décompter.
 * Une seule fois par commande, même si plusieurs confirmations arrivent en même temps.
 */
export async function refundUnfulfilledTicketOrder(params: { orderId: string; reason: string }): Promise<TicketRefundRow | null> {
  const order = await prisma.ticketOrder.findUnique({
    where: { id: params.orderId },
    select: {
      id: true,
      amountFc: true,
      buyerName: true,
      buyerEmail: true,
      buyerPhone: true,
      paymentProvider: true,
      event: { select: { id: true, title: true, tenantId: true, tenant: { select: { name: true, branding: true } } } },
    },
  });
  if (!order || order.amountFc <= 0) return null;

  const phone = normalizeFlexPayPhone(order.buyerPhone || '');
  // Commande jamais comptée comme payée : sa recette n'a pas pu être reversée à l'organisateur.
  const { method, why } = chooseRefundMethod({
    paymentProvider: order.paymentProvider,
    phone,
    payoutConfigured: isFlexPayPayoutConfigured(),
    alreadyPaidOutFc: 0,
  });

  const refund = await prisma.$transaction(async (tx) => {
    const claimed = await tx.ticketOrder.updateMany({
      where: { id: order.id, status: { in: ['PENDING', 'CANCELLED'] } },
      data: { status: 'REFUNDED' },
    });
    if (claimed.count !== 1) return null;
    return tx.ticketRefund.create({
      data: {
        orderId: order.id,
        eventId: order.event.id,
        tenantId: order.event.tenantId,
        amountFc: order.amountFc,
        method,
        phone,
        status: method === 'MANUAL' ? 'MANUAL' : 'PENDING',
        reason: params.reason.slice(0, 300),
        lastMessage: why,
        flexPayReference: buildRefundReference(),
        initiatedByUserId: 'system',
      },
    });
  });
  if (!refund) return null;

  await prisma.seatHold.deleteMany({ where: { orderId: order.id } }).catch(() => undefined);
  const sent = await sendRefund(refund, `Remboursement EventMaster - ${order.event.title}`);
  void notifyBuyer({
    order,
    event: order.event,
    amountFc: order.amountFc,
    method,
    reason: params.reason,
    cancelled: false,
    unfulfilled: true,
  });
  return sent;
}

/** Relance un remboursement Mobile Money refusé (nouvelle référence FlexPay). */
export async function retryTicketRefund(params: { refundId: string; tenantId: string; phone?: string | null }): Promise<RefundOutcome> {
  const refund = await prisma.ticketRefund.findFirst({ where: { id: params.refundId, tenantId: params.tenantId } });
  if (!refund) return { ok: false, error: 'Remboursement introuvable.', status: 404 };
  if (refund.status !== 'FAILED') return { ok: false, error: 'Seul un remboursement refusé peut être relancé.', status: 409 };
  const phone = normalizeFlexPayPhone(params.phone?.trim() || refund.phone || '');
  if (!phone) return { ok: false, error: 'Indiquez un numéro Mobile Money valide.', status: 400 };
  const claimed = await prisma.ticketRefund.updateMany({
    where: { id: refund.id, status: 'FAILED' },
    data: { status: 'PENDING', phone, method: 'MOBILE_MONEY', flexPayReference: buildRefundReference(), flexPayOrderNumber: null, lastMessage: null },
  });
  if (claimed.count !== 1) return { ok: false, error: 'Remboursement déjà relancé.', status: 409 };
  const fresh = await prisma.ticketRefund.findUniqueOrThrow({ where: { id: refund.id } });
  const event = await prisma.event.findUnique({ where: { id: refund.eventId }, select: { title: true } });
  return { ok: true, refund: await sendRefund(fresh, `Remboursement EventMaster - ${event?.title || 'billet'}`), why: null };
}

/** Vérifie un remboursement auprès de FlexPay (jamais d'après le contenu d'un callback). */
export async function verifyTicketRefund(refundId: string) {
  const refund = await prisma.ticketRefund.findUnique({ where: { id: refundId } });
  if (!refund) return { status: 'NOT_FOUND' as const };
  if (refund.status !== 'PENDING' || !refund.flexPayOrderNumber) return { status: refund.status };
  const checked = await getFlexPayPayoutClient().checkTransaction(refund.flexPayOrderNumber, refund.flexPayReference);
  if (!checked.found || checked.status === 'pending') return { status: 'PENDING' as const };
  const success = checked.status === 'success';
  await prisma.ticketRefund.updateMany({
    where: { id: refund.id, status: 'PENDING' },
    data: {
      status: success ? 'SUCCESS' : 'FAILED',
      settledAt: success ? new Date() : null,
      flexPayProviderReference: checked.providerReference,
      lastMessage: (checked.message || (success ? null : 'Remboursement refusé par FlexPay.'))?.slice(0, 500) ?? null,
    },
  });
  return { status: success ? ('SUCCESS' as const) : ('FAILED' as const) };
}

/** Vérifie les remboursements en attente d'un événement (au chargement de la liste des billets). */
export async function refreshPendingRefunds(eventId: string) {
  const pending = await prisma.ticketRefund.findMany({
    where: { eventId, status: 'PENDING', flexPayOrderNumber: { not: null }, updatedAt: { lt: new Date(Date.now() - 60_000) } },
    select: { id: true },
    take: 20,
  });
  for (const p of pending) await verifyTicketRefund(p.id).catch(() => undefined);
}

export async function findTicketRefundForFlexPay(opts: { reference?: string | null; orderNumber?: string | null }) {
  const or = [
    opts.orderNumber ? { flexPayOrderNumber: opts.orderNumber } : null,
    opts.reference ? { flexPayReference: opts.reference } : null,
  ].filter((c): c is NonNullable<typeof c> => c !== null);
  if (!or.length) return null;
  return prisma.ticketRefund.findFirst({ where: { OR: or } });
}
