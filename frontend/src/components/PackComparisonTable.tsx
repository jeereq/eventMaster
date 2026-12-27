'use client';

import React, { useMemo } from 'react';
import { cn } from '@/lib/cn';
import type { EventPlanAiPackage } from '@/lib/eventPlan';
import { compactFc, comparePacks } from '@/lib/simulatorInsights';

/** Les formules côte à côte, poste par poste, sans ouvrir chaque fenêtre. */
export default function PackComparisonTable({
  packages,
  recommendedId,
  guestCount,
  onOpen,
}: {
  packages: EventPlanAiPackage[];
  recommendedId?: string;
  guestCount: number;
  onOpen: (id: string) => void;
}) {
  const rows = useMemo(() => comparePacks(packages), [packages]);
  if (packages.length < 2 || rows.length === 0) return null;
  const column = (id: string) => (id === recommendedId ? 'bg-[#e3f3ec]/60 dark:bg-primary/10' : '');

  return (
    <section aria-labelledby="pack-comparison-title" className="rounded-[18px] border border-border bg-surface overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 sm:px-5 pt-4 pb-2">
        <h3 id="pack-comparison-title" className="font-display text-lg font-semibold text-foreground">Comparer poste par poste</h3>
        <span className="text-xs text-muted">Montants en FC · k = mille, M = million</span>
      </div>
      <table className="w-full table-fixed text-sm">
        <colgroup>
          <col className="w-[30%]" />
          {packages.map((pack) => <col key={pack.id} />)}
        </colgroup>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="bg-transparent! pl-4 pr-1 sm:px-5 py-2 text-left text-xs font-semibold text-muted">Poste</th>
            {packages.map((pack) => (
              <th key={pack.id} scope="col" className="bg-transparent! p-0 text-right">
                <button
                  type="button"
                  onClick={() => onOpen(pack.id)}
                  className={cn(
                    'w-full min-h-11 pr-1.5 sm:px-5 text-right text-xs sm:text-sm font-semibold text-primary-solid dark:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50',
                    column(pack.id),
                  )}
                  aria-label={`Ouvrir la formule ${pack.label}`}
                >
                  <span className="block truncate">{pack.label}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-border/60">
              <th scope="row" className="bg-transparent! pl-4 pr-1 sm:px-5 py-2.5 text-left text-[0.8125rem] sm:text-sm font-medium text-foreground break-words">{row.label}</th>
              {row.cells.map((cell, index) => (
                <td key={packages[index].id} className={cn('px-1.5 sm:px-5 py-2.5 text-right tabular-nums align-top', column(packages[index].id))}>
                  {cell ? (
                    <>
                      <span className={cn(cell.amountFc > 0 ? 'font-semibold text-foreground' : 'text-xs text-muted')}>
                        {cell.amountFc > 0 ? compactFc(cell.amountFc) : 'Sur devis'}
                      </span>
                      <span className="hidden md:block text-xs text-muted truncate" title={cell.titles.join(', ')}>
                        {cell.titles.join(', ')}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted"><span aria-hidden>—</span><span className="sr-only">Non inclus</span></span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="bg-transparent! pl-4 pr-1 sm:px-5 py-3 text-left font-semibold text-foreground">Total</th>
            {packages.map((pack) => (
              <td key={pack.id} className={cn('px-1.5 sm:px-5 py-3 text-right font-semibold tabular-nums text-foreground', column(pack.id))}>
                {compactFc(pack.estimatedTotalFc)}
                {guestCount > 0 ? (
                  <span className="block text-xs font-normal text-muted">{compactFc(pack.estimatedTotalFc / guestCount)}/pers.</span>
                ) : null}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
