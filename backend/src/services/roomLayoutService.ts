import { armchairSeatCount, standSeatCount } from './venueLayoutStats.ts';

export type RoomType = 'SIMPLE' | 'BANQUET' | 'CONFERENCE' | 'AMPHITHEATER' | 'TENT' | 'CUSTOM';
export type ChairType =
  | 'BANQUET'
  | 'FOLDING'
  | 'THEATER'
  | 'STOOL'
  | 'ARMCHAIR'
  | 'WHEELCHAIR'
  | 'CROSSBACK'
  | 'GHOST'
  | 'MESH'
  | 'BARSTOOL'
  | 'POUF';
export type TableShape = 'round' | 'rectangular' | 'square' | 'oval' | 'arc';
export type RoomOutlineShape = 'rectangle' | 'square' | 'circle' | 'lShape' | 'hexagon' | 'octagon';
export type ColumnShape = 'round' | 'square';
export type FlowerType = 'rose' | 'tulipe' | 'orchidee' | 'tournesol' | 'lavande' | 'boquet' | 'personnalise';

export interface ImageCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutParams {
  tableCount?: number;
  tableShape?: TableShape;
  seatsPerTable?: number;
  rowCount?: number;
  seatsPerRow?: number;
  tierCount?: number;
  rowsPerTier?: number;
  chairType?: ChairType;
  tentWidthM?: number;
  tentLengthM?: number;
}

