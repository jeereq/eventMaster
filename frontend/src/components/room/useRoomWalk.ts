'use client';

import { useCallback, useMemo } from 'react';
import { isStoryVisible, worldElevationForStory } from '@/lib/roomBuildingUtils';
import { buildGuestSimulation, type SimulatedGuest } from '@/lib/roomGuestSimulation';
import { resolveBlueprintWalls, resolveFurnitureSurfaceAt, type RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { buildWalkPlan, type WalkPlan } from '@/lib/roomAvatarWalk';

/** Un rang de gradins porte le marcheur jusqu'à cette distance de ses sièges : marche, allée, palier du haut (m). */
const TIER_REACH_M = 1.7;

/**
 * Terrain de la promenade : ce qui arrête le marcheur (murs, tables, chaises, invités
 * debout) et la hauteur du sol sous ses pieds. Calculé seulement pendant la promenade.
 */
export function useRoomWalk(
  blueprint: RoomLayoutBlueprint,
  guests: SimulatedGuest[],
  active: boolean,
): { plan: WalkPlan; floorAt: (x: number, z: number) => number } | null {
  const storyId = blueprint.metadata?.activeStoryId;
  const seats = useMemo(() => {
    if (!active) return [] as SimulatedGuest[];
    return buildGuestSimulation(blueprint, {
      fill: 1,
      dancing: false,
      maxGuests: 4000,
      portraits: [],
      surfaceElevationAt: (x, y, id) => resolveFurnitureSurfaceAt(blueprint, x, y, { allowTable: false, ignoreId: id })?.elevationM ?? 0,
      storyElevation: (id) => worldElevationForStory(blueprint, id),
      storyVisible: (id) => isStoryVisible(blueprint, id),
    }).guests.filter((g) => g.pose === 'seated');
  }, [active, blueprint]);

  const plan = useMemo(() => {
    if (!active) return null;
    return buildWalkPlan({
      blueprint,
      walls: blueprint.metadata?.showWalls === false ? [] : resolveBlueprintWalls(blueprint),
      seats: [...seats, ...guests.filter((g) => g.pose !== 'seated').map((g) => ({ x: g.x, z: g.z, standing: true }))],
      storyVisible: (id) => isStoryVisible(blueprint, id),
    });
  }, [active, blueprint, seats, guests]);

  const tiers = useMemo(() => {
    const rows = new Set((blueprint.furniture ?? []).filter((f) => f.kind === 'row').map((f) => f.id));
    const inRows = seats.filter((s) => rows.has(s.id.slice(0, s.id.lastIndexOf(':'))));
    return inRows.some((s) => s.y > 0.05) ? inRows : [];
  }, [blueprint.furniture, seats]);

  const floorAt = useCallback((x: number, z: number) => {
    const widthM = blueprint.canvas?.widthM || 20;
    const depthM = blueprint.canvas?.heightM || 16;
    const hit = resolveFurnitureSurfaceAt(blueprint, (x / widthM + 0.5) * 100, (z / depthM + 0.5) * 100, { allowTable: false });
    const floor = worldElevationForStory(blueprint, storyId) + (hit?.elevationM ?? 0);
    // En gradins, on se tient sur la marche du siège le plus proche.
    let tier = floor;
    let nearest = TIER_REACH_M;
    for (const s of tiers) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < nearest) {
        nearest = d;
        tier = s.y;
      }
    }
    return Math.max(floor, tier);
  }, [blueprint, tiers, storyId]);

  return useMemo(() => (plan ? { plan, floorAt } : null), [plan, floorAt]);
}
