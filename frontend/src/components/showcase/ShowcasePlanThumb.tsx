'use client';

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import RoomPlanTopView from '@/components/RoomPlanTopView';
import { ensureBlueprintDefaults, type RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { LayoutGrid } from '@/components/icons';
import { cn } from '@/lib/cn';

interface Props {
  blueprint?: RoomLayoutBlueprint | null;
  /** Largeur / hauteur du cadre (4/3 par défaut). */
  frameRatio?: number;
  className?: string;
}

/**
 * Aperçu du plan 2D vu du dessus, à l’échelle de la salle, centré dans un cadre fixe.
 * Dessiné seulement quand la carte approche de l’écran : une longue liste reste fluide.
 */
function ShowcasePlanThumb({ blueprint, frameRatio = 4 / 3, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || visible || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  const plan = useMemo(() => {
    if (!visible || !blueprint) return null;
    try {
      return ensureBlueprintDefaults(blueprint);
    } catch {
      return null;
    }
  }, [visible, blueprint]);

  const box = useMemo(() => {
    const w = Math.max(1, blueprint?.canvas?.widthM || 20);
    const h = Math.max(1, blueprint?.canvas?.heightM || 14);
    const ratio = w / h;
    return ratio > frameRatio
      ? { width: '100%', height: `${(frameRatio / ratio) * 100}%` }
      : { width: `${(ratio / frameRatio) * 100}%`, height: '100%' };
  }, [blueprint, frameRatio]);

  return (
    <div
      ref={ref}
      aria-hidden
      className={cn('relative overflow-hidden bg-stage', className)}
      style={{ aspectRatio: String(frameRatio) }}
    >
      {plan ? (
        <div className="absolute inset-[6%] flex items-center justify-center">
          <div className="relative" style={box}>
            <RoomPlanTopView blueprint={plan} showLabels={false} />
          </div>
        </div>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-stage-foreground/40">
          <LayoutGrid className="w-6 h-6" />
        </div>
      )}
    </div>
  );
}

export default memo(ShowcasePlanThumb);
