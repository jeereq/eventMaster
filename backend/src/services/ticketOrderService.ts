import { prisma } from '../db';
import { publishRealtime } from './realtime/realtimeBus';
import { eventTopic } from './realtime/realtimePolicy';
import { isUnlimitedQuota } from '../config/quotaLimits';
import { TICKET_TX_OPTIONS } from '../config/database';
import { getPlanLimitsForTenant } from '../config/plansConfig';
import { countTenantGuestsForQuota } from './tenantPeriodService';
import { sendRealEmail } from './notificationService';
import { notifyTicketPayment } from './paymentTraceService';
import { assignSeatInTablePlan, assignMultipleSeatsInTablePlan } from './seatSelectionService';
import { brandedEventDetailsHtml, orgBrandFromTenant, wrapBrandedEmail } from '../utils/brandedMessaging';
import { escapeHtml } from '../utils/brandingUtils';
import { GUEST_COPY } from '../utils/guestMessageCopy';
import { buildGuestRsvpUrl } from './guestAccessService';
import { extractEventDonationsConfig } from './donationsAccess';
import { refundUnfulfilledTicketOrder } from './ticketRefundService';

/** Paiement confirmé alors que l'événement est complet : la commande est remboursée. */
export class TicketSoldOutAfterPaymentError extends Error {
  constructor() {
    super('Plus assez de places disponibles : votre paiement vous est remboursé.');
    this.name = 'TicketSoldOutAfterPaymentError';
  }
}

import {
  splitBuyerName,
  companionTicketEmail,
  ticketsRemaining,
  checkoutQuantityCap,
  buyerTicketsLimitMessage,
} from '../utils/ticketOrderUtils';
export {
  splitBuyerName,
  companionTicketEmail,
  ticketsRemaining,
  checkoutQuantityCap,
  buyerTicketsLimitMessage,
};

export async function countPaidTicketsForBuyer(eventId: string, buyerEmail: string): Promise<number> {
  const email = buyerEmail.trim().toLowerCase();
  const agg = await prisma.ticketOrder.aggregate({
    where: {
      eventId,
      buyerEmail: email,
      status: 'PAID',
      NOT: { pricingZoneId: 'donation' },
    },
    _sum: { quantity: true },
  });
  return agg._sum.quantity || 0;
}

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

export async function fulfillTicketOrder(orderId: string, stripeSession?: {
  id?: string;
  payment_intent?: string | null;
}) {
  const result = await fulfillTicketOrderOnce(orderId, stripeSession);
  // Temps réel : billetterie, liste d'invités et accueil de l'événement se mettent à jour.
  if (result?.eventId) {
    publishRealtime([eventTopic(result.eventId)], {
      type: 'event.changed',
      data: { eventId: result.eventId, kind: 'tickets', orderId: result.id },
    });
  }
  return result;
}

