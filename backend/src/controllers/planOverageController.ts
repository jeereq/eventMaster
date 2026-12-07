import { Response } from 'express';
import { prisma } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { resolveOrgAccess } from '../services/permissionsService';
import { getTenantPlanSnapshot, suggestUpgradeForSnapshot } from '../services/planFeaturesService';
import { planUpgradeErrorBody } from '../services/planUpgradeAdvisor';
import { excessCount, parseOverageKind, unarchiveError, type OverageKind } from '../services/planOveragePolicy';
import { isUnlimitedQuota } from '../config/quotaLimits';
import { listTenantMembers } from '../services/orgMembershipService';

const LABELS: Record<OverageKind, string> = { rooms: 'salles', services: 'prestations', templates: 'modèles' };

async function ownerOrBilling(req: AuthenticatedRequest, res: Response): Promise<{ tenantId: string; userId: string } | null> {
  const tenantId = req.user?.tenantId;
  const userId = req.user?.id;
  if (!tenantId || !userId) {
    res.status(403).json({ error: 'Organisation non identifiée.' });
    return null;
  }
  const access = await resolveOrgAccess(userId, tenantId);
  if (!access.isOwner && !access.canViewBilling) {
    res.status(403).json({ error: 'Seul le propriétaire gère le dépassement du forfait.' });
    return null;
  }
  return { tenantId, userId };
}

/**
 * GET /billing/overage : ce qui dépasse le forfait actuel, élément par élément,
 * pour choisir quoi archiver (salles, prestations, modèles) ou quels managers repasser en protocole.
 */
export async function getPlanOverage(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await ownerOrBilling(req, res);
    if (!ctx) return;
    const { tenantId } = ctx;
    const snapshot = await getTenantPlanSnapshot(tenantId);
    if (!snapshot) return res.status(404).json({ error: 'Organisation introuvable.' });
    const { features, usage } = snapshot;

    const [rooms, services, templates, managers, tenant] = await Promise.all([
      prisma.organizationRoom.findMany({
        where: { tenantId },
        orderBy: [{ archivedAt: 'asc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          name: true,
          archivedAt: true,
          createdAt: true,
          venueListing: { select: { isPublic: true } },
          _count: { select: { events: true } },
        },
      }),
      prisma.serviceOffering.findMany({
        where: { tenantId },
        orderBy: [{ archivedAt: 'asc' }, { createdAt: 'desc' }],
        select: { id: true, title: true, archivedAt: true, createdAt: true, isPublic: true },
      }),
      // Les brouillons ne comptent pas dans le quota de modèles utilisables.
      prisma.template.findMany({
        where: { tenantId, isDraft: false },
        orderBy: [{ archivedAt: 'asc' }, { createdAt: 'desc' }],
        select: { id: true, name: true, archivedAt: true, createdAt: true },
      }),
      listTenantMembers(tenantId, ['MANAGER']),
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { managerId: true } }),
    ]);

    const category = (key: OverageKind, used: number, max: number, items: Array<Record<string, unknown>>) => ({
      key,
      label: LABELS[key],
      used,
      max: isUnlimitedQuota(max) ? null : max,
      excess: excessCount(used, max),
      items,
    });

    return res.json({
      planName: snapshot.planName,
      categories: [
        category(
          'rooms',
          usage.rooms,
          features.maxRooms,
          rooms.map((r) => ({
            id: r.id,
            name: r.name,
            archivedAt: r.archivedAt,
            detail: [r._count.events ? `${r._count.events} événement${r._count.events > 1 ? 's' : ''}` : null, r.venueListing?.isPublic ? 'au catalogue' : null]
              .filter(Boolean)
              .join(' · ') || null,
          })),
        ),
        category(
          'services',
          usage.services,
          features.maxServices,
          services.map((s) => ({ id: s.id, name: s.title, archivedAt: s.archivedAt, detail: s.isPublic ? 'au catalogue' : null })),
        ),
        category(
          'templates',
          usage.templates,
          features.maxTemplates,
          templates.map((t) => ({ id: t.id, name: t.name, archivedAt: t.archivedAt, detail: null })),
        ),
      ],
      managers: {
        used: usage.orgManagers,
        max: isUnlimitedQuota(features.maxOrgManagers) ? null : features.maxOrgManagers,
        excess: excessCount(usage.orgManagers, features.maxOrgManagers),
        items: managers
          .filter((m) => m.id !== tenant?.managerId)
          .map((m) => ({ id: m.id, name: m.name, email: m.email })),
      },
    });
  } catch (error) {
    console.error('getPlanOverage:', error);
    return res.status(500).json({ error: 'Impossible de charger le dépassement du forfait.' });
  }
}

/** POST /billing/overage/:kind/:id/archive et /unarchive */
export async function setOverageArchive(req: AuthenticatedRequest, res: Response) {
  try {
    const ctx = await ownerOrBilling(req, res);
    if (!ctx) return;
    const { tenantId } = ctx;
    const kind = parseOverageKind(req.params.kind);
    const id = String(req.params.id || '');
    const archive = req.path.endsWith('/archive');
    if (!kind || !id) return res.status(400).json({ error: 'Élément invalide.' });

    if (!archive) {
      const snapshot = await getTenantPlanSnapshot(tenantId);
      if (!snapshot) return res.status(404).json({ error: 'Organisation introuvable.' });
      const active = kind === 'rooms' ? snapshot.usage.rooms : kind === 'services' ? snapshot.usage.services : snapshot.usage.templates;
      const max = kind === 'rooms' ? snapshot.features.maxRooms : kind === 'services' ? snapshot.features.maxServices : snapshot.features.maxTemplates;
      const refusal = unarchiveError(active, max, LABELS[kind]);
      if (refusal) {
        return res
          .status(403)
          .json(planUpgradeErrorBody(refusal, suggestUpgradeForSnapshot(snapshot, { kind: 'quota', quota: kind, needed: active + 1 })));
      }
    }

    const archivedAt = archive ? new Date() : null;
    if (kind === 'rooms') {
      const room = await prisma.organizationRoom.findFirst({ where: { id, tenantId }, select: { id: true } });
      if (!room) return res.status(404).json({ error: 'Salle introuvable.' });
      await prisma.$transaction([
        prisma.organizationRoom.update({ where: { id }, data: { archivedAt } }),
        // Une salle archivée quitte le catalogue ; à la réactivation, on la republie à la main.
        ...(archive ? [prisma.venueListing.updateMany({ where: { roomId: id }, data: { isPublic: false } })] : []),
      ]);
    } else if (kind === 'services') {
      const service = await prisma.serviceOffering.findFirst({ where: { id, tenantId }, select: { id: true } });
      if (!service) return res.status(404).json({ error: 'Prestation introuvable.' });
      await prisma.serviceOffering.update({ where: { id }, data: { archivedAt, ...(archive ? { isPublic: false } : {}) } });
    } else {
      const template = await prisma.template.findFirst({ where: { id, tenantId, isDraft: false }, select: { id: true } });
      if (!template) return res.status(404).json({ error: 'Modèle introuvable.' });
      await prisma.template.update({ where: { id }, data: { archivedAt } });
    }

    return res.json({
      message: archive
        ? 'Archivé : l’élément reste consultable mais ne compte plus dans votre forfait.'
        : 'Réactivé. Pensez à le republier au catalogue si besoin.',
    });
  } catch (error) {
    console.error('setOverageArchive:', error);
    return res.status(500).json({ error: 'Action impossible pour le moment.' });
  }
}
