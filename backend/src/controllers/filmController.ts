import { Response, Request } from 'express';
import { prisma } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { resolveOrgAccess } from '../services/permissionsService';
import { CINEMA_PLAN_REQUIRED_ERROR, planAllowsCinema, tenantCanPublishEvents } from '../config/plansConfig';
import { planUpgradeErrorBody, suggestPlanUpgrade } from '../services/planUpgradeAdvisor';
import { blueprintToTablePlan } from '../services/roomLayoutService';
import { isOnlinePaymentsEnabled } from '../services/platformSettingsService';
import { buildCollectionTermsAcceptance } from '../services/collectionTerms';
import {
  extractEventPayoutAccount,
  maskPayoutPhone,
  payoutAccountError,
  resolvePayoutAccountUpdate,
  type EventPayoutAccount,
} from '../services/eventPayoutAccount';
import { toPrismaJson } from '../utils/prismaJson';
import { uniqueSlug } from '../utils/slug';
import { buildSessionDates, parseFilmInput, parseSessionUpdate, sessionFieldsFromFilm, sessionLabel } from '../services/cinemaSchedule';
import { FilmLookupError, cleanLookupQuery, filmDetails, searchFilms } from '../services/filmLookup';
import { parseCancelRequest, refundStatusLabel } from '../services/ticketRefundPolicy';
import { refreshPendingRefunds, refundTicketOrder, retryTicketRefund } from '../services/ticketRefundService';
import { sendRealEmail } from '../services/notificationService';
import {
  applyCinemaZones,
  parseCinemaZones,
  rezoneSessionPlan,
  samePlanTables,
  seatRowsFromTables,
  zonesFromSessionPlan,
  type PlanTableLite,
} from '../services/cinemaZones';
import {
  coordinatesFromMapsLink,
  googleMapsHref,
  isShortMapsLink,
  parseCinemaPlace,
  resolveShortMapsLink,
  type CinemaPlace,
} from '../services/cinemaPlace';

/**
 * Cinéma : fiches films et séances.
 * Une séance est un événement public lié au film : elle reprend la billetterie, le choix de place
 * et le contrôle d'entrée existants. Les séances ne comptent pas dans le quota d'événements.
 */

async function organizer(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.user?.tenantId;
  const userId = req.user?.id;
  if (!tenantId || !userId) {
    res.status(403).json({ error: 'Organisation non identifiée.' });
    return null;
  }
  const access = await resolveOrgAccess(userId, tenantId);
  if (!access.canCreateEvents) {
    res.status(403).json({ error: 'Vous n’avez pas la permission de gérer les films et les séances.' });
    return null;
  }
  return { tenantId, userId };
}

/**
 * Dernier numéro Mobile Money de reversement de l'organisation (séances du film d'abord,
 * sinon ses autres événements) : réutilisé pour ne pas le ressaisir à chaque série.
 */
async function lastPayoutAccount(tenantId: string, filmId?: string): Promise<EventPayoutAccount | null> {
  const recent = await prisma.event.findMany({
    where: { tenantId },
    select: { filmId: true, eventPrep: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const ordered = filmId ? [...recent.filter((e) => e.filmId === filmId), ...recent.filter((e) => e.filmId !== filmId)] : recent;
  for (const e of ordered) {
    const account = extractEventPayoutAccount(e.eventPrep);
    if (account) return account;
  }
  return null;
}

const PLACE_SELECT = { location: true, city: true, commune: true, neighborhood: true, latitude: true, longitude: true } as const;

/**
 * Lieu du cinéma : celui de la dernière séance créée, sinon l'adresse publiée d'une de ses salles
 * sur la marketplace. Repris par chaque nouvelle série de séances.
 */
async function lastCinemaPlace(tenantId: string): Promise<CinemaPlace | null> {
  const session = await prisma.event.findFirst({
    where: { tenantId, filmId: { not: null } },
    select: PLACE_SELECT,
    orderBy: [{ updatedAt: 'desc' }],
  });
  if (session && (session.latitude != null || session.city)) return session;
  const listing = await prisma.venueListing.findFirst({
    where: { tenantId, OR: [{ latitude: { not: null } }, { address: { not: null } }] },
    select: { address: true, city: true, commune: true, neighborhood: true, latitude: true, longitude: true, room: { select: { name: true, location: true } } },
    orderBy: { updatedAt: 'desc' },
  });
  if (listing) {
    return {
      location: listing.address || listing.room.location || listing.room.name,
      city: listing.city,
      commune: listing.commune,
      neighborhood: listing.neighborhood,
      latitude: listing.latitude,
      longitude: listing.longitude,
    };
  }
  return session;
}

async function ownFilm(tenantId: string, id: string) {
  return prisma.film.findFirst({ where: { id, tenantId } });
}

const SESSION_SELECT = {
  id: true,
  slug: true,
  date: true,
  endsAt: true,
  ticketPriceFc: true,
  ticketPricingMode: true,
  ticketsTotal: true,
  ticketsSold: true,
  isPublic: true,
  currency: true,
  currencyRateCdf: true,
  room: { select: { id: true, name: true } },
} as const;

// ── Organisateur ────────────────────────────────────────────────────────────

export async function listFilms(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const now = new Date();
    const films = await prisma.film.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { createdAt: 'desc' },
      include: {
        events: {
          where: { date: { gte: new Date(now.getTime() - 3 * 3600_000) } },
          select: SESSION_SELECT,
          orderBy: { date: 'asc' },
          take: 40,
        },
        _count: { select: { events: true } },
      },
    });
    const [payout, place] = await Promise.all([lastPayoutAccount(ctx.tenantId), lastCinemaPlace(ctx.tenantId)]);
    return res.json({
      films,
      savedPayout: payout ? { phoneMasked: maskPayoutPhone(payout.phone), holderName: payout.holderName } : null,
      savedPlace: place,
    });
  } catch (error) {
    console.error('[Cinéma] liste des films', error);
    return res.status(500).json({ error: 'Impossible de charger les films.' });
  }
}

