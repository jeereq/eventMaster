'use client';

import React from 'react';
import { Users } from '@/components/icons';
import ChipSelect from '@/components/ui/ChipSelect';
import { cn } from '@/lib/cn';
import { GUEST_FILL_CHOICES } from '@/lib/roomGuestSimulation';

const percent = (fill: number) => `${Math.round(fill * 100)} %`;

/**
 * Part des places occupées par les invités simulés. Les quatre choix restent visibles et
 * s'appliquent d'une touche ; `compact` les range dans une liste (barre d'outils de l'éditeur).
 */
export default function GuestFillPicker({
  value,
  onChange,
  compact = false,
  iconOnlyOnMobile = false,
  className,
}: {
  value: number;
  onChange: (fill: number) => void;
  compact?: boolean;
  iconOnlyOnMobile?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <ChipSelect
        label="Remplissage"
        ariaLabel="Part des places occupées"
        title="Part des places occupées"
        icon={<Users className="h-3.5 w-3.5" aria-hidden />}
        iconOnlyOnMobile={iconOnlyOnMobile}
        value={String(value)}
        options={GUEST_FILL_CHOICES.map((f) => ({ value: String(f), label: percent(f) }))}
        onChange={(next) => onChange(Number(next))}
        className={className}
      />
    );
  }
  return (
    <div
      role="group"
      aria-label="Part des places occupées"
      className={cn('inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] border border-border bg-surface-muted pl-3 pr-1 text-xs', className)}
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-muted">
        <Users className="h-3.5 w-3.5" aria-hidden />
        Remplissage
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-0.5">
        {GUEST_FILL_CHOICES.map((f) => {
          const on = f === value;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(f)}
              className={cn(
                'inline-flex min-h-9 min-w-11 flex-1 items-center justify-center whitespace-nowrap rounded-[calc(var(--radius-button)-3px)] px-1.5 text-xs font-bold tabular-nums transition-colors touch-manipulation',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                on ? 'bg-primary-solid text-primary-foreground' : 'text-muted hover:bg-surface hover:text-foreground',
              )}
            >
              {percent(f)}
            </button>
          );
        })}
      </span>
    </div>
  );
}
