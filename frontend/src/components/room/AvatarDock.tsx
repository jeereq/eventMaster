'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, type LucideIcon } from '@/components/icons';
import { SCENE_BAR_SURFACE, sceneCellClass } from '@/components/room/SceneCommandBar';
import { cn } from '@/lib/cn';

/** Un bouton de la barre : toujours une icône et son nom. */
export interface AvatarDockAction {
  id: string;
  label: string;
  /** Nom court, sur téléphone. */
  shortLabel?: string;
  title: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** Panneau ouvert ou action en cours. */
  active?: boolean;
  /** Action mise en avant : une seule par barre. */
  primary?: boolean;
}

export interface AvatarDockSeat {
  title: string;
  /** « 12 / 55 » : rang dans la liste. */
  counter?: string | null;
  /** Vue sur la scène : pastille de couleur et mots. */
  view?: { color: string; label: string } | null;
  onPrevious: () => void;
  onNext: () => void;
  canStep: boolean;
}

// Une rangée dès que la scène est assez large (tablette, ordinateur, téléphone couché) ; sinon deux.
const WIDE_ROW = '@min-[640px]/dock:h-[44px] @min-[640px]/dock:min-w-[44px] @min-[640px]/dock:flex-none @min-[640px]/dock:flex-row @min-[640px]/dock:gap-1.5 @min-[640px]/dock:px-3';
const ARROW = cn(sceneCellClass(false), 'h-[48px] w-[48px] px-0 disabled:opacity-40 @min-[640px]/dock:h-[44px] @min-[640px]/dock:w-[44px]');

/**
 * Barre unique de la visite à hauteur d’yeux, à une place ou en promenade : changer de place à
 * gauche, agir à droite, quitter au bout. Même aspect que les autres barres de la scène.
 */
export default function AvatarDock({
  ariaLabel,
  seat,
  booking,
  actions,
  status,
  above,
}: {
  ariaLabel: string;
  seat?: AvatarDockSeat | null;
  /** Billetterie : choisir la place que l’on regarde. */
  booking?: { label: string; active?: boolean; disabled?: boolean; icon?: LucideIcon | null; onSelect: () => void } | null;
  actions: AvatarDockAction[];
  /** Annoncé aux lecteurs d’écran quand il change. */
  status?: string;
  /** Posé au-dessus de la barre, à gauche (manette tactile). */
  above?: React.ReactNode;
}) {
  const BookingIcon = booking?.icon;
  return (
    <div className="@container/dock pointer-events-none absolute inset-x-2.5 bottom-[calc(0.625rem+var(--scene-safe-bottom,0px))] z-30 flex flex-col items-center gap-2">
      {above}
      <div
        role="group"
        aria-label={ariaLabel}
        className={cn(
          'pointer-events-auto flex w-full max-w-md flex-col gap-0.5 rounded-2xl p-1 @min-[640px]/dock:w-auto @min-[640px]/dock:max-w-full @min-[640px]/dock:flex-row @min-[640px]/dock:flex-wrap @min-[640px]/dock:items-center @min-[640px]/dock:justify-center',
          SCENE_BAR_SURFACE,
        )}
      >
        {seat ? (
          <div className="flex items-center gap-0.5 @min-[640px]/dock:min-w-0 @min-[640px]/dock:shrink">
            <button type="button" onClick={seat.onPrevious} disabled={!seat.canStep} title="Place précédente" aria-label="Place précédente" className={ARROW}>
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <div className="min-w-0 flex-1 px-1 text-center @min-[640px]/dock:w-36 @min-[640px]/dock:flex-initial @min-[760px]/dock:w-44 @min-[900px]/dock:w-60" aria-live="polite">
              <p className="truncate text-sm font-semibold leading-5">{seat.title}</p>
              {seat.view || seat.counter ? (
                <p className="flex items-center justify-center gap-1.5 text-xs leading-4 text-stage-foreground/80">
                  {seat.view ? (
                    <>
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: seat.view.color }} aria-hidden />
                      <span className="truncate">{seat.view.label}</span>
                    </>
                  ) : null}
                  {seat.counter ? <span className={cn('shrink-0 tabular-nums', seat.view && '@min-[640px]/dock:hidden @min-[900px]/dock:inline')}>{seat.view ? '· ' : ''}{seat.counter}</span> : null}
                </p>
              ) : null}
            </div>
            <button type="button" onClick={seat.onNext} disabled={!seat.canStep} title="Place suivante" aria-label="Place suivante" className={ARROW}>
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </div>
        ) : null}
        {booking ? (
          <button
            type="button"
            onClick={booking.onSelect}
            disabled={booking.disabled}
            aria-pressed={booking.active}
            className={cn(sceneCellClass(false, !booking.active), 'w-full text-sm disabled:opacity-50 @min-[640px]/dock:w-auto', booking.active && 'border border-stage-foreground/60')}
          >
            {BookingIcon ? <BookingIcon className="h-4 w-4" aria-hidden /> : null}
            {booking.label}
          </button>
        ) : null}
        <div className="flex items-center gap-0.5">
          {actions.map(({ id, label, shortLabel, title, icon: Icon, onSelect, active, primary }) => (
            <button
              key={id}
              type="button"
              onClick={onSelect}
              title={title}
              aria-pressed={active}
              className={cn(sceneCellClass(true, primary), 'min-w-0 flex-auto', WIDE_ROW, active && !primary && 'bg-stage-foreground/15')}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {shortLabel ? (
                <>
                  <span className="@min-[760px]/dock:hidden">{shortLabel}</span>
                  <span className="hidden @min-[760px]/dock:inline">{label}</span>
                </>
              ) : (
                <span>{label}</span>
              )}
            </button>
          ))}
        </div>
        {status ? <span className="sr-only" aria-live="polite">{status}</span> : null}
      </div>
    </div>
  );
}

const HINT_MS = 7000;

/** Mode d’emploi en une ligne, le temps de le lire : il s’efface ensuite pour rendre la vue. */
export function SceneHint({ children, className }: { children: string; className?: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(false), HINT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div className={cn('pointer-events-none absolute inset-x-2.5 z-10 flex justify-center', className)}>
      <p className="rounded-full bg-stage/85 px-3 py-1.5 text-center text-xs font-medium text-stage-foreground">{children}</p>
    </div>
  );
}