export interface RoomLayoutBlueprint {
  version: 1;
  roomType: RoomType;
  templateId?: string;
  roomOutline?: {
    shape: RoomOutlineShape;
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
  };
  canvas: { widthM: number; heightM: number };
  fixtures: Array<{
    id: string;
    kind: 'stage' | 'podium' | 'aisle' | 'entrance' | 'pillar' | 'perimeter' | 'column' | 'flower';
    x: number;
    y: number;
    w: number;
    h: number;
    rotation?: number;
    label?: string;
    columnShape?: ColumnShape;
    color?: string;
    imageUrl?: string;
    imageCrop?: ImageCropRect;
    flowerType?: FlowerType;
    flowerColor?: string;
  }>;
  furniture: Array<
    | {
        id: string;
        kind: 'table';
        name: string;
        shape: TableShape;
        capacity: number;
        chairType: ChairType;
        chairImageUrl?: string;
        tableColor?: string;
        tableImageUrl?: string;
        x: number;
        y: number;
        locked?: boolean;
        hiddenSeatIndices?: number[];
        pmrSeatIndices?: number[];
        /** 'oneSide' : tous les convives du même côté, face à la salle. */
        seatingSide?: 'around' | 'oneSide';
        /** Rotation en degrés (même convention que la vue 3D). */
        rotation?: number;
      }
    | {
        id: string;
        kind: 'chair';
        chairType: ChairType;
        label?: string;
        x: number;
        y: number;
        rotation?: number;
        locked?: boolean;
      }
    | {
        id: string;
        kind: 'row';
        label: string;
        seatCount: number;
        chairType: ChairType;
        chairImageUrl?: string;
        tier: number;
        x: number;
        y: number;
        curve?: number;
        aisleSplit?: boolean;
        elevationM?: number;
        focusX?: number;
        focusY?: number;
        pmrSeatIndices?: number[];
        aisleWidthPct?: number;
        rowName?: string;
        rotation?: number;
        /** Rang posé sur un gradin : fauteuils boulonnés face au centre de la courbe. */
        onStand?: boolean;
      }
    | {
        id: string;
        kind: 'zone';
        label: string;
        x: number;
        y: number;
        w: number;
        h: number;
        /** Tribune : places vendues par bloc. */
        stand?: { seats?: number };
      }
  >;
  metadata: {
    tableCount?: number;
    rowCount?: number;
    totalSeats: number;
    defaultTableColor?: string;
    roomThemeId?: string;
    floorType?: string;
    floorImageUrl?: string;
  };
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function emptySeats(capacity: number): Record<number, string | null> {
  const seats: Record<number, string | null> = {};
  for (let i = 0; i < capacity; i++) seats[i] = null;
  return seats;
}

/**
 * Préfixe court d’un rang : « Rang A » → « A », « Gradin 2 — Rangée 3 » → « G2R3 ».
 * (Avant, tous les rangs « Gradin … » donnaient « GRAD » : les fauteuils de tous les gradins
 * portaient les mêmes codes.)
 */
function rowLabelPrefix(rowName: string | undefined): string {
  const raw = String(rowName || 'A').trim();
  const tier = raw.match(/\b(?:gradin|niveau|balcon|tier)\s+([\p{L}\d]+)/iu)?.[1];
  const row = raw.match(/\b(?:rang(?:ée|ee)?|row)\s+([\p{L}\d]+)/iu)?.[1];
  if (tier && row) return `G${tier}R${row}`.toUpperCase().slice(0, 6);
  if (row) return row.toUpperCase().slice(0, 4);
  if (tier) return `G${tier}`.toUpperCase().slice(0, 4);
  const token = raw.replace(/^rang(ée)?\s+/i, '').split(/\s+/)[0] || 'A';
  return token.slice(0, 4).toUpperCase();
}

function rowSeatCode(rowName: string | undefined, index: number): string {
  const prefix = rowLabelPrefix(rowName);
  // « G2R3-5 » plutôt que « G2R35 » quand le préfixe finit par un chiffre.
  return /\d$/.test(prefix) ? `${prefix}-${index + 1}` : `${prefix}${index + 1}`;
}

function furnitureToPlanTable(item: Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' | 'row' | 'chair' }>) {
  if (item.kind === 'chair') {
    const isPmr = item.chairType === 'WHEELCHAIR';
    return {
      id: item.id,
      sourceFurnitureId: item.id,
      name: item.label || 'Siège',
      shape: 'round' as TableShape,
      capacity: 1,
      chairType: item.chairType,
      x: item.x,
      y: item.y,
      rotation: item.rotation ?? 0,
      seats: emptySeats(1),
      locked: item.locked ?? false,
      chairMeta: { standalone: true, rotation: item.rotation ?? 0, isPmr },
      pmrSeatIndices: isPmr ? [0] : undefined,
    };
  }

  if (item.kind === 'table') {
    return {
      id: item.id,
      sourceFurnitureId: item.id,
      name: item.name,
      shape: item.shape,
      capacity: item.capacity,
      chairType: item.chairType,
      chairImageUrl: item.chairImageUrl,
      tableColor: item.tableColor,
      tableImageUrl: item.tableImageUrl,
      x: item.x,
      y: item.y,
      seats: emptySeats(item.capacity),
      locked: item.locked ?? false,
      hiddenSeatIndices: item.hiddenSeatIndices,
      pmrSeatIndices: item.pmrSeatIndices,
      ...(item.seatingSide === 'oneSide' ? { seatingSide: 'oneSide' as const } : {}),
      ...(item.rotation ? { rotation: item.rotation } : {}),
    };
  }

  return {
    id: item.id,
    sourceFurnitureId: item.id,
    name: item.label,
    shape: 'arc' as TableShape,
    capacity: item.seatCount,
    chairType: item.chairType,
    x: item.x,
    y: item.y,
    seats: emptySeats(item.seatCount),
    locked: true,
    pmrSeatIndices: item.pmrSeatIndices,
    ...(item.rotation ? { rotation: item.rotation } : {}),
    rowMeta: {
      tier: item.tier,
      curve: item.curve ?? 0,
      elevationM: item.elevationM,
      aisleSplit: item.aisleSplit === true,
      aisleWidthPct: item.aisleWidthPct,
      focusX: item.focusX,
      focusY: item.focusY,
      rowName: item.rowName || item.label,
      ...(item.onStand ? { onStand: true } : {}),
      seatCodes: Array.from({ length: item.seatCount }, (_, i) => rowSeatCode(item.rowName || item.label, i)),
    },
  };
}

function gridPositions(count: number, margin = 12, maxCol?: number) {
  const cols = maxCol ?? Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const positions: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = margin + ((col + 0.5) / cols) * (100 - 2 * margin);
    const y = margin + 18 + ((row + 0.5) / rows) * (100 - 2 * margin - 18);
    positions.push({ x, y });
  }
  return positions;
}

export function calculateBlueprintCapacity(blueprint: RoomLayoutBlueprint): number {
  return blueprint.furniture.reduce((sum, item) => {
    if (item.kind === 'table') {
      const hidden = item.hiddenSeatIndices?.length ?? 0;
      return sum + Math.max(0, item.capacity - hidden);
    }
    if (item.kind === 'row') return sum + item.seatCount;
    if (item.kind === 'chair') return sum + 1;
    return sum + standSeatCount(item);
  }, armchairSeatCount(blueprint));
}

