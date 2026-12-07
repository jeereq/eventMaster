/**
 * Modèles d'invitation en brouillon.
 *
 * - Un modèle « utilisable » (publié) compte dans maxTemplates et peut servir aux invitations.
 * - Un brouillon compte seulement dans maxTemplateDrafts : on peut le modifier librement,
 *   mais pas l'utiliser pour inviter tant qu'il n'est pas publié.
 * - Un brouillon n'exige pas l'option « modèles personnalisés » : c'est la publication qui
 *   vérifie le forfait (quota de modèles utilisables et options du contenu).
 *
 * Module pur (sans base de données) pour être testé avec node --test.
 */

import {
  CINEMA_PLAN_KEYS,
  normalizePlanKey,
  paidPlanKeysForAccountKind,
  type PlanDefinition,
  type PlansConfiguration,
  type PlanTypeKey,
} from '../config/plansConfig.ts';
import { isUnlimitedQuota } from '../config/quotaLimits.ts';

export interface TemplateUsage {
  /** Modèles utilisables (publiés, non archivés). */
  templates: number;
  /** Brouillons non archivés. */
  templateDrafts: number;
}

export interface PlanUpgradeHint {
  planKey: PlanTypeKey;
  planName: string;
  href: string;
}

export interface TemplatePlanRefusal {
  error: string;
  code: 'PLAN_UPGRADE_REQUIRED';
  upgrade: PlanUpgradeHint | null;
  /** Le modèle peut encore être gardé en brouillon (il reste de la place). */
  canSaveAsDraft: boolean;
}

/** Lecture d'un corps de requête : seul `true` (ou "true") vaut brouillon. */
export function parseDraftFlag(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  return value === true || value === 'true';
}

export function hasRoomFor(used: number, max: number): boolean {
  if (isUnlimitedQuota(max)) return true;
  return max > 0 && used < max;
}

function formatCount(max: number, singular: string, plural: string): string {
  if (isUnlimitedQuota(max)) return `${plural} illimités`;
  return `${max} ${max > 1 ? plural : singular}`;
}

/** « Passez au forfait Premium (8 modèles utilisables). » */
function upgradeWithCount(hint: PlanUpgradeHint | null, count: string): string {
  return hint ? ` Passez au forfait ${hint.planName} (${count}).` : ' Contactez-nous pour une offre sur mesure.';
}

/**
 * Forfait le plus proche qui satisfait `test` : d'abord dans la même famille (audience),
 * puis dans les autres familles autorisées pour ce type de compte, du moins cher au plus cher.
 * Les forfaits Cinéma ne sont proposés qu'à un cinéma.
 */
export function suggestPlanFor(
  currentPlan: string,
  accountKind: string | null | undefined,
  plans: PlansConfiguration,
  test: (plan: PlanDefinition) => boolean,
): PlanUpgradeHint | null {
  const current = normalizePlanKey(currentPlan);
  const currentDef = plans[current];
  const isCinema = CINEMA_PLAN_KEYS.includes(current);
  const kind = accountKind === 'CLIENT' || accountKind === 'VENDOR' ? 'ORGANIZER' : accountKind;
  const candidates = paidPlanKeysForAccountKind(kind)
    .filter((key) => key !== current && plans[key])
    .filter((key) => isCinema || !CINEMA_PLAN_KEYS.includes(key))
    .filter((key) => test(plans[key]));
  if (candidates.length === 0) return null;
  const sameFamily = (key: PlanTypeKey) => (currentDef && plans[key].audience === currentDef.audience ? 0 : 1);
  candidates.sort(
    (a, b) => sameFamily(a) - sameFamily(b) || plans[a].monthlyPriceFc - plans[b].monthlyPriceFc,
  );
  const planKey = candidates[0];
  return { planKey, planName: plans[planKey].name, href: `/dashboard/billing?plan=${planKey}` };
}

function upgradeSentence(hint: PlanUpgradeHint | null, what: string): string {
  return hint ? ` Passez au forfait ${hint.planName} pour ${what}.` : ' Contactez-nous pour une offre sur mesure.';
}

