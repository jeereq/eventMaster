'use client';

import React from 'react';
import FixtureRenderer from '@/components/FixtureRenderer';
import { HOME_FURNITURE_META, isHomeFurnitureStyle } from '@/lib/roomHomeFurniture';
import { createBlueprintFixture, type RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import type { RoomPlanVisionItem } from '@/lib/roomPlanAi';

const TILE_PX = 38;
const FURNITURE_KINDS = new Set<RoomPlanVisionItem['kind']>(['table', 'row', 'chair', 'zone', 'coffeeTable']);

/** Petit dessin de l’objet, vu de dessus et à ses proportions, pour le reconnaître dans la liste. */
export default function ImportedObjectGlyph({ item, canvas }: {
  item: RoomPlanVisionItem;
  canvas: RoomLayoutBlueprint['canvas'];
}) {
  const wM = Math.max(0.1, ((item.w ?? 5) / 100) * canvas.widthM);
  const hM = Math.max(0.1, ((item.h ?? 5) / 100) * canvas.heightM);
  // Dessiné à plat, le long côté en travers, sauf un lit et une voiture, plus longs que larges.
  const homeStyle = item.kind === 'homeFurniture' && isHomeFurnitureStyle(item.homeStyle) ? item.homeStyle : undefined;
  const long = homeStyle ? HOME_FURNITURE_META[homeStyle].depthM > HOME_FURNITURE_META[homeStyle].widthM : item.kind === 'car';
  const [big, small] = [Math.max(wM, hM), Math.min(wM, hM)];
  const [w, h] = long ? [small, big] : [big, small];
  const scale = TILE_PX / Math.max(w, h);
  const size = { width: Math.max(8, w * scale), height: Math.max(8, h * scale) };
  let drawing: React.ReactNode;
  if (FURNITURE_KINDS.has(item.kind)) {
    const round = item.shape === 'round' || item.shape === 'cocktail' || item.shape === 'highTop' || item.shape === 'oval';
    drawing = (
      <span
        className="block h-full w-full border border-black/40"
        style={{ backgroundColor: item.color ?? (item.kind === 'zone' ? '#cbd5e1' : '#c9a273'), borderRadius: round ? '50%' : 4 }}
      />
    );
  } else {
    const base = createBlueprintFixture(item.kind as RoomLayoutBlueprint['fixtures'][number]['kind']);
    drawing = (
      <FixtureRenderer
        fill
        showLabel={false}
        fixture={{
          ...base,
          rotation: undefined,
          label: '',
          color: item.color ?? (homeStyle ? HOME_FURNITURE_META[homeStyle].color : base.color),
          ...(homeStyle ? { homeStyle } : {}),
          ...(item.kind === 'partition' ? { partitionStyle: 'straight' as const } : {}),
          ...(item.kind === 'screen' ? { screenKind: 'wallTv' as const } : {}),
        }}
      />
    );
  }
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-button)] border border-border bg-surface-muted" aria-hidden>
      <span className="relative block" style={size}>{drawing}</span>
    </span>
  );
}
