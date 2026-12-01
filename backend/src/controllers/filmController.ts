import { Response, Request } from 'express';
import { prisma } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { resolveOrgAccess } from '../services/permissionsService';
import { CINEMA_PLAN_REQUIRED_ERROR, planAllowsCinema, tenantCanPublishEvents } from '../config/plansConfig';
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
import { buildSessionDates, parseFilmInput, sessionFieldsFromFilm, sessionLabel } from '../services/cinemaSchedule';
import { applyCinemaZones, parseCinemaZones, seatRowsFromTables, zonesFromSessionPlan, type PlanTableLite } from '../services/cinemaZones';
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
      where: { filmId: existing.id, tenantId: ctx.tenantId, date: { gte: new Date() } },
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
    const rows = sessions.map((s) => ({
      ...s,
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

    const tenant = await prisma.tenant.findUnique({ where: { id: ctx.tenantId }, select: { plan: true, pendingPlan: true } });
    if (!tenant || !tenantCanPublishEvents(tenant.plan, tenant.pendingPlan)) {
      return res.status(403).json({ error: 'Votre forfait ne permet pas de vendre des billets en ligne.' });
    }
    if (!planAllowsCinema(tenant.plan)) {
      return res.status(403).json({ error: CINEMA_PLAN_REQUIRED_ERROR, code: 'CINEMA_PLAN_REQUIRED' });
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
    await prisma.event.delete({ where: { id: session.id } });
    return res.json({ ok: true });
  } catch (error) {
    console.error('[Cinéma] suppression de la séance', error);
    return res.status(500).json({ error: 'Impossible de supprimer la séance.' });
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
      prisma.event.updateMany({ where: { filmId: film.id, date: { gte: new Date() } }, data: { isPublic: isPublished } }),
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

/** Films à l'affiche (publiés, avec au moins une séance à venir). */
export async function listPublicFilms(_req: Request, res: Response) {
  try {
    const now = new Date();
    const films = await prisma.film.findMany({
      where: { isPublished: true, events: { some: { date: { gte: now }, isPublic: true, isBlockedByAdmin: false } } },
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
          where: { date: { gte: now }, isPublic: true, isBlockedByAdmin: false },
          select: { date: true, ticketPriceFc: true, ticketPricingMode: true, city: true, commune: true, neighborhood: true },
          orderBy: { date: 'asc' },
          take: 1,
        },
        _count: { select: { events: { where: { date: { gte: now }, isPublic: true, isBlockedByAdmin: false } } } },
      },
      take: 60,
    });
    // Le prochain film à passer en premier, comme les événements de la marketplace.
    const nextTime = (f: (typeof films)[number]) => f.events[0]?.date.getTime() ?? Infinity;
    films.sort((a, b) => nextTime(a) - nextTime(b));
    return res.json({
      films: films.map(({ events, tenant, _count, ...f }) => ({
        ...f,
        cinema: tenant.name,
        sessionsCount: _count.events,
        place: events[0] ? { city: events[0].city, commune: events[0].commune, neighborhood: events[0].neighborhood } : null,
        nextSession: events[0] ? { date: events[0].date, label: sessionLabel(events[0].date), priceFc: events[0].ticketPriceFc } : null,
      })),
    });
  } catch (error) {
    console.error('[Cinéma] films à l’affiche', error);
    return res.status(500).json({ error: 'Impossible de charger les films.' });
  }
}
