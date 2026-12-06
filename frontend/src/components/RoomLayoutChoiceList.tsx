'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Check, LayoutGrid } from '@/components/icons';
import { cn } from '@/lib/cn';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import type { EventRoomLayoutOption } from '@/lib/eventRoomLayoutChoice';
import { formatLayoutFacts } from '@/lib/venueLayouts';

const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-surface-muted" aria-hidden />,
});

interface Props {
  options: EventRoomLayoutOption[];
  value: string;
  onChange: (layoutId: string) => void;
  /** Plans déjà chargés, par disposition : vignette dessinée quand la disposition n'a pas d'image. */
  blueprints?: Record<string, RoomLayoutBlueprint | null | undefined>;
  loading?: boolean;
  /** Disposition actuellement importée dans l'événement, signalée sur sa carte. */
  currentId?: string | null;
  className?: string;
}

/** Choix d'une disposition de la salle (principale ou enregistrée) pour le plan d'un événement. */
export default function RoomLayoutChoiceList({
  options,
  value,
  onChange,
  blueprints,
  loading,
  currentId,
  className,
}: Props) {
  if (loading) {
    return (
      <div className={cn('grid grid-cols-2 gap-2.5 sm:grid-cols-3', className)} aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[132px] animate-pulse rounded-xl bg-surface-muted" />
        ))}
      </div>
    );
  }

  return (
    <div role="radiogroup" aria-label="Disposition de la salle" className={cn('grid grid-cols-2 gap-2.5 sm:grid-cols-3', className)}>
      {options.map((option) => {
        const selected = option.id === value;
        const drawn = blueprints?.[option.id] ?? null;
        const facts = formatLayoutFacts(option);
        const details = [facts.capacityLabel ? `${facts.capacityLabel} pers.` : null, facts.areaLabel].filter(Boolean).join(' · ');
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.id)}
            className={cn(
              'group relative flex min-w-0 flex-col overflow-hidden rounded-xl border text-left touch-manipulation',
              'transition-[border-color,box-shadow,background-color] duration-200 motion-reduce:transition-none',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2',
              selected ? 'border-primary bg-primary/5 ring-2 ring-primary/25' : 'border-border bg-surface hover:bg-surface-muted',
            )}
          >
            <span aria-hidden className="pointer-events-none relative block h-20 w-full overflow-hidden bg-primary/5 text-primary">
              {option.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={option.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : drawn ? (
                <RoomLayoutPreview
                  blueprint={drawn}
                  quality="thumb"
                  showMeta={false}
                  className="!space-y-0 !rounded-none !border-0 !bg-transparent h-full w-full"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center">
                  <LayoutGrid className="h-6 w-6 opacity-70" />
                </span>
              )}
              {selected ? (
                <span className="absolute right-2 top-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-solid text-primary-foreground shadow-sm">
                  <Check className="h-3 w-3" />
                </span>
              ) : null}
            </span>
            <span className="block min-w-0 px-3 py-2">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-semibold leading-tight text-foreground">{option.name}</span>
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                {option.isMain ? <span className="font-semibold text-primary">Principale</span> : null}
                {option.id === currentId ? <span className="font-semibold text-emerald-700 dark:text-emerald-400">Actuelle</span> : null}
                {details ? <span className="truncate">{details}</span> : null}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
