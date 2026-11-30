import { Response } from 'express';
import { prisma } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { canAccessEvent } from '../services/permissionsService';
import { logAdminAction } from '../services/adminAuditService';
import { eventPayoutRates } from '../services/eventPayoutService';
import {
  COMMISSION_RATE_MAX,
  COMMISSION_RATE_MIN,
  commissionRateToPercent,
  parseAdminCommissionRate,
  resolveEventCommissionRates,
} from '../services/commissionRates';
import { EVENT_COMMISSION_SELECT, eventCommissionRatesFor } from '../services/eventCommissionRates';

const toPercent = (rate: number | null | undefined) =>
  typeof rate === 'number' && Number.isFinite(rate) ? commissionRateToPercent(rate) : null;

function rangePayload() {
  const platform = eventPayoutRates();
  return {
    minPercent: commissionRateToPercent(COMMISSION_RATE_MIN),
    maxPercent: commissionRateToPercent(COMMISSION_RATE_MAX),
    platform: {
      ticketPercent: commissionRateToPercent(platform.ticketRate),
      donationPercent: commissionRateToPercent(platform.donationRate),
    },
  };
}

function effectivePayload(rates: ReturnType<typeof resolveEventCommissionRates>) {
  return {
    ticketPercent: commissionRateToPercent(rates.ticket.rate),
    ticketSource: rates.ticket.source,
    donationPercent: commissionRateToPercent(rates.donation.rate),
    donationSource: rates.donation.source,
  };
}

/** Lit ticketPercent / donationPercent du corps (null = revenir au niveau supérieur). */
function parseBody(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const ticket = parseAdminCommissionRate(b.ticketPercent);
  if (!ticket.ok) return { error: ticket.error };
  const donation = parseAdminCommissionRate(b.donationPercent);
  if (!donation.ok) return { error: donation.error };
  return { ticketCommissionRate: ticket.rate, donationCommissionRate: donation.rate };
}

function requireSuperAdmin(req: AuthenticatedRequest, res: Response): boolean {
  if (req.user?.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Seul l’admin peut régler les commissions.' });
    return false;
  }
  return true;
}

// ── Organisation ────────────────────────────────────────────────────────────

export async function getTenantCommissionRates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const tenant = await prisma.tenant.findUnique({
      where: { id: String(req.params.id) },
      select: { id: true, name: true, ticketCommissionRate: true, donationCommissionRate: true },
    });
    if (!tenant) return res.status(404).json({ error: 'Organisation introuvable.' });
    const rates = resolveEventCommissionRates({ tenant, platform: eventPayoutRates() });
    return res.json({
      ...rangePayload(),
      own: { ticketPercent: toPercent(tenant.ticketCommissionRate), donationPercent: toPercent(tenant.donationCommissionRate) },
      effective: effectivePayload(rates),
    });
  } catch (error) {
    console.error('[Commissions] get tenant', error);
    return res.status(500).json({ error: 'Impossible de charger les commissions.' });
  }
}

export async function updateTenantCommissionRates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const parsed = parseBody(req.body);
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const id = String(req.params.id);
    const before = await prisma.tenant.findUnique({
      where: { id },
      select: { name: true, ticketCommissionRate: true, donationCommissionRate: true },
    });
    if (!before) return res.status(404).json({ error: 'Organisation introuvable.' });
    const tenant = await prisma.tenant.update({
      where: { id },
      data: parsed,
      select: { ticketCommissionRate: true, donationCommissionRate: true },
    });
    await logAdminAction({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'TENANT_COMMISSION_RATES_UPDATED',
      targetType: 'TENANT',
      targetId: id,
      tenantId: id,
      summary: `Commissions de « ${before.name} » : billets ${toPercent(tenant.ticketCommissionRate) ?? 'plateforme'} %, dons ${toPercent(tenant.donationCommissionRate) ?? 'plateforme'} %`,
      metadata: { before, after: tenant },
    });
    const rates = resolveEventCommissionRates({ tenant, platform: eventPayoutRates() });
    return res.json({
      ...rangePayload(),
      own: { ticketPercent: toPercent(tenant.ticketCommissionRate), donationPercent: toPercent(tenant.donationCommissionRate) },
      effective: effectivePayload(rates),
      message: 'Commissions de l’organisation enregistrées. Elles s’appliquent aux prochaines ventes.',
    });
  } catch (error) {
    console.error('[Commissions] update tenant', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer les commissions.' });
  }
}

// ── Événement ───────────────────────────────────────────────────────────────

async function loadEventRow(id: string) {
  return prisma.event.findUnique({
    where: { id },
    select: { id: true, title: true, tenantId: true, ...EVENT_COMMISSION_SELECT },
  });
}

function eventPayload(row: NonNullable<Awaited<ReturnType<typeof loadEventRow>>>) {
  return {
    ...rangePayload(),
    own: { ticketPercent: toPercent(row.ticketCommissionRate), donationPercent: toPercent(row.donationCommissionRate) },
    organization: {
      ticketPercent: toPercent(row.tenant?.ticketCommissionRate),
      donationPercent: toPercent(row.tenant?.donationCommissionRate),
    },
    effective: effectivePayload(eventCommissionRatesFor(row)),
  };
}

export async function getAdminEventCommissionRates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const row = await loadEventRow(String(req.params.id));
    if (!row) return res.status(404).json({ error: 'Événement introuvable.' });
    return res.json(eventPayload(row));
  } catch (error) {
    console.error('[Commissions] get event', error);
    return res.status(500).json({ error: 'Impossible de charger les commissions.' });
  }
}

export async function updateAdminEventCommissionRates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const parsed = parseBody(req.body);
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const id = String(req.params.id);
    const before = await loadEventRow(id);
    if (!before) return res.status(404).json({ error: 'Événement introuvable.' });
    await prisma.event.update({ where: { id }, data: parsed });
    const row = (await loadEventRow(id))!;
    await logAdminAction({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'EVENT_COMMISSION_RATES_UPDATED',
      targetType: 'EVENT',
      targetId: id,
      tenantId: row.tenantId,
      summary: `Commissions de « ${row.title} » : billets ${toPercent(row.ticketCommissionRate) ?? 'organisation'} %, dons ${toPercent(row.donationCommissionRate) ?? 'organisation'} %`,
      metadata: {
        before: { ticket: before.ticketCommissionRate, donation: before.donationCommissionRate },
        after: parsed,
      },
    });
    return res.json({
      ...eventPayload(row),
      message: 'Commissions de l’événement enregistrées. Elles s’appliquent aux prochaines ventes.',
    });
  } catch (error) {
    console.error('[Commissions] update event', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer les commissions.' });
  }
}

// ── Organisateur : lecture seule ────────────────────────────────────────────

export async function getEventCommissionRates(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const eventId = String(req.params.eventId);
    if (!tenantId || !userId) return res.status(403).json({ error: 'Organisation non identifiée.' });
    if (!(await canAccessEvent(userId, tenantId, eventId))) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }
    const row = await loadEventRow(eventId);
    if (!row || row.tenantId !== tenantId) return res.status(404).json({ error: 'Événement introuvable.' });
    const effective = effectivePayload(eventCommissionRatesFor(row));
    return res.json({ ...effective, minPercent: 3, maxPercent: 10 });
  } catch (error) {
    console.error('[Commissions] get organizer event', error);
    return res.status(500).json({ error: 'Impossible de charger les commissions.' });
  }
}
