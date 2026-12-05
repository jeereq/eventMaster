import { Request, Response } from 'express';
import { prisma } from '../db';
import { fulfillTicketOrder } from '../services/ticketOrderService';
import { activateSubscriptionRequest } from '../services/subscriptionActivationService';
import { statusAfterFailedQuotedPayment } from '../services/subscriptionDiscountQuoteService';
import {
  buildFlexPayMetadataUpdate,
  buildFlexPayReference,
  checkFlexPayCardOrder,
  createFlexPayCardCheckout,
  createFlexPayMobileCheckout,
  getPublicApiBaseUrl,
  isFlexPayCardConfigured,
  parseFlexPayCallbackPayload,
  type FlexPayCheckResult,
  type FlexPayMetadataUpdate,
} from '../services/flexPayCardService';
import { resolveFlexPayCharge } from '../services/flexPayChargeCurrency';
import { eventUsdRate, resolveEventChargeCurrency } from '../services/eventCurrency';
import { readDonationCurrency } from '../services/donationCurrency';
import { processFlexPayPayoutNotification } from '../services/flexPayPayoutCallbackService';
import {
  decideFlexPayCallbackOutcome,
  type FlexPayCallbackOutcome,
} from '../services/flexPayCallbackVerification';
import { isOnlinePaymentsEnabled, loadPlatformSettings } from '../services/platformSettingsService';
import { buildGuestRsvpUrl } from '../services/guestAccessService';
import {
  findAiTokenOrderForFlexPay,
  verifyAndFinalizeAiTokenOrder,
} from '../services/aiTokenFlexPayService';
import { notifyAiTokenPayment, notifyTicketPaymentFailed } from '../services/paymentTraceService';
import { creditPaidAiTokenOrder } from '../services/aiSimulationWalletService';
import type { AuthenticatedRequest } from '../middleware/auth';
import { findDepositPaymentForFlexPay, verifyDepositPayment } from '../services/marketplaceDepositService';
import { findCommissionPaymentForFlexPay, verifyCommissionPayment } from '../services/marketplaceCommissionPaymentService';
import { findSmsCreditOrderForFlexPay, verifySmsCreditOrder } from '../services/smsCreditService';

