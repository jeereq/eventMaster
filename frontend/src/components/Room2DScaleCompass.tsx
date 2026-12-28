'use client';

import React from 'react';
import { Compass } from '@/components/icons';

interface Room2DScaleCompassProps {
  widthM: number;
  heightM: number;
  showGrid?: boolean;
  className?: string;
  /**
   * `split` (défaut) : boussole en haut à gauche, dimensions en haut à droite, échelle en bas.
   * `grouped` : tout en bas à droite, pour laisser le haut aux contrôles de vue (éditeur, aperçus).
   */
  placement?: 'split' | 'grouped';
  /** Faux : seulement la grille (les repères sont alors affichés à part, hors du plan zoomé). */
  showLabels?: boolean;
  /** Pixels à l’écran pour un mètre : la barre d’échelle mesure alors exactement son segment. */
  pxPerMeter?: number;
  /** Surface réelle quand la salle n’occupe pas tout le plan (bâtiment en L, plusieurs étages). */
  floorM2?: number;
}

function formatMeters(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export default function Room2DScaleCompass({
  widthM,
  heightM,
  showGrid = true,
  className = '',
  placement = 'split',
  showLabels = true,
  pxPerMeter,
  floorM2,
}: Room2DScaleCompassProps) {
  const safeW = Math.max(2, widthM || 20);
  const safeH = Math.max(2, heightM || 16);
  const areaM2 = Math.round(floorM2 ?? safeW * safeH);

  // Déterminer un segment d'échelle adapté (ex: 2m ou 5m)
  const scaleM = pxPerMeter && pxPerMeter > 0
    ? ([1, 2, 5, 10, 20].find((m) => m * pxPerMeter >= 40) ?? 20)
    : safeW >= 25 ? 5 : safeW >= 12 ? 2 : 1;
  const scalePct = (scaleM / safeW) * 100;
  const barPx = (fallbackMin: number, fallbackMax: number) =>
    pxPerMeter && pxPerMeter > 0
      ? Math.round(scaleM * pxPerMeter)
      : Math.max(fallbackMin, Math.min(fallbackMax, scalePct * 2.5));

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      {/* Grille métrique d'arrière-plan (subdivisions 1m) */}
      {showGrid && (
        <svg
          className="absolute inset-0 w-full h-full opacity-15"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern
              id="arch-metric-grid"
              width={(1 / safeW) * 100}
              height={(1 / safeH) * 100}
              patternUnits="userSpaceOnUse"
            >
              <rect
                width={(1 / safeW) * 100}
                height={(1 / safeH) * 100}
                fill="none"
                stroke="currentColor"
                strokeWidth="0.15"
                opacity="0.6"
              />
            </pattern>
          </defs>
          <rect width="100" height="100" fill="url(#arch-metric-grid)" />
        </svg>
      )}

      {!showLabels ? null : placement === 'grouped' ? (
        <>
          {/* Repères d’architecte regroupés en bas à droite : ils ne masquent plus les contrôles de vue en haut. */}
          <div className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-2.5 px-2.5 py-1.5 rounded-md bg-black/60 text-white shadow-2xs border border-white/10">
            <span className="flex items-center gap-1 text-xs font-bold tracking-wider">
              <Compass className="w-4 h-4 text-amber-400" />
              N
            </span>
            <span className="hidden sm:block h-6 w-px bg-white/20" />
            <span className="hidden sm:inline text-xs font-mono font-semibold tabular-nums whitespace-nowrap">
              {formatMeters(safeW)} × {formatMeters(safeH)} m · {areaM2} m²
            </span>
            <span className="h-6 w-px bg-white/20" />
            <span className="flex flex-col items-stretch gap-0.5">
              <span className="flex items-center justify-between text-xs font-mono font-bold gap-2">
                <span>0</span>
                <span>{scaleM} m</span>
              </span>
              <span className="h-1.5 bg-white/20 rounded-xs overflow-hidden flex border border-white/40" style={{ width: `${barPx(40, 88)}px` }}>
                <span className="w-1/2 h-full bg-white" />
                <span className="w-1/2 h-full bg-black/80" />
              </span>
            </span>
          </div>
        </>
      ) : (
        <>
          {/* Rose des vents / Boussole NORD (Haut gauche) */}
          <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-black/60 text-white shadow-2xs border border-white/10 text-xs font-bold tracking-wider">
            <Compass className="w-4 h-4 text-amber-400" />
            <span>N</span>
          </div>

          {/* Dimensions réelles de la salle (Haut droite) */}
          <div className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1.5 rounded-md bg-black/60 text-white shadow-2xs border border-white/10 text-xs font-mono font-semibold tabular-nums">
            {safeW.toFixed(1)} m × {safeH.toFixed(1)} m ({areaM2} m²)
          </div>

          {/* Barre d'échelle métrique (Bas droite) */}
          <div className="absolute bottom-2.5 right-2.5 z-10 flex flex-col items-end gap-0.5 px-2.5 py-1.5 rounded-md bg-black/60 text-white shadow-2xs border border-white/10">
            <div className="flex items-center justify-between text-xs font-mono font-bold w-full gap-2.5">
              <span>0</span>
              <span>{scaleM} m</span>
            </div>
            <div className="h-1.5 bg-white/20 rounded-xs overflow-hidden flex border border-white/40" style={{ width: `${barPx(48, 100)}px` }}>
              <div className="w-1/2 h-full bg-white" />
              <div className="w-1/2 h-full bg-black/80" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
