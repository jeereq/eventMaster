/**
 * Forfait conseillé quand une action est bloquée par l'abonnement.
 *
 * Le serveur calcule le forfait le moins cher qui permet l'action (voir
 * backend/src/services/planUpgradeAdvisor.ts) et le renvoie :
 *  - dans chaque refus 403 (`{ error, code: 'PLAN_UPGRADE_REQUIRED', upgrade }`) ;
 *  - par avance dans `/billing/plan-features` (`upgradeHints`), pour les verrous affichés
 *    avant même que l'utilisateur ne tente l'action.
 */

export const PLAN_UPGRADE_REQUIRED_CODE = 'PLAN_UPGRADE_REQUIRED';
export const PLAN_UPGRADE_REQUIRED_EVENT = 'em-plan-upgrade-required';

export type PlanUpgradeChange = 'none' | 'family' | 'accountKind' | 'quote';

export interface PlanUpgradeSuggestion {
  /** null : offre Custom sur devis. */
  planKey: string | null;
  planName: string;
  priceLabel: string;
  href: string;
  change: PlanUpgradeChange;
}

export type PlanUpgradeQuotaKind = 'events' | 'guests' | 'templates' | 'rooms' | 'services' | 'orgManagers';

export interface PlanUpgradeHints {
  features: Partial<Record<string, PlanUpgradeSuggestion | null>>;
  quotas: Partial<Record<PlanUpgradeQuotaKind, PlanUpgradeSuggestion | null>>;
  editorLevels: Partial<Record<string, PlanUpgradeSuggestion | null>>;
  publicEvents?: PlanUpgradeSuggestion | null;
  cinema?: PlanUpgradeSuggestion | null;
}

export function isPlanUpgradeSuggestion(value: unknown): value is PlanUpgradeSuggestion {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.planName === 'string' && typeof v.href === 'string' && typeof v.change === 'string';
}

export function parsePlanUpgradeHints(raw: unknown): PlanUpgradeHints | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const pick = (obj: unknown) => {
    const out: Record<string, PlanUpgradeSuggestion | null> = {};
    if (obj && typeof obj === 'object') {
      for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
        out[key] = isPlanUpgradeSuggestion(value) ? value : null;
      }
    }
    return out;
  };
  return {
    features: pick(r.features),
    quotas: pick(r.quotas),
    editorLevels: pick(r.editorLevels),
    publicEvents: isPlanUpgradeSuggestion(r.publicEvents) ? r.publicEvents : null,
    cinema: isPlanUpgradeSuggestion(r.cinema) ? r.cinema : null,
  };
}

/*
 * Dernières suggestions chargées pour l'organisation active (renseignées par AuthContext en même
 * temps que les quotas), pour que les messages de verrou restent de simples fonctions.
 */
let currentHints: PlanUpgradeHints | null = null;

export function setPlanUpgradeHints(hints: PlanUpgradeHints | null): void {
  currentHints = hints;
}

export function getPlanUpgradeHints(): PlanUpgradeHints | null {
  return currentHints;
}

export function upgradeHintForQuota(kind: PlanUpgradeQuotaKind): PlanUpgradeSuggestion | null {
  return currentHints?.quotas?.[kind] ?? null;
}

export function upgradeHintForFeature(feature: string): PlanUpgradeSuggestion | null {
  return currentHints?.features?.[feature] ?? null;
}

export function upgradeHintForEditorLevel(level: string): PlanUpgradeSuggestion | null {
  return currentHints?.editorLevels?.[level] ?? null;
}

/** Phrase courte : quel forfait permet l'action. */
export function upgradeSentence(s: PlanUpgradeSuggestion): string {
  const plan = `${s.planName} (${s.priceLabel})`;
  switch (s.change) {
    case 'none':
      return `Forfait le moins cher qui le permet : ${plan}.`;
    case 'family':
      return `Forfait le moins cher qui le permet : ${plan}, dans une autre famille d’abonnement : contactez le support pour en changer.`;
    case 'accountKind':
      return `Forfait le moins cher qui le permet : ${plan}, pour un autre type de compte : contactez le support pour en changer.`;
    case 'quote':
    default:
      return 'Aucun forfait du catalogue ne va aussi loin : demandez une offre Custom sur devis.';
  }
}

/** Libellé du bouton d'action. */
export function upgradeCtaLabel(s: PlanUpgradeSuggestion | null | undefined): string {
  if (!s) return 'Changer de forfait';
  if (s.change === 'quote') return 'Demander un devis';
  if (s.change === 'family' || s.change === 'accountKind') return 'Contacter le support';
  return `Passer à ${s.planName}`;
}

/** Lien du bouton : Facturation ouverte sur le forfait, ou le support. */
export function upgradeCtaHref(s: PlanUpgradeSuggestion | null | undefined): string {
  if (!s) return '/dashboard/billing?tab=plans';
  if (s.change === 'family' || s.change === 'accountKind' || s.change === 'quote') return '/contact';
  return s.href;
}

export type PlanUpgradeRequiredDetail = {
  message?: string;
  upgrade: PlanUpgradeSuggestion;
};

export function notifyPlanUpgradeRequired(detail: PlanUpgradeRequiredDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<PlanUpgradeRequiredDetail>(PLAN_UPGRADE_REQUIRED_EVENT, { detail }));
}

/** Suggestion jointe à une erreur d'API (`err.data.upgrade`), s'il y en a une. */
export function planUpgradeFromError(error: unknown): PlanUpgradeSuggestion | null {
  const data = (error as { data?: { upgrade?: unknown } } | null)?.data;
  return isPlanUpgradeSuggestion(data?.upgrade) ? data.upgrade : null;
}