function frontendBaseUrl(): string {
  return (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
}

async function findTicketOrderForFlexPay(opts: { reference?: string; orderNumber?: string }) {
  if (opts.orderNumber) {
    const byNumber = await prisma.ticketOrder.findFirst({
      where: { flexPayOrderNumber: opts.orderNumber },
      include: { event: { select: { id: true, slug: true, title: true, tenantId: true } } },
    });
    if (byNumber) return byNumber;
  }
  if (opts.reference) {
    const byRef = await prisma.ticketOrder.findFirst({
      where: {
        OR: [{ id: opts.reference }, { flexPayReference: opts.reference }],
      },
      include: { event: { select: { id: true, slug: true, title: true, tenantId: true } } },
    });
    if (byRef) return byRef;
  }
  return null;
}

async function findSubscriptionRequestForFlexPay(opts: { reference?: string; orderNumber?: string }) {
  if (opts.orderNumber) {
    const byNumber = await prisma.subscriptionRequest.findFirst({
      where: { flexPayOrderNumber: opts.orderNumber },
    });
    if (byNumber) return byNumber;
  }
  if (opts.reference) {
    const byRef = await prisma.subscriptionRequest.findFirst({
      where: {
        OR: [{ id: opts.reference }, { flexPayReference: opts.reference }],
      },
    });
    if (byRef) return byRef;
  }
  return null;
}

function metadataFromCheck(checked: FlexPayCheckResult): FlexPayMetadataUpdate {
  return buildFlexPayMetadataUpdate({
    channel: checked.channel,
    amountCustomer: checked.amountCustomer,
    providerReference: checked.providerReference,
  });
}

/**
 * Vérifie auprès de FlexPay la transaction enregistrée sur notre commande.
 * Le statut transmis dans le callback n'est jamais utilisé (voir flexPayCallbackVerification).
 */
async function verifyRecordedFlexPayOrder(
  orderNumber: string | null | undefined,
): Promise<{ outcome: FlexPayCallbackOutcome; checkMeta: FlexPayMetadataUpdate }> {
  if (!orderNumber) return { outcome: 'unverified', checkMeta: {} };
  try {
    const checked = await checkFlexPayCardOrder(orderNumber);
    return { outcome: decideFlexPayCallbackOutcome(checked), checkMeta: metadataFromCheck(checked) };
  } catch (err) {
    console.warn('[FlexPay] check échoué:', err);
    return { outcome: 'unverified', checkMeta: {} };
  }
}

function withMeta<T extends object>(data: T, meta: FlexPayMetadataUpdate): T & FlexPayMetadataUpdate {
  return { ...data, ...meta };
}

/** Callback serveur FlexPay — POST/GET /api/public/payments/flexpay/callback */
export async function flexPayCardCallback(req: Request, res: Response) {
  try {
    const parsed = parseFlexPayCallbackPayload(
      (req.body || {}) as Record<string, unknown>,
      (req.query || {}) as Record<string, unknown>,
    );

    // 1) Billet événement
    const order = await findTicketOrderForFlexPay({
      reference: parsed.reference || undefined,
      orderNumber: parsed.orderNumber || undefined,
    });

    if (order) {
      if (order.status === 'PAID') {
        return res.json({ ok: true, alreadyPaid: true, kind: 'ticket', orderId: order.id });
      }

      const { outcome, checkMeta } = await verifyRecordedFlexPayOrder(order.flexPayOrderNumber);
      if (outcome === 'unverified') {
        return res.status(202).json({ ok: true, pending: true, kind: 'ticket', orderId: order.id });
      }

      if (outcome === 'failed') {
        const wasPending = order.status === 'PENDING';
        await prisma.ticketOrder.update({
          where: { id: order.id },
          data: withMeta({ status: 'CANCELLED' as const }, checkMeta),
        });
        if (wasPending) {
          void notifyTicketPaymentFailed({
            id: order.id,
            tenantId: order.event.tenantId,
            eventId: order.event.id,
            eventTitle: order.event.title,
            buyerName: order.buyerName,
            buyerEmail: order.buyerEmail,
            amountFc: order.amountFc,
            quantity: order.quantity,
            isDonation: order.pricingZoneId === 'donation',
          });
        }
        return res.json({ ok: true, paid: false, kind: 'ticket', orderId: order.id });
      }

      if (Object.keys(checkMeta).length) {
        await prisma.ticketOrder.update({ where: { id: order.id }, data: checkMeta });
      }
      await fulfillTicketOrder(order.id, {
        id: order.flexPayOrderNumber || order.id,
        payment_intent: order.flexPayOrderNumber || null,
      });
      return res.json({ ok: true, paid: true, kind: 'ticket', orderId: order.id });
    }

    // 2) Forfait SaaS
    const sub = await findSubscriptionRequestForFlexPay({
      reference: parsed.reference || undefined,
      orderNumber: parsed.orderNumber || undefined,
    });

    if (sub) {
      if (sub.status === 'APPROVED') {
        return res.json({ ok: true, alreadyPaid: true, kind: 'subscription', requestId: sub.id });
      }

      const { outcome, checkMeta } = await verifyRecordedFlexPayOrder(sub.flexPayOrderNumber);
      if (outcome === 'unverified') {
        return res.status(202).json({ ok: true, pending: true, kind: 'subscription', requestId: sub.id });
      }

      if (outcome === 'failed') {
        await prisma.subscriptionRequest.update({
          where: { id: sub.id },
          data: withMeta({ status: statusAfterFailedQuotedPayment(sub.status) }, checkMeta),
        });
        return res.json({ ok: true, paid: false, kind: 'subscription', requestId: sub.id });
      }

      if (Object.keys(checkMeta).length) {
        await prisma.subscriptionRequest.update({ where: { id: sub.id }, data: checkMeta });
      }
      await activateSubscriptionRequest(sub.id, {
        approvedAmount: sub.approvedAmount ?? undefined,
        markPaid: true,
      });
      return res.json({ ok: true, paid: true, kind: 'subscription', requestId: sub.id });
    }

    // 3) Recharge Jetons IA
    const aiOrder = await findAiTokenOrderForFlexPay({
      reference: parsed.reference || undefined,
      orderNumber: parsed.orderNumber || undefined,
    });

    if (aiOrder) {
      if (aiOrder.status === 'PAID') {
        return res.json({ ok: true, alreadyPaid: true, kind: 'ai_tokens', orderId: aiOrder.id });
      }

      const { outcome, checkMeta } = await verifyRecordedFlexPayOrder(aiOrder.flexPayOrderNumber);
      if (outcome === 'unverified') {
        return res.status(202).json({ ok: true, pending: true, kind: 'ai_tokens', orderId: aiOrder.id });
      }

      if (outcome === 'failed') {
        try {
          await (prisma as any).aiTokenOrder.update({
            where: { id: aiOrder.id },
            data: { status: 'FAILED', ...checkMeta },
          });
        } catch {
          /* fallback */
        }
        return res.json({ ok: true, paid: false, kind: 'ai_tokens', orderId: aiOrder.id });
      }

      try {
        await (prisma as any).aiTokenOrder.update({
          where: { id: aiOrder.id },
          data: { status: 'PAID', paidAt: new Date(), ...checkMeta },
        });
      } catch {
        /* fallback */
      }
      void notifyAiTokenPayment(aiOrder).catch((err) =>
        console.error('[FlexPay] notify ai_tokens:', err),
      );
      void creditPaidAiTokenOrder(aiOrder).catch((err) =>
        console.error('[FlexPay] wallet credit ai_tokens:', err),
      );
      return res.json({
        ok: true,
        paid: true,
        kind: 'ai_tokens',
        orderId: aiOrder.id,
        tokensCount: aiOrder.tokensCount,
      });
    }

    // 4) Acompte de réservation marketplace (vérifié auprès de FlexPay dans le service)
    const deposit = await findDepositPaymentForFlexPay({
      reference: parsed.reference || null,
      orderNumber: parsed.orderNumber || null,
    });
    if (deposit) {
      const result = await verifyDepositPayment(deposit.id);
      const kind = 'marketplace_deposit';
      if (result.status === 'PENDING') return res.status(202).json({ ok: true, pending: true, kind, paymentId: deposit.id });
      return res.json({ ok: true, paid: result.status === 'PAID', kind, paymentId: deposit.id });
    }

    // 5) Commission marketplace réglée en ligne par le prestataire
    const commission = await findCommissionPaymentForFlexPay({
      reference: parsed.reference || null,
      orderNumber: parsed.orderNumber || null,
    });
    if (commission) {
      const result = await verifyCommissionPayment(commission.id);
      const kind = 'marketplace_commission';
      if (result.status === 'PENDING') return res.status(202).json({ ok: true, pending: true, kind, paymentId: commission.id });
      return res.json({ ok: true, paid: result.status === 'PAID', kind, paymentId: commission.id });
    }

    // 5 bis) Pack de crédits SMS acheté par une organisation
    const smsOrder = await findSmsCreditOrderForFlexPay({
      reference: parsed.reference || null,
      orderNumber: parsed.orderNumber || null,
    });
    if (smsOrder) {
      const result = await verifySmsCreditOrder(smsOrder.id);
      const kind = 'sms_credits';
      if (result.status === 'PENDING') return res.status(202).json({ ok: true, pending: true, kind, orderId: smsOrder.id });
      return res.json({ ok: true, paid: result.status === 'PAID', kind, orderId: smsOrder.id });
    }

    // 6) Pay Out (versements envoyés avant la route de callback dédiée)
    const payout = await processFlexPayPayoutNotification({
      reference: parsed.reference || null,
      orderNumber: parsed.orderNumber || null,
    });
    if (payout) {
      return res.status(payout.status === 'PENDING' ? 202 : 200).json({ ok: true, ...payout });
    }

    console.warn('[FlexPay] callback sans commande / demande', {
      reference: parsed.reference,
      orderNumber: parsed.orderNumber,
    });
    return res.status(404).json({ error: 'Commande, demande ou versement introuvable.' });
  } catch (error: any) {
    console.error('[FlexPay] callback', error);
    return res.status(500).json({ error: 'Callback FlexPay impossible.' });
  }
}

/**
 * Callback FlexPay Payout — POST /api/public/payments/flexpay/payout/callback
 * Le statut transporté n'est jamais cru : on revérifie auprès de FlexPay.
 */
export async function flexPayPayoutCallback(req: Request, res: Response) {
  try {
    const src = { ...(req.query || {}), ...((req.body || {}) as Record<string, unknown>) } as Record<
      string,
      unknown
    >;
    const reference = String(src.reference ?? '').trim().slice(0, 64);
    const orderNumber = String(src.orderNumber ?? src.order_number ?? '').trim().slice(0, 64);
    if (!reference && !orderNumber) {
      return res.status(400).json({ error: 'reference ou orderNumber requis.' });
    }
    const payout = await processFlexPayPayoutNotification({ reference, orderNumber });
    if (!payout) {
      console.warn('[FlexPay Payout] callback sans versement', { reference, orderNumber });
      return res.status(404).json({ error: 'Versement introuvable.' });
    }
    return res.status(payout.status === 'PENDING' ? 202 : 200).json({ ok: true, ...payout });
  } catch (error) {
    console.error('[FlexPay Payout] callback', error);
    return res.status(500).json({ error: 'Callback FlexPay Payout impossible.' });
  }
}

/** Retour navigateur — GET /api/public/payments/flexpay/return */
export async function flexPayCardReturn(req: Request, res: Response) {
  const FRONTEND_URL = frontendBaseUrl();
  try {
    const kind = String(req.query.kind || 'ticket');
    const result = String(req.query.result || 'approve');

    if (kind === 'subscription') {
      const requestId = String(req.query.requestId || '');
      if (result === 'cancel' || result === 'decline') {
        return res.redirect(`${FRONTEND_URL}/dashboard/billing?flexpay=canceled`);
      }

      const sub = await prisma.subscriptionRequest.findUnique({ where: { id: requestId } });
      if (!sub) {
        return res.redirect(`${FRONTEND_URL}/dashboard/billing?flexpay=error`);
      }

      if (sub.status !== 'APPROVED' && sub.flexPayOrderNumber) {
        try {
          const checked = await checkFlexPayCardOrder(sub.flexPayOrderNumber);
          const meta = metadataFromCheck(checked);
          if (Object.keys(meta).length) {
            await prisma.subscriptionRequest.update({ where: { id: sub.id }, data: meta });
          }
          if (checked.status === 'success') {
            await activateSubscriptionRequest(sub.id, {
              approvedAmount: sub.approvedAmount ?? undefined,
              markPaid: true,
            });
          }
        } catch (err) {
          console.warn('[FlexPay] verify subscription on return:', err);
        }
      }

      return res.redirect(
        `${FRONTEND_URL}/dashboard/billing?flexpay=return&requestId=${encodeURIComponent(requestId)}`,
      );
    }

    if (kind === 'sms_credits') {
      const orderId = String(req.query.orderId || '');
      if (result === 'approve' && orderId) {
        await verifySmsCreditOrder(orderId).catch((err) => console.warn('[FlexPay] verify sms credits on return:', err));
      }
      const state = result === 'approve' ? 'return' : 'canceled';
      return res.redirect(
        `${FRONTEND_URL}/dashboard/billing?smsCredits=${state}&orderId=${encodeURIComponent(orderId)}`,
      );
    }

    if (kind === 'marketplace_commission') {
      const paymentId = String(req.query.paymentId || '');
      if (result === 'approve' && paymentId) {
        await verifyCommissionPayment(paymentId).catch((err) => console.warn('[FlexPay] verify commission on return:', err));
      }
      const state = result === 'approve' ? 'return' : 'canceled';
      return res.redirect(
        `${FRONTEND_URL}/dashboard/bookings?tab=bookings&role=vendor&commission=${state}&paymentId=${encodeURIComponent(paymentId)}`,
      );
    }

    if (kind === 'marketplace_deposit') {
      const paymentId = String(req.query.paymentId || '');
      const payment = paymentId
        ? await prisma.marketplaceDepositPayment.findUnique({ where: { id: paymentId }, select: { id: true, bookingId: true } })
        : null;
      if (!payment) return res.redirect(`${FRONTEND_URL}/dashboard/bookings?tab=bookings`);
      if (result === 'approve') {
        await verifyDepositPayment(payment.id).catch((err) => console.warn('[FlexPay] verify deposit on return:', err));
      }
      const state = result === 'approve' ? 'return' : 'canceled';
      return res.redirect(
        `${FRONTEND_URL}/dashboard/bookings?tab=bookings&bookingId=${encodeURIComponent(payment.bookingId)}&deposit=${state}&paymentId=${encodeURIComponent(payment.id)}`,
      );
    }

    if (kind === 'ai_tokens') {
      const orderId = String(req.query.orderId || '');
      if (result === 'cancel' || result === 'decline') {
        return res.redirect(`${FRONTEND_URL}/simulateur?ai_tokens_status=canceled`);
      }

      let tokensCount = 6;
      if (orderId) {
        try {
          const verified = await verifyAndFinalizeAiTokenOrder(orderId);
          if (verified?.tokensCount && verified.tokensCount > 0) {
            tokensCount = verified.tokensCount;
          }
        } catch (err) {
          console.warn('[FlexPay] verify ai_tokens on return:', err);
        }
      }

      return res.redirect(
        `${FRONTEND_URL}/simulateur?ai_tokens_status=success&tokens=${tokensCount}&orderId=${encodeURIComponent(orderId)}`,
      );
    }

    const orderId = String(req.query.orderId || '');
    const order = await prisma.ticketOrder.findUnique({
      where: { id: orderId },
      include: { event: { select: { slug: true } } },
    });

    if (!order?.event?.slug) {
      return res.redirect(`${FRONTEND_URL}/marketplace/evenements`);
    }

    const slug = order.event.slug;

    if (result === 'cancel') {
      return res.redirect(
        `${FRONTEND_URL}/marketplace/evenements/${slug}?payment=paused&order=${encodeURIComponent(order.id)}`,
      );
    }
    if (result === 'decline') {
      return res.redirect(
        `${FRONTEND_URL}/marketplace/evenements/${slug}?payment=paused&order=${encodeURIComponent(order.id)}&declined=1`,
      );
    }

    if (order.status !== 'PAID' && order.flexPayOrderNumber) {
      try {
        const checked = await checkFlexPayCardOrder(order.flexPayOrderNumber);
        const meta = metadataFromCheck(checked);
        if (Object.keys(meta).length) {
          await prisma.ticketOrder.update({ where: { id: order.id }, data: meta });
        }
        if (checked.status === 'success') {
          await fulfillTicketOrder(order.id, {
            id: order.flexPayOrderNumber,
            payment_intent: order.flexPayOrderNumber,
          });
        }
      } catch (err) {
        console.warn('[FlexPay] verify on return:', err);
      }
    }

    return res.redirect(
      `${FRONTEND_URL}/marketplace/evenements/${slug}/succes?order=${order.id}&provider=flexpay&method=card&pending=1`,
    );
  } catch (error) {
    console.error('[FlexPay] return', error);
    return res.redirect(`${FRONTEND_URL}/marketplace/evenements`);
  }
}

/** Vérifie une commande billet — GET /api/public/payments/flexpay/orders/:orderId/verify */
export async function verifyFlexPayCardOrder(req: Request, res: Response) {
  try {
    const orderId = String(req.params.orderId || '');
    const FRONTEND_URL = frontendBaseUrl();
    const order = await prisma.ticketOrder.findUnique({
      where: { id: orderId },
      include: {
        event: { select: { id: true, title: true, slug: true, date: true, location: true, tenantId: true } },
        guests: { select: { id: true, email: true, firstName: true } },
      },
    });
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });

    if (order.status === 'PAID' && order.guests.length > 0) {
      const primary = order.guests[0];
      return res.json({
        paid: true,
        orderId: order.id,
        quantity: order.quantity,
        guestId: primary?.id,
        rsvpUrl: primary ? buildGuestRsvpUrl(FRONTEND_URL, primary.id) : null,
        guests: order.guests.map((g) => ({
          id: g.id,
          firstName: g.firstName,
          email: g.email,
          rsvpUrl: buildGuestRsvpUrl(FRONTEND_URL, g.id),
        })),
        event: order.event,
        channel: order.flexPayChannel,
      });
    }

    if (!order.flexPayOrderNumber) {
      return res.json({
        paid: false,
        status: order.status === 'CANCELLED' ? 'failed' : 'pending',
        orderId: order.id,
        event: order.event,
        canRetry: true,
        message: 'Aucun paiement FlexPay associé. Relancez une tentative.',
      });
    }

    const checked = await checkFlexPayCardOrder(order.flexPayOrderNumber);
    const meta = metadataFromCheck(checked);
    if (Object.keys(meta).length) {
      await prisma.ticketOrder.update({ where: { id: order.id }, data: meta });
    }

    if (checked.status === 'failed') {
      const wasPending = order.status === 'PENDING';
      await prisma.ticketOrder.update({
        where: { id: order.id },
        data: { status: 'CANCELLED', ...meta },
      });
      if (wasPending) {
        void notifyTicketPaymentFailed({
          id: order.id,
          tenantId: order.event.tenantId,
          eventId: order.event.id,
          eventTitle: order.event.title,
          buyerName: order.buyerName,
          buyerEmail: order.buyerEmail,
          amountFc: order.amountFc,
          quantity: order.quantity,
          isDonation: order.pricingZoneId === 'donation',
        });
      }
      return res.json({
        paid: false,
        status: 'failed',
        orderId: order.id,
        event: order.event,
        channel: checked.channel || order.flexPayChannel,
        canRetry: true,
      });
    }

    if (checked.status !== 'success') {
      return res.json({
        paid: false,
        status: checked.status === 'pending' ? 'pending' : checked.status,
        orderId: order.id,
        event: order.event,
        channel: checked.channel || order.flexPayChannel,
      });
    }

    const fulfilled = await fulfillTicketOrder(order.id, {
      id: order.flexPayOrderNumber,
      payment_intent: order.flexPayOrderNumber,
    });
    const primary =
      fulfilled?.guests?.find((g) => g.email.toLowerCase() === order.buyerEmail.toLowerCase()) ||
      fulfilled?.guests?.[0];

    return res.json({
      paid: true,
      orderId: order.id,
      quantity: order.quantity,
      guestId: primary?.id,
      rsvpUrl: primary ? buildGuestRsvpUrl(FRONTEND_URL, primary.id) : null,
      guests: (fulfilled?.guests || []).map((g) => ({
        id: g.id,
        firstName: g.firstName,
        email: g.email,
        rsvpUrl: buildGuestRsvpUrl(FRONTEND_URL, g.id),
      })),
      event: order.event,
      channel: checked.channel || order.flexPayChannel,
    });
  } catch (error: any) {
    console.error('[FlexPay] verify', error);
    return res.status(500).json({ error: error?.message || 'Vérification impossible.' });
  }
}