export async function createFilm(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const parsed = parseFilmInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const slug = await uniqueSlug(parsed.film.title, async (s) => Boolean(await prisma.film.findUnique({ where: { slug: s } })));
    const film = await prisma.film.create({ data: { ...parsed.film, tenantId: ctx.tenantId, slug } });
    return res.status(201).json({ film });
  } catch (error) {
    console.error('[Cinéma] création du film', error);
    return res.status(500).json({ error: 'Impossible de créer le film.' });
  }
}

export async function updateFilm(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const existing = await ownFilm(ctx.tenantId, String(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Film introuvable.' });
    const parsed = parseFilmInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    // Le film est le modèle de ses séances : titre, résumé, affiche, heure de fin et publication
    // sont recopiés sur les séances à venir (les séances passées gardent leur historique).
    const upcoming = await prisma.event.findMany({
      // Les séances annulées (billetterie fermée) ne sont plus touchées.
      where: { filmId: existing.id, tenantId: ctx.tenantId, date: { gte: new Date() }, ticketingEnabled: true },
      select: { id: true, date: true },
    });
    const [film] = await prisma.$transaction([
      prisma.film.update({ where: { id: existing.id }, data: parsed.film }),
      ...upcoming.map((s) =>
        prisma.event.update({
          where: { id: s.id },
          data: { ...sessionFieldsFromFilm(parsed.film, s.date), isPublic: parsed.film.isPublished },
        }),
      ),
    ]);
    return res.json({ film, sessionsUpdated: upcoming.length });
  } catch (error) {
    console.error('[Cinéma] mise à jour du film', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer le film.' });
  }
}

/** Supprime un film et ses séances à venir sans billet vendu ; les séances avec ventes restent. */
export async function deleteFilm(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const existing = await ownFilm(ctx.tenantId, String(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Film introuvable.' });
    const sold = await prisma.event.count({ where: { filmId: existing.id, ticketsSold: { gt: 0 } } });
    if (sold > 0) {
      return res.status(409).json({
        error: 'Des billets ont déjà été vendus pour ce film : dépubliez-le plutôt que de le supprimer.',
      });
    }
    await prisma.$transaction([
      prisma.event.deleteMany({ where: { filmId: existing.id, tenantId: ctx.tenantId } }),
      prisma.film.delete({ where: { id: existing.id } }),
    ]);
    return res.json({ ok: true });
  } catch (error) {
    console.error('[Cinéma] suppression du film', error);
    return res.status(500).json({ error: 'Impossible de supprimer le film.' });
  }
}

/** Ventes du film, séance par séance. */
export async function getFilmSales(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const film = await ownFilm(ctx.tenantId, String(req.params.id));
    if (!film) return res.status(404).json({ error: 'Film introuvable.' });
    const sessions = await prisma.event.findMany({
      where: { filmId: film.id, tenantId: ctx.tenantId },
      select: SESSION_SELECT,
      orderBy: { date: 'asc' },
    });
    const ids = sessions.map((s) => s.id);
    const [revenue, arrivals] = await Promise.all([
      prisma.ticketOrder.groupBy({
        by: ['eventId'],
        where: { eventId: { in: ids }, status: 'PAID', NOT: { pricingZoneId: 'donation' } },
        _sum: { amountFc: true },
      }),
      prisma.guest.groupBy({
        by: ['eventId'],
        where: { eventId: { in: ids }, checkedInAt: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const revenueBy = new Map(revenue.map((r) => [r.eventId, r._sum.amountFc ?? 0]));
    const arrivalsBy = new Map(arrivals.map((a) => [a.eventId, a._count._all]));
    const preps = await prisma.event.findMany({ where: { id: { in: ids } }, select: { id: true, eventPrep: true } });
    const cancelledBy = new Map(preps.map((p) => [p.id, sessionCancellation(p.eventPrep)]));
    const refundsOpen = await prisma.ticketRefund.groupBy({
      by: ['eventId', 'status'],
      where: { eventId: { in: ids } },
      _count: { _all: true },
    });
    const rows = sessions.map((s) => ({
      ...s,
      cancellation: cancelledBy.get(s.id) ?? null,
      refunds: Object.fromEntries(refundsOpen.filter((r) => r.eventId === s.id).map((r) => [r.status, r._count._all])),
      label: sessionLabel(s.date),
      revenueFc: revenueBy.get(s.id) ?? 0,
      checkedIn: arrivalsBy.get(s.id) ?? 0,
    }));
    const totals = rows.reduce(
      (t, r) => ({ sold: t.sold + r.ticketsSold, revenueFc: t.revenueFc + r.revenueFc, checkedIn: t.checkedIn + r.checkedIn }),
      { sold: 0, revenueFc: 0, checkedIn: 0 },
    );
    return res.json({ film, sessions: rows, totals });
  } catch (error) {
    console.error('[Cinéma] ventes du film', error);
    return res.status(500).json({ error: 'Impossible de charger les ventes.' });
  }
}

/** Annulation enregistrée dans `eventPrep.cancellation` (clé gérée par le serveur). */
function sessionCancellation(eventPrep: unknown): { at: string; reason: string; refund: string } | null {
  const prep = eventPrep && typeof eventPrep === 'object' ? (eventPrep as Record<string, unknown>) : null;
  const c = prep?.cancellation;
  if (!c || typeof c !== 'object') return null;
  const r = c as Record<string, unknown>;
  return { at: String(r.at || ''), reason: String(r.reason || ''), refund: String(r.refund || '') };
}

async function ownSession(tenantId: string, filmId: string, sessionId: string) {
  return prisma.event.findFirst({
    where: { id: sessionId, filmId, tenantId },
    select: {
      id: true,
      date: true,
      roomId: true,
      ticketsSold: true,
      ticketPricingMode: true,
      eventPrep: true,
      title: true,
      film: { select: { id: true, title: true, durationMin: true, synopsis: true, posterUrl: true } },
      tenant: { select: { name: true } },
    },
  });
}

function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length <= 4 ? digits : `•••${digits.slice(-4)}`;
}

/** Billets d'une séance (payés ou remboursés), avec l'état de leur remboursement. */
export async function listSessionOrders(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await ownSession(ctx.tenantId, String(req.params.id), String(req.params.sessionId));
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    await refreshPendingRefunds(session.id);
    const orders = await prisma.ticketOrder.findMany({
      where: { eventId: session.id, status: { in: ['PAID', 'REFUNDED'] }, NOT: { pricingZoneId: 'donation' } },
      select: {
        id: true,
        buyerName: true,
        buyerEmail: true,
        buyerPhone: true,
        quantity: true,
        amountFc: true,
        status: true,
        paidAt: true,
        paymentProvider: true,
        refunds: {
          select: { id: true, status: true, method: true, amountFc: true, lastMessage: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        guests: { select: { checkedInAt: true } },
      },
      orderBy: { paidAt: 'desc' },
      take: 500,
    });
    return res.json({
      orders: orders.map((o) => {
        const refund = o.refunds[0] || null;
        return {
          id: o.id,
          buyerName: o.buyerName,
          buyerEmail: o.buyerEmail,
          buyerPhone: maskPhone(o.buyerPhone),
          quantity: o.quantity,
          amountFc: o.amountFc,
          status: o.status,
          paidAt: o.paidAt,
          paidBy: o.paymentProvider === 'flexpay_mobile' ? 'Mobile Money' : o.paymentProvider ? 'Carte' : null,
          checkedIn: o.guests.some((g) => g.checkedInAt),
          refund: refund ? { ...refund, label: refundStatusLabel(refund.status) } : null,
        };
      }),
    });
  } catch (error) {
    console.error('[Cinéma] billets de la séance', error);
    return res.status(500).json({ error: 'Impossible de charger les billets.' });
  }
}

/** Rembourse un billet d'une séance (à la demande de l'organisateur). */
export async function refundSessionOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await ownSession(ctx.tenantId, String(req.params.id), String(req.params.sessionId));
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const reason = String(body.reason || '').trim().slice(0, 300) || null;
    const result = await refundTicketOrder({
      orderId: String(req.params.orderId),
      eventId: session.id,
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      reason,
      phone: typeof body.phone === 'string' ? body.phone : null,
    });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({ refund: { ...result.refund, label: refundStatusLabel(result.refund.status) }, note: result.why });
  } catch (error) {
    console.error('[Cinéma] remboursement', error);
    return res.status(500).json({ error: 'Impossible de rembourser ce billet.' });
  }
}

/** Relance un remboursement Mobile Money refusé, éventuellement vers un autre numéro. */
export async function retrySessionRefund(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await ownSession(ctx.tenantId, String(req.params.id), String(req.params.sessionId));
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : null;
    const result = await retryTicketRefund({ refundId: String(req.params.refundId), tenantId: ctx.tenantId, phone });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({ refund: { ...result.refund, label: refundStatusLabel(result.refund.status) } });
  } catch (error) {
    console.error('[Cinéma] relance du remboursement', error);
    return res.status(500).json({ error: 'Impossible de relancer le remboursement.' });
  }
}

/**
 * Annule une séance : plus de vente, billets désactivés, spectateurs prévenus, et selon le choix
 * remboursement de tous les billets payés.
 */
export async function cancelFilmSession(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await ownSession(ctx.tenantId, String(req.params.id), String(req.params.sessionId));
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    if (sessionCancellation(session.eventPrep)) return res.status(409).json({ error: 'Cette séance est déjà annulée.' });
    const parsed = parseCancelRequest(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const prep = session.eventPrep && typeof session.eventPrep === 'object' ? (session.eventPrep as Record<string, unknown>) : {};
    await prisma.$transaction([
      prisma.event.update({
        where: { id: session.id },
        data: {
          isPublic: false,
          ticketingEnabled: false,
          eventPrep: toPrismaJson({
            ...prep,
            cancellation: { at: new Date().toISOString(), by: ctx.userId, reason: parsed.reason, refund: parsed.refund },
          }),
        },
      }),
      // Paiements pas encore confirmés : abandonnés, places relâchées.
      prisma.ticketOrder.updateMany({ where: { eventId: session.id, status: 'PENDING' }, data: { status: 'CANCELLED' } }),
      prisma.seatHold.deleteMany({ where: { eventId: session.id } }),
    ]);

    const paid = await prisma.ticketOrder.findMany({
      where: { eventId: session.id, status: 'PAID', NOT: { pricingZoneId: 'donation' } },
      select: { id: true, buyerName: true, buyerEmail: true },
    });
    const summary = { orders: paid.length, mobileMoney: 0, manual: 0, failed: 0 };
    if (parsed.refund === 'all') {
      for (const o of paid) {
        const r = await refundTicketOrder({
          orderId: o.id,
          eventId: session.id,
          tenantId: ctx.tenantId,
          actorId: ctx.userId,
          reason: parsed.reason,
          cancelled: true,
        });
        if (!r.ok || r.refund.status === 'FAILED') summary.failed += 1;
        else if (r.refund.method === 'MANUAL') summary.manual += 1;
        else summary.mobileMoney += 1;
      }
    } else {
      // Sans remboursement (séance gratuite, ou arrangement avec les spectateurs) : billets désactivés et message.
      await prisma.guest.updateMany({ where: { eventId: session.id, ticketOrderId: { not: null } }, data: { rsvp: 'DECLINED' } });
      const title = session.film?.title || session.title;
      for (const o of paid) {
        void sendRealEmail(
          o.buyerEmail,
          `Séance annulée — ${title}`,
          `Bonjour ${o.buyerName},\n\nLa séance « ${session.title} » est annulée.\nRaison : ${parsed.reason}\n\nVotre billet n’est plus valable. Pour toute question, contactez ${session.tenant.name}.`,
        ).catch(() => undefined);
      }
    }
    return res.json({ ok: true, summary });
  } catch (error) {
    console.error('[Cinéma] annulation de la séance', error);
    return res.status(500).json({ error: 'Impossible d’annuler la séance.' });
  }
}

/** Modifie une séance : date et heure, prix (prix unique), visibilité. Les spectateurs sont prévenus d'un changement d'horaire. */
export async function updateFilmSession(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await ownSession(ctx.tenantId, String(req.params.id), String(req.params.sessionId));
    if (!session || !session.film) return res.status(404).json({ error: 'Séance introuvable.' });
    if (sessionCancellation(session.eventPrep)) return res.status(409).json({ error: 'Une séance annulée ne se modifie plus.' });
    const parsed = parseSessionUpdate(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const data: Record<string, unknown> = {};
    const moved = parsed.date && parsed.date.getTime() !== session.date.getTime() ? parsed.date : null;
    if (moved) {
      const clash = await prisma.event.findFirst({
        where: { filmId: session.film.id, roomId: session.roomId, date: moved, NOT: { id: session.id } },
        select: { id: true },
      });
      if (clash) return res.status(409).json({ error: 'Une séance de ce film existe déjà à cette heure dans cette salle.' });
      const fields = sessionFieldsFromFilm(session.film, moved);
      data.date = moved;
      data.title = fields.title;
      data.endsAt = fields.endsAt;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    // Retour au prix unique depuis des prix par zone : le prix est alors obligatoire.
    const toGlobal = body.pricingMode === 'global' && session.ticketPricingMode === 'by_zone';
    if (toGlobal) {
      if (parsed.priceFc == null) return res.status(400).json({ error: 'Indiquez le prix unique de la place.' });
      data.ticketPricingMode = 'global';
    }
    if (parsed.priceFc != null) {
      if (session.ticketPricingMode === 'by_zone' && !toGlobal) {
        return res.status(400).json({ error: 'Cette séance a des prix par zone : changez les prix dans la grille des zones.' });
      }
      if (parsed.priceFc > 0 && !isOnlinePaymentsEnabled()) {
        return res.status(400).json({ error: 'Le paiement en ligne est désactivé.' });
      }
      data.ticketPriceFc = parsed.priceFc;
    }
    if (parsed.isPublic != null) data.isPublic = parsed.isPublic;

    // Nouvelle grille de prix par zone (prix des zones et zone de chaque rangée).
    // Une séance au prix unique peut passer aux prix par zone : la grille remplace alors le prix unique.
    const rezone = body.zones !== undefined;
    if (rezone && toGlobal) return res.status(400).json({ error: 'Choisissez prix unique ou prix par zone, pas les deux.' });
    if (rezone && parsed.priceFc != null) delete data.ticketPriceFc;
    if (rezone && !isOnlinePaymentsEnabled()) {
      return res.status(400).json({ error: 'Le paiement en ligne est désactivé.' });
    }
    if (Object.keys(data).length === 0 && !rezone) return res.json({ ok: true, notified: 0 });

    let seriesUpdated = 0;
    let seriesSkipped = 0;
    if (rezone) {
      // Le plan de la séance porte aussi les sièges réservés : on le relit verrouillé pour ne pas
      // écraser une réservation faite entre-temps.
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${session.id} FOR UPDATE`;
        const current = await tx.event.findUnique({ where: { id: session.id }, select: { tablePlan: true } });
        const next = rezoneSessionPlan(current?.tablePlan, body.zones, body.tableZones);
        if (!next.ok) return next;
        await tx.event.update({
          where: { id: session.id },
          data: { ...data, tablePlan: toPrismaJson(next.plan), ticketPriceFc: next.minPriceFc, ticketPricingMode: 'by_zone' },
        });
        return { ok: true as const, plan: current?.tablePlan };
      });
      if (!result.ok) return res.status(400).json({ error: result.error });

      // Même grille pour les autres séances à venir de ce film dans cette salle (même plan).
      if (body.applyToSeries === true) {
        const others = await prisma.event.findMany({
          where: {
            filmId: session.film.id,
            roomId: session.roomId,
            tenantId: ctx.tenantId,
            date: { gte: new Date() },
            NOT: { id: session.id },
          },
          select: { id: true, eventPrep: true },
        });
        for (const other of others) {
          if (sessionCancellation(other.eventPrep)) continue;
          const done = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${other.id} FOR UPDATE`;
            const cur = await tx.event.findUnique({ where: { id: other.id }, select: { tablePlan: true } });
            if (!samePlanTables(cur?.tablePlan, result.plan)) return false;
            const next = rezoneSessionPlan(cur?.tablePlan, body.zones, body.tableZones);
            if (!next.ok) return false;
            await tx.event.update({
              where: { id: other.id },
              data: { tablePlan: toPrismaJson(next.plan), ticketPriceFc: next.minPriceFc, ticketPricingMode: 'by_zone' },
            });
            return true;
          });
          if (done) seriesUpdated += 1;
          else seriesSkipped += 1;
        }
      }
    } else {
      await prisma.event.update({ where: { id: session.id }, data });
    }

    let notified = 0;
    if (moved) {
      const buyers = await prisma.ticketOrder.findMany({
        where: { eventId: session.id, status: 'PAID', NOT: { pricingZoneId: 'donation' } },
        select: { buyerName: true, buyerEmail: true },
      });
      const when = sessionLabel(moved);
      for (const b of buyers) {
        notified += 1;
        void sendRealEmail(
          b.buyerEmail,
          `Nouvel horaire — ${session.film.title}`,
          `Bonjour ${b.buyerName},\n\nLa séance de « ${session.film.title} » prévue ${sessionLabel(session.date)} est déplacée ${when}.\nVotre billet et votre siège restent valables pour ce nouvel horaire.\n\nSi ce nouvel horaire ne vous convient pas, contactez ${session.tenant.name} pour un remboursement.`,
        ).catch(() => undefined);
      }
    }
    return res.json({ ok: true, notified, seriesUpdated, seriesSkipped });
  } catch (error) {
    console.error('[Cinéma] modification de la séance', error);
    return res.status(500).json({ error: 'Impossible de modifier la séance.' });
  }
}

/**
 * Crée les séances d'un film en série sur le plan d'une salle.
 * Corps : { roomId, from, to, times[], weekdays[], priceFc, payoutPhone?, payoutHolderName?, acceptCollectionTerms }.
 */
export async function createFilmSessions(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const film = await ownFilm(ctx.tenantId, String(req.params.id));
    if (!film) return res.status(404).json({ error: 'Film introuvable.' });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

    const tenant = await prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: { plan: true, pendingPlan: true, accountKind: true },
    });
    if (!tenant) return res.status(404).json({ error: 'Organisation introuvable.' });
    if (!tenantCanPublishEvents(tenant.plan, tenant.pendingPlan)) {
      return res
        .status(403)
        .json(
          planUpgradeErrorBody(
            'Votre forfait ne permet pas de vendre des billets en ligne.',
            suggestPlanUpgrade(tenant, { kind: 'cinema' }),
          ),
        );
    }
    if (!planAllowsCinema(tenant.plan)) {
      // Le message nomme déjà les forfaits Cinéma et leurs prix : on joint seulement le lien.
      return res.status(403).json({
        error: CINEMA_PLAN_REQUIRED_ERROR,
        code: 'CINEMA_PLAN_REQUIRED',
        upgrade: suggestPlanUpgrade(tenant, { kind: 'cinema' }),
      });
    }

    const room = await prisma.organizationRoom.findFirst({
      where: { id: String(body.roomId || ''), tenantId: ctx.tenantId },
      select: { id: true, name: true, location: true, layoutBlueprint: true },
    });
    if (!room) return res.status(400).json({ error: 'Choisissez une salle de votre organisation.' });
    const tablePlan = room.layoutBlueprint ? blueprintToTablePlan(room.layoutBlueprint as never) : null;
    const seatCount = Array.isArray((tablePlan as { tables?: Array<{ capacity?: number }> } | null)?.tables)
      ? (tablePlan as { tables: Array<{ capacity?: number }> }).tables.reduce((s, t) => s + (Number(t.capacity) || 0), 0)
      : 0;
    if (seatCount === 0) {
      return res.status(400).json({ error: 'Cette salle n’a pas encore de plan avec des sièges : dessinez-le dans Salles.' });
    }

    // Prix unique, ou une zone (et donc un prix) par rangée du plan.
    const byZone = body.pricingMode === 'by_zone';
    let sessionPlan: unknown = tablePlan;
    let priceFc = Math.max(0, Math.round(Number(body.priceFc) || 0));
    if (byZone) {
      const planTables = ((tablePlan as { tables?: PlanTableLite[] } | null)?.tables || []) as PlanTableLite[];
      const zoning = parseCinemaZones(body.zones, body.tableZones, planTables);
      if (!zoning.ok) return res.status(400).json({ error: zoning.error });
      sessionPlan = applyCinemaZones(tablePlan as { tables?: Array<{ id: string }> }, zoning.zones, zoning.tableZones);
      priceFc = Math.min(...zoning.zones.map((z) => z.priceFc));
    }
    if (priceFc > 0 && !isOnlinePaymentsEnabled()) {
      return res.status(400).json({ error: 'Le paiement en ligne est désactivé : créez des séances gratuites ou réessayez plus tard.' });
    }
    if (body.acceptCollectionTerms !== true && priceFc > 0) {
      return res.status(400).json({ error: 'Acceptez les conditions de la billetterie (commission de 3 à 10 %) pour vendre des places.' });
    }
    // Sans nouveau numéro, la série reprend le dernier compte Mobile Money de l'organisation.
    const saved = await lastPayoutAccount(ctx.tenantId, film.id);
    const payout = resolvePayoutAccountUpdate({
      body,
      existingEventPrep: saved ? { payoutAccount: saved } : null,
      willCollect: priceFc > 0,
      userId: ctx.userId,
    });
    const payoutError = payoutAccountError(payout);
    if (payoutError) return res.status(400).json({ error: payoutError });

    const placeInput = parseCinemaPlace(body.place);
    if (!placeInput.ok) return res.status(400).json({ error: placeInput.error });
    const place = placeInput.place || (await lastCinemaPlace(ctx.tenantId));

    const schedule = buildSessionDates({
      from: String(body.from || ''),
      to: String(body.to || ''),
      times: Array.isArray(body.times) ? body.times.map(String) : [],
      weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(Number) : [],
    });
    if (!schedule.ok) return res.status(400).json({ error: schedule.error });

    // Pas deux séances du même film dans la même salle à la même heure.
    const clashes = await prisma.event.findMany({
      where: { filmId: film.id, roomId: room.id, date: { in: schedule.dates } },
      select: { date: true },
    });
    const taken = new Set(clashes.map((c) => c.date.getTime()));
    const dates = schedule.dates.filter((d) => !taken.has(d.getTime()));
    if (dates.length === 0) return res.status(409).json({ error: 'Ces séances existent déjà.' });

    const eventPrep = {
      ...(priceFc > 0 ? { collectionTerms: buildCollectionTermsAcceptance(ctx.userId) } : {}),
      ...(payout.kind === 'set' || (payout.kind === 'unchanged' && payout.account) ? { payoutAccount: payout.account } : {}),
    };

    const created: Array<{ id: string; slug: string | null; date: Date }> = [];
    for (const date of dates) {
      const base = `${film.title} ${sessionLabel(date)}`;
      const slug = await uniqueSlug(base, async (s) => Boolean(await prisma.event.findUnique({ where: { slug: s }, select: { id: true } })));
      const event = await prisma.event.create({
        data: {
          tenantId: ctx.tenantId,
          filmId: film.id,
          roomId: room.id,
          ...sessionFieldsFromFilm(film, date),
          date,
          location: place?.location || room.location || room.name,
          city: place?.city ?? null,
          commune: place?.commune ?? null,
          neighborhood: place?.neighborhood ?? null,
          latitude: place?.latitude ?? null,
          longitude: place?.longitude ?? null,
          eventKind: 'CINEMA',
          isPublic: film.isPublished,
          slug,
          ticketingEnabled: true,
          ticketPriceFc: priceFc,
          ticketPricingMode: byZone ? 'by_zone' : 'global',
          ticketsTotal: seatCount,
          seatSelectionEnabled: true,
          tablePlan: toPrismaJson(sessionPlan),
          eventPrep: toPrismaJson(eventPrep),
        },
        select: { id: true, slug: true, date: true },
      });
      created.push(event);
    }
    return res.status(201).json({
      created: created.length,
      skipped: schedule.dates.length - dates.length,
      sessions: created,
      message: `${created.length} séance${created.length > 1 ? 's' : ''} créée${created.length > 1 ? 's' : ''}.`,
    });
  } catch (error) {
    console.error('[Cinéma] création des séances', error);
    return res.status(500).json({ error: 'Impossible de créer les séances.' });
  }
}