/** Création ou passage en brouillon : reste-t-il de la place pour un brouillon de plus ? */
export function draftQuotaRefusal(input: {
  planKey: string;
  accountKind?: string | null;
  limits: PlanDefinition;
  usage: TemplateUsage;
  plans: PlansConfiguration;
}): TemplatePlanRefusal | null {
  const { limits, usage } = input;
  const max = limits.maxTemplateDrafts;
  if (hasRoomFor(usage.templateDrafts, max)) return null;
  const upgrade = suggestPlanFor(input.planKey, input.accountKind, input.plans, (p) =>
    isUnlimitedQuota(p.maxTemplateDrafts) || p.maxTemplateDrafts > Math.max(max, usage.templateDrafts),
  );
  const target = upgrade ? input.plans[upgrade.planKey].maxTemplateDrafts : 0;
  const error =
    max <= 0
      ? `Les brouillons de modèles ne sont pas inclus dans votre forfait ${limits.name}.` +
        upgradeWithCount(upgrade, formatCount(target, 'brouillon', 'brouillons'))
      : `Limite de brouillons atteinte : ${usage.templateDrafts}/${max} avec ${limits.name}. Publiez ou supprimez un brouillon.` +
        upgradeWithCount(upgrade, formatCount(target, 'brouillon', 'brouillons'));
  return { error, code: 'PLAN_UPGRADE_REQUIRED', upgrade, canSaveAsDraft: false };
}

/** Création ou publication d'un modèle utilisable : quota de modèles utilisables. */
export function activeQuotaRefusal(input: {
  planKey: string;
  accountKind?: string | null;
  limits: PlanDefinition;
  usage: TemplateUsage;
  plans: PlansConfiguration;
  /** Le modèle est déjà un brouillon (publication) : on ne propose pas d'en créer un autre. */
  publishingDraft?: boolean;
}): TemplatePlanRefusal | null {
  const { limits, usage } = input;
  const max = limits.maxTemplates;
  if (hasRoomFor(usage.templates, max)) return null;
  const upgrade = suggestPlanFor(input.planKey, input.accountKind, input.plans, (p) =>
    isUnlimitedQuota(p.maxTemplates) || p.maxTemplates > Math.max(max, usage.templates),
  );
  const target = upgrade ? input.plans[upgrade.planKey].maxTemplates : 0;
  const canSaveAsDraft = !input.publishingDraft && hasRoomFor(usage.templateDrafts, limits.maxTemplateDrafts);
  const keepDraft = input.publishingDraft
    ? ' Il reste en brouillon en attendant.'
    : canSaveAsDraft
      ? ' Vous pouvez l’enregistrer en brouillon en attendant.'
      : '';
  const error =
    max <= 0
      ? `Les modèles d’invitation ne sont pas inclus dans votre forfait ${limits.name}.` +
        upgradeWithCount(upgrade, formatCount(target, 'modèle utilisable', 'modèles utilisables')) +
        keepDraft
      : `Quota de modèles utilisables atteint : ${usage.templates}/${max} avec ${limits.name}. Archivez ou repassez un modèle en brouillon.` +
        upgradeWithCount(upgrade, formatCount(target, 'modèle utilisable', 'modèles utilisables')) +
        keepDraft;
  return { error, code: 'PLAN_UPGRADE_REQUIRED', upgrade, canSaveAsDraft };
}

/** Option de forfait manquante pour publier ce contenu (modèle personnalisé, OCR…). */
export function featureRefusal(input: {
  planKey: string;
  accountKind?: string | null;
  limits: PlanDefinition;
  plans: PlansConfiguration;
  feature: 'customTemplates' | 'mockupOcr';
  canSaveAsDraft: boolean;
}): TemplatePlanRefusal {
  const label = input.feature === 'mockupOcr' ? 'L’import de maquette avec lecture du texte (OCR)' : 'Les modèles personnalisés';
  const upgrade = suggestPlanFor(input.planKey, input.accountKind, input.plans, (p) => p[input.feature] === true);
  const error =
    `${label} ne sont pas inclus dans votre forfait ${input.limits.name}.` +
    upgradeSentence(upgrade, 'publier ce modèle') +
    (input.canSaveAsDraft ? ' Vous pouvez le garder en brouillon en attendant.' : '');
  return { error, code: 'PLAN_UPGRADE_REQUIRED', upgrade, canSaveAsDraft: input.canSaveAsDraft };
}
