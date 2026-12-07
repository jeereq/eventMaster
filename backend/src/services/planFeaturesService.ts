import { countTenantManagers } from './orgMembershipService';
import { prisma } from '../db';
import {
  formatPlanPriceFc,
  getPlanLimitsForTenant,
  PlanDefinition,
  planAllowsCinema,
  tenantCanPublishEvents,
} from '../config/plansConfig';
import { countTenantEventsForQuota, countTenantGuestsForQuota } from './tenantPeriodService';
import {
  EDITOR_LEVEL_ORDER,
  PLAN_UPGRADE_REQUIRED_CODE,
  ROOM_TYPES_BY_EDITOR_LEVEL,
  suggestPlanUpgrade,
  withUpgradeHint,
  type PlanQuotaKind,
  type PlanRequirement,
  type PlanUpgradeSuggestion,
} from './planUpgradeAdvisor';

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

const ROOM_TYPES_BY_LEVEL = ROOM_TYPES_BY_EDITOR_LEVEL;

export interface TenantPlanSnapshot {
  plan: string;
  planName: string;
  accountKind?: string | null;
  pendingPlan?: string | null;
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
    accountKind: tenant.accountKind,
    pendingPlan: tenant.pendingPlan,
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
  /** Forfait le moins cher qui permet l'action (absent si l'organisation est introuvable). */
  upgrade: PlanUpgradeSuggestion | null;
  constructor(message: string, upgrade: PlanUpgradeSuggestion | null = null) {
    super(withUpgradeHint(message, upgrade));
    this.name = 'PlanFeatureError';
    this.upgrade = upgrade;
  }

  /** Corps JSON de la réponse 403 : message, code et forfait conseillé. */
  toResponseBody() {
    return this.upgrade
      ? { error: this.message, code: PLAN_UPGRADE_REQUIRED_CODE, upgrade: this.upgrade }
      : { error: this.message };
  }
}

/** Réponse 403 pour une `PlanFeatureError` ; renvoie false pour toute autre erreur. */
export function sendPlanFeatureError(err: unknown, res: { status: (code: number) => { json: (body: unknown) => unknown } }): boolean {
  if (!(err instanceof PlanFeatureError)) return false;
  res.status(err.statusCode).json(err.toResponseBody());
  return true;
}

function snapshotUsage(snapshot: TenantPlanSnapshot): Record<PlanQuotaKind, number> {
  return {
    events: snapshot.usage.events,
    guests: snapshot.usage.guests,
    templates: snapshot.usage.templates,
    rooms: snapshot.usage.rooms,
    services: snapshot.usage.services,
    orgManagers: snapshot.usage.orgManagers,
  };
}

/** Forfait le moins cher qui permet l'action, pour cette organisation. */
export function suggestUpgradeForSnapshot(
  snapshot: TenantPlanSnapshot,
  requirement: PlanRequirement,
): PlanUpgradeSuggestion {
  return suggestPlanUpgrade(
    { plan: snapshot.plan, accountKind: snapshot.accountKind, usage: snapshotUsage(snapshot) },
    requirement,
  );
}

/** Même chose en relisant l'organisation (contrôles faits hors du snapshot). */
export async function suggestUpgradeForTenant(
  tenantId: string,
  requirement: PlanRequirement,
): Promise<PlanUpgradeSuggestion | null> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  return snapshot ? suggestUpgradeForSnapshot(snapshot, requirement) : null;
}

/** Erreur de forfait accompagnée du forfait conseillé. */
export async function planFeatureErrorFor(
  tenantId: string,
  requirement: PlanRequirement,
  message: string,
): Promise<PlanFeatureError> {
  return new PlanFeatureError(message, await suggestUpgradeForTenant(tenantId, requirement));
}

const FEATURE_LOCKED_MESSAGES: Record<PlanFeatureKey, string> = {
  protocolQr: 'Le protocole QR (accueil le jour J) n’est pas inclus',
  seatNotifications: 'L’envoi automatique du placement (PDF, place, GPS) n’est pas inclus',
  customTemplates: 'Les modèles d’invitation personnalisés ne sont pas inclus',
  customRsvpFields: 'Les champs de réponse sur mesure ne sont pas inclus',
  mockupOcr: 'L’import de maquette avec reconnaissance du texte (OCR) n’est pas inclus',
  roomThemesFixtures: 'Les thèmes, sols et décors de salle ne sont pas inclus',
  guestPhotoAvatars: 'Les avatars d’invités avec photo ne sont pas inclus',
  guestAvatars: 'Les invités simulés dans la salle ne sont pas inclus',
  adminReports: 'Les rapports et analyses détaillés ne sont pas inclus',
};

