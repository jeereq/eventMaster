/**
 * Grandes salles lues par l’IA : théâtre, amphithéâtre, aréna, stade.
 *
 * Demander un objet par rang plafonnait les grands lieux (80 m, 40 places par rang, 100 objets).
 * L’IA compte donc des BLOCS de gradins — rangs, fauteuils par rang, blocs séparés par des
 * escaliers, distance à la scène — et l’éditeur les construit aux vraies cotes.
 */

export type RoomPlanVenueType = 'room' | 'hall' | 'theatre' | 'amphitheatre' | 'arena' | 'stadium';
export type RoomPlanSeatingSide = 'top' | 'right' | 'bottom' | 'left' | 'all';

export interface RoomPlanVenue {
  type: RoomPlanVenueType;
  name?: string;
  capacity?: number;
  /** Dite par la personne, connue du public pour ce lieu, ou comptée sur les images. */
  capacitySource?: 'said' | 'known' | 'counted';
  openAir?: boolean;
  field?: 'football' | 'footballTrack' | 'basketball' | 'handball' | 'volleyball';
  fieldColor?: string;
  /** Aucune image de l’intérieur : les gradins sont reconstitués, pas relevés. */
  exteriorOnly?: boolean;
}

export interface RoomPlanSeatingBlock {
  name: string;
  side: RoomPlanSeatingSide;
  arcDeg: number;
  rows: number;
  seatsPerRow: number;
  sections: number;
  firstRowM: number;
  baseM: number;
  rowDepthM: number;
  riseM: number;
  balcony?: boolean;
  seats?: number;
  color?: string;
  chairStyle?: string;
  seatMaterial?: string;
  certainty?: number;
  doubt?: string;
  frames?: number[];
}

/** Côté le plus long d’un lieu : un stade avec sa piste et deux anneaux dépasse 290 m. */
export const VENUE_SIDE_MAX_M = 320;
export const VENUE_CEILING_MAX_M = 60;
const SEATING_BLOCKS_MAX = 16;

const LARGE_TYPES = new Set<RoomPlanVenueType>(['theatre', 'amphitheatre', 'arena', 'stadium', 'hall']);
const TYPE_ALIASES: Record<string, RoomPlanVenueType> = {
  room: 'room', hall: 'hall', theatre: 'theatre', theater: 'theatre', auditorium: 'theatre', opera: 'theatre', cinema: 'theatre',
  amphitheatre: 'amphitheatre', amphitheater: 'amphitheatre', 'lecture hall': 'amphitheatre',
  arena: 'arena', gymnasium: 'arena', stadium: 'stadium',
};
const FIELDS = new Set(['football', 'footballTrack', 'basketball', 'handball', 'volleyball']);
const SIDES = new Set(['top', 'right', 'bottom', 'left', 'all']);
const CHAIR_STYLES = new Set(['theater', 'cinema', 'classic', 'lounge', 'shell']);
const SEAT_MATERIALS = new Set(['velvet', 'wood', 'fabric', 'leather', 'plastic', 'linen']);

/** Lieu assez grand pour dépasser les dimensions d’une salle de réception. */
export const isLargeVenue = (venue: RoomPlanVenue | undefined): boolean => Boolean(venue && LARGE_TYPES.has(venue.type));

/**
 * Lieux de RDC dont la capacité est publique et concordante d’une source à l’autre. Le stade Tata
 * Raphaël n’y est pas : les sources vont de 20 000 à 80 000 places, l’IA doit compter.
 */
