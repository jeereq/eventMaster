/**
 * Quand une action est refusée par le forfait, indique le forfait le moins cher qui la permet.
 *
 * Pur (aucun accès base) : la grille vient du cache des forfaits, ou est passée en paramètre en test.
 * L'ordre de recherche suit ce que le client peut réellement souscrire :
 *  1. un forfait de sa famille et de son type de compte (souscription directe) ;
 *  2. sinon un forfait de son type de compte, dans une autre famille (changement via le support) ;
 *  3. sinon n'importe quel forfait du catalogue (changement de type de compte via le support) ;
 *  4. sinon une offre Custom sur devis.
 */
import {
  accountKindForPlanAssignment,
  applyAccountKindToPlan,
  B2C_PLAN_KEYS,
  CINEMA_PLAN_KEYS,
  formatPlanPriceFc,
  getPlansConfiguration,
  isPlanAllowedForAccountKind,
  isPlanAllowedForTenant,
  normalizePlanKey,
  PAID_PLAN_KEYS,
  PLAN_KEYS,
  type PlanDefinition,
  type PlansConfiguration,
  type PlanTypeKey,
} from '../config/plansConfig.ts';
import { isUnlimitedQuota } from '../config/quotaLimits.ts';
import { maxSavedLayoutsForLevel, type RoomEditorLevel } from '../config/venueLayoutQuota.ts';

export const PLAN_UPGRADE_REQUIRED_CODE = 'PLAN_UPGRADE_REQUIRED';

export type PlanUpgradeFeatureKey =
  | 'protocolQr'
  | 'seatNotifications'
  | 'customTemplates'
  | 'customRsvpFields'
  | 'mockupOcr'
  | 'roomThemesFixtures'
  | 'guestPhotoAvatars'
  | 'guestAvatars'
  | 'adminReports';

export type PlanQuotaKind = 'events' | 'guests' | 'templates' | 'rooms' | 'services' | 'orgManagers';

export type PlanRequirement =
  | { kind: 'feature'; feature: PlanUpgradeFeatureKey }
  /** `needed` = nombre total d'éléments que le forfait doit autoriser. */
  | { kind: 'quota'; quota: PlanQuotaKind; needed: number }
  | { kind: 'editorLevel'; level: RoomEditorLevel }
  | { kind: 'roomType'; roomType: string }
  | { kind: 'savedLayouts'; needed: number }
  | { kind: 'cinema' }
  | { kind: 'publicEvents' }
  | { kind: 'venueCatalog' }
  | { kind: 'paidPlan' }
  /** Condition libre (nouvelle limite) : vraie si le forfait permet l'action. */
  | { kind: 'custom'; test: (plan: PlanDefinition, planKey: PlanTypeKey) => boolean };

export type PlanUpgradeChange = 'none' | 'family' | 'accountKind' | 'quote';

export interface PlanUpgradeSuggestion {
  /** null : offre Custom sur devis. */
  planKey: PlanTypeKey | null;
  planName: string;
  /** « 66 000 FC / mois », « 72 000 FC / trimestre » ou « sur devis ». */
  priceLabel: string;
  /** Lien de mise à niveau (Facturation, panneau des forfaits ouvert sur ce forfait). */
  href: string;
  /** none : souscription directe ; family / accountKind : via le support ; quote : sur devis. */
  change: PlanUpgradeChange;
}

export interface PlanUpgradeContext {
  plan?: string | null;
  accountKind?: string | null;
  /**
   * Usage actuel : on écarte d'abord les forfaits qui mettraient l'organisation en dépassement
   * (ex. une salle à qui l'on proposerait « Prestataire », sans salle).
   */
  usage?: Partial<Record<PlanQuotaKind, number>> | null;
}

export const EDITOR_LEVEL_ORDER: RoomEditorLevel[] = ['basic', 'standard', 'advanced', 'complete'];

export const ROOM_TYPES_BY_EDITOR_LEVEL: Record<RoomEditorLevel, string[]> = {
  basic: ['SIMPLE'],
  standard: ['SIMPLE', 'BANQUET', 'CONFERENCE'],
  advanced: ['SIMPLE', 'BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT'],
  complete: ['SIMPLE', 'BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT', 'CUSTOM'],
};

function editorLevelRank(level: string | null | undefined): number {
  const idx = EDITOR_LEVEL_ORDER.indexOf(level as RoomEditorLevel);
  return idx < 0 ? 0 : idx;
}