export async function assertPlanFeature(tenantId: string, feature: PlanFeatureKey): Promise<PlanDefinition> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  if (!planHasFeature(snapshot.features, feature)) {
    throw new PlanFeatureError(
      `${FEATURE_LOCKED_MESSAGES[feature]} dans votre forfait ${snapshot.planName}.`,
      suggestUpgradeForSnapshot(snapshot, { kind: 'feature', feature }),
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
        ? `La création de salles n’est pas incluse dans ${snapshot.planName}.`
        : `Quota de salles atteint (${max} max pour ${snapshot.planName}).`,
      suggestUpgradeForSnapshot(snapshot, { kind: 'quota', quota: 'rooms', needed: snapshot.usage.rooms + 1 }),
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
        ? `La publication de prestations n’est pas incluse dans ${snapshot.planName}.`
        : `Quota de prestations atteint (${max} max pour ${snapshot.planName}).`,
      suggestUpgradeForSnapshot(snapshot, { kind: 'quota', quota: 'services', needed: snapshot.usage.services + 1 }),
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
      `La publication d’une salle au catalogue n’est pas incluse dans ${name}.`,
      suggestUpgradeForSnapshot(snapshot, { kind: 'venueCatalog' }),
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
      `Quota de managers organisation atteint (${max} max pour ${snapshot.planName}).`,
      suggestUpgradeForSnapshot(snapshot, {
        kind: 'quota',
        quota: 'orgManagers',
        needed: snapshot.usage.orgManagers + 1,
      }),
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
      `Les avatars d’invités avec photo ne sont pas inclus dans votre forfait ${snapshot.planName}. Retirez les photos, ou changez de forfait.`,
      suggestUpgradeForSnapshot(snapshot, { kind: 'feature', feature: 'guestPhotoAvatars' }),
    );
  }
}

const ROOM_TYPE_LABELS: Record<string, string> = {
  SIMPLE: 'Simple',
  BANQUET: 'Banquet',
  CONFERENCE: 'Conférence',
  AMPHITHEATER: 'Amphithéâtre',
  TENT: 'Chapiteau',
  CUSTOM: 'Sur mesure',
};

function roomTypeLabel(roomType: string): string {
  return ROOM_TYPE_LABELS[roomType] || roomType;
}

/** Plan de salle avancé (rangées, gradins…) refusé : niveau d'éditeur insuffisant. */
export function advancedBlueprintError(snapshot: TenantPlanSnapshot, roomType: string): PlanFeatureError {
  return new PlanFeatureError(
    `Les plans de salle avancés ne sont pas inclus dans votre forfait ${snapshot.planName}.`,
    suggestUpgradeForSnapshot(snapshot, { kind: 'editorLevel', level: roomType === 'CUSTOM' ? 'complete' : 'standard' }),
  );
}

export async function advancedBlueprintErrorFor(tenantId: string, roomType: string): Promise<PlanFeatureError> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) return new PlanFeatureError('Organisation introuvable.');
  return advancedBlueprintError(snapshot, roomType);
}

export async function assertRoomTypeForPlan(tenantId: string, roomType: string): Promise<PlanDefinition> {
  const snapshot = await getTenantPlanSnapshot(tenantId);
  if (!snapshot) throw new PlanFeatureError('Organisation introuvable.');
  if (!isRoomTypeAllowed(snapshot.features, roomType)) {
    throw new PlanFeatureError(
      `Le type de salle « ${roomTypeLabel(roomType)} » n’est pas disponible avec le forfait ${snapshot.planName}.`,
      suggestUpgradeForSnapshot(snapshot, { kind: 'roomType', roomType }),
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
    upgradeHints: buildPlanUpgradeHints(snapshot),
  };
}

const HINT_FEATURES: PlanFeatureKey[] = [
  'protocolQr',
  'seatNotifications',
  'customTemplates',
  'customRsvpFields',
  'mockupOcr',
  'roomThemesFixtures',
  'guestPhotoAvatars',
  'guestAvatars',
  'adminReports',
];

const HINT_QUOTAS: Array<{ quota: PlanQuotaKind; limit: keyof PlanDefinition }> = [
  { quota: 'events', limit: 'maxEvents' },
  { quota: 'guests', limit: 'maxGuests' },
  { quota: 'templates', limit: 'maxTemplates' },
  { quota: 'rooms', limit: 'maxRooms' },
  { quota: 'services', limit: 'maxServices' },
  { quota: 'orgManagers', limit: 'maxOrgManagers' },
];

/**
 * Forfait conseillé pour chaque limite du forfait actuel, pour que l'interface nomme
 * l'abonnement à prendre avant même que l'utilisateur ne tente l'action.
 * null : déjà inclus (ou illimité).
 */
export function buildPlanUpgradeHints(snapshot: TenantPlanSnapshot) {
  const f = snapshot.features;
  const usage = snapshotUsage(snapshot);
  const suggest = (requirement: PlanRequirement) => suggestUpgradeForSnapshot(snapshot, requirement);

  const features = {} as Record<PlanFeatureKey, PlanUpgradeSuggestion | null>;
  for (const feature of HINT_FEATURES) {
    features[feature] = planHasFeature(f, feature) ? null : suggest({ kind: 'feature', feature });
  }

  const quotas = {} as Record<PlanQuotaKind, PlanUpgradeSuggestion | null>;
  for (const { quota, limit } of HINT_QUOTAS) {
    const max = Number(f[limit]) || 0;
    quotas[quota] = max >= 9999
      ? null
      : suggest({ kind: 'quota', quota, needed: Math.max(usage[quota], Math.max(max, 0)) + 1 });
  }

  const currentLevel = EDITOR_LEVEL_ORDER.indexOf(f.roomEditorLevel);
  const editorLevels = {} as Record<string, PlanUpgradeSuggestion | null>;
  for (const [index, level] of EDITOR_LEVEL_ORDER.entries()) {
    editorLevels[level] = index <= currentLevel ? null : suggest({ kind: 'editorLevel', level });
  }

  const canPublishEvents = tenantCanPublishEvents(snapshot.plan, snapshot.pendingPlan) && f.maxEvents > 0;
  return {
    features,
    quotas,
    editorLevels,
    publicEvents: canPublishEvents ? null : suggest({ kind: 'publicEvents' }),
    cinema: planAllowsCinema(snapshot.plan) ? null : suggest({ kind: 'cinema' }),
  };
}