const KNOWN_VENUES: Array<{ match: RegExp; name: string; type: RoomPlanVenueType; capacity: number; field?: RoomPlanVenue['field']; openAir?: boolean; note: string }> = [
  {
    match: /stade\s+(?:omnisports?\s+)?(?:de(?:s)?\s+)?martyrs?/i,
    name: 'Stade des Martyrs, Kinshasa', type: 'stadium', capacity: 80_000, field: 'footballTrack', openAir: true,
    note: 'football pitch inside an 8-lane athletics track, two seating rings on concrete ribs, no roof over most stands',
  },
  {
    match: /stade\s+(?:du\s+)?(?:t\.?\s*p\.?\s*)?mazembe|stade\s+(?:de\s+)?kamalondo/i,
    name: 'Stade TP Mazembe, Lubumbashi', type: 'stadium', capacity: 18_500, field: 'football', openAir: true,
    note: 'football pitch without athletics track, stands close to the touchlines',
  },
  {
    match: /palais\s+du\s+peuple/i,
    name: 'Palais du Peuple, Kinshasa', type: 'theatre', capacity: 3_500,
    note: 'congress hall; other rooms of the building are smaller (banquet hall for 800)',
  },
  {
    match: /petit\s+th[ée][âa]tre.*(?:centre\s+culturel|kinshasa)|(?:centre\s+culturel|kinshasa).*petit\s+th[ée][âa]tre/i,
    name: 'Petit théâtre, Centre culturel et artistique, Kinshasa', type: 'theatre', capacity: 800,
    note: 'the small hall of the centre',
  },
  {
    match: /centre\s+cultur(?:el|elle)(?:\s+et\s+artistique)?.*(?:kinshasa|afrique\s+centrale)|ccapac|grand\s+th[ée][âa]tre\s+de\s+kinshasa/i,
    name: 'Grand Théâtre, Centre culturel et artistique, Kinshasa', type: 'theatre', capacity: 2_000,
    note: 'parterre in three blocks and one curved balcony facing a proscenium stage',
  },
];

export function findKnownVenue(text: string | undefined) {
  const value = (text ?? '').replace(/\s+/g, ' ');
  return value ? KNOWN_VENUES.find((venue) => venue.match.test(value)) : undefined;
}

/** Ce que l’application sait d’un lieu nommé dans la note ou la narration, pour guider la lecture. */
export function knownVenueText(text: string | undefined): string {
  const known = findKnownVenue(text);
  return known
    ? `KNOWN VENUE — the person names "${known.name}": type=${known.type}, public capacity=${known.capacity} seats, ${known.note}. Use this capacity in "venue" (capacitySource "known") unless the person gives another one, and make the seating blocks add up to it. The images still decide the shape, the number of blocks and the colors.`
    : '';
}

/** Règles communes à la photo, à la vidéo et à la composition. */
export const ROOM_PLAN_SEATING_RULES = `LARGE VENUES (theatre, auditorium, lecture hall, amphitheatre, arena, gymnasium with stands, stadium):
- Fixed or tiered seating is NEVER listed seat by seat nor row by row in "items": COUNT it and describe it in "seating", one entry per seating block (parterre, balcony, side stand, lower ring, upper ring).
- "side": where the block stands on the plan, seen from the stage or the pitch: "bottom" faces a stage at the top, "all" = all around the pitch or ring.
- COUNT, do not guess: "rows" = steps from the first to the last row of the block; count along one staircase, using the stair steps, the row letters or the backs of the seats. If only part is sharp, count that part and extend with the same pitch.
- "seatsPerRow" = seats of an average row, all sections added up. Count the seats between two staircases on one row, then multiply by the number of sections. "sections" = groups of seats separated by staircases.
- "arcDeg" = how much the rows curve around the stage: 0 straight, 40-70 usual theatre, 90-120 fan-shaped amphitheatre, 180 half circle.
- "firstRowM" = floor distance from the stage edge (or the pitch or track line) to the nose of the first row. "baseM" = height of the first row above the floor. "balcony": true for a balcony or an upper ring people can walk under: its firstRowM is measured on the floor plan too, so it usually overlaps the back of the parterre.
- Rulers: theatre seat 0.55 m wide, stadium seat 0.45-0.5 m, row depth 0.8-0.95 m, step 0.15-0.2 m in a parterre, 0.35-0.5 m on a balcony or a stand, staircase 1.2 m, standing person 1.7 m, proscenium opening 12-18 m, football pitch 68 × 105 m, 8-lane athletics track 92.5 × 176.9 m outside, basketball court 15 × 28 m, handball court 20 × 40 m.
- "canvas" is the real outside size of the whole seating bowl or hall: never keep a small default size for a theatre (often 25-50 m) or a stadium (often 150-300 m).
- "venue.capacity": the number said by the person ("said"), else the public capacity when you recognise the venue by its name or its look ("known"), else rows × seatsPerRow added up ("counted"). Give "name" only when you are sure.
- When the capacity and your count differ by more than 15 %, look again at the rows and sections before answering.
- Photo of the OUTSIDE only: "exteriorOnly": true, deduce the rings from the facade (ribs, levels), lower certainty, and say in "warnings" (French) that the inside was not seen.
- "certainty" 0-1 and "doubt" (short French) for each block: a block hidden by darkness or by people has a low certainty.
- An ordinary room (banquet, restaurant, meeting room, loose chairs on a flat floor) has "venue": { "type": "room" } and "seating": [].`;

