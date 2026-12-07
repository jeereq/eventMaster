import { countTenantManagers } from './orgMembershipService';
import { prisma } from '../db';
import { getPlanLimitsForTenant, PlanDefinition, formatPlanPriceFc } from '../config/plansConfig';
import { countTenantEventsForQuota, countTenantGuestsForQuota } from './tenantPeriodService';

export type PlanFeatureKey =
  | 'protocolQr'
  | 'seatNotifications'
  | 'customTemplates'
  | 'customRsvpFields'
  | 'mockupOcr'
  | 'roomThemesFixtures'
  | 'guestPhotoAvatars'
  | 'guestAvatars'
  | 'adminReports';

const ROOM_TYPES_BY_LEVEL: Record<PlanDefinition['roomEditorLevel'], string[]> = {
  basic: ['SIMPLE'],
  standard: ['SIMPLE', 'BANQUET', 'CONFERENCE'],
  advanced: ['SIMPLE', 'BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT'],
  complete: ['SIMPLE', 'BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT', 'CUSTOM'],
};

export interface TenantPlanSnapshot {
  plan: string;
  planName: string;
  features: PlanDefinition;
  usage: {
    events: number;
    totalEvents?: number;
    guests: number;
    totalGuests?: number;
    /** Modèles utilisables (publiés). */
    templates: number;
    /** Modèles en brouillon (hors quota des modèles utilisables). */
    templateDrafts: number;
    rooms: number;
    services: number;
    orgManagers: number;
    periodStart?: string | null;
    periodEnd?: string | null;
    periodLabel?: string;
  };
}

export function planHasFeature(plan: PlanDefinition, feature: PlanFeatureKey): boolean {
  return Boolean(plan[feature]);
}

export function isRoomTypeAllowed(plan: PlanDefinition, roomType: string): boolean {
  const allowed = ROOM_TYPES_BY_LEVEL[plan.roomEditorLevel] || ROOM_TYPES_BY_LEVEL.basic;
  return allowed.includes(roomType);
}

export function allowsRoomBlueprint(plan: PlanDefinition, roomType: string): boolean {
  if (roomType === 'SIMPLE') return true;
  if (roomType === 'CUSTOM') return plan.roomEditorLevel === 'complete';
  return plan.roomEditorLevel !== 'basic';
}

export async function getTenantPlanSnapshot(tenantId: string): Promise<TenantPlanSnapshot | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      // Les éléments archivés (dépassement de forfait) restent consultables mais ne comptent plus.
      _count: {
        select: {
          events: true,
          templates: { where: { archivedAt: null, isDraft: false } },
          rooms: { where: { archivedAt: null } },
          serviceOfferings: { where: { archivedAt: null } },
        },
      },
    },
  });

  if (!tenant) return null;

  const features = getPlanLimitsForTenant(tenant.plan, tenant.accountKind, tenant.pendingPlan);

  const [guestUsage, orgManagers, periodEvents, templateDrafts] = await Promise.all([
    countTenantGuestsForQuota(tenantId),
    countTenantManagers(tenantId),
    countTenantEventsForQuota(tenantId),
    prisma.template.count({ where: { tenantId, archivedAt: null, isDraft: true } }),
  ]);

  return {
    plan: tenant.plan,
    planName: features.name,
    features,
    usage: {
      events: periodEvents,
      totalEvents: tenant._count.events,
      guests: guestUsage.periodGuests,
      totalGuests: guestUsage.totalHistoricalGuests,
      templates: tenant._count.templates,
      templateDrafts,
      rooms: tenant._count.rooms,
      services: tenant._count.serviceOfferings,
      orgManagers: orgManagers + (tenant.managerId ? 1 : 0),
      periodStart: guestUsage.periodStart ? guestUsage.periodStart.toISOString() : null,
      periodEnd: guestUsage.periodEnd ? guestUsage.periodEnd.toISOString() : null,
      periodLabel: guestUsage.periodLabel,
    },
  };
}

export class PlanFeatureError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'PlanFeatureError';
  }
}

export async function assertPlanFeature(tenantId: string, feature: PlanFeatureKey): Promise<PlanDefinition> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  if (!planHasFeature(snapshot.features, feature)) {
    throw new PlanFeatureError(
      `Fonctionnalité non incluse dans votre forfait ${snapshot.planName}. Passez à un forfait supérieur.`,
    );
  }
  return snapshot.features;
}

export async function assertRoomQuota(tenantId: string): Promise<void> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  const max = snapshot.features.maxRooms;
  if (max >= 9999) return;
  if (snapshot.usage.rooms >= max) {
    throw new PlanFeatureError(
      max <= 0
        ? `La création de salles n’est pas incluse dans ${snapshot.planName}. Choisissez un forfait Business (ou supérieur), Salle ou Salle & presta.`
        : `Quota de salles atteint (${max} max pour ${snapshot.planName}). Passez à un forfait supérieur.`,
    );
  }
}

export async function assertServiceQuota(tenantId: string): Promise<void> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  const max = snapshot.features.maxServices;
  if (max >= 9999) return;
  if (snapshot.usage.services >= max) {
    throw new PlanFeatureError(
      max <= 0
        ? `La publication de prestations n’est pas incluse dans ${snapshot.planName}. Choisissez un forfait Business (ou supérieur), Prestataire ou Salle & presta.`
        : `Quota de prestations atteint (${max} max pour ${snapshot.planName}). Passez à un forfait supérieur.`,
    );
  }
}

