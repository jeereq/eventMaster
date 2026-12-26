'use client';

import { useEffect, useRef, useState } from 'react';
import type { AvatarWalk } from '@/components/room/AvatarWalkCamera';
import { cn } from '@/lib/cn';

/** Course du manche (px) entre le centre et la pleine vitesse. */
const REACH_PX = 38;

/** Manette tactile de la promenade : on pose le pouce et on pousse dans la direction voulue. */
export default function AvatarWalkPad({ walkRef, className }: { walkRef: React.MutableRefObject<AvatarWalk>; className?: string }) {
  const padRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  // Écouteurs posés sur la manette même : la vue 3D arrête les appuis avant qu'ils n'atteignent
  // React, pour ne pas faire défiler la page.
  useEffect(() => {
    const pad = padRef.current;
    if (!pad) return undefined;
    let pointer: number | null = null;
    const push = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      const k = len > REACH_PX ? REACH_PX / len : 1;
      setKnob({ x: dx * k, y: dy * k });
      walkRef.current.stick = { x: (dx * k) / REACH_PX, y: -(dy * k) / REACH_PX };
    };
    const rest = () => {
      pointer = null;
      walkRef.current.stick = { x: 0, y: 0 };
    };
    const onDown = (e: PointerEvent) => {
      if (pointer !== null) return;
      pointer = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      push(e);
    };
    const onMove = (e: PointerEvent) => {
      if (pointer === e.pointerId) push(e);
    };
    const onEnd = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      rest();
      setKnob({ x: 0, y: 0 });
    };
    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointermove', onMove);
    const ends = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;
    for (const type of ends) pad.addEventListener(type, onEnd);
    return () => {
      pad.removeEventListener('pointerdown', onDown);
      pad.removeEventListener('pointermove', onMove);
      for (const type of ends) pad.removeEventListener(type, onEnd);
      rest();
    };
  }, [walkRef]);

  return (
    <div
      ref={padRef}
      role="group"
      aria-label="Manette : poussez pour marcher"
      className={cn(
        'pointer-events-auto relative h-28 w-28 touch-none select-none rounded-full border border-white/50 bg-foreground/35 shadow-lg backdrop-blur-sm [&>*]:pointer-events-none',
        className,
      )}
    >
      {[0, 90, 180, 270].map((deg) => (
        <span key={deg} aria-hidden className="absolute inset-0" style={{ transform: `rotate(${deg}deg)` }}>
          <span className="absolute left-1/2 top-2 h-0 w-0 -translate-x-1/2 border-x-[6px] border-b-[8px] border-x-transparent border-b-white/80" />
        </span>
      ))}
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full bg-white/90 shadow-md"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  );
}