export const ROOM_PLAN_SEATING_FIELDS = `"venue": { "type": "room"|"hall"|"theatre"|"amphitheatre"|"arena"|"stadium", "name": string, "capacity": number, "capacitySource": "said"|"known"|"counted", "openAir": true|false, "exteriorOnly": true|false, "field": "football"|"footballTrack"|"basketball"|"handball"|"volleyball", "fieldColor": "#rrggbb (track or run-off)" },
  "seating": [{ "name": "short French name: Parterre, Balcon, Tribune est, Anneau bas", "side": "bottom"|"right"|"top"|"left"|"all", "arcDeg": 0-200, "rows": number, "seatsPerRow": number, "sections": number, "firstRowM": m, "baseM": m, "rowDepthM": m, "riseM": m, "balcony": true|false, "seats": number (only when known for this block), "color": "#rrggbb (seat)", "chairStyle": "theater"|"cinema"|"classic", "seatMaterial": "velvet"|"fabric"|"leather"|"wood"|"plastic", "certainty": 0-1, "doubt": "short French reason", "frames": [0, 3] }]`;

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() ? Number(value.replace(/\s/g, '').replace(',', '.')) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round2 = (v: number) => Math.round(v * 100) / 100;
const text = (value: unknown, max: number) => (typeof value === 'string' && value.trim() ? value.replace(/\s+/g, ' ').trim().slice(0, max) : undefined);
const hex = (value: unknown) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : undefined);

export function parseRoomPlanVenue(raw: unknown): RoomPlanVenue | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const row = raw as Record<string, unknown>;
  const type = typeof row.type === 'string' ? TYPE_ALIASES[row.type.trim().toLowerCase()] : undefined;
  if (!type || type === 'room') return undefined;
  const venue: RoomPlanVenue = { type };
  const name = text(row.name, 80);
  if (name) venue.name = name;
  const capacity = num(row.capacity);
  if (capacity != null && capacity >= 20 && capacity <= 200_000) {
    venue.capacity = Math.round(capacity);
    venue.capacitySource = row.capacitySource === 'said' || row.capacitySource === 'known' ? row.capacitySource : 'counted';
  }
  if (row.openAir === true) venue.openAir = true;
  if (row.exteriorOnly === true) venue.exteriorOnly = true;
  if (typeof row.field === 'string' && FIELDS.has(row.field)) venue.field = row.field as RoomPlanVenue['field'];
  const fieldColor = hex(row.fieldColor);
  if (fieldColor) venue.fieldColor = fieldColor;
  return venue;
}