/** Supprime une séance sans billet vendu. */
export async function deleteFilmSession(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await prisma.event.findFirst({
      where: { id: String(req.params.sessionId), filmId: String(req.params.id), tenantId: ctx.tenantId },
      select: { id: true, ticketsSold: true },
    });
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const orders = await prisma.ticketOrder.count({ where: { eventId: session.id, status: { in: ['PAID', 'PENDING'] } } });
    if (session.ticketsSold > 0 || orders > 0) {
      return res.status(409).json({ error: 'Des billets sont vendus ou en cours de paiement pour cette séance.' });
    }
    // Les remboursements gardent leur historique : une séance remboursée s'annule, elle ne se supprime pas.
    const refunds = await prisma.ticketRefund.count({ where: { eventId: session.id } });
    if (refunds > 0) return res.status(409).json({ error: 'Des billets de cette séance ont été remboursés : elle reste dans l’historique.' });
    await prisma.event.delete({ where: { id: session.id } });
    return res.json({ ok: true });
  } catch (error) {
    console.error('[Cinéma] suppression de la séance', error);
    return res.status(500).json({ error: 'Impossible de supprimer la séance.' });
  }
}

/**
 * Grille de prix d'une séance par zone : rangées de son plan, zones, zone de chaque rangée,
 * et nombre d'autres séances à venir de ce film dans la même salle (pour « appliquer à la série »).
 */
