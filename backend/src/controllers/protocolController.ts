import { Response } from 'express';
import type { Prisma } from '@prisma/client';
import { AuthenticatedRequest } from '../middleware/auth';
import { prisma } from '../db';
import {
  canProtocolGuests,
  canManageGuests,
} from '../services/permissionsService';
import {
  extractGuestIdFromScanPayload,
  findGuestSeatInTablePlan,
} from '../services/commercialService';
import { deliverGuestPlacementIfEligible } from '../services/guestPlacementDeliveryService';
import { assertPlanFeature, PlanFeatureError } from '../services/planFeaturesService';

import { alreadyCheckedInMessage, wrongSessionMessage } from '../services/checkInPolicy';
import { parseOfflineCheckIns, seatLabelsByGuest } from '../services/offlineProtocolSync';
import { resolveSharedProtocolTenant } from '../services/sharedEventProtocolService';
import { parseProtocolListQuery, protocolFilterWhere, protocolSearchWhere } from '../services/protocolListQuery';

/**
 * Organisation dont relève l'événement pour le protocole : celle de l'utilisateur, ou celle
 * de l'organisateur quand l'utilisateur fait partie de la salle réservée et que l'organisateur
 * lui a ouvert l'accès protocole. Le forfait vérifié reste celui de l'organisateur.
 */
async function protocolTenantFor(req: AuthenticatedRequest): Promise<string | undefined> {
  const own = req.user?.tenantId ?? undefined;
  const userId = req.user?.id;
  const eventId = req.params.eventId as string | undefined;
  if (!own || !userId || !eventId) return own;
  return (await resolveSharedProtocolTenant(userId, own, eventId)) ?? own;
}

/** Droit protocole : celui de l'organisation, ou l'accès partagé déjà vérifié par protocolTenantFor. */
async function canProtocolHere(req: AuthenticatedRequest, tenantId: string, eventId: string): Promise<boolean> {
  const userId = req.user?.id;
  if (!userId) return false;
  if (tenantId !== req.user?.tenantId) return true;
  return canProtocolGuests(userId, tenantId, eventId);
}

async function ensureProtocolPlan(tenantId: string) {
  await assertPlanFeature(tenantId, 'protocolQr');
}

function handlePlanError(res: Response, error: unknown) {
  if (error instanceof PlanFeatureError) {
    return res.status(403).json({ error: error.message });
  }
  return null;
}

