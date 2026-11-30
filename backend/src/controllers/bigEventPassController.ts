import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { canAccessEvent } from '../services/permissionsService';
import { logAdminAction } from '../services/adminAuditService';
import { notifyPlatformStaff, notifyTenantOperators } from '../services/platformNotificationService';
import { PLATFORM_NOTIFICATION_TYPE } from '../config/platformNotificationTypes';
import {
  BIG_EVENT_PASS_MAX_CUSTOM,
  BIG_EVENT_PASS_MAX_STANDARD,
  BIG_EVENT_PASS_MIN,
  BIG_EVENT_PASS_TIERS,
  clampTicketsTotalToPass,
  parseBigEventCapacity,
  passTierFor,
} from '../config/bigEventPass';

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const EVENT_PASS_SELECT = {
  id: true,
  title: true,
  tenantId: true,
  ticketsTotal: true,
  bigEventCapacity: true,
  bigEventActivatedAt: true,
  bigEventPassRequest: true,
  tenant: { select: { name: true } },
} as const;

type PassRequest = { capacity: number; message: string | null; requestedAt: string; requestedById: string | null };

function readRequest(value: unknown): PassRequest | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.capacity !== 'number') return null;
  return {
    capacity: v.capacity,
    message: typeof v.message === 'string' ? v.message : null,
    requestedAt: typeof v.requestedAt === 'string' ? v.requestedAt : '',
    requestedById: typeof v.requestedById === 'string' ? v.requestedById : null,
  };
}

async function loadEvent(id: string) {
  return prisma.event.findUnique({ where: { id }, select: EVENT_PASS_SELECT });
}

function payload(row: NonNullable<Awaited<ReturnType<typeof loadEvent>>>) {
  const request = readRequest(row.bigEventPassRequest);
  return {
    tiers: BIG_EVENT_PASS_TIERS,
    minCapacity: BIG_EVENT_PASS_MIN,
    maxStandard: BIG_EVENT_PASS_MAX_STANDARD,
    maxCustom: BIG_EVENT_PASS_MAX_CUSTOM,
    active: row.bigEventCapacity != null,
    capacity: row.bigEventCapacity,
    activatedAt: row.bigEventActivatedAt,
    ticketsTotal: row.ticketsTotal,
    request: request
      ? { ...request, tier: passTierFor(request.capacity), onQuote: request.capacity > BIG_EVENT_PASS_MAX_STANDARD }
      : null,
  };
}

// ── Organisateur ────────────────────────────────────────────────────────────

async function organizerEvent(req: AuthenticatedRequest, res: Response) {
  const tenantId = req.user?.tenantId;
  const userId = req.user?.id;
  const eventId = String(req.params.eventId);
  if (!tenantId || !userId) {
    res.status(403).json({ error: 'Organisation non identifiée.' });
    return null;
  }
  if (!(await canAccessEvent(userId, tenantId, eventId))) {
    res.status(403).json({ error: 'Accès refusé.' });
    return null;
  }
  const row = await loadEvent(eventId);
  if (!row || row.tenantId !== tenantId) {
    res.status(404).json({ error: 'Événement introuvable.' });
    return null;
  }
  return row;
}

export async function getBigEventPass(req: AuthenticatedRequest, res: Response) {
  try {
    const row = await organizerEvent(req, res);
    if (!row) return;
    return res.json(payload(row));
  } catch (error) {
    console.error('[Pass grand événement] get', error);
    return res.status(500).json({ error: 'Impossible de charger le pass.' });
  }
}