/**
 * Relance un paiement FlexPay pour une commande billet PENDING/CANCELLED.
 * POST /api/public/payments/flexpay/orders/:orderId/retry
 * body: { paymentMethod?: 'card'|'mobile', phone? }
 */
export async function retryFlexPayTicketOrder(req: Request, res: Response) {
  try {
    if (!isOnlinePaymentsEnabled()) {
      return res.status(503).json({ error: 'Les paiements en ligne sont temporairement désactivés.' });
    }
    if (!isFlexPayCardConfigured()) {
      return res.status(503).json({ error: 'Paiements FlexPay non configurés.' });
    }

    const orderId = String(req.params.orderId || '');
    const order = await prisma.ticketOrder.findUnique({
      where: { id: orderId },
      include: { event: { select: { id: true, slug: true, title: true, currency: true, currencyRateCdf: true } } },
    });
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });
    if (order.status === 'PAID') {
      return res.status(400).json({ error: 'Cette commande est déjà payée.', paid: true });
    }
    if (order.amountFc <= 0) {
      return res.status(400).json({ error: 'Commande gratuite — pas de paiement à relancer.' });
    }

    const rawMethod = String(req.body?.paymentMethod || '').toLowerCase();
    const fallback = order.paymentProvider === 'flexpay_mobile' ? 'mobile' : 'card';
    const method = rawMethod === 'mobile' || rawMethod === 'card' ? rawMethod : fallback;
    const phone =
      (typeof req.body?.phone === 'string' && req.body.phone.trim()) || order.buyerPhone || '';

    if (method === 'mobile' && !phone) {
      return res.status(400).json({ error: 'Numéro Mobile Money requis (243…).' });
    }

    const reference = buildFlexPayReference('tk', order.id);
    // Un don garde la devise et le montant choisis par le donateur (FC ou $).
    const donationCharge =
      order.pricingZoneId === 'donation' ? readDonationCurrency(order.selectedSeats, order.amountFc) : null;

    // Libère l’ancien orderNumber unique avant une nouvelle session
    await prisma.ticketOrder.update({
      where: { id: order.id },
      data: {
        status: 'PENDING',
        flexPayOrderNumber: null,
        flexPayChannel: null,
        flexPayAmountCustomer: null,
        flexPayProviderReference: null,
        paymentProvider: method === 'mobile' ? 'flexpay_mobile' : 'flexpay_card',
        flexPayReference: reference,
      },
    });

    const apiBase = getPublicApiBaseUrl();
    const callbackUrl = `${apiBase}/api/public/payments/flexpay/callback`;

    try {
      if (method === 'mobile') {
        const charge =
          donationCharge ??
          resolveFlexPayCharge(
            order.amountFc,
            resolveEventChargeCurrency(order.event, req.body?.currency, 'mobile'),
            eventUsdRate(order.event, loadPlatformSettings().usdExchangeRateCdf),
          );
        const flex = await createFlexPayMobileCheckout({
          reference,
          amount: charge.amount,
          currency: charge.currency,
          phone,
          callbackUrl,
        });
        await prisma.ticketOrder.update({
          where: { id: order.id },
          data: { flexPayOrderNumber: flex.orderNumber, flexPayReference: reference },
        });
        return res.json({
          paid: false,
          retried: true,
          provider: 'flexpay_mobile',
          orderId: order.id,
          orderNumber: flex.orderNumber,
          message:
            'Nouvelle demande envoyée sur votre téléphone. Confirmez le paiement Mobile Money.',
        });
      }

      // Carte : FC, sauf si l'événement impose le dollar.
      const cardCharge =
        donationCharge ??
        resolveFlexPayCharge(
          order.amountFc,
          resolveEventChargeCurrency(order.event, null, 'card'),
          eventUsdRate(order.event, loadPlatformSettings().usdExchangeRateCdf),
        );
      const flex = await createFlexPayCardCheckout({
        reference,
        amount: cardCharge.amount,
        currency: cardCharge.currency,
        description: `${donationCharge ? 'Don' : 'Billet'} — ${order.event.title}`.slice(0, 200),
        callbackUrl,
        approveUrl: `${apiBase}/api/public/payments/flexpay/return?kind=ticket&orderId=${order.id}&result=approve`,
        cancelUrl: `${apiBase}/api/public/payments/flexpay/return?kind=ticket&orderId=${order.id}&result=cancel`,
        declineUrl: `${apiBase}/api/public/payments/flexpay/return?kind=ticket&orderId=${order.id}&result=decline`,
        language: 'fr',
      });
      await prisma.ticketOrder.update({
        where: { id: order.id },
        data: { flexPayOrderNumber: flex.orderNumber, flexPayReference: reference },
      });
      return res.json({
        paid: false,
        retried: true,
        provider: 'flexpay_card',
        orderId: order.id,
        orderNumber: flex.orderNumber,
        checkoutUrl: flex.redirectUrl,
        message: 'Nouvelle session carte FlexPay ouverte.',
      });
    } catch (err: any) {
      await prisma.ticketOrder.update({
        where: { id: order.id },
        data: { status: 'CANCELLED' },
      });
      return res.status(502).json({
        error: err?.message || 'Impossible de relancer le paiement FlexPay.',
      });
    }
  } catch (error: any) {
    console.error('[FlexPay] retry ticket', error);
    return res.status(500).json({ error: error?.message || 'Relance impossible.' });
  }
}

