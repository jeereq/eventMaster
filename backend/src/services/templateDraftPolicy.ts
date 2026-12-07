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

import type { PlanDefinition, PlansConfiguration } from '../config/plansConfig.ts';
import { isUnlimitedQuota } from '../config/quotaLimits.ts';
import {
  PLAN_UPGRADE_REQUIRED_CODE,
  suggestPlanUpgrade,
  withUpgradeHint,
  type PlanRequirement,
  type PlanUpgradeSuggestion,
} from './planUpgradeAdvisor.ts';

export interface TemplateUsage {
  /** Modèles utilisables (publiés, non archivés). */
  templates: number;
  /** Brouillons non archivés. */
  templateDrafts: number;
}

export interface TemplatePlanRefusal {
  error: string;
  code: typeof PLAN_UPGRADE_REQUIRED_CODE;
  /** Forfait conseillé (format commun à tous les refus de forfait). */
  upgrade: PlanUpgradeSuggestion | null;
  /** Le modèle peut encore être gardé en brouillon (il reste de la place). */
  canSaveAsDraft: boolean;
}

interface RefusalInput {
  planKey: string;
  accountKind?: string | null;
  limits: PlanDefinition;
  usage: TemplateUsage;
  plans: PlansConfiguration;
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

function suggest(input: Omit<RefusalInput, 'limits'>, requirement: PlanRequirement): PlanUpgradeSuggestion {
  return suggestPlanUpgrade(
    {
      plan: input.planKey,
      accountKind: input.accountKind,
      // On écarte d'abord les forfaits qui mettraient les modèles publiés en dépassement.
      usage: { templates: input.usage.templates },
    },
    requirement,
    input.plans,
  );
}

function refusal(
  message: string,
  upgrade: PlanUpgradeSuggestion | null,
  canSaveAsDraft: boolean,
  tail = '',
): TemplatePlanRefusal {
  return {
    error: `${withUpgradeHint(message, upgrade)}${tail}`,
    code: PLAN_UPGRADE_REQUIRED_CODE,
    upgrade,
    canSaveAsDraft,
  };
}

/** Création ou passage en brouillon : reste-t-il de la place pour un brouillon de plus ? */
export function draftQuotaRefusal(input: RefusalInput): TemplatePlanRefusal | null {
  const { limits, usage } = input;
  const max = limits.maxTemplateDrafts;
  if (hasRoomFor(usage.templateDrafts, max)) return null;
  const needed = Math.max(max, usage.templateDrafts) + 1;
  const upgrade = suggest(input, {
    kind: 'custom',
    test: (p) => isUnlimitedQuota(p.maxTemplateDrafts) || p.maxTemplateDrafts >= needed,
  });
  const message =
    max <= 0
      ? `Les brouillons de modèles ne sont pas inclus dans votre forfait ${limits.name}.`
      : `Limite de brouillons atteinte : ${usage.templateDrafts}/${max} avec ${limits.name}. Publiez ou supprimez un brouillon.`;
  return refusal(message, upgrade, false);
}

/** Création ou publication d'un modèle utilisable : quota de modèles utilisables. */
export function activeQuotaRefusal(
  input: RefusalInput & {
    /** Le modèle est déjà un brouillon (publication) : on ne propose pas d'en créer un autre. */
    publishingDraft?: boolean;
  },
): TemplatePlanRefusal | null {
  const { limits, usage } = input;
  const max = limits.maxTemplates;
  if (hasRoomFor(usage.templates, max)) return null;
  const upgrade = suggest(input, { kind: 'quota', quota: 'templates', needed: usage.templates + 1 });
  const canSaveAsDraft = !input.publishingDraft && hasRoomFor(usage.templateDrafts, limits.maxTemplateDrafts);
  const tail = input.publishingDraft
    ? ' Il reste en brouillon en attendant.'
    : canSaveAsDraft
      ? ' Vous pouvez l’enregistrer en brouillon en attendant.'
      : '';
  const message =
    max <= 0
      ? `Les modèles d’invitation ne sont pas inclus dans votre forfait ${limits.name}.`
      : `Quota de modèles utilisables atteint : ${usage.templates}/${max} avec ${limits.name}. Archivez ou repassez un modèle en brouillon.`;
  return refusal(message, upgrade, canSaveAsDraft, tail);
}

/** Option de forfait manquante pour publier ce contenu (modèle personnalisé, OCR…). */
export function featureRefusal(
  input: RefusalInput & { feature: 'customTemplates' | 'mockupOcr'; canSaveAsDraft: boolean },
): TemplatePlanRefusal {
  const label =
    input.feature === 'mockupOcr'
      ? 'L’import de maquette avec lecture du texte (OCR) n’est pas inclus'
      : 'Les modèles personnalisés ne sont pas inclus';
  const upgrade = suggest(input, { kind: 'feature', feature: input.feature });
  return refusal(
    `${label} dans votre forfait ${input.limits.name}.`,
    upgrade,
    input.canSaveAsDraft,
    input.canSaveAsDraft ? ' Vous pouvez le garder en brouillon en attendant.' : '',
  );
}
