'use client';

import React from 'react';
import { ChevronDown } from '@/components/icons';
import { cn } from '@/lib/cn';

export interface ChipSelectOption {
  value: string;
  label: string;
}

/**
 * Pastille « libellé + valeur » qui ouvre une liste : toute la pastille se touche, et sa largeur
 * suit la valeur choisie. La vraie liste du système est posée par-dessus, invisible, pour garder
 * le clavier, le lecteur d'écran et le sélecteur natif du téléphone.
 */
export default function ChipSelect({
  label,
  value,
  options,
  onChange,
  ariaLabel,
  icon,
  adornment,
  title,
  iconOnlyOnMobile = false,
  disabled = false,
  className,
}: {
  label: string;
  value: string;
  options: readonly ChipSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  icon?: React.ReactNode;
  /** Petit aperçu affiché après la valeur (pastilles de couleur…). */
  adornment?: React.ReactNode;
  title?: string;
  /** Sur téléphone, l'icône seule tient lieu de libellé (la valeur reste écrite). */
  iconOnlyOnMobile?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'relative inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-surface-muted pl-3 pr-2.5 text-xs transition-colors',
        'has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-primary/50',
        disabled ? 'opacity-60' : 'hover:border-primary/50',
        className,
      )}
    >
      <span aria-hidden className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-muted">
        {icon}
        <span className={iconOnlyOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
      </span>
      <span aria-hidden className="min-w-0 flex-1 truncate font-bold text-foreground tabular-nums">
        {options.find((o) => o.value === value)?.label ?? value}
      </span>
      {adornment}
      <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </span>
  );
}
