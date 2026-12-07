import { PlanType, type SubscriptionPlan } from '@prisma/client';
import { prisma } from '../db';
import {
  getDefaultPlans,
  PLAN_KEYS,
  parsePlanAudience,
  type PlanDefinition,
  type PlanTypeKey,
  type PlansConfiguration,
  mergePlan,
  setPlansCache,
  getCachedPlansConfiguration,
} from '../config/plansConfig';

const PLAN_SORT_ORDER: Record<PlanTypeKey, number> = {
  FREE: 0,
  PERSONAL_50: 1,
  PERSONAL_100: 2,
  PERSONAL_200: 3,
  PERSONAL_PLUS: 4,
  STANDARD: 5,
  PREMIUM_1: 6,
  PREMIUM_2: 7,
  AGENCY: 8,
  ENTERPRISE_1: 9,
  ENTERPRISE_2: 10,
  ENTERPRISE_3: 11,
  CUSTOM: 15,
  VENUE: 12,
  SERVICE: 13,
  CATALOG: 14,
  CINEMA_1: 16,
  CINEMA_3: 17,
};

export function rowToPlanDefinition(row: SubscriptionPlan): PlanDefinition {
  return {
    name: row.name,
    price: row.price,
    monthlyPriceFc: row.monthlyPriceFc,
    promoActive: row.promoActive,
    promoPrice: row.promoPrice ?? undefined,
    promoMonthlyPriceFc: row.promoMonthlyPriceFc ?? undefined,
    promoLabel: row.promoLabel ?? undefined,
    description: row.description,
    audience: parsePlanAudience(row.audience),
    maxEvents: row.maxEvents,
    maxGuests: row.maxGuests,
    maxTemplates: row.maxTemplates,
    maxTemplateDrafts:
      row.maxTemplateDrafts ?? getDefaultPlans()[row.id as PlanTypeKey]?.maxTemplateDrafts ?? 0,
    maxRooms: row.maxRooms,
    maxServices: row.maxServices,
    maxOrgManagers: row.maxOrgManagers,
    customTemplates: row.customTemplates,
    customRsvpFields: row.customRsvpFields,
    mockupOcr: row.mockupOcr,
    protocolQr: row.protocolQr,
    seatNotifications: row.seatNotifications,
    roomThemesFixtures: row.roomThemesFixtures,
    guestPhotoAvatars: row.guestPhotoAvatars,
    guestAvatars: row.guestAvatars,
    adminReports: row.adminReports,
    roomEditorLevel: row.roomEditorLevel as PlanDefinition['roomEditorLevel'],
    supportLevel: row.supportLevel as PlanDefinition['supportLevel'],
  };
}

export function planDefinitionToDbData(key: PlanTypeKey, def: PlanDefinition) {
  return {
    name: def.name,
    price: def.price,
    monthlyPriceFc: def.monthlyPriceFc,
    promoActive: Boolean(def.promoActive),
    promoPrice: def.promoPrice ?? null,
    promoMonthlyPriceFc: def.promoMonthlyPriceFc ?? null,
    promoLabel: def.promoLabel ?? null,
    description: def.description,
    audience: def.audience,
    maxEvents: def.maxEvents,
    maxGuests: def.maxGuests,
    maxTemplates: def.maxTemplates,
    maxTemplateDrafts: def.maxTemplateDrafts,
    maxRooms: def.maxRooms,
    maxServices: def.maxServices,
    maxOrgManagers: def.maxOrgManagers,
    customTemplates: def.customTemplates,
    customRsvpFields: def.customRsvpFields,
    mockupOcr: def.mockupOcr,
    protocolQr: def.protocolQr,
    seatNotifications: def.seatNotifications,
    roomThemesFixtures: def.roomThemesFixtures,
    guestPhotoAvatars: def.guestPhotoAvatars,
    guestAvatars: def.guestAvatars,
    adminReports: def.adminReports,
    roomEditorLevel: def.roomEditorLevel,
    supportLevel: def.supportLevel,
    sortOrder: PLAN_SORT_ORDER[key],
    isActive: true,
  };
}