export function generateRoomBlueprint(roomType: RoomType, params: LayoutParams = {}): RoomLayoutBlueprint {
  const chairType: ChairType = params.chairType || (roomType === 'CONFERENCE' || roomType === 'AMPHITHEATER' ? 'THEATER' : 'BANQUET');

  switch (roomType) {
    case 'BANQUET':
      return generateBanquetBlueprint(params, chairType);
    case 'CONFERENCE':
      return generateConferenceBlueprint(params, chairType);
    case 'AMPHITHEATER':
      return generateAmphitheaterBlueprint(params, chairType);
    case 'TENT':
      return generateTentBlueprint(params, chairType);
    case 'SIMPLE':
    default:
      return generateSimpleBlueprint(roomType);
  }
}

function generateSimpleBlueprint(roomType: RoomType): RoomLayoutBlueprint {
  return {
    version: 1,
    roomType,
    canvas: { widthM: 20, heightM: 15 },
    fixtures: [],
    furniture: [],
    metadata: { totalSeats: 0 },
  };
}

function generateBanquetBlueprint(params: LayoutParams, chairType: ChairType): RoomLayoutBlueprint {
  const tableCount = Math.max(1, params.tableCount ?? 8);
  const tableShape: TableShape = params.tableShape ?? 'round';
  const seatsPerTable = Math.max(2, params.seatsPerTable ?? 8);
  const positions = gridPositions(tableCount);
  const furniture: RoomLayoutBlueprint['furniture'] = positions.map((pos, i) => ({
    id: uid('table'),
    kind: 'table',
    name: `Table ${i + 1}`,
    shape: tableShape,
    capacity: seatsPerTable,
    chairType,
    x: pos.x,
    y: pos.y,
    locked: true,
  }));

  return {
    version: 1,
    roomType: 'BANQUET',
    canvas: { widthM: 24, heightM: 18 },
    fixtures: [
      {
        id: uid('stage'),
        kind: 'stage',
        x: 25,
        y: 4,
        w: 50,
        h: 8,
        label: 'Scène / Table d\'honneur',
      },
    ],
    furniture,
    metadata: { tableCount, totalSeats: tableCount * seatsPerTable },
  };
}

function generateConferenceBlueprint(params: LayoutParams, chairType: ChairType): RoomLayoutBlueprint {
  const rowCount = Math.max(1, params.rowCount ?? 6);
  const seatsPerRow = Math.max(2, params.seatsPerRow ?? 10);
  const furniture: RoomLayoutBlueprint['furniture'] = [];
  const startY = 22;
  const endY = 88;
  const step = rowCount > 1 ? (endY - startY) / (rowCount - 1) : 0;

  for (let i = 0; i < rowCount; i++) {
    furniture.push({
      id: uid('row'),
      kind: 'row',
      label: `Rangée ${i + 1}`,
      seatCount: seatsPerRow,
      chairType,
      tier: 0,
      x: 50,
      y: rowCount === 1 ? 55 : startY + step * i,
      curve: 0,
      focusX: 50,
      focusY: 8,
    });
  }

  return {
    version: 1,
    roomType: 'CONFERENCE',
    canvas: { widthM: 18, heightM: 12 },
    fixtures: [
      {
        id: uid('podium'),
        kind: 'podium',
        x: 40,
        y: 6,
        w: 20,
        h: 10,
        label: 'Podium',
      },
      {
        id: uid('aisle'),
        kind: 'aisle',
        x: 48,
        y: 18,
        w: 4,
        h: 72,
        label: 'Allée centrale',
      },
    ],
    furniture,
    metadata: { rowCount, totalSeats: rowCount * seatsPerRow },
  };
}

