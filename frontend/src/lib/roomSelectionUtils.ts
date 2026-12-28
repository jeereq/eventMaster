import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import {
  estimateTableFootprint,
  findClearLayoutSlot,
  makeLayoutId,
  placeCenteredItemWithClearance,
  placeFixtureWithClearance,
  refreshBlueprintMetadata,
} from '@/lib/roomLayoutUtils';
import {
  alignedPositions,
  clusterIndices,
  cxOf,
  cyOf,
  IMPORT_ALIGN_TOLERANCE,
  IMPORT_SNAP_STEP,
  median,
  snapPct,
  snapRotationDeg,
  type AlignBox,
  type AlignMode as SharedAlignMode,
} from '@/lib/layoutAlignMath';
import { tidyRowsColumn, type BlockRow } from '@/lib/roomRowBlock';
import { editStand, placeStandCopy, isStandZone, standRowsOf, type StandZone } from '@/lib/roomStandEdit';
import {
  enforceRealLayoutClearances,
  detectLayoutClearanceConflicts,
  isVenuePlaced,
  REAL_CLEARANCE_METERS,
  CLEARANCE_PRESETS,
  type ClearancePreset,
  type ClearanceAnalysisReport,
  type LayoutClearanceConflict,
} from '@/lib/roomLayoutClearance';

export {
  enforceRealLayoutClearances,
  detectLayoutClearanceConflicts,
  REAL_CLEARANCE_METERS,
  CLEARANCE_PRESETS,
  type ClearancePreset,
  type ClearanceAnalysisReport,
  type LayoutClearanceConflict,
};

export type LayoutSelectableKind = 'table' | 'row' | 'zone' | 'fixture' | 'chair' | 'wall';

export type LayoutSelectionItem = {
  kind: LayoutSelectableKind;
  id: string;
  /** Siège attaché (table ou rangée) — indépendant du plateau / de la rangée. */
  seatIndex?: number;
};

export type AlignMode = SharedAlignMode;

export type LayoutBounds = {
  kind: LayoutSelectableKind;
  id: string;
  /** Coin haut-gauche (ou centre pour points). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** true = x,y est le centre (table, chaise, rangée). */
  isCenter: boolean;
  groupId?: string;
};

