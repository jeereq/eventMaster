'use client';

import React, { useRef } from 'react';
import { Check, Clock, Coins, Sparkles, Wand2, type LucideIcon } from '@/components/icons';
import { cn } from '@/lib/cn';
import { aiTokenBalanceLabel, type AiAllowance } from '@/lib/aiTokens';

export type StudioAiTabId = 'create' | 'history' | 'prompts';

/** Champs, libellés et liens des studios publics (budget, invitation, plan de salle). */
export const STUDIO_FIELD =
  'block w-full min-h-12 rounded-[6px] border-[1.5px] border-border bg-background px-3.5 text-base sm:text-[15px] text-foreground placeholder:text-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:border-primary-solid disabled:opacity-60';
export const STUDIO_LABEL = 'mb-1.5 block text-[13px] font-semibold text-foreground';
export const STUDIO_LINK =
  'inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary-solid dark:text-primary underline decoration-1 decoration-[#b9b5ac] underline-offset-4 hover:decoration-current rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
/** Choix sélectionné ou non : pastilles, exemples. */
export function studioChoiceTone(active: boolean) {
  return active
    ? 'border-primary-solid bg-[#e3f3ec] text-[#275a3d] dark:bg-primary/15 dark:text-primary'
    : 'border-border bg-surface text-foreground hover:border-primary/50';
}
/** Interrupteur segmenté d’un studio public (type de carte, point de départ). */
export function StudioSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});
  const move = (event: React.KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = options[(index + step + options.length) % options.length].id;
    onChange(next);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-[8px] bg-surface-muted p-1"
    >
      {options.map((option, index) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            ref={(node) => { refs.current[option.id] = node; }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => { if (!active) onChange(option.id); }}
            onKeyDown={(event) => move(event, index)}
            className={cn(
              'min-h-11 min-w-0 rounded-[6px] px-2 py-1.5 text-center text-sm leading-tight transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60',
              active ? 'bg-surface font-semibold text-foreground' : 'text-muted hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const TABS: Array<{
  id: StudioAiTabId;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'create', label: 'Composer', icon: Wand2 },
  { id: 'history', label: 'Historique', icon: Clock },
  { id: 'prompts', label: 'Exemples', icon: Sparkles },
];

export function studioAiTabPanelId(prefix: string, tab: StudioAiTabId) {
  return `${prefix}-panel-${tab}`;
}

export function StudioAiTabs({
  value,
  onChange,
  historyCount = 0,
  disabled = false,
  className,
  idPrefix,
}: {
  value: StudioAiTabId;
  onChange: (id: StudioAiTabId) => void;
  historyCount?: number;
  disabled?: boolean;
  className?: string;
  idPrefix?: string;
}) {
  const tabRefs = useRef<Partial<Record<StudioAiTabId, HTMLButtonElement | null>>>({});

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    const ids = TABS.map((tab) => tab.id);
    const current = Math.max(0, ids.indexOf(value));
    let next = current;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (current + 1) % ids.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (current - 1 + ids.length) % ids.length;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = ids.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    onChange(ids[next]);
    requestAnimationFrame(() => tabRefs.current[ids[next]]?.focus());
  };

  return (
    <div
      className={cn(
        'flex gap-1 p-1 rounded-[var(--radius-button)] bg-surface-muted border border-border',
        className,
      )}
      role="tablist"
      aria-label="Sections du studio"
      onKeyDown={handleKeyDown}
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const selected = value === tab.id;
        const badge = tab.id === 'history' && historyCount > 0 ? historyCount : null;
        return (
          <button
            key={tab.id}
            type="button"
            id={idPrefix ? `${idPrefix}-tab-${tab.id}` : undefined}
            role="tab"
            aria-selected={selected}
            aria-controls={idPrefix ? studioAiTabPanelId(idPrefix, tab.id) : undefined}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            ref={(node) => {
              tabRefs.current[tab.id] = node;
            }}
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex-1 min-h-11 px-2 sm:px-3 rounded-[var(--radius-button)] text-xs font-semibold transition',
              'inline-flex items-center justify-center gap-1.5 touch-manipulation',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              selected
                ? 'bg-surface text-foreground shadow-[var(--shadow-soft)]'
                : 'text-muted hover:text-foreground',
              disabled && 'opacity-60',
            )}
          >
            <Icon className={cn('w-3.5 h-3.5', selected ? 'text-primary-solid' : '')} aria-hidden />
            <span>{tab.label}</span>
            {badge != null ? (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-xs font-bold tabular-nums',
                  selected ? 'bg-primary/15 text-primary-solid' : 'bg-surface border border-border text-muted',
                )}
              >
                {badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Studios publics : « Exemples » et « Historique » en simples liens, pour laisser la saisie seule à l’écran.
 * Dans ces deux vues, un seul lien ramène à la composition.
 */
export function StudioQuietLinks({
  value,
  onChange,
  idPrefix,
  disabled = false,
  only,
  className,
}: {
  value: StudioAiTabId;
  onChange: (id: StudioAiTabId) => void;
  idPrefix: string;
  disabled?: boolean;
  /** Un seul des deux liens, posé à côté de ce qu’il concerne (exemples près du texte, historique près du résultat). */
  only?: 'prompts' | 'history';
  className?: string;
}) {
  const links: Array<{ id: StudioAiTabId; label: string }> = value === 'create'
    ? ([{ id: 'prompts', label: 'Exemples' }, { id: 'history', label: 'Historique' }] as const).filter((link) => !only || link.id === only)
    : [{ id: 'create', label: 'Retour' }];
  /** Le lien cliqué disparaît : le focus passe au lien qui fait le chemin inverse. */
  const open = (next: StudioAiTabId) => {
    const target = next === 'create' ? value : 'create';
    onChange(next);
    requestAnimationFrame(() => document.getElementById(`${idPrefix}-link-${target}`)?.focus());
  };

  return (
    <div className={cn('-mr-2 flex shrink-0 items-center gap-1', className)}>
      {links.map((link) => (
        <button
          key={link.id}
          id={`${idPrefix}-link-${link.id}`}
          type="button"
          disabled={disabled}
          onClick={() => open(link.id)}
          className={cn(
            'inline-flex min-h-11 items-center rounded-[6px] px-2 text-sm font-medium text-primary-solid dark:text-primary touch-manipulation',
            'underline decoration-1 decoration-[#b9b5ac] underline-offset-4 hover:decoration-current',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50',
          )}
        >
          {link.label}
        </button>
      ))}
    </div>
  );
}

export function StudioHowTo({ steps }: { steps: string[] }) {
  return (
    <ol className="flex flex-col sm:flex-row sm:flex-wrap gap-1.5 sm:gap-x-4 sm:gap-y-1 text-xs text-muted leading-relaxed">
      {steps.map((step, index) => (
        <li key={step} className="inline-flex items-start gap-1.5 min-w-0">
          <span className="font-semibold text-foreground tabular-nums shrink-0">{index + 1}.</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export function StudioAiEmpty({
  icon: Icon,
  title,
  hint,
  action,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-10 px-4 text-center rounded-[var(--radius-card)] border border-dashed border-border bg-surface-muted/30 space-y-3">
      <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
        <Icon className="w-5 h-5" aria-hidden />
      </div>
      <div className="space-y-1">
        <h4 className="text-sm font-bold text-foreground">{title}</h4>
        <p className="text-xs text-muted max-w-sm mx-auto leading-relaxed">{hint}</p>
      </div>
      {action}
    </div>
  );
}

/**
 * Étapes du studio (brief → génération → résultat) avec l’étape courante mise en avant.
 * `current` est l’index 0-based de l’étape en cours.
 */
export function StudioStepper({
  steps,
  current,
  className,
}: {
  steps: string[];
  current: number;
  className?: string;
}) {
  return (
    <ol className={cn('flex items-center gap-1.5 sm:gap-2 min-w-0', className)} aria-label="Étapes">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={step}
            className="flex items-center gap-1.5 sm:gap-2 min-w-0"
            aria-current={active ? 'step' : undefined}
          >
            {index > 0 ? (
              <span
                aria-hidden
                className={cn('h-px w-3 sm:w-5 shrink-0', done || active ? 'bg-primary/50' : 'bg-border')}
              />
            ) : null}
            <span
              className={cn(
                'font-display w-6 h-6 rounded-full text-xs font-semibold inline-flex items-center justify-center shrink-0 transition-colors',
                done && 'bg-primary/15 text-primary-solid',
                active && 'bg-primary-solid text-primary-foreground',
                !done && !active && 'bg-surface-muted text-muted border border-border',
              )}
            >
              {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.6} aria-hidden /> : index + 1}
            </span>
            <span
              className={cn(
                'text-xs truncate',
                active ? 'font-semibold text-foreground' : 'text-muted',
                !active && 'max-sm:hidden',
              )}
            >
              {step}
              {done ? <span className="sr-only"> (terminé)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Pastille du solde de jetons IA, identique dans les trois studios. */
export function StudioTokenPill({
  allowance,
  className,
}: {
  allowance: Pick<AiAllowance, 'totalRemaining' | 'unlimited'>;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-semibold text-foreground px-3 py-1.5 rounded-full bg-surface-muted border border-border tabular-nums',
        className,
      )}
      title="Jetons IA disponibles"
    >
      <Coins className="w-3.5 h-3.5 text-primary-solid" aria-hidden />
      {allowance.unlimited
        ? 'Illimité'
        : `${aiTokenBalanceLabel(allowance)} jeton${allowance.totalRemaining === 1 ? '' : 's'}`}
    </span>
  );
}

/**
 * Barre haute d’un studio ouvert : étapes à gauche, solde et actions à droite.
 * `sticky` la garde visible en haut d’une modale ; à désactiver quand le studio est posé dans la page.
 */
export function StudioToolbar({
  steps,
  current,
  allowance,
  sticky = true,
  showTokens = true,
  children,
}: {
  steps: string[];
  current: number;
  allowance: Pick<AiAllowance, 'totalRemaining' | 'unlimited'>;
  sticky?: boolean;
  /** Masqué quand la page affiche déjà le solde (en-tête des studios). */
  showTokens?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'px-4 sm:px-6 py-3 border-b border-border bg-surface flex flex-wrap items-center justify-between gap-2',
        sticky && 'sticky top-0 z-20',
      )}
    >
      <StudioStepper steps={steps} current={current} />
      <div className="flex items-center gap-2 shrink-0">
        {showTokens ? <StudioTokenPill allowance={allowance} /> : null}
        {children}
      </div>
    </div>
  );
}

/** Barre d’action d’un studio public : collée en bas sur téléphone et tablette, posée sous le formulaire sur ordinateur. */
export function studioQuietActionBarClass(inline: boolean) {
  return cn(
    'mt-6 max-xl:sticky max-xl:z-30 max-xl:-mx-[var(--studio-pad)] max-xl:border-t max-xl:border-border max-xl:bg-surface max-xl:px-[var(--studio-pad)] max-xl:pt-3',
    inline
      ? 'max-xl:bottom-[calc(var(--em-site-bottom-nav)+var(--em-site-install-bar))] md:max-xl:bottom-0 max-md:pb-5 md:max-xl:pb-3'
      : 'max-xl:bottom-0 max-xl:pb-[max(0.75rem,env(safe-area-inset-bottom))]',
  );
}

/** Titre d’étape des studios : pastille numérotée (cochée une fois l’étape remplie) et titre, comme sur la maquette. */
export function StudioStepHeading({
  step,
  title,
  done = false,
  aside,
  className,
}: {
  step: number;
  title: string;
  done?: boolean;
  aside?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <p className="flex items-center gap-3 min-w-0">
        <span
          aria-hidden
          className={cn(
            'w-7 h-7 rounded-full text-sm font-semibold inline-flex items-center justify-center shrink-0 transition-colors',
            done ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-muted',
          )}
        >
          {done ? '✓' : step}
        </span>
        <span className="font-display text-lg font-semibold text-foreground">{title}</span>
      </p>
      {aside ? <span className="text-sm text-muted shrink-0">{aside}</span> : null}
    </div>
  );
}