export async function assertVenueCatalogPublish(tenantId: string): Promise<void> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  const { audience, maxRooms, name } = snapshot.features;
  const isTrial = snapshot.plan === 'FREE' && maxRooms > 0;
  const isCatalogOrB2BPlan = audience === 'VENUE' || audience === 'CATALOG' || audience === 'B2B';
  if ((!isCatalogOrB2BPlan && !isTrial) || maxRooms <= 0) {
    throw new PlanFeatureError(
      `La publication d’une salle au catalogue n’est pas incluse dans ${name}. Choisissez un forfait B2B, Salle ou Salle & presta avec quota de salles.`,
    );
  }
}

export async function assertOrgManagerQuota(tenantId: string, addingManager = true): Promise<void> {
  if (!addingManager) return;
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  const max = snapshot.features.maxOrgManagers;
  if (max >= 9999) return;
  if (snapshot.usage.orgManagers >= max) {
    throw new PlanFeatureError(
      `Quota de managers organisation atteint (${max} max pour ${snapshot.planName}). Passez à un forfait supérieur.`,
    );
  }
}

function blueprintUsesThemesOrFixtures(blueprint: unknown): boolean {
  if (!blueprint || typeof blueprint !== 'object') return false;
  const bp = blueprint as {
    fixtures?: unknown[];
    metadata?: {
      roomThemeId?: string;
      customThemes?: unknown[];
      floorImageUrl?: string | null;
    };
  };
  const themeId = bp.metadata?.roomThemeId;
  if (themeId && themeId !== 'classic') return true;
  if (Array.isArray(bp.metadata?.customThemes) && bp.metadata.customThemes.length > 0) return true;
  if (bp.metadata?.floorImageUrl) return true;
  if (Array.isArray(bp.fixtures) && bp.fixtures.length > 0) return true;
  return false;
}

export async function assertThemesFixturesForBlueprint(tenantId: string, blueprint: unknown) {
  if (!blueprintUsesThemesOrFixtures(blueprint)) return;
  await assertPlanFeature(tenantId, 'roomThemesFixtures');
}

/** Le plan contient-il des invités personnalisés avec photo ? */
export function blueprintUsesGuestPhotos(blueprint: unknown): boolean {
  if (!blueprint || typeof blueprint !== 'object') return false;
  const portraits = (blueprint as { metadata?: { guestPortraits?: unknown } }).metadata?.guestPortraits;
  return Array.isArray(portraits) && portraits.length > 0;
}

export async function assertGuestPhotosForBlueprint(tenantId: string, blueprint: unknown) {
  if (!blueprintUsesGuestPhotos(blueprint)) return;
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  if (!planHasFeature(snapshot.features, 'guestPhotoAvatars')) {
    throw new PlanFeatureError(
      `Les avatars d’invités avec photo ne sont pas inclus dans votre forfait ${snapshot.planName}. Retirez les photos ou passez à un forfait supérieur.`,
    );
  }
}

export async function assertRoomTypeForPlan(tenantId: string, roomType: string): Promise<PlanDefinition> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  if (!isRoomTypeAllowed(snapshot.features, roomType)) {
    throw new PlanFeatureError(
      `Le type de salle « ${roomType} » n'est pas disponible avec le forfait ${snapshot.planName}.`,
    );
  }
  return snapshot.features;
}

export function formatPlanFeaturesResponse(snapshot: TenantPlanSnapshot) {
  const f = snapshot.features;
  return {
    plan: snapshot.plan,
    planName: snapshot.planName,
    audience: f.audience,
    price: f.price,
    description: f.description,
    usage: snapshot.usage,
    limits: {
      maxEvents: f.maxEvents,
      maxGuests: f.maxGuests,
      maxTemplates: f.maxTemplates,
      maxTemplateDrafts: f.maxTemplateDrafts,
      maxRooms: f.maxRooms,
      maxServices: f.maxServices,
      maxOrgManagers: f.maxOrgManagers,
    },
    capabilities: {
      protocolQr: f.protocolQr,
      seatNotifications: f.seatNotifications,
      customTemplates: f.customTemplates,
      customRsvpFields: f.customRsvpFields,
      mockupOcr: f.mockupOcr,
      roomThemesFixtures: f.roomThemesFixtures,
      guestPhotoAvatars: f.guestPhotoAvatars,
      guestAvatars: f.guestAvatars,
      adminReports: f.adminReports,
      roomEditorLevel: f.roomEditorLevel,
      allowedRoomTypes: ROOM_TYPES_BY_LEVEL[f.roomEditorLevel],
      supportLevel: f.supportLevel,
      audience: f.audience,
    },
    formattedLimits: {
      maxEvents: f.maxEvents >= 9999 ? 'Illimité' : String(f.maxEvents),
      maxGuests: f.maxGuests >= 9999 ? 'Illimité' : String(f.maxGuests),
      maxTemplates: f.maxTemplates >= 9999 ? 'Illimité' : String(f.maxTemplates),
      maxTemplateDrafts: f.maxTemplateDrafts >= 9999 ? 'Illimité' : String(f.maxTemplateDrafts),
      maxRooms: f.maxRooms >= 9999 ? 'Illimité' : String(f.maxRooms),
      maxServices: f.maxServices >= 9999 ? 'Illimité' : String(f.maxServices),
      maxOrgManagers: f.maxOrgManagers >= 9999 ? 'Illimité' : String(f.maxOrgManagers),
      price: formatPlanPriceFc(f.monthlyPriceFc),
    },
  };
}
