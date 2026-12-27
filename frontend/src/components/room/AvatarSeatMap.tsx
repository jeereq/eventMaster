'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { Dices, X } from '@/components/icons';
import type { AvatarWalk } from '@/components/room/AvatarWalkCamera';
import { SCENE_BAR_SURFACE, sceneCellClass } from '@/components/room/SceneCommandBar';
import { cn } from '@/lib/cn';
import type { SimulatedGuest } from '@/lib/roomGuestSimulation';
import type { RoomSpace } from '@/lib/roomSpaces';
import {
  AVATAR_VIEW_FILTER_LABELS,
  SEAT_VIEW_GRADE_COLORS,
  filterAvatarViewers,
  nearestAvatarViewer,
  seatViewQuality,
  type AvatarViewFilter,
  type SeatViewGrade,
} from '@/lib/roomAvatarView';

const GRADES: SeatViewGrade[] = ['excellent', 'good', 'fair', 'far'];
const NEUTRAL = '#94a3b8';
const SHORT_LABELS: Record<SeatViewGrade, string> = { excellent: 'Excellente', good: 'Bonne', fair: 'Correcte', far: 'Difficile' };

/** Promeneur sur le plan : suit la caméra image par image, sans redessiner le plan. */
function WalkerMarker({ walkRef, dotR, coneM }: { walkRef: React.MutableRefObject<AvatarWalk>; dotR: number; coneM: number }) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      const { x, z, yaw } = walkRef.current;
      ref.current?.setAttribute('transform', `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${((-yaw * 180) / Math.PI).toFixed(1)})`);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [walkRef]);
  const side = Math.sin(0.42) * coneM;
  const ahead = Math.cos(0.42) * coneM;
  return (
    <g ref={ref}>
      <path d={`M 0 0 L ${-side} ${ahead} L ${side} ${ahead} Z`} className="fill-stage-foreground/35" />
      <circle r={dotR * 1.6} className="fill-stage-foreground stroke-stage" strokeWidth={dotR * 0.5} />
    </g>
  );
}

/**
 * Plan miniature de la salle pendant la vue à la place d'un invité, façon billetterie de stade :
 * chaque place est un point coloré selon sa vue sur la scène, la place occupée clignote
 * avec son cône de regard, et un clic sur le plan fait voler la caméra jusqu'à la place la plus proche.
 * En promenade, le plan montre où l'on se trouve et un clic y envoie le marcheur.
 *
 * Téléphone : une feuille qui prend toute la largeur, assez grande pour viser une place au doigt.
 * Au-delà : une carte dans le coin, qui reste ouverte pendant la visite.
 */