/**
 * Annule une commande billet encore PENDING (fermeture volontaire).
 * POST /api/public/payments/flexpay/orders/:orderId/cancel
 */
export async function cancelFlexPayTicketOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Non authentifié.' });

    const orderId = String(req.params.orderId || '');
    const order = await prisma.ticketOrder.findUnique({
      where: { id: orderId },
      include: { event: { select: { slug: true } } },
    });
    if (!order) return res.status(404).json({ error: 'Commande introuvable.' });
    if (order.status === 'PAID') {
      return res.status(400).json({ error: 'Cette commande est déjà payée.', paid: true });
    }
    if (order.status === 'CANCELLED') {
      return res.json({ cancelled: true, orderId: order.id, already: true });
    }
    if (order.status !== 'PENDING') {
      return res.status(400).json({ error: 'Cette commande ne peut plus être annulée.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    const email = user?.email?.toLowerCase() || '';
    const owns =
      order.userId === userId ||
      (email && order.buyerEmail.toLowerCase() === email);
    if (!owns) return res.status(403).json({ error: 'Cette commande ne vous appartient pas.' });

    await prisma.ticketOrder.update({
      where: { id: order.id },
      data: { status: 'CANCELLED' },
    });
    await prisma.seatHold.deleteMany({ where: { orderId: order.id } }).catch(() => undefined);

    return res.json({
      cancelled: true,
      orderId: order.id,
      eventSlug: order.event.slug,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Annulation impossible.';
    console.error('[FlexPay] cancel ticket', error);
    return res.status(500).json({ error: message });
  }
}