export const alignModeLabels: Record<AlignMode, string> = {
  left: 'Aligner à gauche',
  right: 'Aligner à droite',
  centerX: 'Centrer horizontalement',
  top: 'Aligner en haut',
  bottom: 'Aligner en bas',
  centerY: 'Centrer verticalement',
  distributeX: 'Répartir horizontalement',
  distributeY: 'Répartir verticalement',
  centerRoomX: 'Centrer dans la salle (horizontal)',
  centerRoomY: 'Centrer dans la salle (vertical)',
  gridTidy: 'Organiser en grille propre',
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

/** Boîte utile d’un élément sélectionnable (en % canvas). */
export function getSelectionBounds(
  blueprint: RoomLayoutBlueprint,
  item: LayoutSelectionItem,
): LayoutBounds | null {
  if (item.kind === 'wall') return null;

  if (item.kind === 'fixture') {
    const f = blueprint.fixtures.find((x) => x.id === item.id);
    if (!f) return null;
    return {
      kind: 'fixture',
      id: f.id,
      x: f.x,
      y: f.y,
      w: f.w,
      h: f.h,
      isCenter: false,
      groupId: f.groupId,
    };
  }

  const furn = blueprint.furniture.find((x) => x.id === item.id);
  if (!furn) return null;

  if (furn.kind === 'zone') {
    return {
      kind: 'zone',
      id: furn.id,
      x: furn.x,
      y: furn.y,
      w: furn.w,
      h: furn.h,
      isCenter: false,
      groupId: furn.groupId,
    };
  }

  if (furn.kind === 'table' || furn.kind === 'chair' || furn.kind === 'row') {
    const size = furn.kind === 'table'
      ? estimateTableFootprint(furn.shape, furn.capacity, {
          customWidthM: furn.customWidthM,
          customDepthM: furn.customDepthM,
          customRadiusM: furn.customRadiusM,
        }, furn.seatingSide)
      : furn.kind === 'row'
        ? rowFootprint(furn.seatCount)
        : { w: 3, h: 3 };
    return {
      kind: furn.kind,
      id: furn.id,
      x: furn.x,
      y: furn.y,
      w: size.w,
      h: size.h,
      isCenter: true,
      groupId: furn.groupId,
    };
  }

  return null;
}

function rowFootprint(seatCount: number): { w: number; h: number } {
  return { w: Math.min(40, Math.max(8, seatCount * 2.2)), h: 5 };
}

const FLOOR_FIXTURE_KINDS = new Set<RoomLayoutBlueprint['fixtures'][number]['kind']>([
  'aisle',
  'carpet',
  'stage',
  'podium',
  'buffet',
  'corridor',
  'decal',
  'flower',
  'arch',
  'partition',
  'pedestal',
  'djBooth',
  'speaker',
  'screen',
  'fountain',
  'gazebo',
  'instrument',
  'bar',
  'orderCounter',
  'pickupCounter',
  'pizzaOven',
  'kitchenLine',
  'displayCase',
  'stylingStation',
  'washBasin',
  'condimentStation',
  'loungeSofa',
  'car',
  'parasol',
  'landscape',
  'homeFurniture',
  'customElement',
]);

function applyPosition(
  blueprint: RoomLayoutBlueprint,
  item: LayoutSelectionItem,
  pos: { x: number; y: number },
): RoomLayoutBlueprint {
  const x = clamp(pos.x, 1, 99);
  const y = clamp(pos.y, 1, 99);
  if (item.kind === 'fixture') {
    return {
      ...blueprint,
      fixtures: blueprint.fixtures.map((f) => (f.id === item.id ? { ...f, x, y } : f)),
    };
  }
  return {
    ...blueprint,
    furniture: blueprint.furniture.map((f) => (f.id === item.id ? { ...f, x, y } : f)),
  };
}

/** Aligne ou répartit les éléments sélectionnés (min. 2). */
export function alignLayoutSelection(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
  mode: AlignMode,
): RoomLayoutBlueprint {
  // Rangées de fauteuils : « en grille » les empile en une colonne (un rang par ligne,
  // même axe, écart régulier) au lieu de les répartir en carré comme des tables.
  if (mode === 'gridTidy' && selection.length > 1 && selection.every((s) => s.kind === 'row')) {
    const ids = new Set(selection.map((s) => s.id));
    const rows = blueprint.furniture.filter((f): f is Extract<typeof f, { kind: 'row' }> => f.kind === 'row' && ids.has(f.id));
    const moves = tidyRowsColumn(rows as BlockRow[]);
    return refreshBlueprintMetadata({
      ...blueprint,
      furniture: blueprint.furniture.map((f) => (moves.has(f.id) ? { ...f, ...moves.get(f.id) } : f)),
    });
  }
  const boxes = selection
    .map((s) => getSelectionBounds(blueprint, s))
    .filter((b): b is LayoutBounds => Boolean(b));
  const moves = alignedPositions(boxes, mode);
  if (moves.size === 0) return blueprint;

  let next = blueprint;
  for (const box of boxes) {
    const pos = moves.get(box.id);
    if (!pos) continue;
    next = applyPosition(next, { kind: box.kind, id: box.id }, pos);
  }
  return refreshBlueprintMetadata(next);
}

function toAlignBox(bounds: LayoutBounds): AlignBox {
  return { id: bounds.id, x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h, isCenter: bounds.isCenter };
}

/**
 * Grille d’import : 0,5 % de la salle, sans dépasser 10 cm. Dans une salle de 80 m, un demi pour cent
 * ferait 40 cm : assez pour décaler un fauteuil d’une demi-place ou fermer un passage.
 */
function snapFloorItemPosition<T extends { x: number; y: number; rotation?: number }>(item: T, canvas: { widthM: number; heightM: number }): T {
  if (isVenuePlaced(item)) return item;
  const step = (sideM: number) => Math.min(IMPORT_SNAP_STEP, 10 / Math.max(1, sideM));
  const snap = (v: number, sideM: number) => Math.round(snapPct(v, step(sideM)) * 1000) / 1000;
  return {
    ...item,
    x: snap(item.x, canvas.widthM),
    y: snap(item.y, canvas.heightM),
    rotation: snapRotationDeg(item.rotation),
  };
}

function applyClusterAxis(
  blueprint: RoomLayoutBlueprint,
  items: LayoutSelectionItem[],
  axis: 'x' | 'y',
): RoomLayoutBlueprint {
  const boxes = items
    .map((item) => getSelectionBounds(blueprint, item))
    .filter((box): box is LayoutBounds => Boolean(box));
  if (boxes.length < 2) return blueprint;
  const values = boxes.map((box) => (axis === 'x' ? cxOf(toAlignBox(box)) : cyOf(toAlignBox(box))));
  const groups = clusterIndices(values, IMPORT_ALIGN_TOLERANCE);
  let next = blueprint;
  for (const group of groups) {
    if (group.length < 2) continue;

    // Ne pas aligner des éléments qui se chevauchent déjà sur l'axe perpendiculaire
    // pour éviter de les empiler au même point
    const hasPerpOverlap = group.some((i, idx) => {
      const b1 = boxes[i];
      return group.slice(idx + 1).some((j) => {
        const b2 = boxes[j];
        if (axis === 'y') {
          const dist = Math.abs(cxOf(toAlignBox(b1)) - cxOf(toAlignBox(b2)));
          const minSep = (b1.w + b2.w) / 2;
          return dist < minSep;
        } else {
          const dist = Math.abs(cyOf(toAlignBox(b1)) - cyOf(toAlignBox(b2)));
          const minSep = (b1.h + b2.h) / 2;
          return dist < minSep;
        }
      });
    });
    if (hasPerpOverlap) continue;

    const target = snapPct(median(group.map((index) => values[index])), IMPORT_SNAP_STEP);
    for (const index of group) {
      const box = boxes[index];
      const pos = axis === 'x'
        ? { x: box.isCenter ? target : target - box.w / 2, y: box.y }
        : { x: box.x, y: box.isCenter ? target : target - box.h / 2 };
      next = applyPosition(next, { kind: box.kind, id: box.id }, pos);
    }
  }
  return next;
}

/** Grille + alignement + dés-empilement et écartements réels du mobilier au sol. */
export function tidyImportedFloorLayout(
  blueprint: RoomLayoutBlueprint,
  options: {
    /**
     * Salle réelle relevée (vidéo) : on garde les écarts mesurés. Ni réalignement approximatif,
     * ni normes de réception (1,4 m entre tables, 0,9 m le long des murs) qui décolleraient
     * les banquettes du mur et écarteraient les tables de leur banquette.
     */
    keepRealSpacing?: boolean;
  } = {},
): RoomLayoutBlueprint {
  // L’aimantation arrondit au demi-pour-cent : 10 cm dans une salle de 20 m, assez pour rentrer dans un mur.
  if (options.keepRealSpacing) return refreshBlueprintMetadata(blueprint);

  let next: RoomLayoutBlueprint = {
    ...blueprint,
    furniture: blueprint.furniture.map((item) => snapFloorItemPosition(item, blueprint.canvas)),
    fixtures: blueprint.fixtures.map((item) => (
      FLOOR_FIXTURE_KINDS.has(item.kind) ? snapFloorItemPosition(item, blueprint.canvas) : item
    )),
  };

  const tables: LayoutSelectionItem[] = next.furniture
    .filter((item) => item.kind === 'table')
    .map((item) => ({ kind: 'table' as const, id: item.id }));
  const rows: LayoutSelectionItem[] = next.furniture
    .filter((item) => item.kind === 'row')
    .map((item) => ({ kind: 'row' as const, id: item.id }));

  // Seules les tables et rangées peuvent être alignées en rangée/colonne si non chevauchantes
  for (const group of [tables, rows]) {
    next = applyClusterAxis(next, group, 'y');
    next = applyClusterAxis(next, group, 'x');
  }

  // Dés-empilement strict des chaises et application des écartements physiques réels
  next = enforceRealLayoutClearances(next);

  return refreshBlueprintMetadata(next);
}

/**
 * Sépare les blocs de places (tribune + ses rangées) du reste de la sélection : on les tourne, copie
 * ou retourne d’un seul tenant, en mètres, sinon les fauteuils quittent leurs marches.
 */
function splitStandBlocks(blueprint: RoomLayoutBlueprint, selection: LayoutSelectionItem[]) {
  const picked = new Set(selection.map((s) => s.id));
  const stands = blueprint.furniture.filter((f): f is StandZone => picked.has(f.id) && isStandZone(f));
  const taken = new Set(stands.flatMap((z) => [z.id, ...standRowsOf(blueprint, z).map((r) => r.id)]));
  return { stands, rest: selection.filter((s) => !taken.has(s.id)) };
}

const wrapDeg = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** Une salle de bâtiment tient à ses murs : elle ne se déplace, ne se tourne ni ne se copie comme un meuble. */
function withoutSpaces(blueprint: RoomLayoutBlueprint, selection: LayoutSelectionItem[]): LayoutSelectionItem[] {
  const spaces = new Set(blueprint.furniture.filter((f) => f.kind === 'zone' && f.space).map((f) => f.id));
  return spaces.size ? selection.filter((s) => !spaces.has(s.id)) : selection;
}

/** Déplace plusieurs éléments d’un delta en %. */
export function moveLayoutSelectionByDelta(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
  dx: number,
  dy: number,
): RoomLayoutBlueprint {
  selection = withoutSpaces(blueprint, selection);
  let next = blueprint;
  const placed = new Set(blueprint.furniture.filter(isVenuePlaced).map((f) => f.id));
  const moved = new Set(selection.filter((s) => placed.has(s.id)).map((s) => s.id));
  if (moved.size) {
    // Une tribune tournée a un coin hors du plan : la borner décalerait ses rangées.
    next = { ...next, furniture: next.furniture.map((f) => (moved.has(f.id) ? { ...f, x: f.x + dx, y: f.y + dy } : f)) };
  }
  for (const item of selection) {
    if (item.kind === 'wall' || moved.has(item.id)) continue;
    const box = getSelectionBounds(next, item);
    if (!box) continue;
    next = applyPosition(next, item, { x: box.x + dx, y: box.y + dy });
  }
  return next;
}

/** Étend la sélection à tous les membres des groupes concernés. */
export function expandSelectionWithGroups(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
): LayoutSelectionItem[] {
  if (selection.some((s) => typeof s.seatIndex === 'number')) return selection;
  const groupIds = new Set<string>();
  for (const s of selection) {
    const b = getSelectionBounds(blueprint, s);
    if (b?.groupId) groupIds.add(b.groupId);
  }
  if (groupIds.size === 0) return selection;

  const extra: LayoutSelectionItem[] = [];
  for (const f of blueprint.fixtures) {
    if (f.groupId && groupIds.has(f.groupId)) {
      extra.push({ kind: 'fixture', id: f.id });
    }
  }
  for (const f of blueprint.furniture) {
    if ('groupId' in f && f.groupId && groupIds.has(f.groupId)) {
      const kind = f.kind as LayoutSelectableKind;
      if (kind === 'table' || kind === 'chair' || kind === 'row' || kind === 'zone') {
        extra.push({ kind, id: f.id });
      }
    }
  }

  const key = (s: LayoutSelectionItem) => `${s.kind}:${s.id}`;
  const map = new Map<string, LayoutSelectionItem>();
  [...selection, ...extra].forEach((s) => map.set(key(s), s));
  return [...map.values()];
}

export function groupLayoutSelection(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
): RoomLayoutBlueprint {
  const items = selection.filter((s) => s.kind !== 'wall');
  if (items.length < 2) return blueprint;
  const groupId = makeLayoutId('group');
  const ids = new Set(items.map((i) => i.id));

  return refreshBlueprintMetadata({
    ...blueprint,
    fixtures: blueprint.fixtures.map((f) =>
      ids.has(f.id) && items.some((i) => i.kind === 'fixture' && i.id === f.id)
        ? { ...f, groupId }
        : f,
    ),
    furniture: blueprint.furniture.map((f) =>
      ids.has(f.id) ? { ...f, groupId } : f,
    ),
  });
}

export function ungroupLayoutSelection(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
): RoomLayoutBlueprint {
  const groupIds = new Set<string>();
  for (const s of selection) {
    const b = getSelectionBounds(blueprint, s);
    if (b?.groupId) groupIds.add(b.groupId);
  }
  if (groupIds.size === 0) {
    // clear groupId only on selection
    const ids = new Set(selection.map((s) => s.id));
    return refreshBlueprintMetadata({
      ...blueprint,
      fixtures: blueprint.fixtures.map((f) =>
        ids.has(f.id) ? { ...f, groupId: undefined } : f,
      ),
      furniture: blueprint.furniture.map((f) =>
        ids.has(f.id) ? { ...f, groupId: undefined } : f,
      ),
    });
  }

  return refreshBlueprintMetadata({
    ...blueprint,
    fixtures: blueprint.fixtures.map((f) =>
      f.groupId && groupIds.has(f.groupId) ? { ...f, groupId: undefined } : f,
    ),
    furniture: blueprint.furniture.map((f) =>
      f.groupId && groupIds.has(f.groupId) ? { ...f, groupId: undefined } : f,
    ),
  });
}

const DUPLICATE_OFFSET_PCT = 6;

function copyLabel(value: string | undefined, fallback: string) {
  const base = value?.trim() || fallback;
  return base.endsWith('(copie)') ? base : `${base} (copie)`;
}

function nextFurnitureId(kind: LayoutSelectableKind) {
  if (kind === 'table') return makeLayoutId('table');
  if (kind === 'row') return makeLayoutId('row');
  if (kind === 'chair') return makeLayoutId('chair');
  if (kind === 'zone') return makeLayoutId('zone');
  return makeLayoutId(kind);
}

export type DuplicateLayoutResult = {
  blueprint: RoomLayoutBlueprint;
  selection: LayoutSelectionItem[];
};

/** Duplique la sélection (tables, sièges, rangées, zones, fixtures) en conservant le groupe. */
export function duplicateLayoutSelection(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
  options?: { offsetPct?: number },
): DuplicateLayoutResult {
  const offset = options?.offsetPct ?? DUPLICATE_OFFSET_PCT;
  const items = withoutSpaces(blueprint, selection).filter((s) => s.kind !== 'wall');
  if (items.length === 0) return { blueprint, selection };

  const keepGroup = items.length > 1 || items.some((item) => getSelectionBounds(blueprint, item)?.groupId);
  const newGroupId = keepGroup ? makeLayoutId('group') : undefined;
  const nextFurniture = [...blueprint.furniture];
  const nextFixtures = [...blueprint.fixtures];
  const copied: LayoutSelectionItem[] = [];

  const { stands, rest } = splitStandBlocks(blueprint, items);
  if (stands.length) {
    let next = blueprint;
    for (const source of stands) {
      const id = makeLayoutId('zone');
      const copy: StandZone = { ...source, id, label: copyLabel(source.label, 'Gradins'), ...placeStandCopy(next, source), groupId: makeLayoutId('stand') };
      const bookable = standRowsOf(blueprint, source).length > 0;
      next = editStand({ ...next, furniture: [...next.furniture, copy] }, id, { bookable, seatColor: standRowsOf(blueprint, source)[0]?.chairSeatColor ?? source.stand.seatColor }, () => makeLayoutId('row'));
      copied.push({ kind: 'zone', id });
    }
    if (!rest.length) return { blueprint: refreshBlueprintMetadata(next), selection: expandSelectionWithGroups(next, copied) };
    const others = duplicateLayoutSelection(next, rest, options);
    return { blueprint: others.blueprint, selection: [...expandSelectionWithGroups(next, copied), ...others.selection] };
  }

  for (const item of items) {
    if (item.kind === 'fixture') {
      const source = blueprint.fixtures.find((f) => f.id === item.id);
      if (!source) continue;
      const id = makeLayoutId('fixture');
      const draft = {
        ...source,
        id,
        x: clamp(source.x + offset, 1, Math.max(1, 99 - source.w)),
        y: clamp(source.y + offset, 1, Math.max(1, 99 - source.h)),
        label: copyLabel(source.label, source.kind),
        groupId: newGroupId,
      };
      nextFixtures.push(
        placeFixtureWithClearance({ ...blueprint, furniture: nextFurniture, fixtures: nextFixtures }, draft),
      );
      copied.push({ kind: 'fixture', id });
      continue;
    }

    const source = blueprint.furniture.find((f) => f.id === item.id);
    if (!source) continue;
    const id = nextFurnitureId(item.kind);
    if (source.kind === 'table') {
      nextFurniture.push(
        placeCenteredItemWithClearance(
          { ...blueprint, furniture: nextFurniture, fixtures: nextFixtures },
          {
            ...source,
            id,
            name: copyLabel(source.name, 'Table'),
            x: clamp(source.x + offset, 1, 99),
            y: clamp(source.y + offset, 1, 99),
            locked: false,
            groupId: newGroupId,
          },
          estimateTableFootprint(source.shape, source.capacity, undefined, source.seatingSide),
          'table',
        ),
      );
    } else if (source.kind === 'row') {
      nextFurniture.push(
        placeCenteredItemWithClearance(
          { ...blueprint, furniture: nextFurniture, fixtures: nextFixtures },
          {
            ...source,
            id,
            label: copyLabel(source.label, 'Rangée'),
            rowName: source.rowName ? copyLabel(source.rowName, source.rowName) : source.rowName,
            x: clamp(source.x + offset, 1, 99),
            y: clamp(source.y + offset, 1, 99),
            groupId: newGroupId,
          },
          { w: Math.min(40, Math.max(8, source.seatCount * 2.2)), h: 5 },
          'row',
        ),
      );
    } else if (source.kind === 'chair') {
      nextFurniture.push(
        placeCenteredItemWithClearance(
          { ...blueprint, furniture: nextFurniture, fixtures: nextFixtures },
          {
            ...source,
            id,
            label: source.label ? copyLabel(source.label, 'Siège') : source.label,
            x: clamp(source.x + offset, 1, 99),
            y: clamp(source.y + offset, 1, 99),
            locked: false,
            groupId: newGroupId,
          },
          { w: 3, h: 3 },
          'chair',
        ),
      );
    } else if (source.kind === 'zone') {
      const draft = {
        ...source,
        id,
        label: copyLabel(source.label, 'Zone'),
        x: clamp(source.x + offset, 1, Math.max(1, 99 - source.w)),
        y: clamp(source.y + offset, 1, Math.max(1, 99 - source.h)),
        groupId: newGroupId,
      };
      const slot = findClearLayoutSlot(
        { ...blueprint, furniture: nextFurniture, fixtures: nextFixtures },
        {
          w: draft.w,
          h: draft.h,
          preferred: { x: draft.x, y: draft.y },
          storyId: draft.storyId,
          kind: 'zone',
        },
      );
      nextFurniture.push({ ...draft, x: slot.x, y: slot.y });
    }
    copied.push({ kind: item.kind, id });
  }

  if (copied.length === 0) return { blueprint, selection };

  const sanitized = enforceRealLayoutClearances({
    ...blueprint,
    furniture: nextFurniture,
    fixtures: nextFixtures,
  });

  return {
    blueprint: refreshBlueprintMetadata(sanitized as RoomLayoutBlueprint),
    selection: copied,
  };
}

/** Éléments copiés (Ctrl+C) : instantané figé, indépendant des modifications suivantes. */
export type LayoutClipboard = {
  furniture: RoomLayoutBlueprint['furniture'];
  fixtures: RoomLayoutBlueprint['fixtures'];
};

/** Copie la sélection (groupes compris) dans un presse-papier interne. */
export function copyLayoutSelection(blueprint: RoomLayoutBlueprint, selection: LayoutSelectionItem[]): LayoutClipboard | null {
  const items = expandSelectionWithGroups(blueprint, selection).filter((s) => s.kind !== 'wall');
  const furnitureIds = new Set(items.filter((s) => s.kind !== 'fixture').map((s) => s.id));
  const fixtureIds = new Set(items.filter((s) => s.kind === 'fixture').map((s) => s.id));
  const clip: LayoutClipboard = {
    furniture: structuredClone(blueprint.furniture.filter((f) => furnitureIds.has(f.id))),
    fixtures: structuredClone(blueprint.fixtures.filter((f) => fixtureIds.has(f.id))),
  };
  return clip.furniture.length + clip.fixtures.length > 0 ? clip : null;
}

/**
 * Colle le presse-papier sur l’étage `storyId` (décalé comme une duplication) : fonctionne même si
 * les originaux ont été supprimés ou modifiés depuis, ou si l’on a changé d’étage.
 */
export function pasteLayoutClipboard(blueprint: RoomLayoutBlueprint, clip: LayoutClipboard, storyId?: string): DuplicateLayoutResult {
  const tag = makeLayoutId('clip');
  const tempFurniture = clip.furniture.map((f, i) => ({ ...structuredClone(f), id: `${tag}-f${i}`, storyId: storyId ?? f.storyId }));
  const tempFixtures = clip.fixtures.map((f, i) => ({ ...structuredClone(f), id: `${tag}-x${i}`, storyId: storyId ?? f.storyId }));
  const staged = {
    ...blueprint,
    furniture: [...blueprint.furniture, ...tempFurniture],
    fixtures: [...blueprint.fixtures, ...tempFixtures],
  } as RoomLayoutBlueprint;
  const selection: LayoutSelectionItem[] = [
    ...tempFurniture.map((f) => ({ kind: f.kind as LayoutSelectionItem['kind'], id: f.id })),
    ...tempFixtures.map((f) => ({ kind: 'fixture' as const, id: f.id })),
  ];
  const result = duplicateLayoutSelection(staged, selection);
  if (result.blueprint === staged) return { blueprint, selection: [] };
  const isTemp = (id: string) => id.startsWith(`${tag}-`);
  return {
    blueprint: refreshBlueprintMetadata({
      ...result.blueprint,
      furniture: result.blueprint.furniture.filter((f) => !isTemp(f.id)),
      fixtures: result.blueprint.fixtures.filter((f) => !isTemp(f.id)),
    } as RoomLayoutBlueprint),
    selection: result.selection,
  };
}

function selectionCentroid(boxes: LayoutBounds[]) {
  const xs = boxes.map(cxOf);
  const ys = boxes.map(cyOf);
  return {
    x: xs.reduce((sum, n) => sum + n, 0) / boxes.length,
    y: ys.reduce((sum, n) => sum + n, 0) / boxes.length,
  };
}

function applyBoxTransform(
  blueprint: RoomLayoutBlueprint,
  box: LayoutBounds,
  nextCenter: { x: number; y: number },
  nextSize?: { w: number; h: number },
  extraRotation = 0,
): RoomLayoutBlueprint {
  const w = nextSize?.w ?? box.w;
  const h = nextSize?.h ?? box.h;
  const x = box.isCenter ? nextCenter.x : nextCenter.x - w / 2;
  const y = box.isCenter ? nextCenter.y : nextCenter.y - h / 2;
  let next = applyPosition(blueprint, { kind: box.kind, id: box.id }, { x, y });
  if (box.kind === 'fixture' && nextSize) {
    next = {
      ...next,
      fixtures: next.fixtures.map((f) => (f.id === box.id ? { ...f, w, h } : f)),
    };
  }
  if (box.kind === 'zone' && nextSize) {
    next = {
      ...next,
      furniture: next.furniture.map((f) =>
        f.id === box.id && f.kind === 'zone' ? { ...f, w, h } : f,
      ),
    };
  }
  if (extraRotation) {
    const addRot = (current?: number) => ((current ?? 0) + extraRotation + 360) % 360;
    if (box.kind === 'fixture') {
      next = {
        ...next,
        fixtures: next.fixtures.map((f) => (f.id === box.id ? { ...f, rotation: addRot(f.rotation) } : f)),
      };
    } else {
      next = {
        ...next,
        furniture: next.furniture.map((f) => (f.id === box.id ? { ...f, rotation: addRot(f.rotation) } : f)),
      };
    }
  }
  return next;
}

/** Tourne la sélection d'un angle en degrés autour de son centre (sens horaire). Par défaut 90°. */
export function rotateLayoutSelection(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
  angleDeg = 90,
): RoomLayoutBlueprint {
  selection = withoutSpaces(blueprint, selection);
  const { stands, rest } = splitStandBlocks(blueprint, selection);
  if (stands.length) {
    const turned = stands.reduce(
      (bp, z) => editStand(bp, z.id, { rotation: wrapDeg((z.rotation ?? 0) + angleDeg) }, () => makeLayoutId('row')),
      blueprint,
    );
    return rest.length ? rotateLayoutSelection(turned, rest, angleDeg) : refreshBlueprintMetadata(turned);
  }
  const boxes = selection
    .map((s) => getSelectionBounds(blueprint, s))
    .filter((b): b is LayoutBounds => Boolean(b));
  if (boxes.length === 0) return blueprint;
  const origin = selectionCentroid(boxes);
  let next = blueprint;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  for (const box of boxes) {
    const dx = cxOf(box) - origin.x;
    const dy = cyOf(box) - origin.y;
    // Rotation 2D du centre de chaque boîte autour du barycentre
    const nextDx = dx * cos - dy * sin;
    const nextDy = dx * sin + dy * cos;

    // Pour les zones (rectangles d'ambiance 2D sans propriété rotation CSS),
    // on permute largeur et hauteur lors des rotations orthogonales (90° / 270°)
    const isOrthogonal = Math.abs(angleDeg % 180) === 90;
    const swapSize = isOrthogonal && box.kind === 'zone';

    next = applyBoxTransform(
      next,
      box,
      { x: origin.x + nextDx, y: origin.y + nextDy },
      swapSize ? { w: box.h, h: box.w } : undefined,
      angleDeg,
    );
  }
  return refreshBlueprintMetadata(next);
}

/** Calcule l'angle d'orientation (en degrés 0..360) d'un point vers un autre. */
export function calculateAngleToPoint(fromX: number, fromY: number, targetX: number, targetY: number): number {
  const dx = targetX - fromX;
  const dy = targetY - fromY;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return 0;
  // Convention EventMaster 2D & 3D : 0° = Sud, 90° = Est, 180° = Nord, 270° = Ouest
  let deg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
  if (deg < 0) deg += 360;
  return deg % 360;
}

/** Trouve le point focal de scène ou de podium du plan (ou le fond de scène par défaut). */
export function findPrimaryStageFocus(blueprint: RoomLayoutBlueprint): { x: number; y: number } {
  const stage = blueprint.fixtures.find((f) => f.kind === 'stage' || f.kind === 'podium');
  if (stage) {
    return { x: stage.x + stage.w / 2, y: stage.y + stage.h / 2 };
  }
  return { x: 50, y: 12 };
}

/** Trouve la table la plus proche d'un point (pour orienter une chaise libre par exemple). */
export function findClosestTableCenter(
  blueprint: RoomLayoutBlueprint,
  xPct: number,
  yPct: number,
  ignoreId?: string,
): { x: number; y: number } | null {
  let closest: { x: number; y: number; dist: number } | null = null;
  for (const item of blueprint.furniture) {
    if (item.kind !== 'table' || item.id === ignoreId) continue;
    const dist = Math.hypot(item.x - xPct, item.y - yPct);
    if (!closest || dist < closest.dist) {
      closest = { x: item.x, y: item.y, dist };
    }
  }
  return closest ? { x: closest.x, y: closest.y } : null;
}

export type SmartOrientationTarget = 'stage' | 'center' | 'closestTable' | 'closestWall';

/** Oriente chaque élément de la sélection vers une cible intelligente (scène, centre, table la plus proche, mur). */
export function orientSelectionTowards(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
  target: SmartOrientationTarget,
): RoomLayoutBlueprint {
  const ids = new Set(selection.map((s) => s.id));
  const stageFocus = findPrimaryStageFocus(blueprint);

  const getTargetPos = (x: number, y: number, id: string): { x: number; y: number } => {
    if (target === 'stage') return stageFocus;
    if (target === 'center') return { x: 50, y: 50 };
    if (target === 'closestTable') {
      const tbl = findClosestTableCenter(blueprint, x, y, id);
      return tbl ?? stageFocus;
    }
    // closestWall : orienter vers l'intérieur de la salle (loin du mur le plus proche)
    const distTop = y;
    const distBottom = 100 - y;
    const distLeft = x;
    const distRight = 100 - x;
    const minDist = Math.min(distTop, distBottom, distLeft, distRight);
    if (minDist === distTop) return { x, y: 100 };
    if (minDist === distBottom) return { x, y: 0 };
    if (minDist === distLeft) return { x: 100, y };
    return { x: 0, y };
  };

  const nextFurniture = blueprint.furniture.map((item) => {
    if (!ids.has(item.id)) return item;
    const targetPos = getTargetPos(item.x, item.y, item.id);
    const rotation = calculateAngleToPoint(item.x, item.y, targetPos.x, targetPos.y);
    return { ...item, rotation };
  });

  const nextFixtures = blueprint.fixtures.map((item) => {
    if (!ids.has(item.id)) return item;
    const cx = item.x + item.w / 2;
    const cy = item.y + item.h / 2;
    const targetPos = getTargetPos(cx, cy, item.id);
    const rotation = calculateAngleToPoint(cx, cy, targetPos.x, targetPos.y);
    return { ...item, rotation };
  });

  return refreshBlueprintMetadata({
    ...blueprint,
    furniture: nextFurniture,
    fixtures: nextFixtures,
  });
}

export type FlipAxis = 'horizontal' | 'vertical';

/** Miroir de la sélection autour de son centre. */
export function flipLayoutSelection(
  blueprint: RoomLayoutBlueprint,
  selection: LayoutSelectionItem[],
  axis: FlipAxis,
): RoomLayoutBlueprint {
  const { stands, rest } = splitStandBlocks(blueprint, selection);
  if (stands.length) {
    const flipped = stands.reduce(
      (bp, z) => editStand(bp, z.id, { rotation: wrapDeg(axis === 'horizontal' ? -(z.rotation ?? 0) : 180 - (z.rotation ?? 0)) }, () => makeLayoutId('row')),
      blueprint,
    );
    return rest.length ? flipLayoutSelection(flipped, rest, axis) : refreshBlueprintMetadata(flipped);
  }
  const boxes = selection
    .map((s) => getSelectionBounds(blueprint, s))
    .filter((b): b is LayoutBounds => Boolean(b));
  if (boxes.length === 0) return blueprint;
  const origin = selectionCentroid(boxes);
  let next = blueprint;
  for (const box of boxes) {
    const cx = cxOf(box);
    const cy = cyOf(box);
    const nextCenter = axis === 'horizontal'
      ? { x: origin.x * 2 - cx, y: cy }
      : { x: cx, y: origin.y * 2 - cy };
    next = applyBoxTransform(next, box, nextCenter, undefined, 0);
  }
  return refreshBlueprintMetadata(next);
}

export function selectionKey(s: LayoutSelectionItem) {
  return typeof s.seatIndex === 'number' ? `${s.kind}:${s.id}:${s.seatIndex}` : `${s.kind}:${s.id}`;
}

/** Indices de sièges sélectionnés pour une table ou une rangée. */
export function selectedSeatIndicesFor(
  selection: LayoutSelectionItem[],
  kind: 'table' | 'row',
  id: string,
): number[] {
  return selection
    .filter((s) => s.kind === kind && s.id === id && typeof s.seatIndex === 'number')
    .map((s) => s.seatIndex as number);
}

export function toggleSelectionItem(
  current: LayoutSelectionItem[],
  item: LayoutSelectionItem,
): LayoutSelectionItem[] {
  const k = selectionKey(item);
  if (current.some((c) => selectionKey(c) === k)) {
    return current.filter((c) => selectionKey(c) !== k);
  }
  return [...current, item];
}

export function isItemSelected(
  selection: LayoutSelectionItem[],
  kind: LayoutSelectableKind,
  id: string,
) {
  return selection.some((s) => s.kind === kind && s.id === id);
}

/** Sélectionne l'intégralité des éléments mobiliers, zones et équipements du plan. */
export function selectAllItems(blueprint: RoomLayoutBlueprint): LayoutSelectionItem[] {
  const items: LayoutSelectionItem[] = [];
  for (const f of blueprint.furniture) {
    if (f.kind === 'table' || f.kind === 'chair' || f.kind === 'row' || (f.kind === 'zone' && !f.space)) {
      items.push({ kind: f.kind, id: f.id });
    }
  }
  for (const fix of blueprint.fixtures) {
    items.push({ kind: 'fixture', id: fix.id });
  }
  return items;
}

/** Filtre et sélectionne les éléments selon une catégorie spécifique (ex. toutes les tables, ou tous les écrans). */
export function selectItemsByKind(
  blueprint: RoomLayoutBlueprint,
  kindFilter: 'table' | 'chair' | 'row' | 'zone' | 'fixture' | 'screen',
): LayoutSelectionItem[] {
  if (kindFilter === 'screen') {
    return blueprint.fixtures
      .filter((f) => f.kind === 'screen')
      .map((f) => ({ kind: 'fixture', id: f.id }));
  }
  if (kindFilter === 'fixture') {
    return blueprint.fixtures.map((f) => ({ kind: 'fixture', id: f.id }));
  }
  return blueprint.furniture
    .filter((f) => f.kind === kindFilter)
    .map((f) => ({ kind: f.kind as LayoutSelectableKind, id: f.id }));
}

/** Inverse la sélection courante sur l'ensemble des éléments du plan. */
export function invertSelection(
  blueprint: RoomLayoutBlueprint,
  current: LayoutSelectionItem[],
): LayoutSelectionItem[] {
  const all = selectAllItems(blueprint);
  const currentKeys = new Set(current.map(selectionKey));
  return all.filter((item) => !currentKeys.has(selectionKey(item)));
}

/** Sélectionne tous les éléments intersectant un rectangle tracé sur le canvas (% 0–100). */
export function selectItemsInRect(
  blueprint: RoomLayoutBlueprint,
  rect: { x: number; y: number; w: number; h: number },
): LayoutSelectionItem[] {
  const minX = Math.min(rect.x, rect.x + rect.w);
  const maxX = Math.max(rect.x, rect.x + rect.w);
  const minY = Math.min(rect.y, rect.y + rect.h);
  const maxY = Math.max(rect.y, rect.y + rect.h);

  // Surface minimale pour éviter les clics stationnaires
  if (maxX - minX < 0.5 && maxY - minY < 0.5) return [];

  const all = selectAllItems(blueprint);
  const hits: LayoutSelectionItem[] = [];

  for (const item of all) {
    const box = getSelectionBounds(blueprint, item);
    if (!box) continue;
    const boxL = box.isCenter ? box.x - box.w / 2 : box.x;
    const boxR = box.isCenter ? box.x + box.w / 2 : box.x + box.w;
    const boxT = box.isCenter ? box.y - box.h / 2 : box.y;
    const boxB = box.isCenter ? box.y + box.h / 2 : box.y + box.h;

    const noOverlap = boxR < minX || boxL > maxX || boxB < minY || boxT > maxY;
    if (!noOverlap) {
      hits.push(item);
    }
  }

  return hits;
}
