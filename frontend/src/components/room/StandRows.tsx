'use client';

/**
 * Fauteuils réservables posés sur les gradins : toutes les rangées d’un même style sont dessinées en
 * un seul lot. Rangée par rangée, un théâtre de 2 000 places demandait plus de mille appels de dessin.
 */
import React, { useMemo, useRef } from 'react';
import { TheaterSeatRow, type SeatPose, type TheaterSeatVariant } from '@/components/room/TheaterSeatRow';
import { PmrSpotMarker } from '@/components/room/PmrSpotMarker';
import { ChairSelectionHalo } from '@/components/CatalogueFurnitureMeshes';
import { boltedRowFocus, clampRowSeatCount, computeRowSeatPose } from '@/lib/roomAmphitheaterGeom';
import { resolveChairVisual } from '@/lib/roomWebGLMaterials';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import type { ThreeEvent } from '@react-three/fiber';

export type StandRow = Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }>;
type Mods = { additive: boolean };

const SPACING_M = 0.55;
/** Au-delà, les fauteuils sont simplifiés. */
const FULL_DETAIL_MAX = 300;

type SeatRef = { rowId: string; index: number };

export const standRowStyleKey = (r: StandRow) => [r.storyId, r.chairType, r.chairStyle, r.seatMaterial, r.chairSeatColor, r.chairFrameColor, r.benchM].join('|');

/** Modèle de siège dessiné : banc continu, siège d’amphi en bois ou plastique, sinon fauteuil. */
function standSeatVariant(row: StandRow): TheaterSeatVariant {
  if (row.benchM) return 'bench';
  if (row.seatMaterial === 'wood' || row.seatMaterial === 'plastic') return 'folding';
  return row.chairStyle === 'cinema' ? 'cinema' : row.chairType === 'ARMCHAIR' ? 'lounge' : 'theater';
}

export const StandRows = React.memo(function StandRows({ rows, widthM, heightM, selected, blockedByTable, hideBlocked, castShadow, light, onSelect, onGrab }: {
  /** Rangées de même style. */
  rows: readonly StandRow[];
  widthM: number;
  heightM: number;
  selected: ReadonlyArray<{ kind: string; id: string; seatIndex?: number }>;
  blockedByTable: ReadonlyMap<string, number[]>;
  hideBlocked: boolean;
  castShadow: boolean;
  /** Téléphone ou qualité brouillon. */
  light: boolean;
  onSelect: (seat: { kind: 'row'; id: string; seatIndex?: number }, mods: Mods) => void;
  onGrab?: (row: StandRow, e: ThreeEvent<PointerEvent>, select: boolean) => void;
}) {
  const { poses, seats, pmr } = useMemo(() => {
    const out: SeatPose[] = [];
    const refs: SeatRef[] = [];
    const spots: SeatPose[] = [];
    for (const row of rows) {
      const count = clampRowSeatCount(row.seatCount);
      const rot = ((row.rotation ?? 0) * Math.PI) / 180;
      const x = (row.x / 100 - 0.5) * widthM;
      const z = (row.y / 100 - 0.5) * heightM;
      const focus = boltedRowFocus(row.curve);
      const wheelchair = new Set(row.pmrSeatIndices ?? []);
      const gone = hideBlocked ? new Set(blockedByTable.get(row.id) ?? []) : null;
      for (let i = 0; i < count; i += 1) {
        if (gone?.has(i)) continue;
        const p = computeRowSeatPose(i, count, SPACING_M, row.curve ?? 0, row.elevationM ?? 0, focus, row.aisleSplit === true, row.aisleWidthPct);
        const pose = {
          localX: x + p.localX * Math.cos(rot) + p.localZ * Math.sin(rot),
          localZ: z - p.localX * Math.sin(rot) + p.localZ * Math.cos(rot),
          y: p.y,
          faceY: p.faceY + rot,
        };
        if (wheelchair.has(i)) {
          spots.push(pose);
          continue;
        }
        out.push(pose);
        refs.push({ rowId: row.id, index: i });
      }
    }
    return { poses: out, seats: refs, pmr: spots };
  }, [rows, widthM, heightM, hideBlocked, blockedByTable]);

  /** L’appui a trouvé le bloc déjà choisi : le relâcher choisit un fauteuil. */
  const seatPick = useRef(false);
  const ids = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const mine = selected.filter((s) => s.kind === 'row' && ids.has(s.id));
  // Un rang choisi seul s’éclaire ; le bloc entier se reconnaît déjà à sa structure.
  const picked = useMemo(() => {
    if (!mine.length || mine.length > 6) return [];
    const whole = new Set(mine.filter((s) => s.seatIndex == null).map((s) => s.id));
    const single = new Set(mine.filter((s) => s.seatIndex != null).map((s) => `${s.id}:${s.seatIndex}`));
    return seats.flatMap((s, i) => (whole.has(s.rowId) || single.has(`${s.rowId}:${s.index}`) ? [i] : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats, mine.map((s) => `${s.id}:${s.seatIndex ?? ''}`).join(',')]);
  const blocked = useMemo(() => {
    if (hideBlocked || !blockedByTable.size) return undefined;
    const taken = new Map([...blockedByTable].map(([id, list]) => [id, new Set(list)]));
    return new Set(seats.flatMap((s, i) => (taken.get(s.rowId)?.has(s.index) ? [i] : [])));
  }, [seats, blockedByTable, hideBlocked]);

  const sample = rows[0];
  if (!sample) return null;
  const visual = resolveChairVisual(sample.chairType, sample.chairStyle, sample.seatMaterial, { seat: sample.chairSeatColor, frame: sample.chairFrameColor });
  const mods = (e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => ({ additive: e.shiftKey || e.metaKey || e.ctrlKey });
  const groupOf = new Map(rows.map((r) => [r.id, r.groupId]));
  return (
    <group>
      <TheaterSeatRow
        poses={poses}
        spacing={SPACING_M}
        seatColor={visual.seatColor}
        frameColor={visual.frameColor}
        shellColor={sample.chairFrameColor}
        seatMaterial={sample.seatMaterial}
        variant={standSeatVariant(sample)}
        benchM={sample.benchM}
        light={light || poses.length > FULL_DETAIL_MAX}
        picked={picked}
        blocked={blocked}
        castShadow={castShadow}
        onSeatDown={onGrab ? (i, e) => {
          e.stopPropagation();
          const at = seats[i];
          const row = at && rows.find((r) => r.id === at.rowId);
          if (!row) return;
          // Premier appui : tout le bloc. Bloc déjà choisi : le fauteuil touché.
          const inBlock = mine.filter((s) => groupOf.get(s.id) === row.groupId);
          seatPick.current = inBlock.length > 0;
          if (!inBlock.some((s) => s.seatIndex != null)) onGrab(row, e, inBlock.length === 0);
        } : undefined}
        onSeat={(i, e) => {
          const at = seats[i];
          if (!at || blocked?.has(i)) return;
          e.stopPropagation();
          if (onGrab && (!seatPick.current || e.delta > 4)) return;
          onSelect({ kind: 'row', id: at.rowId, seatIndex: at.index }, mods(e));
        }}
      />
      {picked.length === 1 ? (
        <group position={[poses[picked[0]].localX, poses[picked[0]].y, poses[picked[0]].localZ]}>
          <ChairSelectionHalo selected />
        </group>
      ) : null}
      {pmr.map((p, i) => <PmrSpotMarker key={i} position={[p.localX, p.y, p.localZ]} rotationY={p.faceY} />)}
    </group>
  );
});
