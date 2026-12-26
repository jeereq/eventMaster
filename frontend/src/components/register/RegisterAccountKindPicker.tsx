'use client';

import React from 'react';
import Link from 'next/link';
import { Calendar, Compass, Store } from '@/components/icons';
import { cn } from '@/lib/cn';
import type { TenantAccountKind } from '@/lib/marketplace';
import {
  REGISTER_KIND_DESCRIPTIONS,
  REGISTER_KIND_ORDER,
  REGISTER_KIND_TITLES,
  type RegisterSelectableKind,
} from '@/lib/registerAccountKinds';

const KIND_ICONS: Record<RegisterSelectableKind, typeof Calendar> = {
  ORGANIZER: Calendar,
  CLIENT: Compass,
  VENDOR: Store,
};

export default function RegisterAccountKindPicker({
  loginHref,
  onSelect,
}: {
  loginHref: string;
  onSelect: (kind: TenantAccountKind) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted leading-relaxed">
        Déjà un compte ?{' '}
        <Link
          href={loginHref}
          className="inline-block py-3 -my-3 font-semibold text-primary hover:underline rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          Connectez-vous
        </Link>
      </p>

      <div role="group" aria-label="Type de compte" className="grid grid-cols-1 gap-2">
        {REGISTER_KIND_ORDER.map((kind) => {
          const Icon = KIND_ICONS[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onSelect(kind)}
              className={cn(
                'flex items-start gap-3 min-h-11 p-3.5 rounded-[var(--radius-card)] border border-border bg-surface text-left',
                'hover:border-primary/40 hover:bg-primary/5 transition touch-manipulation',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              )}
            >
              <span className="w-10 h-10 rounded-[var(--radius-button)] bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  {REGISTER_KIND_TITLES[kind]}
                </span>
                <span className="block text-xs text-muted mt-0.5 leading-relaxed">
                  {REGISTER_KIND_DESCRIPTIONS[kind]}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
