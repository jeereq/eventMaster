'use client';

import React from 'react';
import { RotateCw, Trash2 } from '@/components/icons';
import RoomPlanTopView from '@/components/RoomPlanTopView';
import { cn } from '@/lib/cn';
import type { PlanSide } from '@/lib/roomImportOrientation';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';

/** Objet lu par l’IA, posé sur le plan de vérification. */
export interface ImportedSpot {
  id: string;
  name: string;
  /** Emprise en % du plan. */
  box: { x: number; y: number; w: number; h: number };
  /** Côté regardé, quand l’objet a un avant. */
  side?: PlanSide;
  canTurn: boolean;
}

const SIDE_WORDS: Record<PlanSide, string> = {
  top: 'tourné vers le haut', right: 'tourné vers la droite', bottom: 'tourné vers le bas', left: 'tourné vers la gauche',
};

/** Flèche posée sur le bord avant de l’objet choisi. */
const ARROW: Record<PlanSide, string> = {
  top: 'left-1/2 top-0 -translate-x-1/2 -translate-y-full',
  bottom: 'left-1/2 bottom-0 -translate-x-1/2 translate-y-full rotate-180',
  left: 'left-0 top-1/2 -translate-x-full -translate-y-1/2 -rotate-90',
  right: 'right-0 top-1/2 translate-x-full -translate-y-1/2 rotate-90',
};

/** Plan touchable : on choisit un objet, puis on le tourne ou on le retire. */
export default function ImportedPlanPicker({ plan, spots, picked, onPick, onTurn, onRemove }: {
  plan: RoomLayoutBlueprint;
  spots: ImportedSpot[];
  picked: string | null;
  onPick: (id: string | null) => void;
  onTurn: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const current = spots.find((spot) => spot.id === picked) ?? null;
  // Les petits par-dessus les grands : une chaise reste touchable devant son bar.
  const ordered = [...spots].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h);
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface-muted/50">
      <div className="p-2">
        <div className="mx-auto max-h-[38dvh] lg:max-h-[50dvh]" style={{ aspectRatio: `${plan.canvas.widthM} / ${plan.canvas.heightM}`, maxWidth: '100%' }}>
          <RoomPlanTopView
            blueprint={plan}
            showLabels={false}
            className="h-full w-full"
            overlay={ordered.map((spot) => {
              const on = spot.id === picked;
              return (
                <button
                  key={spot.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${spot.name}${spot.side ? `, ${SIDE_WORDS[spot.side]}` : ''}`}
                  onClick={() => onPick(on ? null : spot.id)}
                  style={{
                    left: `${spot.box.x + spot.box.w / 2}%`,
                    top: `${spot.box.y + spot.box.h / 2}%`,
                    width: `max(${spot.box.w}%, 28px)`,
                    height: `max(${spot.box.h}%, 28px)`,
                  }}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2 rounded-md border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    on ? 'z-10 border-primary bg-primary/15 shadow-[0_0_0_2px_rgba(255,255,255,0.9)]' : 'border-transparent hover:border-primary/60 hover:bg-primary/10',
                  )}
                >
                  {on && spot.side ? (
                    <svg viewBox="0 0 16 10" aria-hidden className={cn('absolute h-2.5 w-4 text-primary', ARROW[spot.side])}>
                      <path d="M8 0 L16 10 H0 Z" fill="currentColor" stroke="white" strokeWidth="1.2" />
                    </svg>
                  ) : null}
                </button>
              );
            })}
          />
        </div>
      </div>
      <div className="flex min-h-14 items-center gap-2 border-t border-border bg-surface px-3 py-1.5" aria-live="polite">
        {current ? (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-foreground">{current.name}</span>
              {current.side ? <span className="block truncate text-xs text-muted">{SIDE_WORDS[current.side]}</span> : null}
            </span>
            {current.canTurn ? (
              <button
                type="button"
                onClick={() => onTurn(current.id)}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <RotateCw className="h-4 w-4" aria-hidden />
                Tourner
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onRemove(current.id)}
              aria-label="Retirer"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border px-3 text-sm font-semibold text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Retirer</span>
            </button>
          </>
        ) : (
          <p className="text-xs text-muted">{spots.length ? 'Touchez un objet sur le plan pour le tourner ou le retirer.' : 'Aucun objet à corriger sur ce plan.'}</p>
        )}
      </div>
    </div>
  );
}