function generateAmphitheaterBlueprint(params: LayoutParams, chairType: ChairType): RoomLayoutBlueprint {
  const tierCount = Math.max(1, params.tierCount ?? 3);
  const rowsPerTier = Math.max(1, params.rowsPerTier ?? 2);
  const seatsPerRow = Math.max(2, params.seatsPerRow ?? 12);
  const furniture: RoomLayoutBlueprint['furniture'] = [];
  const risePerTierM = 0.38;
  const stageFocus = { x: 50, y: 10 };
  let rowIndex = 0;
  let totalSeats = 0;

  // Scène en haut du plan ; le gradin 1 (tier 0) est le plus proche, comme l’éditeur frontend.
  for (let tier = 0; tier < tierCount; tier++) {
    for (let r = 0; r < rowsPerTier; r++) {
      const rowDepth = tier * rowsPerTier + r;
      const progress = rowDepth / Math.max(1, tierCount * rowsPerTier - 1);
      const y = 28 + progress * 58;
      const seats = seatsPerRow + tier * 2;
      const curve = Math.round(38 + progress * 22);
      furniture.push({
        id: uid('row'),
        kind: 'row',
        label: `Gradin ${tier + 1} — Rangée ${r + 1}`,
        seatCount: seats,
        chairType,
        tier,
        x: 50,
        y,
        curve,
        aisleSplit: true,
        elevationM: Number((tier * risePerTierM + r * (risePerTierM * 0.35)).toFixed(2)),
        focusX: stageFocus.x,
        focusY: stageFocus.y,
      });
      totalSeats += seats;
      rowIndex++;
    }
  }

  return {
    version: 1,
    roomType: 'AMPHITHEATER',
    canvas: { widthM: 24, heightM: 18 },
    fixtures: [
      {
        id: uid('stage'),
        kind: 'stage',
        x: 28,
        y: 3,
        w: 44,
        h: 8,
        label: 'Scène',
      },
    ],
    furniture,
    metadata: { rowCount: rowIndex, totalSeats },
  };
}

function generateTentBlueprint(params: LayoutParams, chairType: ChairType): RoomLayoutBlueprint {
  const widthM = params.tentWidthM ?? 15;
  const lengthM = params.tentLengthM ?? 20;
  const tableCount = params.tableCount ?? 0;
  const fixtures: RoomLayoutBlueprint['fixtures'] = [
    {
      id: uid('perimeter'),
      kind: 'perimeter',
      x: 8,
      y: 10,
      w: 84,
      h: 80,
      label: 'Périmètre tente',
    },
    {
      id: uid('pillar'),
      kind: 'pillar',
      x: 48,
      y: 48,
      w: 4,
      h: 4,
      label: 'Mât central',
    },
  ];

  const furniture: RoomLayoutBlueprint['furniture'] = [];
  if (tableCount > 0) {
    const positions = gridPositions(tableCount, 14, Math.min(4, tableCount));
    positions.forEach((pos, i) => {
      furniture.push({
        id: uid('table'),
        kind: 'table',
        name: `Table ${i + 1}`,
        shape: params.tableShape ?? 'round',
        capacity: params.seatsPerTable ?? 8,
        chairType,
        x: pos.x,
        y: pos.y,
        locked: true,
      });
    });
  } else {
    furniture.push({
      id: uid('zone'),
      kind: 'zone',
      label: 'Zone libre',
      x: 15,
      y: 18,
      w: 70,
      h: 68,
    });
  }

  const totalSeats =
    tableCount > 0
      ? tableCount * (params.seatsPerTable ?? 8)
      : 0;

  return {
    version: 1,
    roomType: 'TENT',
    canvas: { widthM: widthM, heightM: lengthM },
    fixtures,
    furniture,
    metadata: { tableCount: tableCount || undefined, totalSeats },
  };
}

export function blueprintToTablePlan(blueprint: RoomLayoutBlueprint | null | undefined) {
  // Un plan enregistré peut ne pas avoir de métadonnées ni de décor (le contrôle à l'enregistrement les
  // laisse facultatifs) : sans ces gardes, l'import échouait pour ces salles.
  const metadata = (blueprint?.metadata && typeof blueprint.metadata === 'object' ? blueprint.metadata : {}) as Partial<
    RoomLayoutBlueprint['metadata']
  > & { floorColor?: string; depthAmount?: number; depthView?: boolean };
  const furniture = Array.isArray(blueprint?.furniture) ? blueprint!.furniture : [];

  const tables = furniture
    .filter((item): item is Extract<typeof item, { kind: 'table' | 'row' | 'chair' }> =>
      Boolean(item) && (item.kind === 'table' || item.kind === 'row' || item.kind === 'chair'),
    )
    .map((item) => furnitureToPlanTable(item));

  return {
    tables,
    fixtures: Array.isArray(blueprint?.fixtures) ? blueprint!.fixtures : [],
    defaultTableColor: metadata.defaultTableColor,
    roomThemeId: metadata.roomThemeId,
    floorType: metadata.floorType,
    floorImageUrl: metadata.floorImageUrl,
    floorColor: metadata.floorColor,
    depthAmount: metadata.depthAmount ?? (metadata.depthView ? 55 : 0),
    depthView: Boolean(metadata.depthView || (metadata.depthAmount ?? 0) > 0),
    roomOutline: blueprint?.roomOutline,
    sourceRoomType: blueprint?.roomType ?? null,
    sourceRoomBlueprintVersion: 1,
    // Toujours daté : le plan de table de l'événement se recharge sur ce repère après un import,
    // y compris pour une salle sans mobilier (scène, murs, décor seuls).
    importedAt: new Date().toISOString(),
  };
}

