'use client';

import React, { useMemo, useRef } from 'react';
import { Search, X, CheckCircle2, EyeOff, Users, Ruler } from '@/components/icons';
import { cn } from '@/lib/cn';
import ShowcasePlanThumb from '@/components/showcase/ShowcasePlanThumb';
import type { ShowcasePlanData } from '@/components/showcase/ShowcasePlanEditorModal';
import {
  CAPACITY_BUCKETS,
  SHOWCASE_CATEGORIES,
  countByCategory,
  showcaseCategoryLabel,
  showcasePlanFacts,
  type CapacityBucket,
} from '@/lib/showcasePlanCatalog';

export interface ShowcasePlanPickerProps {
  /** Tous les modèles visibles par la personne (déjà triés). */
  plans: ShowcasePlanData[];
  /** Modèles restant après recherche et filtres. */
  results: ShowcasePlanData[];
  activeId?: string;
  onSelect: (plan: ShowcasePlanData) => void;
  query: string;
  onQueryChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  capacity: CapacityBucket;
  onCapacityChange: (value: CapacityBucket) => void;
  loading?: boolean;
  /** Super Admin : signale les modèles masqués au public. */
  showHiddenBadge?: boolean;
  className?: string;
}

/**
 * Galerie des modèles de salles : recherche, catégories avec leur nombre, taille, et
 * une carte par modèle avec son plan 2D. En colonne à côté du visualiseur sur grand
 * écran, en bande qui défile sous le visualiseur sur téléphone.
 */
export default function ShowcasePlanPicker({
  plans,
  results,
  activeId,
  onSelect,
  query,
  onQueryChange,
  category,
  onCategoryChange,
  capacity,
  onCapacityChange,
  loading = false,
  showHiddenBadge = false,
  className,
}: ShowcasePlanPickerProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const counts = useMemo(() => countByCategory(plans), [plans]);
  const categories = useMemo(
    () => [{ id: 'all', label: 'Tous' }, ...SHOWCASE_CATEGORIES.filter((c) => (counts[c.id] ?? 0) > 0)],
    [counts],
  );
  const filtersOn = query.trim() !== '' || category !== 'all' || capacity !== 'all';

  /** Flèches du clavier : passe au modèle voisin et le charge. */
  const onListKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(e.key) || results.length === 0) return;
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-plan-id]') ?? []);
    const current = buttons.findIndex((b) => b === document.activeElement);
    let next = current;
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = Math.min(buttons.length - 1, current + 1);
    else next = Math.max(0, current - 1);
    if (next === current || next < 0) return;
    e.preventDefault();
    buttons[next]?.focus();
    const plan = results[next];
    if (plan) onSelect(plan);
  };

  return (
    <aside
      aria-label="Choisir un modèle de salle"
      className={cn('rounded-2xl border border-border bg-surface shadow-xs flex flex-col min-h-0 min-w-0', className)}
    >
      <div className="p-3 sm:p-4 space-y-3 border-b border-border">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-foreground">Choisir un modèle</h2>
          <span className="text-xs text-muted tabular-nums" aria-live="polite">
            {loading ? 'Chargement…' : filtersOn ? `${results.length} sur ${plans.length}` : `${plans.length} modèle${plans.length > 1 ? 's' : ''}`}
          </span>
        </div>

        <label className="relative block">
          <span className="sr-only">Rechercher un modèle</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Mariage, conférence, tente…"
            className="w-full min-h-11 rounded-xl border border-border bg-surface-muted/60 pl-9 pr-10 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 min-h-9 min-w-9 rounded-lg flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-muted"
              aria-label="Effacer la recherche"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </label>

        <div className="flex gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-visible -mx-1 px-1 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Catégories">
          {categories.map((cat) => {
            const on = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.id)}
                aria-pressed={on}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1.5 px-3 min-h-9 rounded-full text-xs font-semibold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                  on
                    ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                    : 'bg-surface border-border text-muted hover:text-foreground hover:bg-surface-muted',
                )}
              >
                {cat.label}
                <span className={cn('tabular-nums text-[11px]', on ? 'opacity-80' : 'text-muted/80')}>{counts[cat.id] ?? 0}</span>
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2 text-xs text-muted">
          <Users className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span className="shrink-0">Invités</span>
          <select
            value={capacity}
            onChange={(e) => onCapacityChange(e.target.value as CapacityBucket)}
            className="flex-1 min-h-9 rounded-lg border border-border bg-surface px-2 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25"
          >
            {CAPACITY_BUCKETS.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </label>
      </div>

      {results.length === 0 && !loading ? (
        <div className="p-6 text-center space-y-3">
          <p className="text-sm text-muted">
            {plans.length === 0 ? 'Aucun modèle enregistré pour le moment.' : 'Aucun modèle ne correspond à ces filtres.'}
          </p>
          {filtersOn ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                onCategoryChange('all');
                onCapacityChange('all');
              }}
              className="text-xs font-semibold text-primary hover:underline min-h-9"
            >
              Effacer les filtres
            </button>
          ) : null}
        </div>
      ) : (
        <ul
          ref={listRef}
          onKeyDown={onListKeyDown}
          className="flex lg:flex-col gap-3 p-3 sm:p-4 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto snap-x snap-mandatory lg:snap-none min-h-0 flex-1 [scrollbar-width:thin]"
        >
          {loading && results.length === 0
            ? Array.from({ length: 4 }).map((_, i) => (
                <li key={i} className="shrink-0 w-[220px] lg:w-full h-40 lg:h-24 rounded-xl bg-surface-muted animate-pulse motion-reduce:animate-none" />
              ))
            : results.map((plan) => {
                const facts = showcasePlanFacts(plan);
                const active = plan.id === activeId;
                const hidden = plan.isPublished === false;
                return (
                  <li key={plan.id} className="shrink-0 w-[220px] sm:w-[240px] lg:w-full snap-start">
                    <button
                      type="button"
                      data-plan-id={plan.id}
                      onClick={() => onSelect(plan)}
                      aria-pressed={active}
                      aria-label={`${plan.name}, ${facts.seats} places, ${facts.widthM} × ${facts.heightM} m`}
                      className={cn(
                        'group w-full text-left rounded-xl border overflow-hidden transition flex flex-col lg:flex-row lg:items-stretch',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                        active
                          ? 'border-primary ring-2 ring-primary/30 bg-primary/5 shadow-sm'
                          : 'border-border bg-surface hover:border-primary/40 hover:shadow-xs',
                        hidden && !active && 'opacity-75',
                      )}
                    >
                      <ShowcasePlanThumb
                        blueprint={plan.blueprint}
                        className="w-full lg:w-[120px] lg:shrink-0"
                      />
                      <span className="flex-1 min-w-0 p-2.5 lg:p-3 space-y-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-muted truncate">
                            {showcaseCategoryLabel(plan.category)}
                          </span>
                          {active ? (
                            <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden />
                          ) : showHiddenBadge && hidden ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted shrink-0">
                              <EyeOff className="w-3 h-3" aria-hidden /> Masqué
                            </span>
                          ) : null}
                        </span>
                        <span className={cn('block text-sm font-bold leading-snug line-clamp-1', active ? 'text-primary' : 'text-foreground group-hover:text-primary')}>
                          {plan.name}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted tabular-nums">
                          {facts.seats > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3" aria-hidden />
                              {facts.seats} places
                            </span>
                          ) : null}
                          {facts.widthM > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Ruler className="w-3 h-3" aria-hidden />
                              {facts.widthM} × {facts.heightM} m
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
        </ul>
      )}
    </aside>
  );
}