export async function getSessionPricing(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const session = await prisma.event.findFirst({
      where: { id: String(req.params.sessionId), filmId: String(req.params.id), tenantId: ctx.tenantId },
      select: { id: true, roomId: true, filmId: true, tablePlan: true, ticketPricingMode: true },
    });
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const tables = (((session.tablePlan as { tables?: PlanTableLite[] } | null)?.tables || []) as PlanTableLite[]);
    // Séance au prix unique : pas encore de grille, le formulaire en propose une.
    const pricing = session.ticketPricingMode === 'by_zone' ? zonesFromSessionPlan(session.tablePlan) : null;
    const siblings = await prisma.event.findMany({
      where: {
        filmId: session.filmId,
        roomId: session.roomId,
        tenantId: ctx.tenantId,
        date: { gte: new Date() },
        NOT: { id: session.id },
      },
      select: { eventPrep: true },
    });
    return res.json({
      rows: seatRowsFromTables(tables),
      zones: pricing?.zones || [],
      tableZones: pricing?.tableZones || {},
      upcomingSiblings: siblings.filter((s) => !sessionCancellation(s.eventPrep)).length,
    });
  } catch (error) {
    console.error('[Cinéma] grille de prix de la séance', error);
    return res.status(500).json({ error: 'Impossible de lire les prix de la séance.' });
  }
}

