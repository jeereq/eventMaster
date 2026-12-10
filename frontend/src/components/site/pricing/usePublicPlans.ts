'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { resolvePlanMonthlyFc } from '@/config/landingPricing';

/** Forfait tel que l'administration l'a enregistré (GET /public/plans). */
export type DbPlan = {
  name?: string;
  price?: string | null;
  monthlyPriceFc?: number | null;
  promoActive?: boolean;
  promoMonthlyPriceFc?: number | null;
  promoLabel?: string | null;
};

/** Catalogue des forfaits de la base ; `null` tant qu'il n'a pas répondu (les prix par défaut s'affichent). */
export function usePublicPlans(): Record<string, DbPlan> | null {
  const [plans, setPlans] = useState<Record<string, DbPlan> | null>(null);
  useEffect(() => {
    let cancelled = false;
    api
      .get('/public/plans')
      .then((data: Record<string, DbPlan> | null) => {
        if (!cancelled && data) setPlans(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return plans;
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
