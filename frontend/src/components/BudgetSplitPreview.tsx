'use client';

import React, { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { EVENT_PACK_SHARES, EVENT_PLAN_SLOTS } from '@/lib/eventPlan';
import type { ListingEventTypeId } from '@/lib/listingDetails';
import { SERVICE_CATEGORY_LABELS, SERVICE_RENTAL_CATEGORIES, type ServiceCategory } from '@/lib/marketplace';
import { compactFc, splitBudget } from '@/lib/simulatorInsights';

/** Repère immédiat et gratuit : où part le budget, avant de lancer le calcul sur le catalogue. */
export default function BudgetSplitPreview({
  eventType,
  budgetFc,
  exchangeRate,
  currency,
  includeVenue,
  includeTrades,
  includeRentals,
  wantedCategories,
  className,
}: {
  eventType: ListingEventTypeId;
  budgetFc: number;
  exchangeRate: number;
  currency: 'USD' | 'CDF';
  includeVenue: boolean;
  includeTrades: boolean;
  includeRentals: boolean;
  wantedCategories: ServiceCategory[];
  className?: string;
}) {
  const parts = useMemo(() => {
    const shares = EVENT_PACK_SHARES[eventType] || {};
    const isRental = (id: ServiceCategory) => SERVICE_RENTAL_CATEGORIES.includes(id);
    const categories = wantedCategories.length > 0
      ? wantedCategories
      : [...EVENT_PLAN_SLOTS[eventType].required, ...EVENT_PLAN_SLOTS[eventType].optional].filter((id) => shares[id]);
    const trades = includeTrades ? categories.filter((id) => !isRental(id)) : [];
    const rentals = includeRentals ? categories.filter(isRental) : [];
    return splitBudget(budgetFc, [
      { key: 'venue', label: 'Salle', weight: includeVenue ? shares.venue || 38 : 0 },
      ...trades.map((id) => ({ key: id, label: SERVICE_CATEGORY_LABELS[id], weight: shares[id] || 8 })),
      { key: 'rentals', label: 'Matériel', weight: rentals.reduce((sum, id) => sum + (shares[id] || 8), 0) },
    ]);
  }, [eventType, budgetFc, includeVenue, includeTrades, includeRentals, wantedCategories]);

  if (parts.length < 2) return null;
  const max = parts[0].pct;
  const amount = (fc: number) => (currency === 'USD'
    ? `${Math.round(fc / exchangeRate).toLocaleString('fr-FR')}\u00a0$`
    : `${compactFc(fc)}\u00a0FC`);

  return (
    <section className={cn('space-y-2.5', className)} aria-label="Répartition indicative du budget">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-foreground">Où part le budget</h3>
        <span className="text-xs text-muted">Repère gratuit</span>
      </div>
      <ul className="space-y-2">
        {parts.map((part) => (
          <li key={part.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-foreground">{part.label}</span>
              <span className="shrink-0 tabular-nums text-muted">
                <b className="font-semibold text-foreground">{amount(part.amountFc)}</b> · {part.pct}&nbsp;%
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-surface-muted" aria-hidden>
              <span
                className="block h-full rounded-full bg-primary-solid transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${Math.max(2, (part.pct / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Répartition habituelle, hors boissons. Le calcul la remplace par les prix du catalogue.</p>
    </section>
  );
}