/**
 * Rangées d'une salle (de l'écran vers le fond) pour la billetterie par zone, avec la grille de prix
 * de la dernière séance par zone dans cette salle, pour la reprendre telle quelle.
 */
export async function getRoomSeatRows(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const room = await prisma.organizationRoom.findFirst({
      where: { id: String(req.params.roomId || ''), tenantId: ctx.tenantId },
      select: { id: true, layoutBlueprint: true },
    });
    if (!room) return res.status(404).json({ error: 'Salle introuvable.' });
    const plan = room.layoutBlueprint ? blueprintToTablePlan(room.layoutBlueprint as never) : null;
    const tables = ((plan as { tables?: PlanTableLite[] } | null)?.tables || []) as PlanTableLite[];
    const rows = seatRowsFromTables(tables);
    const last = await prisma.event.findFirst({
      where: { tenantId: ctx.tenantId, roomId: room.id, filmId: { not: null }, ticketPricingMode: 'by_zone' },
      select: { tablePlan: true },
      orderBy: { createdAt: 'desc' },
    });
    const previous = last ? zonesFromSessionPlan(last.tablePlan) : null;
    const known = new Set(tables.map((t) => t.id));
    const lastPricing = previous
      ? { zones: previous.zones, tableZones: Object.fromEntries(Object.entries(previous.tableZones).filter(([id]) => known.has(id))) }
      : null;
    return res.json({ rows, lastPricing });
  } catch (error) {
    console.error('[Cinéma] rangées de la salle', error);
    return res.status(500).json({ error: 'Impossible de lire le plan de la salle.' });
  }
}

