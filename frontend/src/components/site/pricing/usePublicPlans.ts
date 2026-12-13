'use client';

import { usePlanCatalog } from '@/hooks/usePlanCatalog';
import type { DbPlanCatalogEntry } from '@/lib/planCatalogDb';
import { resolvePlanMonthlyFc } from '@/config/landingPricing';

/** Forfait tel que l'administration l'a enregistré (GET /public/plans) : prix, quotas, options, promotion. */
export type DbPlan = DbPlanCatalogEntry;

/**
 * Catalogue des forfaits de la base ; `null` tant qu'il n'a pas répondu (les valeurs par défaut s'affichent).
 * Relu à chaque ouverture : un changement fait dans l'admin apparaît sans recharger l'application.
 */
export function usePublicPlans(): Record<string, DbPlan> | null {
  return usePlanCatalog().plans;
}

/** Prix d'une période (trimestre ou mois) : la base d'abord, sinon le prix par défaut du contenu. */
export function periodPriceFc(defaultFc: number, db?: DbPlan | null): number {
  if (defaultFc === 0) return 0;
  return resolvePlanMonthlyFc({ monthlyPriceFc: defaultFc }, db);
}

/** Prix promotionnel de la période quand l'administration en a activé un. */
export function promoPriceFc(planId: string, db?: DbPlan | null): number | null {
  if (planId === 'FREE' || !db?.promoActive || db.promoMonthlyPriceFc == null) return null;
  return Number.isFinite(db.promoMonthlyPriceFc) ? db.promoMonthlyPriceFc : null;
}
