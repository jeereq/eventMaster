import { Response } from 'express';
import { prisma } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { auditReq } from '../services/adminAuditService';
import { maskPayoutPhone } from '../services/eventPayoutAccount';
import { isFlexPayPayoutConfigured } from '../services/flexPayPayoutClient';
import { sendDepositPayout, verifyDepositPayment, verifyDepositPayout } from '../services/marketplaceDepositService';
import { notifyTenantOperators, notifyUsers } from '../services/platformNotificationService';
import { PLATFORM_NOTIFICATION_TYPE } from '../config/platformNotificationTypes';
import { isPlatformStaff } from '../middleware/platformAccess';
import { PLATFORM_STAFF_ONLY_ERROR } from '../services/commercialScopePolicy';

function pager(req: AuthenticatedRequest) {
  const page = Math.max(parseInt(String(req.query.page || '1'), 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(String(req.query.limit || '30'), 10) || 30, 1), 100);
  return { page, pageSize, skip: (page - 1) * pageSize };
}

function searchQ(req: AuthenticatedRequest) {
  return typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : undefined;
}

function subjectTitle(row: {
  offering?: { title: string } | null;
  listing?: { headline: string | null; room: { name: string } } | null;
}) {
  return row.offering?.title || row.listing?.headline || row.listing?.room.name || 'Réservation';
}