/** Lieu du cinéma : enregistré pour les prochaines séries et appliqué aux séances à venir de tous ses films. */
export async function updateCinemaPlace(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const parsed = parseCinemaPlace(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    if (!parsed.place) return res.status(400).json({ error: 'Indiquez l’adresse du cinéma.' });
    const result = await prisma.event.updateMany({
      where: { tenantId: ctx.tenantId, filmId: { not: null }, date: { gte: new Date() } },
      data: parsed.place,
    });
    return res.json({ place: parsed.place, sessionsUpdated: result.count });
  } catch (error) {
    console.error('[Cinéma] lieu du cinéma', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer le lieu.' });
  }
}

/** Point GPS d'un lien Google Maps / OpenStreetMap collé dans le formulaire (liens courts compris). */
export async function readMapsLink(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const url = String((req.body as { url?: unknown } | undefined)?.url || '').trim().slice(0, 2000);
    let point = coordinatesFromMapsLink(url);
    if (!point && isShortMapsLink(url)) {
      const long = await resolveShortMapsLink(url).catch(() => null);
      if (long) point = coordinatesFromMapsLink(long);
    }
    if (!point) {
      return res.status(400).json({ error: 'Ce lien ne contient pas de position. Dans Google Maps, touchez le lieu puis « Partager », et collez ce lien.' });
    }
    return res.json(point);
  } catch (error) {
    console.error('[Cinéma] lien de carte', error);
    return res.status(500).json({ error: 'Impossible de lire ce lien.' });
  }
}