export function parseRoomPlanSeating(raw: unknown): RoomPlanSeatingBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomPlanSeatingBlock[] = [];
  for (const entry of raw.slice(0, SEATING_BLOCKS_MAX)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const rows = num(row.rows);
    const total = num(row.seats);
    const perRow = num(row.seatsPerRow) ?? (rows && total ? total / rows : undefined);
    if (rows == null || rows < 1 || perRow == null || perRow < 1) continue;
    const balcony = row.balcony === true;
    const block: RoomPlanSeatingBlock = {
      name: text(row.name, 40) ?? (balcony ? 'Balcon' : 'Gradins'),
      side: typeof row.side === 'string' && SIDES.has(row.side) ? (row.side as RoomPlanSeatingSide) : 'bottom',
      arcDeg: Math.round(clamp(num(row.arcDeg) ?? 0, 0, 200)),
      rows: Math.round(clamp(rows, 1, 90)),
      seatsPerRow: Math.round(clamp(perRow, 1, 2500)),
      sections: Math.round(clamp(num(row.sections) ?? 1, 1, 60)),
      firstRowM: round2(clamp(num(row.firstRowM) ?? 3, 0, 120)),
      baseM: round2(clamp(num(row.baseM) ?? (balcony ? 4 : 0), 0, 50)),
      rowDepthM: round2(clamp(num(row.rowDepthM) ?? 0.9, 0.6, 1.6)),
      riseM: round2(clamp(num(row.riseM) ?? (balcony ? 0.38 : 0.18), 0, 0.7)),
    };
    if (balcony) block.balcony = true;
    if (total != null && total >= 1 && total <= 200_000) block.seats = Math.round(total);
    const color = hex(row.color);
    if (color) block.color = color;
    if (typeof row.chairStyle === 'string' && CHAIR_STYLES.has(row.chairStyle)) block.chairStyle = row.chairStyle;
    if (typeof row.seatMaterial === 'string' && SEAT_MATERIALS.has(row.seatMaterial)) block.seatMaterial = row.seatMaterial;
    const certainty = num(row.certainty);
    if (certainty != null) block.certainty = round2(clamp(certainty > 1.5 ? certainty / 100 : certainty, 0, 1));
    const doubt = text(row.doubt, 90);
    if (doubt) block.doubt = doubt;
    const frames = Array.isArray(row.frames) ? [...new Set(row.frames.map(num).filter((n): n is number => n != null && n >= 0).map(Math.round))].slice(0, 12) : [];
    if (frames.length) block.frames = frames;
    out.push(block);
  }
  return out;
}

export const seatingBlockSeats = (b: Pick<RoomPlanSeatingBlock, 'rows' | 'seatsPerRow' | 'seats'>) => b.seats ?? b.rows * b.seatsPerRow;
export const seatingSeats = (blocks: readonly RoomPlanSeatingBlock[]) => blocks.reduce((sum, b) => sum + seatingBlockSeats(b), 0);

/**
 * Le lieu et ses gradins, recoupés : une capacité publique complète la lecture quand la personne
 * a nommé le lieu, sans jamais remplacer un nombre qu’elle a donné.
 */
export function resolveRoomPlanVenue(
  rawVenue: unknown,
  rawSeating: unknown,
  spoken?: string,
): { venue?: RoomPlanVenue; seating?: RoomPlanSeatingBlock[]; warnings: string[] } {
  const seating = parseRoomPlanSeating(rawSeating);
  let venue = parseRoomPlanVenue(rawVenue);
  const known = findKnownVenue(spoken) ?? findKnownVenue(venue?.name);
  if (!seating.length && !venue) return { warnings: [] };
  venue ??= { type: known?.type ?? 'hall' };
  if (known && venue.capacitySource !== 'said') {
    // « Palais du Peuple » désigne aussi un bâtiment : la salle de banquet n’a pas 3 500 places.
    const counted = seatingSeats(seating);
    if (!counted || (counted > known.capacity * 0.4 && counted < known.capacity * 2.5)) {
      venue = {
        ...venue,
        type: known.type,
        name: venue.name ?? known.name,
        capacity: known.capacity,
        capacitySource: 'known',
        ...(known.field && !venue.field ? { field: known.field } : {}),
        ...(known.openAir ? { openAir: true } : {}),
      };
    }
  }
  const warnings: string[] = [];
  if (venue.exteriorOnly) {
    warnings.push('Seul l’extérieur du lieu est visible : les gradins sont reconstitués d’après la façade et la capacité, à vérifier.');
  }
  const doubtful = seating.filter((b) => (b.certainty ?? 1) < 0.6);
  if (doubtful.length) {
    warnings.push(`Gradins à vérifier : ${doubtful.map((b) => (b.doubt ? `${b.name} (${b.doubt})` : b.name)).slice(0, 4).join(', ')}.`);
  }
  return { venue, ...(seating.length ? { seating } : {}), warnings };
}