/** Avis clients, avec filtre visible / masqué. */
export async function listAdminReviews(req: AuthenticatedRequest, res: Response) {
  try {
    const { page, pageSize, skip } = pager(req);
    const q = searchQ(req);
    const visibility = String(req.query.visibility || 'all');
    const where = {
      ...(visibility === 'hidden' ? { isHidden: true } : visibility === 'visible' ? { isHidden: false } : {}),
      ...(q
        ? {
            OR: [
              { comment: { contains: q, mode: 'insensitive' as const } },
              { authorName: { contains: q, mode: 'insensitive' as const } },
              { vendorTenant: { name: { contains: q, mode: 'insensitive' as const } } },
              { offering: { title: { contains: q, mode: 'insensitive' as const } } },
              { listing: { headline: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
    const [rows, total, hiddenCount] = await Promise.all([
      prisma.marketplaceReview.findMany({
        where,
        include: {
          vendorTenant: { select: { name: true, vendorProfile: { select: { displayName: true } } } },
          offering: { select: { title: true } },
          listing: { select: { headline: true, room: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.marketplaceReview.count({ where }),
      prisma.marketplaceReview.count({ where: { isHidden: true } }),
    ]);
    return res.json({
      items: rows.map((row) => ({
        id: row.id,
        rating: row.rating,
        comment: row.comment,
        authorName: row.authorName,
        vendorReply: row.vendorReply,
        isHidden: row.isHidden,
        createdAt: row.createdAt,
        vendorName: row.vendorTenant.vendorProfile?.displayName || row.vendorTenant.name,
        subject: subjectTitle(row),
      })),
      total,
      hiddenCount,
      page,
      pageSize,
      hasMore: page * pageSize < total,
    });
  } catch (error) {
    console.error('listAdminReviews:', error);
    return res.status(500).json({ error: 'Impossible de charger les avis.' });
  }
}

/** Masque ou réaffiche un avis (il sort alors des fiches et des moyennes). */
export async function setAdminReviewVisibility(req: AuthenticatedRequest, res: Response) {
  try {
    const hidden = req.body?.hidden;
    if (typeof hidden !== 'boolean') return res.status(400).json({ error: 'Le champ hidden est requis (boolean).' });
    const review = await prisma.marketplaceReview.findUnique({
      where: { id: String(req.params.id || '') },
      select: { id: true, vendorTenantId: true, rating: true, authorName: true },
    });
    if (!review) return res.status(404).json({ error: 'Avis introuvable.' });
    await prisma.marketplaceReview.update({ where: { id: review.id }, data: { isHidden: hidden } });
    await auditReq(req, {
      action: hidden ? 'CATALOG_REVIEW_HIDE' : 'CATALOG_REVIEW_SHOW',
      targetType: 'marketplace_review',
      targetId: review.id,
      tenantId: review.vendorTenantId,
      summary: `${hidden ? 'Avis masqué' : 'Avis réaffiché'} — ${review.authorName}, ${review.rating}/5`,
    });
    return res.json({ id: review.id, isHidden: hidden, message: hidden ? 'Avis masqué.' : 'Avis réaffiché.' });
  } catch (error) {
    console.error('setAdminReviewVisibility:', error);
    return res.status(500).json({ error: 'Impossible de modifier l’avis.' });
  }
}

/** Acomptes payés en ligne et état de leur reversement. */
export async function listAdminDeposits(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: PLATFORM_STAFF_ONLY_ERROR });
    }
    const { page, pageSize, skip } = pager(req);
    const q = searchQ(req);
    const filter = String(req.query.filter || 'attention');
    const where = {
      ...(filter === 'attention'
        ? { status: 'PAID', payoutStatus: { in: ['NONE', 'PENDING', 'FAILED'] } }
        : filter === 'paid'
          ? { status: 'PAID' }
          : filter === 'pending'
            ? { status: 'PENDING' }
            : {}),
      ...(q ? { vendorTenant: { name: { contains: q, mode: 'insensitive' as const } } } : {}),
    };
    const [rows, total, attention, totals] = await Promise.all([
      prisma.marketplaceDepositPayment.findMany({
        where,
        include: {
          vendorTenant: { select: { name: true } },
          booking: {
            select: {
              id: true,
              status: true,
              eventDate: true,
              organizerTenant: { select: { name: true } },
              offering: { select: { title: true } },
              listing: { select: { headline: true, room: { select: { name: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.marketplaceDepositPayment.count({ where }),
      prisma.marketplaceDepositPayment.count({ where: { status: 'PAID', payoutStatus: { in: ['NONE', 'FAILED'] } } }),
      prisma.marketplaceDepositPayment.aggregate({
        where: { status: 'PAID' },
        _sum: { amountFc: true, commissionFc: true, payoutAmountFc: true },
        _count: { _all: true },
      }),
    ]);
    return res.json({
      items: rows.map((row) => ({
        id: row.id,
        bookingId: row.bookingId,
        bookingStatus: row.booking.status,
        eventDate: row.booking.eventDate,
        title: subjectTitle(row.booking),
        vendorName: row.vendorTenant.name,
        organizerName: row.booking.organizerTenant?.name || null,
        status: row.status,
        paymentMethod: row.paymentMethod,
        amountFc: row.amountFc,
        commissionFc: row.commissionFc,
        payoutAmountFc: row.payoutAmountFc,
        paidAt: row.paidAt,
        payoutStatus: row.payoutStatus,
        payoutPhoneMasked: row.payoutPhone ? maskPayoutPhone(row.payoutPhone) : null,
        payoutMessage: row.payoutMessage,
        payoutAt: row.payoutAt,
        createdAt: row.createdAt,
      })),
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
      summary: {
        paidCount: totals._count._all,
        collectedFc: totals._sum.amountFc ?? 0,
        commissionFc: totals._sum.commissionFc ?? 0,
        payoutFc: totals._sum.payoutAmountFc ?? 0,
        attentionCount: attention,
        payoutConfigured: isFlexPayPayoutConfigured(),
      },
    });
  } catch (error) {
    console.error('listAdminDeposits:', error);
    return res.status(500).json({ error: 'Impossible de charger les acomptes.' });
  }
}

/**
 * Vérifie un acompte auprès de FlexPay, puis relance son reversement s'il n'est jamais
 * parti ou a échoué. Un reversement en attente est seulement vérifié, jamais renvoyé.
 */
export async function retryAdminDeposit(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const id = String(req.params.id || '');
    const payment = await prisma.marketplaceDepositPayment.findUnique({ where: { id } });
    if (!payment) return res.status(404).json({ error: 'Acompte introuvable.' });

    if (payment.status === 'PENDING') {
      const result = await verifyDepositPayment(id);
      return res.json({ status: result.status, message: result.status === 'PAID' ? 'Paiement confirmé par FlexPay.' : 'Paiement toujours non confirmé.' });
    }
    if (payment.status !== 'PAID') return res.status(400).json({ error: 'Ce paiement n’a pas abouti : rien à reverser.' });

    if (payment.payoutStatus === 'PENDING') {
      const checked = await verifyDepositPayout(id);
      return res.json({ status: checked.status, message: checked.status === 'SUCCESS' ? 'Reversement confirmé.' : 'Reversement toujours en attente chez FlexPay.' });
    }
    if (payment.payoutStatus === 'SUCCESS') return res.json({ status: 'SUCCESS', message: 'Reversement déjà effectué.' });
    if (payment.payoutStatus === 'CANCELLED') return res.json({ status: 'CANCELLED', message: 'Reversement annulé après remboursement de l’organisateur.' });
    if (!isFlexPayPayoutConfigured()) {
      return res.status(400).json({ error: 'FlexPay Pay Out n’est pas configuré sur le serveur.' });
    }

    const sent = await sendDepositPayout(id);
    await auditReq(req, {
      action: 'CATALOG_DEPOSIT_PAYOUT_RETRY',
      targetType: 'marketplace_deposit',
      targetId: id,
      tenantId: payment.vendorTenantId,
      summary: `Relance du reversement d'acompte (${payment.payoutAmountFc} FC) — résultat ${sent.status}`,
    });
    const messages: Record<string, string> = {
      PENDING: 'Reversement envoyé. FlexPay doit encore le confirmer.',
      SUCCESS: 'Rien à reverser.',
      FAILED: 'FlexPay a refusé le reversement.',
      UNCERTAIN: 'Réponse FlexPay incertaine : le reversement reste en attente pour éviter un double envoi.',
      PHONE_REQUIRED: 'Le prestataire n’a pas de numéro de reversement.',
      HELD: 'Reversement suspendu : litige ouvert ou remboursement à faire (onglet Litiges).',
    };
    return res.json({ status: sent.status, message: messages[sent.status] || 'Relance effectuée.' });
  } catch (error) {
    console.error('retryAdminDeposit:', error);
    return res.status(500).json({ error: 'Impossible de relancer le reversement.' });
  }
}

const disputeBookingSelect = {
  id: true,
  status: true,
  eventDate: true,
  eventEndDate: true,
  amountFc: true,
  depositFc: true,
  cancelledBy: true,
  declineReason: true,
  declinedAt: true,
  refundDueFc: true,
  refundedAt: true,
  disputeStatus: true,
  disputeReason: true,
  disputeOpenedAt: true,
  disputeOpenedBy: true,
  disputeResolvedAt: true,
  disputeResolution: true,
  vendorTenantId: true,
  organizerTenantId: true,
  organizerUserId: true,
  vendorTenant: { select: { name: true } },
  organizerTenant: { select: { name: true } },
  offering: { select: { title: true } },
  listing: { select: { headline: true, room: { select: { name: true } } } },
  depositPayments: {
    where: { status: 'PAID' },
    orderBy: { paidAt: 'desc' as const },
    take: 1,
    select: { id: true, amountFc: true, commissionFc: true, payoutAmountFc: true, payoutStatus: true, paymentMethod: true, phone: true },
  },
};

/** Litiges ouverts et remboursements d'acompte à faire (annulations, litiges tranchés). */
export async function listAdminDisputes(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: PLATFORM_STAFF_ONLY_ERROR });
    }
    const { page, pageSize, skip } = pager(req);
    const filter = String(req.query.filter || 'todo');
    const todo = {
      OR: [{ disputeStatus: 'OPEN' }, { refundDueFc: { gt: 0 }, refundedAt: null }],
    };
    const where =
      filter === 'all'
        ? { OR: [{ disputeStatus: { not: null } }, { refundDueFc: { not: null } }] }
        : todo;
    const [rows, total, openCount, refundCount] = await Promise.all([
      prisma.marketplaceBooking.findMany({
        where,
        select: disputeBookingSelect,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.marketplaceBooking.count({ where }),
      prisma.marketplaceBooking.count({ where: { disputeStatus: 'OPEN' } }),
      prisma.marketplaceBooking.count({ where: { refundDueFc: { gt: 0 }, refundedAt: null } }),
    ]);
    return res.json({
      items: rows.map((row) => {
        const paid = row.depositPayments[0];
        return {
          id: row.id,
          title: subjectTitle(row),
          status: row.status,
          eventDate: row.eventDate,
          vendorName: row.vendorTenant.name,
          organizerName: row.organizerTenant?.name || null,
          amountFc: row.amountFc,
          depositFc: row.depositFc,
          cancelledBy: row.cancelledBy,
          cancelReason: row.declineReason,
          cancelledAt: row.cancelledBy ? row.declinedAt : null,
          refundDueFc: row.refundDueFc,
          refundedAt: row.refundedAt,
          dispute: row.disputeStatus
            ? {
                status: row.disputeStatus,
                reason: row.disputeReason,
                openedAt: row.disputeOpenedAt,
                openedBy: row.disputeOpenedBy,
                resolvedAt: row.disputeResolvedAt,
                resolution: row.disputeResolution,
              }
            : null,
          paidDeposit: paid
            ? {
                id: paid.id,
                amountFc: paid.amountFc,
                commissionFc: paid.commissionFc,
                payoutAmountFc: paid.payoutAmountFc,
                payoutStatus: paid.payoutStatus,
                paymentMethod: paid.paymentMethod,
                payerPhoneMasked: paid.phone ? maskPayoutPhone(paid.phone) : null,
              }
            : null,
        };
      }),
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
      summary: { openCount, refundCount },
    });
  } catch (error) {
    console.error('listAdminDisputes:', error);
    return res.status(500).json({ error: 'Impossible de charger les litiges.' });
  }
}

async function notifyBookingParties(
  booking: { id: string; vendorTenantId: string; organizerTenantId: string | null; organizerUserId: string | null },
  title: string,
  message: string,
) {
  const base = process.env.FRONTEND_URL || 'http://localhost:3000';
  void notifyTenantOperators(booking.vendorTenantId, {
    type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
    title,
    message,
    metadata: { bookingId: booking.id, href: `${base}/dashboard/bookings?tab=bookings&role=vendor&bookingId=${booking.id}` },
  });
  const organizerPayload = {
    type: PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
    title,
    message,
    metadata: { bookingId: booking.id, href: `${base}/dashboard/bookings?tab=bookings&bookingId=${booking.id}` },
  };
  if (booking.organizerTenantId && booking.organizerTenantId !== booking.vendorTenantId) {
    void notifyTenantOperators(booking.organizerTenantId, organizerPayload);
  } else if (booking.organizerUserId) {
    void notifyUsers([booking.organizerUserId], organizerPayload);
  }
}

/** Tranche un litige : décision écrite et, si besoin, montant d'acompte à rendre. */
export async function resolveAdminDispute(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const id = String(req.params.id || '');
    const resolution = String(req.body?.resolution || '').trim().slice(0, 1000);
    if (resolution.length < 5) return res.status(400).json({ error: 'Expliquez la décision aux deux parties.' });
    const booking = await prisma.marketplaceBooking.findUnique({ where: { id }, select: disputeBookingSelect });
    if (!booking) return res.status(404).json({ error: 'Réservation introuvable.' });
    if (booking.disputeStatus !== 'OPEN') return res.status(400).json({ error: 'Aucun litige ouvert sur cette réservation.' });

    const paid = booking.depositPayments[0];
    let refundDueFc = booking.refundDueFc;
    if (req.body?.refundDueFc !== undefined && req.body?.refundDueFc !== null && req.body?.refundDueFc !== '') {
      const value = Number.parseInt(String(req.body.refundDueFc), 10);
      if (!Number.isFinite(value) || value < 0) return res.status(400).json({ error: 'Montant à rembourser invalide.' });
      if (!paid && value > 0) return res.status(400).json({ error: 'Aucun acompte payé en ligne : rien à rembourser via EventMaster.' });
      if (paid && value > paid.amountFc) {
        return res.status(400).json({ error: `Le remboursement ne peut pas dépasser l’acompte payé (${paid.amountFc} FC).` });
      }
      refundDueFc = value;
    }

    await prisma.marketplaceBooking.update({
      where: { id },
      data: {
        disputeStatus: 'RESOLVED',
        disputeResolvedAt: new Date(),
        disputeResolution: resolution,
        refundDueFc,
        ...(refundDueFc !== booking.refundDueFc ? { refundedAt: null, refundedBy: null } : {}),
      },
    });
    await auditReq(req, {
      action: 'CATALOG_DISPUTE_RESOLVE',
      targetType: 'marketplace_booking',
      targetId: id,
      tenantId: booking.vendorTenantId,
      summary: `Litige tranché — ${subjectTitle(booking)}${refundDueFc ? ` · ${refundDueFc} FC à rembourser` : ''}`,
    });
    const refundLine = refundDueFc ? ` Acompte à rembourser à l’organisateur : ${refundDueFc.toLocaleString('fr-FR')} FC.` : '';
    void notifyBookingParties(booking, `Litige tranché — ${subjectTitle(booking)}`, `Décision EventMaster : ${resolution}${refundLine}`);
    if (paid && paid.payoutStatus === 'NONE' && !(refundDueFc && refundDueFc > 0)) void sendDepositPayout(paid.id);
    return res.json({ message: 'Litige tranché. Les deux parties sont prévenues.' });
  } catch (error) {
    console.error('resolveAdminDispute:', error);
    return res.status(500).json({ error: 'Impossible de trancher le litige.' });
  }
}

/**
 * Marque l'acompte remboursé à l'organisateur. Si le reversement au prestataire n'est pas
 * encore parti, le Super Admin choisit de l'annuler (remboursement prélevé sur sa part) ou
 * de le laisser partir.
 */
export async function markAdminRefunded(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const id = String(req.params.id || '');
    const cancelPayout = req.body?.cancelPayout === true;
    const booking = await prisma.marketplaceBooking.findUnique({ where: { id }, select: disputeBookingSelect });
    if (!booking) return res.status(404).json({ error: 'Réservation introuvable.' });
    if (!booking.refundDueFc || booking.refundDueFc <= 0) return res.status(400).json({ error: 'Aucun remboursement dû.' });
    if (booking.refundedAt) return res.status(400).json({ error: 'Remboursement déjà enregistré.' });
    if (booking.disputeStatus === 'OPEN') return res.status(400).json({ error: 'Tranchez d’abord le litige.' });

    const paid = booking.depositPayments[0];
    await prisma.marketplaceBooking.update({
      where: { id },
      data: { refundedAt: new Date(), refundedBy: req.user.id },
    });
    let payoutNote = '';
    if (paid && paid.payoutStatus === 'NONE') {
      if (cancelPayout) {
        await prisma.marketplaceDepositPayment.updateMany({
          where: { id: paid.id, payoutStatus: 'NONE' },
          data: { payoutStatus: 'CANCELLED', payoutMessage: 'Reversement annulé : acompte remboursé à l’organisateur.' },
        });
        payoutNote = ' Reversement au prestataire annulé.';
      } else {
        void sendDepositPayout(paid.id);
        payoutNote = ' Reversement au prestataire relancé.';
      }
    }
    await auditReq(req, {
      action: 'CATALOG_DEPOSIT_REFUNDED',
      targetType: 'marketplace_booking',
      targetId: id,
      tenantId: booking.vendorTenantId,
      summary: `Acompte remboursé (${booking.refundDueFc} FC) — ${subjectTitle(booking)}${payoutNote}`,
    });
    void notifyBookingParties(
      booking,
      `Acompte remboursé — ${subjectTitle(booking)}`,
      `EventMaster a remboursé ${booking.refundDueFc.toLocaleString('fr-FR')} FC d’acompte à l’organisateur.`,
    );
    return res.json({ message: `Remboursement enregistré.${payoutNote}` });
  } catch (error) {
    console.error('markAdminRefunded:', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer le remboursement.' });
  }
}