async function fulfillTicketOrderOnce(orderId: string, stripeSession?: {
  id?: string;
  payment_intent?: string | null;
}) {
  const order = await prisma.ticketOrder.findUnique({
    where: { id: orderId },
    include: {
      event: { include: { tenant: { select: { id: true, plan: true, accountKind: true, name: true, branding: true } } } },
      guests: { select: { id: true, email: true, firstName: true, lastName: true } },
    },
  });
  if (!order) throw new Error('Commande introuvable.');
  // Déjà payée (ou remboursée) : un callback, un retour navigateur et une vérification de l'app
  // peuvent arriver en même temps ; seul le premier valide la commande.
  if (order.status === 'PAID' || order.status === 'REFUNDED') {
    return order;
  }

  const event = order.event;
  const isDonation = order.pricingZoneId === 'donation';
  const donationMeta =
    order.selectedSeats && typeof order.selectedSeats === 'object' && !Array.isArray(order.selectedSeats)
      ? (order.selectedSeats as Record<string, unknown>)
      : null;
  const wantDonorPass = isDonation ? donationMeta?.donorAttendancePass !== false : true;

  if (!isDonation) {
    const remaining = ticketsRemaining(event);
    if (remaining != null && remaining < order.quantity) {
      if (order.amountFc > 0 && stripeSession?.payment_intent) {
        // Payée mais plus de place (blocage expiré pendant le paiement) : on rembourse le client.
        await refundUnfulfilledTicketOrder({
          orderId,
          reason: 'Plus assez de places disponibles au moment de la confirmation de votre paiement.',
        });
        throw new TicketSoldOutAfterPaymentError();
      }
      await prisma.ticketOrder.update({
        where: { id: orderId },
        data: { status: 'CANCELLED' },
      });
      throw new Error('Plus assez de billets disponibles.');
    }

    const { periodGuests } = await countTenantGuestsForQuota(event.tenantId);
    const limits = getPlanLimitsForTenant(event.tenant.plan, event.tenant.accountKind);
    if (!isUnlimitedQuota(limits.maxGuests) && periodGuests + order.quantity > limits.maxGuests) {
      // La place a été bloquée à la création de la commande : un billet payé est toujours honoré,
      // même si le quota est dépassé de justesse (ex. paiement arrivé après expiration du blocage).
      console.warn(
        `[ticketOrder] commande ${order.id} honorée au-delà du quota (${periodGuests + order.quantity}/${limits.maxGuests}).`,
      );
    }
  }

  const { firstName, lastName } = splitBuyerName(order.buyerName);
  const guestPayloads: Array<{
    eventId: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    category: string;
    rsvp: string;
    ticketOrderId: string;
    preferences?: { phone: string };
  }> = [];

  if (!isDonation || wantDonorPass) {
    const buyerEmail = order.buyerEmail.trim().toLowerCase();
    const existingBuyer = await prisma.guest.findUnique({
      where: { eventId_email: { eventId: event.id, email: buyerEmail } },
    });

    if (isDonation && existingBuyer) {
      await prisma.guest.update({
        where: { id: existingBuyer.id },
        data: { category: 'Donateur', rsvp: 'ACCEPTED', ticketOrderId: order.id },
      });
    } else {
      const rawPayloads = Array.from({ length: order.quantity }, (_, i) => {
        const reuseBuyerEmail = i === 0 && !existingBuyer;
        const email = reuseBuyerEmail
          ? buyerEmail
          : companionTicketEmail(buyerEmail, i + 1, order.id);
        return {
          eventId: event.id,
          firstName: reuseBuyerEmail ? firstName : `Invité ${i + 1}`,
          lastName,
          email,
          phone: reuseBuyerEmail ? order.buyerPhone : null,
          category: isDonation ? 'Donateur' : (event.ticketingEnabled ? 'Billet' : 'Public'),
          rsvp: 'ACCEPTED',
          ticketOrderId: order.id,
          ...(reuseBuyerEmail && order.buyerPhone ? { preferences: { phone: order.buyerPhone } } : {}),
        };
      });

      for (const row of rawPayloads) {
        const clash = await prisma.guest.findUnique({
          where: { eventId_email: { eventId: event.id, email: row.email } },
        });
        if (!clash) guestPayloads.push(row);
      }
    }
  }

  const claimed = await prisma.$transaction(async (tx) => {
    // Une seule validation par commande, même si deux confirmations arrivent en même temps.
    const claim = await tx.ticketOrder.updateMany({
      where: { id: order.id, status: { in: ['PENDING', 'CANCELLED'] } },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        stripeCheckoutSessionId: stripeSession?.id || order.stripeCheckoutSessionId,
        stripePaymentIntentId: stripeSession?.payment_intent
          ? String(stripeSession.payment_intent)
          : order.stripePaymentIntentId,
      },
    });
    if (claim.count !== 1) return false;
    if (guestPayloads.length > 0) {
      await tx.guest.createMany({ data: guestPayloads, skipDuplicates: true });
    }
    if (!isDonation) {
      await tx.event.update({
        where: { id: event.id },
        data: { ticketsSold: { increment: order.quantity } },
      });
    }
    return true;
  }, TICKET_TX_OPTIONS);

  if (!claimed) {
    // Validée entre-temps par une autre confirmation : rien à refaire (ni billets ni e-mails).
    return prisma.ticketOrder.findUnique({
      where: { id: order.id },
      include: {
        event: { include: { tenant: { select: { id: true, plan: true, accountKind: true, name: true, branding: true } } } },
        guests: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
  }

  const paid = await prisma.ticketOrder.findUnique({
    where: { id: order.id },
    include: {
      guests: {
        select: { id: true, email: true, firstName: true, lastName: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  const rawSeats = order.selectedSeats;
  const parsedSeats: Array<{ tableId: string; seatIndex: number }> =
    Array.isArray(rawSeats) && rawSeats.length > 0
      ? (rawSeats as Array<{ tableId?: unknown; seatIndex?: unknown }>).map((s) => ({
          tableId: String(s.tableId),
          seatIndex: Number(s.seatIndex),
        }))
      : order.tableId != null && order.seatIndex != null
        ? [{ tableId: order.tableId, seatIndex: order.seatIndex }]
        : [];

  if (paid?.guests && parsedSeats.length > 0) {
    const assignments: Array<{ tableId: string; seatIndex: number; guestId: string }> = [];
    for (let i = 0; i < parsedSeats.length; i++) {
      const g = paid.guests[i];
      const s = parsedSeats[i];
      if (g && s) {
        assignments.push({ tableId: s.tableId, seatIndex: s.seatIndex, guestId: g.id });
      }
    }
    if (assignments.length > 0) {
      try {
        await assignMultipleSeatsInTablePlan(event.id, assignments);
      } catch (err) {
        console.error('[Ticket] assignMultipleSeatsInTablePlan', err);
      }
    }
  }

  // Libérer tous les holds de cette commande
  await prisma.seatHold.deleteMany({
    where: { orderId: order.id },
  }).catch(() => undefined);

  void notifyTicketPayment({
    id: order.id,
    userId: order.userId,
    buyerEmail: order.buyerEmail,
    buyerPhone: order.buyerPhone,
    buyerName: order.buyerName,
    amountFc: order.amountFc,
    quantity: order.quantity,
    eventTitle: event.title,
    eventId: event.id,
    tenantId: event.tenantId,
    tenantName: event.tenant.name,
    isDonation,
    donationNote: typeof donationMeta?.donationNote === 'string' ? donationMeta.donationNote : null,
    bigEvent: event.bigEventCapacity != null,
  }).catch((err) => console.error('[Ticket] notify payment:', err));

  const primary = paid?.guests.find((g) => g.email.toLowerCase() === order.buyerEmail.toLowerCase()) || paid?.guests[0];
  const orgBrand = orgBrandFromTenant(event.tenant);
  if (isDonation) {
    // Nom choisi par l'organisateur (ex. « Cadeau des mariés ») à la place de « don ».
    const customLabel = extractEventDonationsConfig(event.eventPrep)?.label ?? null;
    const giftWord = customLabel ? `« ${customLabel} »` : 'don';
    const subject = customLabel
      ? `Merci pour votre contribution « ${customLabel} » — ${event.title}`
      : `Merci pour votre don — ${event.title}`;
    const text = `Bonjour ${order.buyerName},\n\nNous vous remercions très chaleureusement pour votre ${customLabel ? `contribution ${giftWord}` : 'don'} de ${order.amountFc.toLocaleString('fr-FR')} FC en soutien à « ${event.title} ».\n\nOrganisé par ${event.tenant.name}.\n`;
    const rsvpUrl = primary ? buildGuestRsvpUrl(FRONTEND_URL, primary.id) : null;
    const html = wrapBrandedEmail({
      branding: orgBrand.branding,
      orgName: orgBrand.orgName,
      title: customLabel ? `${customLabel} : contribution confirmée` : 'Don confirmé avec succès',
      eyebrow: event.title,
      innerHtml: `
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Bonjour <strong>${escapeHtml(order.buyerName)}</strong>,</p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Nous vous remercions très chaleureusement pour votre ${customLabel ? `contribution ${escapeHtml(giftWord)}` : 'contribution solidaire'} de <strong>${order.amountFc.toLocaleString('fr-FR')} FC</strong> en soutien à <strong>${escapeHtml(event.title)}</strong>.</p>
        ${donationMeta?.donationNote ? `<div style="margin:0 0 16px;padding:12px 14px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;color:#475569;font-style:italic;">« ${escapeHtml(String(donationMeta.donationNote))} »</div>` : ''}
        ${rsvpUrl ? `<p style="margin:0 0 16px;font-size:14px;color:#334155;">Un pass d’accès invité vous a été attribué pour l'événement.</p>` : ''}
      `,
      ...(rsvpUrl ? { cta: { href: rsvpUrl, label: 'Ouvrir mon espace invité' } } : {}),
      footerNote: 'Votre générosité fait la différence. Reçu de paiement généré par EventMaster.',
    });
    void sendRealEmail(order.buyerEmail, subject, text, html).catch(() => undefined);
  } else if (primary) {
    const rsvpUrl = buildGuestRsvpUrl(FRONTEND_URL, primary.id);
    let seatLine = '';
    if (parsedSeats.length === 1) {
      seatLine = `\nPlace réservée : table ${parsedSeats[0].tableId} · siège ${parsedSeats[0].seatIndex + 1}\n`;
    } else if (parsedSeats.length > 1) {
      seatLine =
        `\nPlaces réservées (${parsedSeats.length}) :\n` +
        parsedSeats.map((s, idx) => ` - Place ${idx + 1} : table ${s.tableId} · siège ${s.seatIndex + 1}`).join('\n') +
        '\n';
    }

    let multiPassesText = '';
    let multiPassesHtml = '';
    if (paid?.guests && paid.guests.length > 1) {
      multiPassesText =
        `\nVos pass d’accès individuels avec QR code distinct (${paid.guests.length}) :\n` +
        paid.guests
          .map((g, idx) => {
            const s = parsedSeats[idx];
            const sInfo = s ? ` (Table ${s.tableId}, place n°${s.seatIndex + 1})` : '';
            return ` - Pass ${idx + 1} [${idx === 0 ? order.buyerName : g.firstName}] : ${buildGuestRsvpUrl(FRONTEND_URL, g.id)}${sInfo}`;
          })
          .join('\n') +
        '\nVous pouvez transférer directement ces liens uniques à vos accompagnateurs.\n';

      multiPassesHtml = `
        <div style="margin:18px 0;padding:16px;background-color:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
          <p style="margin:0 0 10px;font-size:14px;font-weight:700;color:#0f172a;">Vos ${paid.guests.length} pass d’accès individuels (QR code distinct par personne) :</p>
          <ul style="margin:0;padding-left:20px;font-size:13px;color:#334155;line-height:1.7;">
            ${paid.guests
              .map((g, idx) => {
                const s = parsedSeats[idx];
                const sInfo = s ? ` &middot; <span style="color:#059669;font-weight:600;">Table ${escapeHtml(String(s.tableId))}, place n°${s.seatIndex + 1}</span>` : '';
                return `<li><strong>Billet ${idx + 1}</strong> (${escapeHtml(idx === 0 ? order.buyerName : g.firstName)}) : <a href="${buildGuestRsvpUrl(FRONTEND_URL, g.id)}" style="color:#059669;text-decoration:underline;font-weight:600;">Ouvrir le pass ${idx + 1}</a>${sInfo}</li>`;
              })
              .join('')}
          </ul>
          <p style="margin:10px 0 0;font-size:12px;color:#64748b;">Astuce : transmettez directement le lien du Billet 2 à votre accompagnateur pour qu'il ait son propre pass QR sur son téléphone.</p>
        </div>
      `;
    }

    const subject = `Vos billets (${order.quantity}) — ${event.title}`;
    const text = `Bonjour ${order.buyerName},\n\nVotre inscription à « ${event.title} » est confirmée (${order.quantity} place${order.quantity > 1 ? 's' : ''}).${seatLine}${multiPassesText}\nAccéder à votre pass d’entrée principal :\n${rsvpUrl}\n\n${GUEST_COPY.ticket}\n\nOrganisé par ${event.tenant.name}.\n`;
    const html = wrapBrandedEmail({
      branding: orgBrand.branding,
      orgName: orgBrand.orgName,
      title: order.quantity > 1 ? `${order.quantity} Billets confirmés` : 'Billet confirmé',
      eyebrow: event.title,
      innerHtml: `
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Bonjour <strong>${escapeHtml(order.buyerName)}</strong>,</p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Votre inscription à <strong>${escapeHtml(event.title)}</strong> est confirmée pour <strong>${order.quantity} place${order.quantity > 1 ? 's' : ''}</strong>.</p>
        ${multiPassesHtml || (seatLine ? `<p style="margin:0 0 16px;font-size:14px;color:#475569;white-space:pre-line;">${escapeHtml(seatLine.trim())}</p>` : '')}
        ${brandedEventDetailsHtml(orgBrand.branding, [{ label: 'Lieu', value: event.location || '' }])}
      `,
      cta: { href: rsvpUrl, label: order.quantity > 1 ? 'Ouvrir mon premier pass invité' : 'Ouvrir mon espace invité' },
      footerNote: GUEST_COPY.ticket,
    });
    void sendRealEmail(order.buyerEmail, subject, text, html).catch(() => undefined);
  }

  return paid;
}