/**
 * Réglages propres à l'événement rangés dans son plan de table : un ré-import du plan de la salle
 * ne doit pas les effacer (zones tarifaires et leurs prix, partage des voisins, éclairage…).
 */
const EVENT_PLAN_SETTING_KEYS = [
  'pricingZones',
  'neighborSharingPolicy',
  'lightingPreset',
  'renderQuality',
  'placementNotifiedAt',
] as const;

function eventPlanSettings(existing: TablePlanLike | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!existing || typeof existing !== 'object') return out;
  for (const key of EVENT_PLAN_SETTING_KEYS) {
    if (existing[key] !== undefined) out[key] = existing[key];
  }
  return out;
}

/**
 * Plan de la salle repris tel quel (« repartir d'un plan vide ») : les places assignées sont retirées,
 * mais les réglages de l'événement et la zone tarifaire de chaque table restent.
 */
export function replaceTablePlanFromBlueprint(
  existing: TablePlanLike | null | undefined,
  blueprint: RoomLayoutBlueprint | null | undefined,
) {
  const fresh = blueprintToTablePlan(blueprint);
  const zoneBySource = new Map<string, unknown>();
  for (const t of Array.isArray(existing?.tables) ? existing!.tables! : []) {
    if (t && t.pricingZoneId) zoneBySource.set(String(t.sourceFurnitureId || t.id), t.pricingZoneId);
  }
  return {
    ...eventPlanSettings(existing),
    ...fresh,
    tables: fresh.tables.map((t) => {
      const zone = zoneBySource.get(String(t.sourceFurnitureId || t.id));
      return zone ? { ...t, pricingZoneId: zone } : t;
    }),
  };
}

type TablePlanLike = {
  tables?: Array<{
    id: string;
    sourceFurnitureId?: string;
    capacity: number;
    seats?: Record<string | number, string | null>;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};

/** Conserve les sièges assignés, la zone tarifaire des tables, les tables manuelles et les réglages de l'événement lors d'un ré-import. */
export function mergeBlueprintIntoTablePlan(
  existing: TablePlanLike | null | undefined,
  blueprint: RoomLayoutBlueprint | null | undefined,
) {
  const fresh = blueprintToTablePlan(blueprint) as ReturnType<typeof blueprintToTablePlan> & {
    tables: NonNullable<TablePlanLike['tables']>;
  };
  const oldTables = (Array.isArray(existing?.tables) ? existing!.tables! : []).filter(
    (t): t is NonNullable<TablePlanLike['tables']>[number] => Boolean(t && typeof t === 'object'),
  );
  const bySource = new Map<string, (typeof oldTables)[number]>();
  for (const t of oldTables) {
    bySource.set(String(t.sourceFurnitureId || t.id), t);
  }

  const mergedTables = (fresh.tables || []).map((t) => {
    const prev = bySource.get(String(t.sourceFurnitureId || t.id));
    if (!prev) return t;
    const kept = prev.pricingZoneId ? { pricingZoneId: prev.pricingZoneId } : {};
    if (!prev.seats || typeof prev.seats !== 'object') return { ...t, ...kept, id: prev.id };
    const seats: Record<number, string | null> = {};
    for (let i = 0; i < t.capacity; i++) seats[i] = null;
    for (const [k, v] of Object.entries(prev.seats)) {
      const idx = Number(k);
      if (!Number.isFinite(idx) || idx < 0 || idx >= t.capacity) continue;
      if (v) seats[idx] = v;
    }
    return { ...t, ...kept, id: prev.id, seats };
  });

  const freshKeys = new Set(mergedTables.map((t) => String(t.sourceFurnitureId || t.id)));
  const mergedIds = new Set(mergedTables.map((t) => String(t.id)));
  const manualExtras = oldTables.filter((t) => {
    if (t.sourceFurnitureId) return false;
    return !freshKeys.has(String(t.id)) && !mergedIds.has(String(t.id));
  });

  return {
    ...eventPlanSettings(existing),
    ...fresh,
    tables: [...mergedTables, ...manualExtras],
    mergeMode: 'preserve-seats' as const,
    importedAt: new Date().toISOString(),
  };
}