export async function requestBigEventPass(req: AuthenticatedRequest, res: Response) {
  try {
    const row = await organizerEvent(req, res);
    if (!row) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const parsed = parseBigEventCapacity(body.capacity);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    if (parsed.capacity == null) return res.status(400).json({ error: 'Indiquez le nombre de places souhaité.' });
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) || null : null;
    const request: PassRequest = {
      capacity: parsed.capacity,
      message,
      requestedAt: new Date().toISOString(),
      requestedById: req.user?.id ?? null,
    };
    const updated = await prisma.event.update({
      where: { id: row.id },
      data: { bigEventPassRequest: request },
      select: EVENT_PASS_SELECT,
    });
    const onQuote = parsed.capacity > BIG_EVENT_PASS_MAX_STANDARD;
    const tier = passTierFor(parsed.capacity);
    const places = parsed.capacity.toLocaleString('fr-FR');
    void notifyPlatformStaff({
      type: PLATFORM_NOTIFICATION_TYPE.BIG_EVENT_PASS_REQUEST,
      title: `Pass Grand événement — ${row.tenant?.name || 'Organisation'}`,
      message: onQuote
        ? `« ${row.title} » : ${places} places demandées, sur devis. À contacter.`
        : `« ${row.title} » : ${places} places (pass ${tier!.capacity.toLocaleString('fr-FR')}). À activer après paiement.`,
      metadata: {
        tenantId: row.tenantId,
        eventId: row.id,
        capacity: parsed.capacity,
        onQuote,
        href: `${FRONTEND_URL}/dashboard/admin/events`,
      },
      includeCommercials: true,
    }).catch((err) => console.error('[Pass grand événement] notify', err));
    return res.status(201).json({
      ...payload(updated),
      message: onQuote
        ? 'Demande envoyée. Au-delà de 20 000 places, notre équipe vous contacte pour un devis.'
        : 'Demande envoyée. Le pass sera activé par notre équipe après paiement.',
    });
  } catch (error) {
    console.error('[Pass grand événement] request', error);
    return res.status(500).json({ error: 'Impossible d’envoyer la demande.' });
  }
}

// ── Admin ───────────────────────────────────────────────────────────────────

export async function getAdminBigEventPass(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') return res.status(403).json({ error: 'Accès refusé.' });
    const row = await loadEvent(String(req.params.id));
    if (!row) return res.status(404).json({ error: 'Événement introuvable.' });
    return res.json(payload(row));
  } catch (error) {
    console.error('[Pass grand événement] admin get', error);
    return res.status(500).json({ error: 'Impossible de charger le pass.' });
  }
}

/** Active (capacity), modifie ou retire (capacity null) le pass d'un événement. */
export async function updateAdminBigEventPass(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') return res.status(403).json({ error: 'Seul l’admin peut activer un pass.' });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const parsed = parseBigEventCapacity(body.capacity);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const id = String(req.params.id);
    const before = await loadEvent(id);
    if (!before) return res.status(404).json({ error: 'Événement introuvable.' });
    const capacity = parsed.capacity;
    const row = await prisma.event.update({
      where: { id },
      data: {
        bigEventCapacity: capacity,
        bigEventActivatedAt: capacity == null ? null : before.bigEventActivatedAt ?? new Date(),
        ticketsTotal: capacity == null ? before.ticketsTotal : clampTicketsTotalToPass(before.ticketsTotal, capacity),
        ...(capacity != null ? { bigEventPassRequest: Prisma.DbNull } : {}),
      },
      select: EVENT_PASS_SELECT,
    });
    await logAdminAction({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: capacity == null ? 'EVENT_BIG_PASS_REMOVED' : 'EVENT_BIG_PASS_ACTIVATED',
      targetType: 'EVENT',
      targetId: id,
      tenantId: row.tenantId,
      summary:
        capacity == null
          ? `Pass Grand événement retiré de « ${row.title} »`
          : `Pass Grand événement de « ${row.title} » : ${capacity.toLocaleString('fr-FR')} places`,
      metadata: { before: before.bigEventCapacity, after: capacity },
    });
    if (capacity != null && before.bigEventCapacity !== capacity && row.tenantId) {
      void notifyTenantOperators(row.tenantId, {
        type: PLATFORM_NOTIFICATION_TYPE.BIG_EVENT_PASS_ACTIVATED,
        title: `Pass Grand événement activé — ${row.title}`,
        message: `Jusqu’à ${capacity.toLocaleString('fr-FR')} billets, hors quota mensuel d’invités.`,
        metadata: { eventId: row.id, capacity, href: `${FRONTEND_URL}/dashboard/events/${row.id}` },
      }).catch((err) => console.error('[Pass grand événement] notify tenant', err));
    }
    return res.json({
      ...payload(row),
      message:
        capacity == null
          ? 'Pass retiré. Les billets comptent de nouveau dans le quota du forfait.'
          : 'Pass activé. Les billets de cet événement ne comptent plus dans le quota du forfait.',
    });
  } catch (error) {
    console.error('[Pass grand événement] admin update', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer le pass.' });
  }
}