function rowsToConfiguration(rows: SubscriptionPlan[]): PlansConfiguration {
  const defaults = getDefaultPlans();
  const result = { ...defaults };

  for (const row of rows) {
    const key = row.id as PlanTypeKey;
    if (!PLAN_KEYS.includes(key)) continue;
    result[key] = rowToPlanDefinition(row);
  }

  return result;
}

export async function seedDefaultSubscriptionPlans(): Promise<void> {
  const defaults = getDefaultPlans();
  const existing = await prisma.subscriptionPlan.findMany({ select: { id: true } });
  const have = new Set(existing.map((row) => String(row.id)));
  for (const key of PLAN_KEYS) {
    if (have.has(key)) continue;
    const data = planDefinitionToDbData(key, defaults[key]);
    await prisma.subscriptionPlan.create({
      data: { id: key as PlanType, ...data },
    });
  }
}

/**
 * Charge le catalogue depuis la BD et met à jour le cache. La base est la seule source de vérité :
 * les valeurs du code ne servent qu'à créer un forfait absent, jamais à écraser un forfait existant
 * (prix, quotas, options et textes se modifient depuis l'admin ou par migration).
 */
export async function loadSubscriptionPlansFromDb(): Promise<PlansConfiguration> {
  await seedDefaultSubscriptionPlans();
  const config = await reloadSubscriptionPlansCache();
  console.log('[SubscriptionPlan] Forfaits chargés depuis la base.');
  return config;
}

export const PLANS_CACHE_MAX_AGE_MS = 30_000;

let lastCacheReloadAt = 0;

/** Relit les forfaits en base et remplace le cache (sans créer de forfait). */
export async function reloadSubscriptionPlansCache(): Promise<PlansConfiguration> {
  const rows = await prisma.subscriptionPlan.findMany({
    orderBy: { sortOrder: 'asc' },
  });
  const config = rowsToConfiguration(rows);
  setPlansCache(config);
  lastCacheReloadAt = Date.now();
  return config;
}

/**
 * Le cache est propre à chaque instance de l'API : une modification admin traitée par une
 * instance doit être visible des autres. On relit la base au-delà de `maxAgeMs`.
 */
let pendingReload: Promise<void> | null = null;

export async function refreshSubscriptionPlansCacheIfStale(maxAgeMs = PLANS_CACHE_MAX_AGE_MS): Promise<void> {
  if (Date.now() - lastCacheReloadAt < maxAgeMs) return;
  if (!pendingReload) {
    pendingReload = reloadSubscriptionPlansCache()
      .then(() => undefined)
      .catch((error) => {
        // Base indisponible : on garde le cache et on ne réessaie qu'au prochain délai.
        lastCacheReloadAt = Date.now();
        console.error('[SubscriptionPlan] Rechargement du catalogue impossible, cache conservé.', error);
      })
      .finally(() => {
        pendingReload = null;
      });
  }
  await pendingReload;
}


/** Persiste un catalogue complet (admin) et rafraîchit le cache. */
export async function saveSubscriptionPlansToDb(
  incoming: Partial<Record<PlanTypeKey, Partial<PlanDefinition>>>,
): Promise<PlansConfiguration> {
  const defaults = getDefaultPlans();
  const current = getCachedPlansConfiguration();
  const merged: PlansConfiguration = { ...current };

  for (const key of PLAN_KEYS) {
    merged[key] = mergePlan(defaults[key], {
      ...current[key],
      ...(incoming[key] || {}),
    });

    const data = planDefinitionToDbData(key, merged[key]);
    await prisma.subscriptionPlan.upsert({
      where: { id: key as PlanType },
      create: { id: key as PlanType, ...data },
      update: data,
    });
  }

  setPlansCache(merged);
  lastCacheReloadAt = Date.now();
  return merged;
}