async function loadGuestForEvent(eventId: string, tenantId: string, guestId: string) {
  const guest = await prisma.guest.findFirst({
    where: { id: guestId, eventId, event: { tenantId } },
    include: {
      protocolNotes: {
        include: { user: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  return guest;
}

function buildGuestProtocolResponse(guest: NonNullable<Awaited<ReturnType<typeof loadGuestForEvent>>>, tablePlan: unknown) {
  const assignedSeat = findGuestSeatInTablePlan(tablePlan, guest.id);
  return {
    ...guest,
    assignedSeat,
  };
}

export async function scanGuest(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = await protocolTenantFor(req);
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;
    const { payload, guestId: rawGuestId } = req.body;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    try {
      await ensureProtocolPlan(tenantId);
    } catch (err) {
      const handled = handlePlanError(res, err);
      if (handled) return handled;
      throw err;
    }

    if (!(await canProtocolHere(req, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès protocole refusé pour cet événement.' });
    }

    const guestId = rawGuestId || extractGuestIdFromScanPayload(payload || '');
    if (!guestId) {
      return res.status(400).json({ error: 'QR code ou identifiant invité invalide.' });
    }

    const event = await prisma.event.findFirst({
      where: { id: eventId, tenantId },
      select: { id: true, title: true, tablePlan: true },
    });
    if (!event) {
      return res.status(404).json({ error: 'Événement introuvable.' });
    }

    const guest = await loadGuestForEvent(eventId, tenantId, guestId);
    if (!guest) {
      // Billet d'une autre séance (cinéma) ou d'un autre événement de l'organisation : on le dit clairement.
      const elsewhere = await prisma.guest.findFirst({
        where: { id: guestId, event: { tenantId } },
        select: {
          firstName: true,
          lastName: true,
          event: { select: { title: true, date: true, filmId: true, film: { select: { title: true } }, room: { select: { name: true } } } },
        },
      });
      if (elsewhere) {
        return res.status(409).json({
          error: wrongSessionMessage({
            name: `${elsewhere.firstName} ${elsewhere.lastName}`.trim(),
            isFilmSession: Boolean(elsewhere.event.filmId),
            // Séance : le titre du film suffit, la date et l'heure suivent dans le message.
            title: elsewhere.event.film?.title ?? elsewhere.event.title,
            date: elsewhere.event.date,
            room: elsewhere.event.room?.name ?? null,
          }),
          code: 'WRONG_SESSION',
        });
      }
      return res.status(404).json({ error: 'Invité introuvable pour cet événement.' });
    }

    return res.json({
      event: { id: event.id, title: event.title },
      guest: buildGuestProtocolResponse(guest, event.tablePlan),
    });
  } catch (error) {
    console.error('scanGuest:', error);
    return res.status(500).json({ error: 'Erreur lors du scan invité.' });
  }
}

export async function checkInGuest(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = await protocolTenantFor(req);
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;
    const guestId = req.params.guestId as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    try {
      await ensureProtocolPlan(tenantId);
    } catch (err) {
      const handled = handlePlanError(res, err);
      if (handled) return handled;
      throw err;
    }

    if (!(await canProtocolHere(req, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès protocole refusé.' });
    }

    const guest = await loadGuestForEvent(eventId, tenantId, guestId);
    if (!guest) {
      return res.status(404).json({ error: 'Invité introuvable.' });
    }

    if (guest.rsvp !== 'ACCEPTED') {
      const rsvpHint =
        guest.rsvp === 'PENDING'
          ? 'Réponse encore en attente : orientez l\'invité vers son lien pour confirmer, puis réessayez le check-in.'
          : guest.rsvp === 'DECLINED'
            ? 'Cet invité a décliné l\'invitation — check-in impossible.'
            : 'Cet invité n\'a pas confirmé sa présence (Présence non confirmée).';
      return res.status(400).json({
        error: rsvpHint,
        guest: { id: guest.id, rsvp: guest.rsvp },
      });
    }

    // Validation atomique : un QR ne passe qu'une fois, même scanné au même instant à deux portes.
    const claimed = await prisma.guest.updateMany({
      where: { id: guestId, eventId, checkedInAt: null },
      data: {
        checkedInAt: new Date(),
        checkedInByUserId: userId,
      },
    });
    if (claimed.count === 0) {
      const previous = await prisma.guest.findUnique({
        where: { id: guestId },
        select: { checkedInAt: true, checkedInBy: { select: { name: true } } },
      });
      return res.status(409).json({
        error: alreadyCheckedInMessage(previous?.checkedInAt ?? null, previous?.checkedInBy?.name ?? null),
        code: 'ALREADY_CHECKED_IN',
        alreadyCheckedIn: true,
        checkedInAt: previous?.checkedInAt ?? null,
        checkedInByName: previous?.checkedInBy?.name ?? null,
      });
    }
    const updated = await prisma.guest.findUniqueOrThrow({ where: { id: guestId } });

    // Le placement (PDF, GPS) part en arrière-plan : la porte n'attend pas l'envoi des messages.
    void deliverGuestPlacementIfEligible({ guestId, eventId, tenantId })
      .then((delivery) => {
        if (delivery.skippedReason === 'delivery_failed') {
          console.warn('[Protocol] Placement non envoyé pour', guestId);
        }
      })
      .catch((err) => console.error('[Protocol] Envoi du placement', err));

    return res.json({
      message: `${guest.firstName} ${guest.lastName} authentifié avec succès.`,
      guest: updated,
      placementDelivery: { pending: true },
    });
  } catch (error) {
    console.error('checkInGuest:', error);
    return res.status(500).json({ error: 'Erreur lors de la confirmation de présence.' });
  }
}

export async function verifyGuestSeat(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = await protocolTenantFor(req);
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;
    const guestId = req.params.guestId as string;
    const { tableId, seatIndex } = req.body;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    try {
      await ensureProtocolPlan(tenantId);
    } catch (err) {
      const handled = handlePlanError(res, err);
      if (handled) return handled;
      throw err;
    }

    if (!(await canProtocolHere(req, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès protocole refusé.' });
    }

    const event = await prisma.event.findFirst({
      where: { id: eventId, tenantId },
      select: { title: true, date: true, location: true, tablePlan: true },
    });
    if (!event) {
      return res.status(404).json({ error: 'Événement introuvable.' });
    }

    const guest = await loadGuestForEvent(eventId, tenantId, guestId);
    if (!guest) {
      return res.status(404).json({ error: 'Invité introuvable.' });
    }

    const assigned = findGuestSeatInTablePlan(event.tablePlan, guestId);
    let seatMatch = true;
    let mismatchReason: string | null = null;

    if (!assigned) {
      seatMatch = false;
      mismatchReason = 'Aucun siège assigné à cet invité dans le plan de table.';
    } else if (tableId !== undefined && assigned.tableId !== tableId) {
      seatMatch = false;
      mismatchReason = `Siège attendu : ${assigned.tableName}, pas la table scannée.`;
    } else if (seatIndex !== undefined && assigned.seatIndex !== Number(seatIndex)) {
      seatMatch = false;
      mismatchReason = `Siège attendu n°${assigned.seatIndex + 1}, pas le n°${Number(seatIndex) + 1}.`;
    }

    const updated = await prisma.guest.update({
      where: { id: guestId },
      data: {
        seatVerified: seatMatch,
        seatVerifiedAt: new Date(),
        seatVerifiedByUserId: userId,
      },
    });

    let placementDelivery: Awaited<ReturnType<typeof deliverGuestPlacementIfEligible>> | null = null;

    if (seatMatch && assigned) {
      placementDelivery = await deliverGuestPlacementIfEligible({
        guestId,
        eventId,
        tenantId,
      });

      if (placementDelivery.delivered) {
        console.log(
          '[Protocol] Placement envoyé:',
          placementDelivery.notification?.channels.join(', '),
        );
      } else if (placementDelivery.skippedReason === 'delivery_failed') {
        console.warn('[Protocol] Notification placement non envoyée:', placementDelivery.notification?.errors);
      }
    }

    const baseMessage = seatMatch
      ? 'Siège confirmé : l\'invité est bien à sa place.'
      : mismatchReason || 'Siège non conforme.';

    const notificationHint =
      seatMatch && placementDelivery?.delivered && placementDelivery.notification?.channels.length
        ? ` Notification envoyée (${placementDelivery.notification.channels.join(', ')}).`
        : seatMatch && placementDelivery?.skippedReason === 'forfait'
          ? ' Le PDF et le GPS de placement ne sont pas inclus dans votre forfait (Premium ou supérieur requis).'
          : seatMatch && placementDelivery?.skippedReason === 'delivery_failed'
            ? ' Notification non envoyée (coordonnées invité manquantes ou erreur d\'envoi).'
            : '';

    return res.json({
      message: baseMessage + notificationHint,
      seatMatch,
      assignedSeat: assigned,
      guest: updated,
      notification: placementDelivery?.notification
        ? {
            sent: placementDelivery.notification.sent,
            channels: placementDelivery.notification.channels,
            errors: placementDelivery.notification.errors,
          }
        : undefined,
      placementDelivery,
    });
  } catch (error) {
    console.error('verifyGuestSeat:', error);
    return res.status(500).json({ error: 'Erreur lors de la vérification du siège.' });
  }
}

export async function addGuestProtocolNote(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = await protocolTenantFor(req);
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;
    const guestId = req.params.guestId as string;
    const { content } = req.body;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    try {
      await ensureProtocolPlan(tenantId);
    } catch (err) {
      const handled = handlePlanError(res, err);
      if (handled) return handled;
      throw err;
    }

    if (!(await canProtocolHere(req, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès protocole refusé.' });
    }

    if (!content || !String(content).trim()) {
      return res.status(400).json({ error: 'Le commentaire est requis.' });
    }

    const guest = await loadGuestForEvent(eventId, tenantId, guestId);
    if (!guest) {
      return res.status(404).json({ error: 'Invité introuvable.' });
    }

    const note = await prisma.guestProtocolNote.create({
      data: {
        guestId,
        userId,
        content: String(content).trim(),
      },
      include: { user: { select: { id: true, name: true } } },
    });

    return res.status(201).json({ message: 'Commentaire enregistré.', note });
  } catch (error) {
    console.error('addGuestProtocolNote:', error);
    return res.status(500).json({ error: 'Erreur lors de l\'ajout du commentaire.' });
  }
}

export async function getGuestProtocolNotes(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = await protocolTenantFor(req);
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;
    const guestId = req.params.guestId as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const canRead =
      (await canProtocolHere(req, tenantId, eventId)) ||
      (await canManageGuests(userId, tenantId, eventId));

    if (!canRead) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const notes = await prisma.guestProtocolNote.findMany({
      where: { guestId, guest: { eventId, event: { tenantId } } },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return res.json(notes);
  } catch (error) {
    console.error('getGuestProtocolNotes:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des commentaires.' });
  }
}

export async function listProtocolGuests(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = await protocolTenantFor(req);
    const userId = req.user?.id;
    const eventId = req.params.eventId as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    try {
      await ensureProtocolPlan(tenantId);
    } catch (err) {
      const handled = handlePlanError(res, err);
      if (handled) return handled;
      throw err;
    }

    if (!(await canProtocolHere(req, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès protocole refusé.' });
    }

    const event = await prisma.event.findFirst({
      where: { id: eventId, tenantId },
      select: { tablePlan: true },
    });
    if (!event) {
      return res.status(404).json({ error: 'Événement introuvable.' });
    }

    const include = {
      protocolNotes: {
        include: { user: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' as const },
        take: 3,
      },
    };
    const withSeat = <T extends { id: string }>(g: T) => ({
      ...g,
      assignedSeat: findGuestSeatInTablePlan(event.tablePlan, g.id),
    });

    // Sans « limit » : liste complète (ancien format, gardé pour compatibilité).
    if (req.query.limit === undefined) {
      const guests = await prisma.guest.findMany({ where: { eventId }, include, orderBy: { lastName: 'asc' } });
      return res.json(guests.map(withSeat));
    }

    const page = parseProtocolListQuery(req.query);
    const base: Prisma.GuestWhereInput = { eventId };
    const where: Prisma.GuestWhereInput = page.q
      ? { ...base, AND: protocolSearchWhere(page.q) }
      : { ...base, ...protocolFilterWhere(page.filter) };

    const [items, total, expected, checkedIn, pending, all] = await Promise.all([
      prisma.guest.findMany({
        where,
        include,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        skip: page.offset,
        take: page.limit,
      }),
      prisma.guest.count({ where }),
      prisma.guest.count({ where: { ...base, ...protocolFilterWhere('expected') } }),
      prisma.guest.count({ where: { ...base, ...protocolFilterWhere('in') } }),
      prisma.guest.count({ where: { ...base, ...protocolFilterWhere('pending') } }),
      prisma.guest.count({ where: base }),
    ]);

    return res.json({
      items: items.map(withSeat),
      total,
      offset: page.offset,
      limit: page.limit,
      hasMore: page.offset + items.length < total,
      counts: { expected, in: checkedIn, pending, all },
    });
  } catch (error) {
    console.error('listProtocolGuests:', error);
    return res.status(500).json({ error: 'Erreur lors du chargement des invités.' });
  }
}

/** Contrôles communs aux routes du protocole hors connexion. */
async function protocolGate(req: AuthenticatedRequest, res: Response) {
  const tenantId = await protocolTenantFor(req);
  const userId = req.user?.id;
  const eventId = req.params.eventId as string;
  if (!tenantId || !userId) {
    res.status(403).json({ error: 'Organisation non identifiée.' });
    return null;
  }
  try {
    await ensureProtocolPlan(tenantId);
  } catch (err) {
    if (handlePlanError(res, err)) return null;
    throw err;
  }
  if (!(await canProtocolHere(req, tenantId, eventId))) {
    res.status(403).json({ error: 'Accès protocole refusé.' });
    return null;
  }
  const event = await prisma.event.findFirst({
    where: { id: eventId, tenantId },
    select: { id: true, title: true, tablePlan: true },
  });
  if (!event) {
    res.status(404).json({ error: 'Événement introuvable.' });
    return null;
  }
  return { tenantId, userId, event };
}

/**
 * Liste compacte de tous les invités, à télécharger avant l'ouverture des portes.
 * Ligne : [id, prénom, nom, rsvp, arrivé à (ISO) ou null, catégorie, place].
 */
export async function getProtocolOfflineSnapshot(req: AuthenticatedRequest, res: Response) {
  try {
    const gate = await protocolGate(req, res);
    if (!gate) return;
    const seats = seatLabelsByGuest(gate.event.tablePlan);
    const guests = await prisma.guest.findMany({
      where: { eventId: gate.event.id },
      select: { id: true, firstName: true, lastName: true, rsvp: true, checkedInAt: true, category: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      eventId: gate.event.id,
      title: gate.event.title,
      generatedAt: new Date().toISOString(),
      guests: guests.map((g) => [
        g.id,
        g.firstName,
        g.lastName,
        g.rsvp,
        g.checkedInAt ? g.checkedInAt.toISOString() : null,
        g.category ?? null,
        seats.get(g.id) ?? null,
      ]),
    });
  } catch (error) {
    console.error('getProtocolOfflineSnapshot:', error);
    return res.status(500).json({ error: 'Impossible de préparer la liste hors connexion.' });
  }
}

/**
 * Reçoit les entrées validées sans réseau. Chaque invité n'entre qu'une fois :
 * si une autre porte l'a déjà validé, l'entrée est signalée comme doublon.
 */
export async function syncProtocolOfflineCheckIns(req: AuthenticatedRequest, res: Response) {
  try {
    const gate = await protocolGate(req, res);
    if (!gate) return;
    const parsed = parseOfflineCheckIns(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const ids = parsed.items.map((i) => i.guestId);
    const known = await prisma.guest.findMany({
      where: { eventId: gate.event.id, id: { in: ids } },
      select: { id: true, rsvp: true },
    });
    const rsvpById = new Map(known.map((g) => [g.id, g.rsvp]));

    const accepted: string[] = [];
    const duplicates: string[] = [];
    const rejected: Array<{ guestId: string; reason: 'unknown' | 'not_accepted' }> = [];
    for (const item of parsed.items) {
      const rsvp = rsvpById.get(item.guestId);
      if (!rsvp) {
        rejected.push({ guestId: item.guestId, reason: 'unknown' });
        continue;
      }
      if (rsvp !== 'ACCEPTED') {
        rejected.push({ guestId: item.guestId, reason: 'not_accepted' });
        continue;
      }
      const claimed = await prisma.guest.updateMany({
        where: { id: item.guestId, eventId: gate.event.id, checkedInAt: null },
        data: { checkedInAt: item.at, checkedInByUserId: gate.userId },
      });
      (claimed.count === 1 ? accepted : duplicates).push(item.guestId);
    }

    const duplicateRows = duplicates.length
      ? await prisma.guest.findMany({
          where: { id: { in: duplicates } },
          select: { id: true, firstName: true, lastName: true, checkedInAt: true, checkedInBy: { select: { name: true } } },
        })
      : [];

    return res.json({
      accepted,
      duplicates: duplicateRows.map((g) => ({
        guestId: g.id,
        name: `${g.firstName} ${g.lastName}`.trim(),
        checkedInAt: g.checkedInAt,
        checkedInByName: g.checkedInBy?.name ?? null,
      })),
      rejected,
    });
  } catch (error) {
    console.error('syncProtocolOfflineCheckIns:', error);
    return res.status(500).json({ error: 'Synchronisation impossible.' });
  }
}