/** Deux comptages indépendants : au-delà de cet écart, l’un des deux a sauté un anneau ou un bloc. */
const WILD_COUNT_RATIO = 1.8;

/** Relecture : la seconde lecture recompte les rangs, les fauteuils et les blocs. */
export function applySeatingCheck(
  blocks: readonly RoomPlanSeatingBlock[],
  raw: unknown,
): { seating: RoomPlanSeatingBlock[]; notes: string[] } {
  if (!Array.isArray(raw) || !blocks.length) return { seating: [...blocks], notes: [] };
  const notes: string[] = [];
  const next: Array<RoomPlanSeatingBlock | null> = blocks.map((b) => ({ ...b }));
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const at = /^g(\d+)$/.exec(String(row.id ?? '').trim());
    const index = at ? Number(at[1]) : -1;
    const block = next[index];
    if (!block) continue;
    if (row.verdict === 'remove') {
      next[index] = null;
      notes.push(`« ${block.name} » retiré (pas visible)`);
      continue;
    }
    const recount = (current: number, value: unknown, max: number) => {
      const n = num(value);
      if (n == null || n < 1) return current;
      const ratio = Math.max(n / current, current / n);
      return ratio > WILD_COUNT_RATIO ? current : Math.round(clamp(Math.sqrt(n * current), 1, max));
    };
    const rows = recount(block.rows, row.rows, 90);
    const seatsPerRow = recount(block.seatsPerRow, row.seatsPerRow, 2500);
    const sections = num(row.sections);
    if (rows !== block.rows || seatsPerRow !== block.seatsPerRow) {
      notes.push(`« ${block.name} » recompté : ${rows} rangs de ${seatsPerRow} places`);
      delete block.seats;
    }
    next[index] = { ...block, rows, seatsPerRow, ...(sections && sections >= 1 && sections <= 60 ? { sections: Math.round(sections) } : {}) };
  }
  const missing = parseRoomPlanSeating(raw.filter((e) => e && typeof e === 'object' && (e as Record<string, unknown>).verdict === 'missing'));
  for (const block of missing) notes.push(`« ${block.name} » ajouté (${block.rows} rangs)`);
  return { seating: [...next.filter((b): b is RoomPlanSeatingBlock => b != null), ...missing], notes };
}

/** Les gradins relevés, en toutes lettres, pour les lectures suivantes. */
export function roomPlanSeatingText(venue: RoomPlanVenue | undefined, seating: readonly RoomPlanSeatingBlock[] | undefined): string {
  if (!seating?.length) return '';
  const lines = seating.map((b, i) => (
    `g${i} "${b.name}" on the ${b.side} side: ${b.rows} rows × ${b.seatsPerRow} seats, ${b.sections} sections, first row ${b.firstRowM} m from the ${venue?.field ? 'field' : 'stage'}${b.balcony ? `, balcony at ${b.baseM} m` : ''}`
  ));
  return `TIERED SEATING ALREADY DRAWN${venue?.capacity ? ` (${venue.capacity} seats${venue.name ? `, ${venue.name}` : ''})` : ''}:\n${lines.join('\n')}\nDo NOT return these seats as "row" or "chair" items. Only list what stands on the stage, on the floor in front of the first row, or in the aisles.`;
}

export const ROOM_PLAN_SEATING_CHECK = `SEATING CHECK — "seating" in the JSON, only when the draft has seating blocks (ids "g0", "g1"…). Recount each block yourself on another frame, along another staircase.
"seating": [{ "id": "g0", "verdict": "keep"|"fix"|"remove", "rows": number, "seatsPerRow": number, "sections": number }, { "verdict": "missing", … same fields as a seating block … }]
- "missing" only for a balcony, stand or ring clearly visible but forgotten. "remove" only when the block is not in the venue at all.`;
