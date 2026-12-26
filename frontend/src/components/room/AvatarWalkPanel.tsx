'use client';

import { Armchair, Footprints, Map as MapIcon, RotateCw, Square, X } from '@/components/icons';
import AvatarWalkPad from '@/components/room/AvatarWalkPad';
import type { AvatarWalk } from '@/components/room/AvatarWalkCamera';
import { cn } from '@/lib/cn';

const ACTION = 'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors';

/** Commandes de la promenade : manette tactile, tour automatique, s'asseoir, plan. */
export default function AvatarWalkPanel({
  walkRef,
  touchScreen,
  tour,
  onToggleTour,
  seatLabel,
  onBackToSeat,
  onSitHere,
  mapOpen,
  onToggleMap,
  onExit,
}: {
  walkRef: React.MutableRefObject<AvatarWalk>;
  touchScreen: boolean;
  tour: boolean;
  onToggleTour: () => void;
  /** Place quittée au départ, s'il y en a une. */
  seatLabel: string | null;
  onBackToSeat: () => void;
  onSitHere?: () => void;
  mapOpen: boolean;
  onToggleMap: () => void;
  onExit: () => void;
}) {
  return (
    <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-30 flex flex-col items-center gap-2">
      {touchScreen ? <AvatarWalkPad walkRef={walkRef} className="ml-1 self-start" /> : null}
      <div
        role="group"
        aria-label="Promenade dans la salle"
        className="pointer-events-auto w-full max-w-[34rem] rounded-2xl border border-border/70 bg-background/92 p-2 text-foreground shadow-lg dark:bg-surface-elevated/92"
      >
        <div className="flex items-center gap-2 px-1">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-solid text-primary-foreground">
            <Footprints className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-5" aria-live="polite">
              {tour ? 'Tour de la salle en cours' : 'Vous vous promenez dans la salle'}
            </p>
            <p className="truncate text-xs leading-4 text-muted">
              {seatLabel ? `Votre place : ${seatLabel}` : 'À hauteur d’yeux, depuis l’entrée'}
            </p>
          </div>
          <button
            type="button"
            onClick={onExit}
            title="Quitter la promenade"
            aria-label="Quitter la promenade"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={tour}
            onClick={onToggleTour}
            className={cn(ACTION, tour ? 'border border-primary bg-primary/10 text-primary' : 'bg-primary-solid text-primary-foreground hover:opacity-90')}
          >
            {tour ? <Square className="h-3.5 w-3.5" /> : <RotateCw className="h-3.5 w-3.5" />}
            {tour ? 'Arrêter le tour' : 'Faire le tour'}
          </button>
          {onSitHere ? (
            <button type="button" onClick={onSitHere} title="S’asseoir à la place occupée la plus proche" className={cn(ACTION, 'bg-surface-muted text-foreground/80 hover:text-foreground')}>
              <Armchair className="h-3.5 w-3.5" />
              S’asseoir ici
            </button>
          ) : null}
          {seatLabel ? (
            <button type="button" onClick={onBackToSeat} title="Revenir à ma place (Échap)" className={cn(ACTION, 'bg-surface-muted text-foreground/80 hover:text-foreground')}>
              Ma place
            </button>
          ) : null}
          <button
            type="button"
            aria-pressed={mapOpen}
            aria-label={mapOpen ? 'Masquer le plan' : 'Afficher le plan'}
            title={mapOpen ? 'Masquer le plan' : 'Afficher le plan'}
            onClick={onToggleMap}
            className={cn(ACTION, 'ml-auto', mapOpen ? 'bg-surface-muted text-foreground' : 'text-foreground/80 hover:bg-surface-muted hover:text-foreground')}
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Plan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