function quotaLimit(plan: PlanDefinition, quota: PlanQuotaKind): number {
  switch (quota) {
    case 'events':
      return plan.maxEvents;
    case 'guests':
      return plan.maxGuests;
    case 'templates':
      return plan.maxTemplates;
    case 'rooms':
      return plan.maxRooms;
    case 'services':
      return plan.maxServices;
    case 'orgManagers':
      return plan.maxOrgManagers;
  }
}

/** Le forfait (quotas déjà ajustés au type de compte) permet-il l'action ? */
export function planSatisfiesRequirement(
  plan: PlanDefinition,
  planKey: PlanTypeKey,
  requirement: PlanRequirement,
): boolean {
  switch (requirement.kind) {
    case 'feature':
      return plan[requirement.feature] === true;
    case 'quota': {
      const limit = quotaLimit(plan, requirement.quota);
      return isUnlimitedQuota(limit) || limit >= Math.max(1, requirement.needed);
    }
    case 'editorLevel':
      return editorLevelRank(plan.roomEditorLevel) >= editorLevelRank(requirement.level);
    case 'roomType':
      return (ROOM_TYPES_BY_EDITOR_LEVEL[plan.roomEditorLevel] || ROOM_TYPES_BY_EDITOR_LEVEL.basic).includes(
        requirement.roomType,
      );
    case 'savedLayouts':
      return maxSavedLayoutsForLevel(plan.roomEditorLevel) >= requirement.needed;
    case 'cinema':
      return CINEMA_PLAN_KEYS.includes(planKey) || planKey === 'CUSTOM';
    case 'publicEvents':
      return !B2C_PLAN_KEYS.includes(planKey) && plan.maxEvents > 0;
    case 'venueCatalog':
      return (
        (plan.audience === 'VENUE' || plan.audience === 'CATALOG' || plan.audience === 'B2B') && plan.maxRooms > 0
      );
    case 'paidPlan':
      return planKey !== 'FREE';
    case 'custom':
      return requirement.test(plan, planKey);
  }
}

/** Prix comparable entre familles : les forfaits Particulier sont facturés au trimestre. */
function monthlyEquivalentFc(plan: PlanDefinition, planKey: PlanTypeKey): number {
  const price =
    plan.promoActive && plan.promoMonthlyPriceFc != null && plan.promoMonthlyPriceFc >= 0
      ? plan.promoMonthlyPriceFc
      : plan.monthlyPriceFc;
  return B2C_PLAN_KEYS.includes(planKey) ? price / 3 : price;
}

export function planPriceLabel(plan: PlanDefinition, planKey: PlanTypeKey): string {
  const price =
    plan.promoActive && plan.promoMonthlyPriceFc != null && plan.promoMonthlyPriceFc >= 0
      ? plan.promoMonthlyPriceFc
      : plan.monthlyPriceFc;
  return `${formatPlanPriceFc(price)} / ${B2C_PLAN_KEYS.includes(planKey) ? 'trimestre' : 'mois'}`;
}

export function upgradeHrefForPlan(planKey: PlanTypeKey | null): string {
  return planKey ? `/dashboard/billing?plan=${planKey}` : '/contact';
}

/**
 * Forfaits proposables : payants, hors Custom (sur devis) ; les forfaits Cinéma seulement
 * pour une séance de cinéma (leurs événements illimités ne servent qu'aux séances).
 */
function candidateKeys(requirement: PlanRequirement): PlanTypeKey[] {
  return PAID_PLAN_KEYS.filter((key) => {
    if (key === 'CUSTOM') return false;
    if (CINEMA_PLAN_KEYS.includes(key)) return requirement.kind === 'cinema';
    return true;
  });
}