/** Publier ou dépublier un film publie ou dépublie ses séances à venir. */
export async function setFilmPublished(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await organizer(req, res);
    if (!ctx) return;
    const film = await ownFilm(ctx.tenantId, String(req.params.id));
    if (!film) return res.status(404).json({ error: 'Film introuvable.' });
    const isPublished = (req.body as { isPublished?: unknown } | undefined)?.isPublished === true;
    await prisma.$transaction([
      prisma.film.update({ where: { id: film.id }, data: { isPublished } }),
      prisma.event.updateMany({ where: { filmId: film.id, date: { gte: new Date() }, ticketingEnabled: true }, data: { isPublic: isPublished } }),
    ]);
    return res.json({ ok: true, isPublished });
  } catch (error) {
    console.error('[Cinéma] publication du film', error);
    return res.status(500).json({ error: 'Impossible de changer la publication.' });
  }
}

// ── Public ──────────────────────────────────────────────────────────────────

/** Page publique d'un film : ses séances à venir, jour par jour. */
export async function getPublicFilm(req: Request, res: Response) {
  try {
    const film = await prisma.film.findFirst({
      where: { slug: String(req.params.slug || ''), isPublished: true },
      include: {
        tenant: { select: { name: true } },
        events: {
          where: { date: { gte: new Date(Date.now() - 15 * 60_000) }, isPublic: true, isBlockedByAdmin: false },
          select: { ...SESSION_SELECT, ...PLACE_SELECT },
          orderBy: { date: 'asc' },
          take: 200,
        },
      },
    });
    if (!film) return res.status(404).json({ error: 'Film introuvable.' });
    const { events, tenant, tenantId: _tenantId, ...rest } = film;
    const first = events[0];
    const place = first
      ? {
          location: first.location,
          city: first.city,
          commune: first.commune,
          neighborhood: first.neighborhood,
          latitude: first.latitude,
          longitude: first.longitude,
          mapsUrl: googleMapsHref(first),
        }
      : null;
    return res.json({
      film: { ...rest, cinema: tenant.name, place },
      sessions: events.map((s) => ({
        id: s.id,
        slug: s.slug,
        date: s.date,
        label: sessionLabel(s.date),
        room: s.room?.name ?? null,
        priceFc: s.ticketPriceFc,
        currency: s.currency === 'USD' || s.currency === 'CDF' ? s.currency : null,
        rate: s.currencyRateCdf,
        // Par zone : priceFc est le prix le moins cher (« dès »).
        zoned: s.ticketPricingMode === 'by_zone',
        remaining: s.ticketsTotal != null ? Math.max(0, s.ticketsTotal - s.ticketsSold) : null,
      })),
    });
  } catch (error) {
    console.error('[Cinéma] film public', error);
    return res.status(500).json({ error: 'Impossible de charger le film.' });
  }
}