function AvatarSeatMap({
  widthM,
  heightM,
  guests,
  filter,
  filters,
  onFilter,
  onRandom,
  current,
  walkRef,
  stage,
  onPick,
  onGo,
  onClose,
  className,
}: {
  widthM: number;
  heightM: number;
  guests: SimulatedGuest[];
  filter: AvatarViewFilter;
  /** Tous, Assis, Debout, Piste : proposés quand il y a le choix. */
  filters: AvatarViewFilter[];
  onFilter: (filter: AvatarViewFilter) => void;
  onRandom: () => void;
  current: SimulatedGuest | null;
  /** Promenade en cours : position suivie en direct. */
  walkRef?: React.MutableRefObject<AvatarWalk>;
  stage: RoomSpace | null;
  onPick: (guest: SimulatedGuest) => void;
  /** Promenade : une destination vient d’être touchée. */
  onGo?: () => void;
  onClose: () => void;
  /** Place de la carte sur grand écran (haut de la scène). */
  className?: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const halfW = widthM / 2;
  const halfH = heightM / 2;
  const pad = Math.max(widthM, heightM) * 0.04;
  // Un point lisible quelle que soit la taille de la salle (≈ 2,4 % du grand côté, entre 0,22 et 0,6 m).
  const dotR = Math.min(0.6, Math.max(0.22, Math.max(widthM, heightM) * 0.012));

  const dots = useMemo(() => {
    const active = new Set(filterAvatarViewers(guests, filter).map((g) => g.id));
    return guests.map((g) => {
      const grade = stage ? seatViewQuality(g, stage.center).grade : null;
      return { g, grade, active: active.has(g.id) };
    });
  }, [guests, filter, stage]);

  const presentGrades = useMemo(() => {
    const set = new Set(dots.filter((d) => d.active && d.grade).map((d) => d.grade as SeatViewGrade));
    return GRADES.filter((g) => set.has(g));
  }, [dots]);

  const pick = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    if (walkRef) {
      walkRef.current.goal = { x: pt.x, z: pt.y };
      onGo?.();
      return;
    }
    const next = nearestAvatarViewer(guests, { x: pt.x, z: pt.y }, filter, Math.max(widthM, heightM) * 0.25);
    if (next) onPick(next);
  };

  const cone = current
    ? (() => {
        const len = Math.max(1.6, Math.max(widthM, heightM) * 0.1);
        const spread = 0.42;
        const a = current.rotY - spread;
        const b = current.rotY + spread;
        return `M ${current.x} ${current.z} L ${current.x + Math.sin(a) * len} ${current.z + Math.cos(a) * len} L ${current.x + Math.sin(b) * len} ${current.z + Math.cos(b) * len} Z`;
      })()
    : null;

  const title = walkRef ? 'Où aller ?' : 'Choisir une place';
  return (
    // Unités de la scène (cqh) : le plan tient aussi bien dans une vignette que sur un téléphone couché.
    <div className="pointer-events-none absolute inset-0 z-40 [container-type:size]">
      <div
        role="region"
        aria-label={title}
        className={cn(
          'pointer-events-auto absolute inset-x-2.5 bottom-[calc(0.625rem+var(--scene-safe-bottom,0px))] rounded-2xl p-1.5 @min-[640px]:inset-x-auto @min-[640px]:bottom-auto @min-[640px]:right-2.5 @min-[640px]:w-80',
          SCENE_BAR_SURFACE,
          'bg-stage',
          className,
          // Téléphone couché : toute la hauteur, sinon les places seraient trop petites pour le doigt.
          '@min-[640px]:[@container(height<480px)]:top-2.5',
        )}
      >
        <div className="flex items-center gap-1 pl-2">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
          {!walkRef ? (
            <button type="button" onClick={onRandom} title="Une autre place au hasard" className={sceneCellClass(false)}>
              <Dices className="h-4 w-4" aria-hidden />
              Au hasard
            </button>
          ) : null}
          <button type="button" onClick={onClose} title="Fermer le plan" aria-label="Fermer le plan" className={cn(sceneCellClass(false), 'w-[44px] px-0')}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {!walkRef && filters.length > 1 ? (
          <div role="group" aria-label="Invités à montrer" className="mb-1 flex gap-1 px-1">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => onFilter(f)}
                className={cn(sceneCellClass(false, filter === f), 'min-h-10 min-w-0 flex-1 px-2', filter !== f && 'bg-stage-foreground/10')}
              >
                {AVATAR_VIEW_FILTER_LABELS[f]}
              </button>
            ))}
          </div>
        ) : null}
      <svg
        ref={svgRef}
        viewBox={`${-halfW - pad} ${-halfH - pad} ${widthM + pad * 2} ${heightM + pad * 2}`}
        className="block max-h-[calc(100cqh-13.5rem)] min-h-24 w-full cursor-pointer touch-none select-none @min-[640px]:max-h-[calc(100cqh-16.5rem)] [@container(height<480px)]:max-h-[calc(100cqh-8.5rem)]"
        role="img"
        aria-label={walkRef ? 'Plan de la salle : touchez un endroit pour vous y rendre' : 'Plan de la salle : touchez une place pour vous y asseoir'}
        // Clic plutôt que pointerdown : la visionneuse coupe la propagation de pointerdown pour protéger le défilement.
        onClick={(e) => pick(e.clientX, e.clientY)}
      >
        <rect
          x={-halfW}
          y={-halfH}
          width={widthM}
          height={heightM}
          rx={Math.min(widthM, heightM) * 0.03}
          className="fill-stage-foreground/10 stroke-stage-foreground/35"
          strokeWidth={Math.max(widthM, heightM) * 0.008}
        />
        {stage ? (
          <g transform={`translate(${stage.center.x} ${stage.center.z}) rotate(${stage.rotationDeg})`}>
            <rect
              x={-stage.size.w / 2}
              y={-stage.size.d / 2}
              width={stage.size.w}
              height={stage.size.d}
              rx={0.2}
              className="fill-stage-foreground/85"
            />
          </g>
        ) : null}
        {cone ? <path d={cone} className="fill-stage-foreground/30" /> : null}
        {dots.map(({ g, grade, active }) => (
          <circle
            key={g.id}
            cx={g.x}
            cy={g.z}
            r={dotR}
            fill={grade ? SEAT_VIEW_GRADE_COLORS[grade] : NEUTRAL}
            opacity={active ? 0.9 : 0.2}
          />
        ))}
        {walkRef ? <WalkerMarker walkRef={walkRef} dotR={dotR} coneM={Math.max(1.6, Math.max(widthM, heightM) * 0.1)} /> : null}
        {current ? (
          <g>
            <circle cx={current.x} cy={current.z} r={dotR * 2.6} className="fill-none stroke-stage-foreground" strokeWidth={dotR * 0.7}>
              <animate attributeName="r" values={`${dotR * 1.8};${dotR * 3};${dotR * 1.8}`} dur="1.6s" repeatCount="indefinite" />
            </circle>
            <circle cx={current.x} cy={current.z} r={dotR * 1.35} className="fill-stage-foreground stroke-stage" strokeWidth={dotR * 0.4} />
          </g>
        ) : null}
      </svg>
        <p className="px-1.5 pb-0.5 pt-1 text-xs leading-4 text-stage-foreground/80 [@container(height<480px)]:hidden">
          {walkRef ? 'Touchez un endroit pour y marcher.' : presentGrades.length === 0 ? 'Touchez une place pour vous y asseoir.' : 'Vue sur la scène'}
        </p>
        {!walkRef && presentGrades.length > 0 ? (
          <ul className="flex flex-wrap gap-x-3 gap-y-0.5 px-1.5 pb-1 [@container(height<480px)]:hidden" aria-label="Vue sur la scène">
            {presentGrades.map((g) => (
              <li key={g} className="inline-flex items-center gap-1 text-xs leading-4 text-stage-foreground/90">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SEAT_VIEW_GRADE_COLORS[g] }} aria-hidden />
                {SHORT_LABELS[g]}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export default memo(AvatarSeatMap);