/** Le forfait le moins cher qui permet l'action, ou une offre Custom sur devis. */
export function suggestPlanUpgrade(
  context: PlanUpgradeContext,
  requirement: PlanRequirement,
  plans: PlansConfiguration = getPlansConfiguration(),
): PlanUpgradeSuggestion {
  const currentKey = normalizePlanKey(context.plan || 'FREE');
  const kind = context.accountKind || 'ORGANIZER';

  const ranked = candidateKeys(requirement)
    .filter((key) => key !== currentKey && plans[key])
    .sort((a, b) => {
      const diff = monthlyEquivalentFc(plans[a], a) - monthlyEquivalentFc(plans[b], b);
      return diff !== 0 ? diff : PLAN_KEYS.indexOf(a) - PLAN_KEYS.indexOf(b);
    });

  /** Type de compte une fois ce forfait souscrit (un client devient organisateur ou vendeur). */
  const kindAfter = (key: PlanTypeKey) => (kind === 'CLIENT' ? accountKindForPlanAssignment(key, 'CLIENT') : kind);
  const fitsAsKind = (key: PlanTypeKey) =>
    planSatisfiesRequirement(applyAccountKindToPlan(plans[key], kindAfter(key), key), key, requirement);

  const usage = context.usage || {};
  const keepsUsage = (key: PlanTypeKey) => {
    const plan = applyAccountKindToPlan(plans[key], kindAfter(key), key);
    return (Object.keys(usage) as PlanQuotaKind[]).every((quota) => {
      const used = usage[quota] ?? 0;
      const limit = quotaLimit(plan, quota);
      return used <= 0 || isUnlimitedQuota(limit) || limit >= used;
    });
  };

  const tiers: Array<{ change: PlanUpgradeChange; accepts: (key: PlanTypeKey) => boolean }> = [
    { change: 'none', accepts: (key) => isPlanAllowedForTenant(key, kind, currentKey) && fitsAsKind(key) },
    { change: 'family', accepts: (key) => isPlanAllowedForAccountKind(key, kind) && fitsAsKind(key) },
    { change: 'accountKind', accepts: (key) => planSatisfiesRequirement(plans[key], key, requirement) },
  ];

  for (const tier of tiers) {
    const key = ranked.find((k) => tier.accepts(k) && keepsUsage(k)) ?? ranked.find(tier.accepts);
    if (key) {
      return {
        planKey: key,
        planName: plans[key].name,
        priceLabel: planPriceLabel(plans[key], key),
        href: upgradeHrefForPlan(key),
        change: tier.change,
      };
    }
  }

  return {
    planKey: null,
    planName: plans.CUSTOM?.name || 'Custom',
    priceLabel: 'sur devis',
    href: upgradeHrefForPlan(null),
    change: 'quote',
  };
}

/** Phrase à ajouter au message d'erreur : quel forfait permet l'action et comment l'obtenir. */
export function upgradeHintSentence(suggestion: PlanUpgradeSuggestion): string {
  const plan = `${suggestion.planName} (${suggestion.priceLabel})`;
  switch (suggestion.change) {
    case 'none':
      return `Forfait le moins cher qui le permet : ${plan}.`;
    case 'family':
      return `Forfait le moins cher qui le permet : ${plan}, dans une autre famille d’abonnement : contactez le support pour en changer.`;
    case 'accountKind':
      return `Forfait le moins cher qui le permet : ${plan}, pour un autre type de compte : contactez le support pour en changer.`;
    case 'quote':
      return 'Aucun forfait du catalogue ne va aussi loin : demandez une offre Custom sur devis.';
  }
}

/** Retire la formule générique « passez à un forfait supérieur » avant d'ajouter la suggestion précise. */
export function withUpgradeHint(message: string, suggestion: PlanUpgradeSuggestion | null): string {
  if (!suggestion) return message;
  const base = message
    .replace(/\s*(Veuillez passer|Passez|passez|ou passez) à un forfait supérieur\.?/g, '')
    .replace(/\s*(Choisissez|choisissez) un forfait (organisateur|payant)\.?/g, '')
    .trim()
    .replace(/[,;:]$/, '');
  const ended = /[.!?…]$/.test(base) ? base : `${base}.`;
  return `${ended} ${upgradeHintSentence(suggestion)}`;
}

/** Corps de réponse JSON d'un refus lié au forfait. */
export function planUpgradeErrorBody(message: string, suggestion: PlanUpgradeSuggestion | null) {
  return {
    error: withUpgradeHint(message, suggestion),
    code: PLAN_UPGRADE_REQUIRED_CODE,
    upgrade: suggestion,
  };
}

/** Raccourci : suggestion pour une organisation (plan + type de compte). */
export function planUpgradeErrorBodyForTenant(
  tenant: PlanUpgradeContext | null | undefined,
  requirement: PlanRequirement,
  message: string,
) {
  const suggestion = tenant ? suggestPlanUpgrade(tenant, requirement) : null;
  return planUpgradeErrorBody(message, suggestion);
}