/** Séances à venir renvoyées par film dans la liste publique (de quoi filtrer par jour, heure, prix). */
const LIST_SESSIONS_PER_FILM = 40;

/** Films à l'affiche (publiés, avec au moins une séance à venir) et leurs prochaines séances. */
export async function listPublicFilms(_req: Request, res: Response) {
  try {
    const now = new Date();
    const upcoming = { date: { gte: now }, isPublic: true, isBlockedByAdmin: false };
    const films = await prisma.film.findMany({
      where: { isPublished: true, events: { some: upcoming } },
      select: {
        id: true,
        slug: true,
        title: true,
        posterUrl: true,
        durationMin: true,
        ageRating: true,
        genre: true,
        tenant: { select: { name: true } },
        events: {
          where: upcoming,
          select: {
            slug: true,
            date: true,
            ticketPriceFc: true,
            ticketPricingMode: true,
            ticketsTotal: true,
            ticketsSold: true,
            currency: true,
            currencyRateCdf: true,
            location: true,
            city: true,
            commune: true,
            neighborhood: true,
            latitude: true,
            longitude: true,
            room: { select: { name: true } },
          },
          orderBy: { date: 'asc' },
          take: LIST_SESSIONS_PER_FILM,
        },
        _count: { select: { events: { where: upcoming } } },
      },
      take: 100,
    });
    // Le prochain film à passer en premier, comme les événements de la marketplace.
    const nextTime = (f: (typeof films)[number]) => f.events[0]?.date.getTime() ?? Infinity;
    films.sort((a, b) => nextTime(a) - nextTime(b));
    return res.json({
      films: films.map(({ events, tenant, _count, ...f }) => {
        const first = events[0];
        const currency = (c: string | null) => (c === 'USD' || c === 'CDF' ? c : null);
        return {
          ...f,
          cinema: tenant.name,
          sessionsCount: _count.events,
          place: first
            ? {
                location: first.location,
                city: first.city,
                commune: first.commune,
                neighborhood: first.neighborhood,
                latitude: first.latitude,
                longitude: first.longitude,
              }
            : null,
          nextSession: first
            ? {
                date: first.date,
                label: sessionLabel(first.date),
                priceFc: first.ticketPriceFc,
                currency: currency(first.currency),
                rate: first.currencyRateCdf,
              }
            : null,
          sessions: events.map((s) => ({
            slug: s.slug,
            date: s.date,
            priceFc: s.ticketPriceFc,
            zoned: s.ticketPricingMode === 'by_zone',
            currency: currency(s.currency),
            rate: s.currencyRateCdf,
            room: s.room?.name ?? null,
            remaining: s.ticketsTotal != null ? Math.max(0, s.ticketsTotal - s.ticketsSold) : null,
          })),
        };
      }),
    });
  } catch (error) {
    console.error('[Cinéma] films à l’affiche', error);
    return res.status(500).json({ error: 'Impossible de charger les films.' });
  }
}

// ── Préremplissage depuis le web ─────────────────────────────────────────────

function lookupFailure(res: Response, err: unknown) {
  if (err instanceof FilmLookupError && err.kind === 'auth') {
    console.error('[films] clé TMDB refusée : vérifier TMDB_API_KEY / TMDB_READ_ACCESS_TOKEN.');
    return res.status(502).json({ error: 'La recherche de films est mal configurée. Remplissez la fiche à la main.' });
  }
  const message = err instanceof FilmLookupError ? err.message : 'La recherche sur le web a échoué. Réessayez.';
  return res.status(502).json({ error: message });
}

/** GET /films/lookup?q=… : films trouvés sur le web pour un titre. */
export const lookupFilms = async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await organizer(req, res);
  if (!ctx) return;
  const query = cleanLookupQuery(req.query.q);
  if (!query) return res.status(400).json({ error: 'Saisissez au moins deux lettres du titre.' });
  try {
    const found = await searchFilms(query);
    return res.json(found);
  } catch (err) {
    return lookupFailure(res, err);
  }
};

/** GET /films/lookup/:source/:id : fiche détaillée d'un film trouvé, pour préremplir le formulaire. */
export const lookupFilmDetails = async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await organizer(req, res);
  if (!ctx) return;
  const source = String(req.params.source);
  if (source !== 'tmdb' && source !== 'wikidata') return res.status(400).json({ error: 'Source inconnue.' });
  try {
    const film = await filmDetails(source, String(req.params.id));
    if (!film) return res.status(404).json({ error: 'Film introuvable sur le web.' });
    return res.json({ film });
  } catch (err) {
    return lookupFailure(res, err);
  }
};
