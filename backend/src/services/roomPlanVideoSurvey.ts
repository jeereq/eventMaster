/**
 * Relevé de la salle elle-même dans une vidéo : taille mesurée, murs, ouvertures, colonnes,
 * plafond et lumière. Il est fait AVANT le mobilier, par une lecture dédiée : les meubles sont
 * ensuite posés dans une salle déjà mesurée, au lieu d’être étirés dans une salle supposée.
 *
 * Repère commun à tout l’import vidéo : la toile EST la salle, de mur à mur
 * (x = 0 mur de gauche, x = 100 mur de droite, y = 0 mur du haut du plan).
 */
import type {
  RoomPlanVisionCustomObject,
  RoomPlanVisionDraft,
  RoomPlanVisionItem,
  RoomPlanVisionItemKind,
  RoomPlanVisionOpening,
  RoomPlanVisionWall,
} from './roomPlanAiService.ts';
import {
  ROOM_PLAN_SEATING_CHECK,
  ROOM_PLAN_SEATING_FIELDS,
  ROOM_PLAN_SEATING_RULES,
  VENUE_CEILING_MAX_M,
  VENUE_SIDE_MAX_M,
  applySeatingCheck,
  isLargeVenue,
  knownVenueText,
  roomPlanSeatingText,
  type RoomPlanSeatingBlock,
  type RoomPlanVenue,
} from './roomPlanVenueSeating.ts';

/** « full » : la salle et son mobilier ; « architecture » : la salle vide seulement. */
export type RoomPlanVideoScope = 'full' | 'architecture';

export type RoomPlanVideoLight = 'day' | 'evening' | 'night';

/** D’où vient la taille : saisie par la personne, dite dans la vidéo, mesurée sur des repères, ou simple estimation. */
export type RoomPlanVideoSizeSource = 'user' | 'said' | 'measured' | 'estimated';

export type RoomPlanVideoUse = 'bedroom' | 'living' | 'kitchen' | 'bathroom' | 'office' | 'restaurant' | 'hall' | 'terrace' | 'other';

export interface RoomPlanVideoRuler {
  /** Repère en français : « 14 carreaux de 60 cm le long du bar ». */
  what: string;
  meters: number;
  axis: 'width' | 'length' | 'height';
  frames: number[];
}

export interface RoomPlanVideoRoom {
  widthM: number;
  lengthM: number;
  ceilingM?: number;
  sizeSource: RoomPlanVideoSizeSource;
  /** Certitude sur la taille (0 → 1). */
  sizeConfidence: number;
  rulers: RoomPlanVideoRuler[];
  /** Une partie de la salle n’a pas été filmée. */
  partial?: boolean;
  light?: RoomPlanVideoLight;
  /** Cour, terrasse : rien au-dessus de la plus grande partie du lieu. */
  openSky?: boolean;
  /** Pièce de maison ou lieu de réception : donne une taille plausible quand rien n’est mesuré. */
  use?: RoomPlanVideoUse;
  /** Ce qui se trouve le long de chaque côté du plan, en français. */
  sides?: { top?: string; right?: string; bottom?: string; left?: string };
}

export interface RoomPlanVideoCamera {
  frame: number;
  x?: number;
  y?: number;
  facing?: 'top' | 'right' | 'bottom' | 'left' | 'ceiling' | 'floor';
  /** Rotation horaire (°) à appliquer pour remettre le sol en bas. */
  turn: 0 | 90 | 180 | 270;
  readable: boolean;
  shows?: string;
}

export interface RoomPlanVideoSurvey {
  room: RoomPlanVideoRoom;
  cameras: RoomPlanVideoCamera[];
  outline: RoomPlanVisionDraft['outline'];
  walls: RoomPlanVisionWall[];
  /** Éléments du bâtiment : portes, colonnes, escaliers, cloisons, luminaires de plafond. */
  structure: RoomPlanVisionItem[];
  appearance: RoomPlanVisionDraft['appearance'];
  confidence: number;
  warnings: string[];
  /** Grand lieu (théâtre, amphithéâtre, stade) et ses gradins comptés par blocs. */
  venue?: RoomPlanVenue;
  seating?: RoomPlanSeatingBlock[];
}

/** Taille connue de la personne (mètres) ; elle l’emporte sur toute mesure. */
export interface RoomPlanKnownSize {
  widthM: number;
  lengthM: number;
  ceilingM?: number;
}

/** Une chambre ou une loge fait 3 à 4 m : à 5 m minimum, elle était toujours trop grande. */
export const ROOM_MIN_M = 2;
const ROOM_MAX_M = 80;
/** Demi-épaisseur d’un mur : son axe est dessiné à cette distance du bord de la toile. */
const WALL_INSET_M = 0.1;
export const ROOM_CEILING_MIN_M = 2.1;
export const ROOM_CEILING_MAX_M = 12;

/** Une salle de réception de 200 m est une erreur de lecture ; un stade, non. */
const sideMax = (venue: RoomPlanVenue | undefined) => (isLargeVenue(venue) ? VENUE_SIDE_MAX_M : ROOM_MAX_M);
const ceilingMax = (venue: RoomPlanVenue | undefined) => (isLargeVenue(venue) ? VENUE_CEILING_MAX_M : ROOM_CEILING_MAX_M);

/** Ce que le relevé pose lui-même : la lecture du mobilier n’a plus à s’en occuper. */
export const VIDEO_STRUCTURE_KINDS = new Set<RoomPlanVisionItemKind>([
  'door', 'entrance', 'column', 'stairs', 'balcony', 'partition', 'chandelier',
]);
/** Le relevé donne aussi les parties du sol qui changent de matière. */
const isSurveyed = (item: RoomPlanVisionItem) => VIDEO_STRUCTURE_KINDS.has(item.kind) || (item.kind === 'zone' && Boolean(item.material));

/** Consignes du relevé, par morceaux : un petit modèle les reçoit en deux lectures, les autres en une seule. */
const SURVEY_INTRO = `You are a building surveyor. From the frames of a phone video filmed in ONE venue, you draw the EMPTY ROOM: its real size, walls, openings, columns, ceiling and light. Return ONLY valid JSON.
Ignore all furniture and people, except as rulers to measure distances. Furniture is drawn later by someone else inside the room you measure, so a wrong size ruins the whole plan.`;

/** Où regarde chaque image. */
const SURVEY_CAMERAS = `STEP 1 — "cameras": one entry per frame, before anything else.
- "turn": clockwise rotation in degrees (0, 90, 180 or 270) that puts the floor back at the bottom of the image. Phones are often turned while filming: hanging lamps, plants, people and door frames show where "down" is.
- "facing": side of the plan the camera looks at, "ceiling" or "floor" when it only shows that. "x","y": where the camera stands on the plan (0-100).
- "readable": false when the frame is too blurred, too dark, or shows only a face or an object held in the hand.
- "shows": what is behind the furniture in this frame, in short French ("baie vitrée, ville derrière").`;

/** Orientation commune à toutes les étapes. */
const SURVEY_SIDES = `STEP 2 — orientation, used by every other step. y=0 (top of the plan) is the side the camera faces in the widest readable frame; x=0 is the left side when looking at that side. "sides" says what stands along each side ("bar et écrans", "baie vitrée", "entrée"). Turning the camera to the right from "top" faces "right", then "bottom", then "left": follow the turns from frame to frame, and never mirror the room.`;

/** Mesure de la salle. */
const SURVEY_RULERS = `STEP 3 — "rulers": MEASURE the room, never guess a round number and never reuse a default size.
- Find 2 to 6 rulers in different frames. Count a repeated element along a side, then multiply: floor tiles (0.6 m; small 0.3–0.45, large 0.8–1.2: compare with a chair seat, 0.45 m), ceiling bays or beams (compare one bay with the tables below), windows and posts of a glass wall (usually 1–1.5 m), lamps hung over tables (one table and its chairs ≈ 1.5–1.8 m), banquette seats (0.6 m per person), dining tables for four (0.7–0.9 m).
- Known sizes: door 0.9 × 2.1 m, seated person 1.3 m high, standing person 1.7 m, dining table 0.75 m high, bar counter 1.1 m high, 2-seat sofa 1.6 m, 3-seat sofa 2.2 m, bed or mattress 1.9–2 m long and 0.9 m (single), 1.4 m or 1.6 m (double) wide, wooden pallet 1.2 × 0.8 m and 0.15 m high, 55-inch TV 1.23 × 0.7 m, 43-inch TV 0.96 × 0.55 m, suitcase 0.5 × 0.75 m, clothes rack 1.6 m high.
- SMALL ROOMS EXIST: a bedroom is usually 3–4 m × 3–5 m, a bathroom 1.5–2.5 m, a studio 4–5 m. Compare the room with its bed: a room in which the bed takes half of the width is only 4 m wide. Never enlarge a small room to 5 or 10 m.
- Distance by perspective: with a phone held upright, an object of real height H that fills the fraction f of the image height is about H ÷ (1.3 × f) meters away. The same object twice as small in the image is twice as far (identical lamps, chairs, posts).
- "canvas": inside size of the room from wall to wall, widthM along x, heightM along y — the middle of what your rulers give. Check it against the number of tables and people: a restaurant needs about 1.5 m² per seat.
- "ceilingM": floor to ceiling, from a door (2.1 m) or a standing person (1.7 m).
- "sizeSource": "said" when the person says the size in the audio or the note, "measured" when at least two rulers agree within 20 %, otherwise "estimated". "sizeConfidence" 0-1. "partial": true when part of the room was never filmed.`;

/** Murs, portes et fenêtres. */
const SURVEY_WALLS = `STEP 4 — walls. The canvas IS the room: outer walls lie exactly on x=0, x=100, y=0 or y=100. Return the closed perimeter, one segment per straight wall, clockwise from the top-left corner. Recesses and inner walls are extra segments with their real coordinates.
- "type": "wall" (solid), "glass" (glazed from floor to ceiling), "railing" (balustrade or low glass rail, nothing above it), "open" (no wall: the room continues or opens onto a terrace). A side that was never filmed is "wall", without any opening, and is named in "warnings".
- A yard, a terrace, a garden bar or a covered courtyard also has walls: boundary walls, the façade of the building, a metal gate (a "door" with its real width, 3–5 m for a car gate). Only sides that really continue are "open". Say in "appearance.roofStyle" what covers it, and nothing when it is open to the sky.
- "heightM" for a railing or a low wall. "color" and "texture" of EACH wall as painted: two walls of a yard rarely have the same color. "color" is the main color of the wall.
- "bands": horizontal strips painted along a wall in other colors (dark base, white or black stripe, colored top), from the floor up, in meters.
- "openings": only doors and windows you can point at in a frame. t = centre along the segment from start (0) to end (1), with real sizes in meters, and for a door or a gate the "color" and "material" ("wood", "metal" or "glass") of its leaf. Do not list windows for a "glass" wall, only its doors.
- "art": murals, neon signs, graffiti or framed pictures clearly visible on this wall (t = centre along the wall, yM = height of its centre, widthM, heightM). For a painted wall or a picture ("kind": "image"), also give "frame" = the image where it is the sharpest and least hidden, and "corners" = the four corners of a clean part of it in that image, with no person, furniture, TV or post in front ([x, y] fractions of the image, clockwise from its top-left corner as painted). "coversWall": true when the same painting goes on along the whole wall.
- Never invent a door because a room "must" have one: write in "warnings" that no entrance was filmed.`;

/** Colonnes, escaliers, luminaires. */
const SURVEY_PARTS = `STEP 5 — "items": ONLY parts of the building — "column", "stairs", "balcony", "partition" (fixed inner divider), "entrance", "chandelier" for each distinct ceiling or hanging lamp, and "zone" for each part of the floor covered with another material than the main floor (artificial grass, tiles, wood deck, concrete), with "material" and "color". Follow its edges: a covering that runs up to a wall, a bar or a row of posts is drawn up to it, without a strip of another floor in between. Count each one ONCE even if it appears in several frames. No furniture, no bar, no screen, no plants. A balcony with seats is not an item: it goes in "seating" (step 6).
- A post or column has its real thickness (steel post ≈ 0.1 m, lattice post ≈ 0.25 m, masonry 0.25–0.5 m), "columnShape" ("truss" = open lattice of thin bars, like a scaffolding or stage tower) and "columnMaterial" with its "color". A thin black post is "metal", never stone.`;

/** Gradins. */
const SURVEY_SEATING = `STEP 6 — "venue" and "seating". Tiered or fixed seating belongs to the building: you measure it too.
${ROOM_PLAN_SEATING_RULES}
For a theatre or a stadium, the seating gives the best rulers of all (rows × row depth, seats × seat width): use it in STEP 3. A parterre of 28 rows is about 27 m deep.`;

/** Matières et lumière. */
const SURVEY_LOOK = `STEP 7 — "appearance": floor, wall and ceiling as really seen, colors corrected for dim or colored light: a white wall filmed in the shade looks grey or beige, but it is still white. Compare it with something white in the same frame (ceiling, window frame, sheet, socket): same tint = "wallColor" "#f5f3ee". Same for a light tiled floor. "wallTexture", like the "texture" of each wall, is what the surface shows close up: "stone" or "brick" only when you see the joints between the stones or the bricks; a painted wall, even old, stained or cracked, is "plaster"; small glazed tiles are "metroTile". "curtainColor" only for curtains really seen; when they hang at a window, write their color on that window's "curtainColor" in "openings" instead, on that window only. "use": what the room is for, from its furniture. "light": "day", "evening" (dim warm lighting) or "night" (dark outside, lamps only). "openSky": true only when most of the venue has nothing above it (courtyard, terrace, garden).`;

/** Première moitié du JSON : images, repères et taille. */
const SURVEY_SIZE_JSON = `  "cameras": [{ "frame": 0, "turn": 0|90|180|270, "readable": true, "facing": "top"|"right"|"bottom"|"left"|"ceiling"|"floor", "x": 0-100, "y": 0-100, "shows": "short French" }],
  "sides": { "top": "short French", "right": "…", "bottom": "…", "left": "…" },
  "rulers": [{ "what": "short French, e.g. 14 carreaux de 60 cm le long du bar", "axis": "width"|"length"|"height", "meters": number, "frames": [2, 5] }],
  "canvas": { "widthM": number, "heightM": number },
  "ceilingM": number,
  "sizeSource": "said"|"measured"|"estimated",
  "sizeConfidence": 0-1,
  "partial": true|false,
  "light": "day"|"evening"|"night",
  "openSky": true|false,
  "use": "bedroom"|"living"|"kitchen"|"bathroom"|"office"|"restaurant"|"hall"|"terrace"|"other",`;

/** Seconde moitié du JSON : murs, parties du bâtiment et matières. */
const SURVEY_WALLS_JSON = `  ${ROOM_PLAN_SEATING_FIELDS},
  "outline": { "shape": "rectangle"|"square"|"circle"|"ellipse"|"lShape"|"uShape"|"hexagon"|"octagon"|"trapezoid"|"stadium", "x": 0, "y": 0, "w": 100, "h": 100 },
  "walls": [{ "start": { "x", "y" }, "end": { "x", "y" }, "type": "wall"|"glass"|"railing"|"open", "heightM": m, "color": "#rrggbb", "texture": "plaster"|"brick"|"wood"|"concrete"|"wallpaper"|"stone"|"tadelakt"|"travertine"|"metroTile"|"woodPanel",
    "openings": [{ "kind": "door"|"window", "t": 0-1, "widthM": m, "heightM": m, "sillM": m, "color": hex, "material": "wood"|"metal"|"glass", "curtainColor": "#rrggbb" (windows only) }],
    "bands": [{ "fromM": 0, "toM": 0.9, "color": "#rrggbb" }],
    "art": [{ "kind": "image"|"graffiti", "t": 0-1, "yM": m, "widthM": m, "heightM": m, "coversWall": true, "frame": 2, "corners": [[x, y], [x, y], [x, y], [x, y]], "text": "...", "style": "bubble"|"drip"|"neon"|"stencil"|"wild"|"chrome"|"retro"|"tag"|"throwup"|"comic", "fillColor": "#rrggbb" }] }],
  "items": [{ "kind": "column"|"stairs"|"balcony"|"partition"|"entrance"|"chandelier"|"zone", "x": 0-100, "y": 0-100, "w": 0-100, "h": 0-100, "rotation": deg, "faces": "top"|"right"|"bottom"|"left" (stairs: the side you walk towards while going UP), "label": "short French name", "color": "#rrggbb", "columnShape": "round"|"square"|"octagonal"|"truss", "columnMaterial": "stone"|"marble"|"concrete"|"plaster"|"wood"|"metal"|"painted", "material": "grass"|"tile"|"wood"|"concrete"|"gravel"|"brick"|"carpet"|"marble" (zones only), "chandelierStyle": "crystalCascade"|"brassRings"|"bohoPampas"|"botanicalHalo"|"fairyCanopy"|"candleCandelabra"|"modernMinimal"|"lantern", "frames": [1, 4] }],
  "appearance": {
    "floorType": "parquet"|"chevron"|"marbre"|"marbreCalacatta"|"moquette"|"carrelage"|"beton"|"herbe"|"pelouse"|"gravier"|"gravierFonce"|"damier"|"terrazzo"|"sable"|"brique"|"bois"|"pierre"|"epoxy", "floorColor": "#rrggbb",
    "wallTexture": "plaster"|"brick"|"wood"|"concrete"|"wallpaper"|"stone"|"tadelakt"|"travertine"|"metroTile"|"woodPanel", "wallColor": "#rrggbb",
    "roofStyle": "flat"|"tentSwag"|"pagoda"|"gabled"|"coffered"|"glassCanopy"|"dome"|"pergola"|"mansard"|"skylight"|"fabricStretch",
    "curtainColor": "#rrggbb"
  },
  "confidence": 0-1,
  "warnings": ["short French notes: what was not filmed or stays uncertain"]`;

/** Repère des coordonnées. */
const SURVEY_FOOTNOTE = `For items, x,y = top-left corner of the footprint, w = % of the room width, h = % of the room length.`;

export const ROOM_PLAN_VIDEO_SURVEY_SYSTEM = [
  SURVEY_INTRO,
  SURVEY_CAMERAS,
  SURVEY_SIDES,
  SURVEY_RULERS,
  SURVEY_WALLS,
  SURVEY_PARTS,
  SURVEY_SEATING,
  SURVEY_LOOK,
  `JSON:\n{\n${SURVEY_SIZE_JSON}\n${SURVEY_WALLS_JSON}\n}\n${SURVEY_FOOTNOTE}`,
].join('\n\n');

/** Relevé en deux temps, pour un petit modèle : 1) où regarde chaque image et la taille de la salle… */
export const ROOM_PLAN_VIDEO_SIZE_SYSTEM = `You are a building surveyor. From the numbered frames of a phone video filmed in ONE venue, you do two things only: say where the camera looks in each frame, then MEASURE the room. Walls and furniture are drawn later by others, from your answer. Return ONLY valid JSON.

${SURVEY_CAMERAS}

${SURVEY_SIDES}

${SURVEY_RULERS}
- Theatre, amphitheatre or stadium: rows × row depth and seats × seat width are the best rulers.

Also give "tiered" (true when a frame shows tiered or fixed rows of seats: theatre, amphitheatre, stands), "use" (what the room is for, from its furniture), "light" ("day", "evening" = dim warm lighting, "night" = dark outside, lamps only) and "openSky" (true only when most of the venue has nothing above it).

JSON:
{
${SURVEY_SIZE_JSON}
  "tiered": true|false,
  "warnings": ["short French notes: what was not filmed or stays uncertain"]
}`;

/** … 2) les murs, les ouvertures et les parties du bâtiment, dans la salle mesurée. */
export function roomPlanVideoWallsSystem(tiered: boolean): string {
  // Les gradins ne concernent que les théâtres et les stades : ailleurs, ces règles encombrent la consigne.
  const json = tiered ? SURVEY_WALLS_JSON : SURVEY_WALLS_JSON.replace(`  ${ROOM_PLAN_SEATING_FIELDS},\n`, '');
  return [
    `You are a building surveyor. The room of this phone video is already measured (see ROOM in the message): keep its size and its sides. You draw the EMPTY ROOM: walls, doors, windows, columns, ceiling lamps, colors. Ignore furniture and people. Return ONLY valid JSON.
Use the camera list: it says which side of the plan each frame looks at. Never mirror the room.`,
    SURVEY_WALLS,
    SURVEY_PARTS,
    ...(tiered ? [SURVEY_SEATING] : []),
    SURVEY_LOOK,
    `JSON:\n{\n${json}\n}\n${SURVEY_FOOTNOTE}`,
  ].join('\n\n');
}

export function roomPlanVideoSurveyText(input: {
  durationS: number;
  frames?: number;
  transcript?: string;
  rawBrief: string;
  known?: RoomPlanKnownSize;
  /** Salle déjà mesurée, en toutes lettres : il ne reste que ses murs à relever. */
  roomText?: string;
}): string {
  const source = input.frames
    ? `You receive ${input.frames} key frames in chronological order from a ${Math.round(input.durationS)} s walkthrough video, each preceded by its label ("Image 0" is the first).`
    : `You receive the walkthrough video itself (${Math.round(input.durationS)} s max, with audio). Use one "cameras" entry per change of view.`;
  const size = input.known
    ? `KNOWN SIZE, given by the person — a fact, do not change it: widthM=${input.known.widthM}, heightM=${input.known.lengthM}${input.known.ceilingM ? `, ceilingM=${input.known.ceilingM}` : ''}. Orient the plan so that the sides match (the ${input.known.widthM <= input.known.lengthM ? 'short' : 'long'} sides run along x) and place every wall, door and column at this scale.`
    : 'The size of the room is UNKNOWN: measure it with rulers as explained.';
  return [
    source,
    input.frames && input.transcript
      ? `WHAT THE PERSON SAID WHILE FILMING (a size said out loud is a fact and beats any measure):\n"""\n${input.transcript.slice(0, 2000)}\n"""`
      : '',
    input.roomText ?? size,
    input.rawBrief ? `NOTE FROM THE PERSON (facts about the room; ignore wishes about furniture):\n"""\n${input.rawBrief.slice(0, 1500)}\n"""` : '',
    knownVenueText(`${input.rawBrief} ${input.transcript ?? ''}`),
    input.roomText ? 'Draw the walls, openings and building parts of this room and return the JSON.' : 'Survey the empty room and return the JSON.',
  ].filter(Boolean).join('\n\n');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() ? Number(value.replace(',', '.')) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

function shortText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

function unit(value: unknown, fallback: number): number {
  const n = finite(value);
  if (n == null) return fallback;
  return Math.round(clamp(n > 1.5 ? n / 100 : n, 0, 1) * 100) / 100;
}

const pct = (value: number) => Math.round(clamp(value, 0, 100) * 10) / 10;
const cm = (value: number) => Math.round(value * 100) / 100;
/** Taille de salle au décimètre : l’IA n’est jamais plus précise que cela. */
const dm = (value: number) => Math.round(value * 10) / 10;

/** Numéros d’image cités par l’IA (0 → n-1), sans doublon. */
export function readFrameRefs(raw: unknown, frames?: number): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const entry of raw) {
    const n = finite(entry);
    if (n == null || n < 0 || (frames != null && n >= frames)) continue;
    const index = Math.round(n);
    if (!out.includes(index)) out.push(index);
    if (out.length >= 12) break;
  }
  return out;
}

const FACINGS = new Set(['top', 'right', 'bottom', 'left', 'ceiling', 'floor']);

export function parseVideoCameras(raw: unknown, frames?: number): RoomPlanVideoCamera[] {
  if (!Array.isArray(raw)) return [];
  const byFrame = new Map<number, RoomPlanVideoCamera>();
  for (const entry of raw.slice(0, 40)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const [frame] = readFrameRefs([row.frame], frames);
    if (frame == null || byFrame.has(frame)) continue;
    const quarter = ((Math.round((finite(row.turn) ?? 0) / 90) % 4) + 4) % 4;
    const camera: RoomPlanVideoCamera = {
      frame,
      turn: (quarter * 90) as RoomPlanVideoCamera['turn'],
      readable: row.readable !== false,
    };
    const x = finite(row.x);
    const y = finite(row.y);
    if (x != null && y != null) {
      camera.x = pct(x);
      camera.y = pct(y);
    }
    if (typeof row.facing === 'string' && FACINGS.has(row.facing)) camera.facing = row.facing as RoomPlanVideoCamera['facing'];
    const shows = shortText(row.shows, 90);
    if (shows) camera.shows = shows;
    byFrame.set(frame, camera);
  }
  return [...byFrame.values()].sort((a, b) => a.frame - b.frame);
}

function parseRulers(raw: unknown, frames?: number): RoomPlanVideoRuler[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomPlanVideoRuler[] = [];
  for (const entry of raw.slice(0, 8)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const what = shortText(row.what, 90);
    const meters = finite(row.meters);
    if (!what || meters == null || meters <= 0 || meters > VENUE_SIDE_MAX_M) continue;
    const axis = row.axis === 'length' || row.axis === 'height' ? row.axis : 'width';
    out.push({ what, meters: cm(meters), axis, frames: readFrameRefs(row.frames, frames) });
  }
  return out;
}

type Rect = { x: number; y: number; w: number; h: number };

/** Rectangle occupé par la salle dans le repère de l’IA (%), d’après les murs puis le contour. */
function roomRectPct(draft: Pick<RoomPlanVisionDraft, 'walls' | 'outline'>): Rect {
  if (draft.walls.length >= 3) {
    const xs = draft.walls.flatMap((wall) => [wall.start.x, wall.end.x]);
    const ys = draft.walls.flatMap((wall) => [wall.start.y, wall.end.y]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const w = Math.max(...xs) - x;
    const h = Math.max(...ys) - y;
    if (w >= 20 && h >= 20) return { x, y, w, h };
  }
  const o = draft.outline;
  return o && o.w >= 20 && o.h >= 20 ? { x: o.x, y: o.y, w: o.w, h: o.h } : { x: 0, y: 0, w: 100, h: 100 };
}

type PlanSize = { widthM: number; heightM: number };
type PlanBox = { x: number; y: number; w: number; h: number };

/** Objets plus proches que cela : un même coin (banquette et ses tables), déplacé d’un bloc. */
const REFIT_CLUSTER_GAP_M = 0.8;
/** Au-delà de cette part de la salle, un ensemble EST la salle : ses écarts suivent la nouvelle taille. */
const REFIT_CLUSTER_MAX_SHARE = 0.6;

/**
 * Passe des objets d’une salle à une autre taille sans rien déformer (emprises en %, coin haut-gauche).
 * Chacun garde ses mètres ; ce qui touche un mur le touche encore ; les objets d’un même coin gardent
 * leurs écarts, et ce sont les passages entre les coins qui s’élargissent ou se resserrent.
 */
export function refitPlanBoxes(boxes: PlanBox[], from: PlanSize, to: PlanSize, solid: (index: number) => boolean = () => true): PlanBox[] {
  const meters = boxes.map((box) => ({
    x: (box.x / 100) * from.widthM, y: (box.y / 100) * from.heightM, w: (box.w / 100) * from.widthM, h: (box.h / 100) * from.heightM,
  }));
  const parent = boxes.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : root(parent[i]));
  for (let a = 0; a < meters.length; a += 1) {
    for (let b = a + 1; b < meters.length; b += 1) {
      if (!solid(a) || !solid(b)) continue;
      const p = meters[a];
      const q = meters[b];
      const gap = Math.hypot(Math.max(0, q.x - p.x - p.w, p.x - q.x - q.w), Math.max(0, q.y - p.y - p.h, p.y - q.y - q.h));
      if (gap <= REFIT_CLUSTER_GAP_M) parent[root(b)] = root(a);
    }
  }
  const clusters = new Map<number, number[]>();
  boxes.forEach((_, i) => clusters.set(root(i), [...(clusters.get(root(i)) ?? []), i]));
  const place = (start: number, size: number, room: number, nextRoom: number) => {
    const free = room - size;
    return (free > 0.01 ? clamp(start / free, 0, 1) : 0.5) * Math.max(0, nextRoom - size);
  };
  const next = boxes.map((box) => ({ ...box }));
  for (const [axis, side, room, nextRoom] of [['x', 'w', from.widthM, to.widthM], ['y', 'h', from.heightM, to.heightM]] as const) {
    for (const members of clusters.values()) {
      const start = Math.min(...members.map((i) => meters[i][axis]));
      const extent = Math.max(...members.map((i) => meters[i][axis] + meters[i][side])) - start;
      const rigid = members.length > 1 && extent <= REFIT_CLUSTER_MAX_SHARE * Math.min(room, nextRoom);
      const shift = rigid ? place(start, extent, room, nextRoom) - start : 0;
      for (const i of members) {
        const size = Math.min(meters[i][side], nextRoom);
        const at = rigid ? meters[i][axis] + shift : place(meters[i][axis], size, room, nextRoom);
        next[i][axis] = pct((at / nextRoom) * 100);
        next[i][side] = pct((size / nextRoom) * 100);
      }
    }
  }
  return next;
}

function topLeft(item: RoomPlanVisionItem): { x: number; y: number } {
  return item.anchor === 'center' && item.w != null && item.h != null
    ? { x: item.x - item.w / 2, y: item.y - item.h / 2 }
    : { x: item.x, y: item.y };
}

/** Surfaces et passages : ils ne relient pas entre eux les meubles posés dessus. */
const REFIT_FLAT_KINDS = new Set<RoomPlanVisionItemKind>(['zone', 'carpet', 'aisle', 'corridor', 'perimeter', 'decal']);

/** Change la taille de la salle : mobilier et objets hors catalogue gardent leurs mètres et leur place. */
export function resizeVideoRoom(
  items: RoomPlanVisionItem[],
  customObjects: RoomPlanVisionCustomObject[],
  from: PlanSize,
  to: PlanSize,
): { items: RoomPlanVisionItem[]; customObjects: RoomPlanVisionCustomObject[] } {
  if (Math.abs(from.widthM - to.widthM) < 0.01 && Math.abs(from.heightM - to.heightM) < 0.01) return { items, customObjects };
  const sized = items.map((item, index) => ({ item, index })).filter(({ item }) => item.w != null && item.h != null);
  const boxes: PlanBox[] = [
    ...sized.map(({ item }) => ({ ...topLeft(item), w: item.w!, h: item.h! })),
    ...customObjects.map((obj) => ({
      x: obj.x, y: obj.y, w: obj.w ?? (obj.widthM / from.widthM) * 100, h: obj.h ?? (obj.depthM / from.heightM) * 100,
    })),
  ];
  const next = refitPlanBoxes(boxes, from, to, (i) => i >= sized.length || !REFIT_FLAT_KINDS.has(sized[i].item.kind));
  const nextItems = [...items];
  sized.forEach(({ item, index }, i) => { nextItems[index] = { ...item, ...next[i], anchor: 'box' }; });
  return {
    items: nextItems,
    customObjects: customObjects.map((obj, i) => ({ ...obj, ...next[sized.length + i] })),
  };
}

/** Rayon (%) où un bout de mur est ramené sur le bord de la salle. */
const EDGE_SNAP_PCT = 3;

/** Bord de la salle dessiné à une demi-épaisseur de mur du bord de la toile. */
function insetPct(sizeM: number): number {
  return Math.round((WALL_INSET_M / sizeM) * 1000) / 10;
}

function onEdge(value: number, inset: number): number {
  if (value <= EDGE_SNAP_PCT) return inset;
  if (value >= 100 - EDGE_SNAP_PCT) return Math.round((100 - inset) * 10) / 10;
  return pct(value);
}

const VIDEO_USES = new Set<RoomPlanVideoUse>(['bedroom', 'living', 'kitchen', 'bathroom', 'office', 'restaurant', 'hall', 'terrace', 'other']);
/** Pièces de maison : taille courante quand rien n’est mesuré, et plus grand côté crédible. */
const HOME_ROOM_M: Partial<Record<RoomPlanVideoUse, { width: number; length: number; max: number }>> = {
  bedroom: { width: 3.6, length: 4.2, max: 8 },
  living: { width: 4.5, length: 5.5, max: 14 },
  kitchen: { width: 3, length: 4, max: 9 },
  bathroom: { width: 2.2, length: 2.8, max: 6 },
};

/**
 * Lit le relevé de l’IA. `parsed` est le même JSON déjà passé par le lecteur de plans
 * (murs, ouvertures, objets et matières contrôlés). La salle est recalée pour remplir la toile.
 */
export function readRoomPlanVideoSurvey(
  raw: Record<string, unknown>,
  parsed: RoomPlanVisionDraft,
  options: { frames?: number; known?: RoomPlanKnownSize } = {},
): RoomPlanVideoSurvey {
  const rect = roomRectPct(parsed);
  const { known } = options;
  const { venue, seating } = parsed;
  const canvasRaw = raw.canvas && typeof raw.canvas === 'object' ? (raw.canvas as Record<string, unknown>) : {};
  const rulers = parseRulers(raw.rulers, options.frames);
  const median = (axis: RoomPlanVideoRuler['axis']) => {
    const values = rulers.filter((ruler) => ruler.axis === axis).map((ruler) => ruler.meters).sort((a, b) => a - b);
    if (!values.length) return undefined;
    const mid = Math.floor(values.length / 2);
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  };
  const use = VIDEO_USES.has(raw.use as RoomPlanVideoUse) ? (raw.use as RoomPlanVideoUse) : undefined;
  const home = use && !isLargeVenue(venue) ? HOME_ROOM_M[use] : undefined;
  const said = raw.sizeSource === 'said';
  // Taille lue, sinon médiane des repères, sinon celle d’une pièce de ce genre, sinon la toile par défaut.
  const side = (given: unknown, axis: 'width' | 'length', fallback: number) => {
    const value = finite(given);
    const read = value != null && value > 1 ? value : median(axis);
    if (read == null) return dm(clamp(home?.[axis] ?? fallback, ROOM_MIN_M, sideMax(venue)));
    return dm(clamp(read, ROOM_MIN_M, home && !said ? home.max : sideMax(venue)));
  };
  const widthM = known?.widthM ?? side(canvasRaw.widthM, 'width', parsed.canvas.widthM);
  const lengthM = known?.lengthM ?? side(canvasRaw.heightM ?? canvasRaw.lengthM, 'length', parsed.canvas.heightM);
  const sized = finite(canvasRaw.widthM) != null || rulers.length > 0;
  const declared = raw.sizeSource === 'said' ? 'said' : raw.sizeSource === 'measured' ? 'measured' : 'estimated';
  const sizeSource: RoomPlanVideoSizeSource = known
    ? 'user'
    : declared === 'measured' && rulers.filter((ruler) => ruler.axis !== 'height').length < 2
      ? 'estimated'
      : sized ? declared : 'estimated';
  const ceilingRaw = known?.ceilingM ?? finite(raw.ceilingM) ?? median('height');

  const room: RoomPlanVideoRoom = {
    widthM,
    lengthM,
    sizeSource,
    sizeConfidence: known ? 1 : sized ? unit(raw.sizeConfidence, sizeSource === 'estimated' ? 0.35 : 0.6) : UNMEASURED_CONFIDENCE,
    rulers,
  };
  if (ceilingRaw != null && ceilingRaw > 1.5) room.ceilingM = dm(clamp(ceilingRaw, ROOM_CEILING_MIN_M, ceilingMax(venue)));
  if (raw.partial === true) room.partial = true;
  if (typeof raw.openSky === 'boolean') room.openSky = raw.openSky;
  if (use) room.use = use;
  if (raw.light === 'day' || raw.light === 'evening' || raw.light === 'night') room.light = raw.light;
  const sidesRaw = raw.sides && typeof raw.sides === 'object' ? (raw.sides as Record<string, unknown>) : {};
  const sides: NonNullable<RoomPlanVideoRoom['sides']> = {};
  for (const key of ['top', 'right', 'bottom', 'left'] as const) {
    const text = shortText(sidesRaw[key], 80);
    if (text) sides[key] = text;
  }
  if (Object.keys(sides).length) room.sides = sides;

  // Recalage : le rectangle de la salle devient la toile entière.
  const mx = (x: number) => ((x - rect.x) / rect.w) * 100;
  const my = (y: number) => ((y - rect.y) / rect.h) * 100;
  const ix = insetPct(widthM);
  const iy = insetPct(lengthM);
  const walls = parsed.walls.map((wall) => ({
    ...wall,
    start: { x: onEdge(mx(wall.start.x), ix), y: onEdge(my(wall.start.y), iy) },
    end: { x: onEdge(mx(wall.end.x), ix), y: onEdge(my(wall.end.y), iy) },
  }));
  const structure = parsed.items
    .filter(isSurveyed)
    .map((item) => {
      const box = topLeft(item);
      const next: RoomPlanVisionItem = { ...item, x: pct(mx(box.x)), y: pct(my(box.y)), anchor: 'box' };
      if (item.w != null) next.w = pct((item.w / rect.w) * 100);
      if (item.h != null) next.h = pct((item.h / rect.h) * 100);
      return next;
    });

  return {
    room,
    cameras: parseVideoCameras(raw.cameras, options.frames),
    outline: {
      shape: parsed.outline.shape,
      x: ix,
      y: iy,
      w: Math.round((100 - 2 * ix) * 10) / 10,
      h: Math.round((100 - 2 * iy) * 10) / 10,
    },
    walls,
    structure,
    appearance: parsed.appearance,
    confidence: parsed.confidence,
    warnings: parsed.warnings,
    ...(venue ? { venue } : {}),
    ...(seating ? { seating } : {}),
  };
}

/** Plan de départ : la salle relevée, vide. */
export function emptyDraftFromSurvey(survey: RoomPlanVideoSurvey): RoomPlanVisionDraft {
  return {
    view: 'perspective',
    canvas: { widthM: survey.room.widthM, heightM: survey.room.lengthM },
    outline: survey.outline,
    appearance: { ...survey.appearance, imageRole: 'photo' },
    items: survey.structure,
    walls: survey.walls,
    confidence: survey.confidence,
    warnings: survey.warnings,
    room: survey.room,
    ...(survey.venue ? { venue: survey.venue } : {}),
    ...(survey.seating ? { seating: survey.seating } : {}),
  };
}

/**
 * Pose le mobilier lu dans la salle relevée : taille, murs et éléments du bâtiment viennent du
 * relevé, et les objets gardent leurs mètres si l’IA a malgré tout raisonné sur une autre taille.
 */
export function mergeFurnitureIntoSurvey(
  survey: RoomPlanVideoSurvey,
  furniture: RoomPlanVisionDraft,
  customObjects: RoomPlanVisionCustomObject[] = [],
): { draft: RoomPlanVisionDraft; customObjects: RoomPlanVisionCustomObject[] } {
  const base = emptyDraftFromSurvey(survey);
  const refit = resizeVideoRoom(
    // Les sols déjà relevés ne sont pas dessinés une seconde fois par la lecture du mobilier.
    furniture.items.filter((item) => !VIDEO_STRUCTURE_KINDS.has(item.kind) && !(item.material && item.kind === 'zone' && survey.structure.some((part) => part.kind === 'zone'))),
    customObjects,
    furniture.canvas,
    base.canvas,
  );
  const seen = furniture.appearance;
  return {
    customObjects: refit.customObjects,
    draft: {
      ...base,
      view: furniture.view === 'top' ? 'perspective' : furniture.view,
      // Les matières de la salle viennent du relevé ; celles des tables, du mobilier.
      appearance: {
        ...seen,
        ...base.appearance,
        ...(seen.tableSurface ? { tableSurface: seen.tableSurface } : {}),
        ...(seen.tableColor ? { tableColor: seen.tableColor } : {}),
      },
      items: [...base.items, ...refit.items],
      confidence: Math.round(((survey.confidence + furniture.confidence) / 2) * 100) / 100,
      warnings: [...survey.warnings.slice(0, 4), ...furniture.warnings],
    },
  };
}

const TYPE_TEXT: Record<NonNullable<RoomPlanVisionWall['type']>, string> = {
  wall: 'solid wall',
  glass: 'glass wall',
  railing: 'railing',
  open: 'open side',
};

/** Le relevé en toutes lettres, pour les lectures suivantes (mobilier, vérification). */
export function roomPlanVideoRoomText(draft: Pick<RoomPlanVisionDraft, 'canvas' | 'walls' | 'items' | 'room' | 'venue' | 'seating'>, cameras: RoomPlanVideoCamera[], metric = false): string {
  const { widthM, heightM } = draft.canvas;
  const { room } = draft;
  // En mètres, l’IA n’a plus de pourcentages à convertir : elle place ce qu’elle mesure.
  const at = (x: number, y: number) => (metric
    ? `(${Math.round(x * widthM) / 100} m, ${Math.round(y * heightM) / 100} m)`
    : `(${x}, ${y})`);
  const walls = draft.walls.map((wall, index) => {
    const openings = (wall.openings ?? []).map((o, k) => (
      `w${index}.o${k} ${o.kind} at t=${o.t}${o.widthM ? `, ${o.widthM} m wide` : ''}`
    ));
    return `w${index} ${TYPE_TEXT[wall.type ?? 'wall']} from ${at(wall.start.x, wall.start.y)} to ${at(wall.end.x, wall.end.y)}${openings.length ? ` — ${openings.join('; ')}` : ''}`;
  });
  const structure = draft.items
    .filter(isSurveyed)
    .map((item) => `${item.kind}${item.label ? ` "${item.label}"` : ''} ${metric ? `at ${at(item.x, item.y)}` : `x=${pct(item.x)} y=${pct(item.y)}`}`);
  const sides = room?.sides
    ? (['top', 'right', 'bottom', 'left'] as const)
      .filter((key) => room.sides?.[key])
      .map((key) => `${key} (${key === 'top' ? 'y=0' : key === 'left' ? 'x=0' : key === 'bottom' ? `y=${metric ? heightM : 100}` : `x=${metric ? widthM : 100}`}): ${room.sides?.[key]}`)
    : [];
  const views = cameras.map((camera) => {
    if (!camera.readable) return `Image ${camera.frame}: unreadable, skip it`;
    const from = camera.x != null && camera.y != null ? ` from ${at(camera.x, camera.y)}` : '';
    return `Image ${camera.frame}: looks ${camera.facing === 'ceiling' || camera.facing === 'floor' ? 'at the' : 'towards'} ${camera.facing ?? 'an unknown side'}${from}${camera.shows ? ` — ${camera.shows}` : ''}`;
  });
  const lines = [
    `ROOM: ${widthM} m wide (x) × ${heightM} m long (y)${room?.ceilingM ? `, ceiling ${room.ceilingM} m` : ''}${room?.partial ? ', only partly filmed' : ''}. ${metric
      ? `Positions are in meters: x from the left wall (0) to the right wall (${widthM}), y from the top wall (0) to the bottom wall (${heightM}).`
      : `The canvas is the room, wall to wall: x=0 left wall, x=100 right wall, y=0 top wall, y=100 bottom wall. 1 m = ${Math.round(1000 / widthM) / 10} % in x and ${Math.round(1000 / heightM) / 10} % in y.`}`,
    room?.rulers.length ? `MEASURED WITH: ${room.rulers.map((r) => `${r.what} = ${r.meters} m (${r.axis})`).join('; ')}.` : '',
    sides.length ? `SIDES:\n${sides.join('\n')}` : '',
    walls.length ? `WALLS:\n${walls.join('\n')}` : '',
    structure.length ? `BUILDING PARTS ALREADY DRAWN:\n${structure.join('\n')}` : '',
    roomPlanSeatingText(draft.venue, draft.seating),
    views.length ? `CAMERA, FRAME BY FRAME:\n${views.join('\n')}` : '',
  ];
  return lines.filter(Boolean).join('\n\n');
}

/** Consigne de vérification de la salle, ajoutée à la relecture (ou seule, pour une salle vide). */
export const ROOM_PLAN_VIDEO_ROOM_CHECK = `ROOM CHECK — "room" in the JSON. Re-measure the room yourself with other rulers than those listed (floor tiles, doors, seats, table spacing, people) and look at each side again.
- "widthM", "lengthM", "ceilingM": your own measure, only when you can justify it; leave them out when the draft is right or when you cannot tell.
- "removeOpenings": ids ("w0.o1") of doors and windows you cannot see in any frame.
- "addOpenings": doors and windows clearly visible but forgotten, with their wall id.
- "walls": walls whose "type" is wrong ("wall", "glass", "railing", "open").
- "reason": short French explanation of what you changed.
"room": { "widthM": m, "lengthM": m, "ceilingM": m, "removeOpenings": ["w0.o1"], "addOpenings": [{ "wall": "w1", "kind": "door"|"window", "t": 0-1, "widthM": m, "heightM": m, "sillM": m, "curtainColor": "#rrggbb" }], "walls": [{ "id": "w2", "type": "glass" }], "reason": "…" }`;

export const ROOM_PLAN_VIDEO_ROOM_REVIEW_SYSTEM = `You are a strict surveyor who checks the plan of an EMPTY room drawn from a phone video.
You receive the key frames of the video (each preceded by its label "Image 0", "Image 1"…) and the DRAFT of the room. Return ONLY valid JSON.
For each building part (ids "i0", "i1"…): "keep" when you can point to a frame that shows it, "remove" when no frame shows it or when it is the same part seen twice, "fix" with the corrected fields otherwise. List in "missing" the columns, stairs, partitions and ceiling lamps clearly visible but forgotten. No furniture, no people.

${ROOM_PLAN_VIDEO_ROOM_CHECK}

${ROOM_PLAN_SEATING_CHECK}

JSON:
{
  "checks": [{ "id": "i0", "verdict": "keep" | "remove" | "fix", "frames": [0, 2], "fix": { "kind", "x", "y", "w", "h", "rotation", "label", "color" } }],
  "missing": [{ "kind", "x", "y", "w", "h", "rotation", "label", "color", "frames": [1] }],
  "room": { … },
  "seating": [ … ],
  "warnings": ["short French notes about what could not be checked"]
}`;

export interface RoomPlanVideoRoomCheckResult {
  draft: RoomPlanVisionDraft;
  customObjects: RoomPlanVisionCustomObject[];
  /** Phrases françaises : ce que la relecture a changé dans la salle. */
  notes: string[];
}

/** Écart en dessous duquel les deux mesures disent la même chose. */
const SAME_SIZE_RATIO = 1.06;
/** Certitude d’une taille que rien n’a mesurée (toile par défaut ou pièce type). */
const UNMEASURED_CONFIDENCE = 0.1;
/** Au-delà, l’une des deux lectures se trompe d’échelle : on ne suit pas aveuglément la seconde. */
const WILD_SIZE_RATIO = 2.2;

const metres = (value: number) => String(dm(value)).replace('.', ',');

/** Applique la relecture de la salle : taille recoupée, ouvertures invisibles retirées, oubliées ajoutées. */
export function applyVideoRoomCheck(
  draft: RoomPlanVisionDraft,
  customObjects: RoomPlanVisionCustomObject[],
  rawCheck: unknown,
  parseOpenings: (raw: unknown) => RoomPlanVisionOpening[],
  rawSeating?: unknown,
): RoomPlanVideoRoomCheckResult {
  const recount = applySeatingCheck(draft.seating ?? [], rawSeating);
  if (recount.notes.length) {
    draft = { ...draft, seating: recount.seating.length ? recount.seating : undefined };
  }
  const { room } = draft;
  if (!room || !rawCheck || typeof rawCheck !== 'object') return { draft, customObjects, notes: recount.notes };
  const check = rawCheck as Record<string, unknown>;
  const notes: string[] = [...recount.notes];

  // Murs et ouvertures.
  const removed = new Set(Array.isArray(check.removeOpenings) ? check.removeOpenings.filter((id): id is string => typeof id === 'string').map((id) => id.trim()) : []);
  const types = new Map<number, NonNullable<RoomPlanVisionWall['type']>>();
  for (const entry of Array.isArray(check.walls) ? check.walls : []) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const match = /^w(\d+)$/.exec(String(row.id ?? '').trim());
    if (match && typeof row.type === 'string' && row.type in TYPE_TEXT) types.set(Number(match[1]), row.type as NonNullable<RoomPlanVisionWall['type']>);
  }
  const additions = new Map<number, RoomPlanVisionOpening[]>();
  for (const entry of Array.isArray(check.addOpenings) ? check.addOpenings.slice(0, 8) : []) {
    if (!entry || typeof entry !== 'object') continue;
    const match = /^w(\d+)$/.exec(String((entry as Record<string, unknown>).wall ?? '').trim());
    const [opening] = parseOpenings([entry]);
    if (match && opening) additions.set(Number(match[1]), [...(additions.get(Number(match[1])) ?? []), opening]);
  }
  let dropped = 0;
  let added = 0;
  let retyped = 0;
  const walls = draft.walls.map((wall, index) => {
    const kept = (wall.openings ?? []).filter((_, k) => !removed.has(`w${index}.o${k}`));
    dropped += (wall.openings ?? []).length - kept.length;
    const extra = (additions.get(index) ?? []).filter((o) => !kept.some((k) => k.kind === o.kind && Math.abs(k.t - o.t) < 0.06));
    added += extra.length;
    const type = types.get(index);
    if (type && type !== (wall.type ?? 'wall')) retyped += 1;
    const openings = [...kept, ...extra];
    if (!type && kept.length === (wall.openings ?? []).length && !extra.length) return wall;
    const next: RoomPlanVisionWall = {
      ...wall,
      doors: openings.filter((o) => o.kind === 'door').map((o) => o.t),
      windows: openings.filter((o) => o.kind === 'window').map((o) => o.t),
    };
    if (openings.length) next.openings = openings;
    else delete next.openings;
    if (type) next.type = type;
    return next;
  });
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  if (dropped) notes.push(`${plural(dropped, 'ouverture retirée', 'ouvertures retirées')} (pas visible${dropped > 1 ? 's' : ''} dans la vidéo)`);
  if (added) notes.push(plural(added, 'ouverture oubliée ajoutée', 'ouvertures oubliées ajoutées'));
  if (retyped) notes.push(plural(retyped, 'mur corrigé', 'murs corrigés'));

  // Taille : deux mesures indépendantes valent mieux qu’une. Une taille donnée par la personne ne bouge pas.
  const nextRoom: RoomPlanVideoRoom = { ...room };
  if (room.sizeSource !== 'user' && room.sizeSource !== 'said') {
    // Première lecture sans aucune mesure : la seconde, si elle en a une, fait foi.
    const unmeasured = room.sizeConfidence <= UNMEASURED_CONFIDENCE;
    const cross = (current: number, measured: unknown): number => {
      const value = finite(measured);
      if (value == null || value <= 1) return current;
      if (unmeasured) return dm(clamp(value, ROOM_MIN_M, sideMax(draft.venue)));
      const ratio = Math.max(value / current, current / value);
      if (ratio <= SAME_SIZE_RATIO) return current;
      // Une chambre lue trois fois trop grande : la mesure la plus petite est la plus crédible des deux.
      if (ratio > WILD_SIZE_RATIO && !(room.use && HOME_ROOM_M[room.use] && value < current)) return current;
      return dm(clamp(Math.sqrt(value * current), ROOM_MIN_M, sideMax(draft.venue)));
    };
    nextRoom.widthM = cross(room.widthM, check.widthM);
    nextRoom.lengthM = cross(room.lengthM, check.lengthM ?? check.heightM);
    const changed = nextRoom.widthM !== room.widthM || nextRoom.lengthM !== room.lengthM;
    const second = [check.widthM, check.lengthM ?? check.heightM].map(finite);
    const wild = second.some((value, k) => {
      const current = k === 0 ? room.widthM : room.lengthM;
      return value != null && value > 1 && Math.max(value / current, current / value) > WILD_SIZE_RATIO;
    });
    if (changed) {
      notes.push(`taille recoupée : ${metres(nextRoom.widthM)} × ${metres(nextRoom.lengthM)} m au lieu de ${metres(room.widthM)} × ${metres(room.lengthM)} m`);
      nextRoom.sizeConfidence = unmeasured ? 0.35 : Math.min(room.sizeConfidence, 0.5);
    }
    if (wild && !unmeasured) {
      nextRoom.sizeSource = 'estimated';
      nextRoom.sizeConfidence = Math.min(room.sizeConfidence, 0.25);
    }
    const ceiling = finite(check.ceilingM);
    if (ceiling != null && ceiling >= ROOM_CEILING_MIN_M && ceiling <= ceilingMax(draft.venue)) {
      nextRoom.ceilingM = room.ceilingM ? dm((room.ceilingM + ceiling) / 2) : dm(ceiling);
    }
  }

  const canvas = { widthM: nextRoom.widthM, heightM: nextRoom.lengthM };
  const refit = resizeVideoRoom(draft.items, customObjects, draft.canvas, canvas);
  return {
    draft: {
      ...draft,
      walls,
      room: nextRoom,
      canvas,
      items: refit.items,
    },
    customObjects: refit.customObjects,
    notes,
  };
}

/** Phrase affichée avec les avertissements : taille retenue et d’où elle vient. */
export function roomPlanVideoSizeNote(room: RoomPlanVideoRoom): string {
  const size = `${metres(room.widthM)} × ${metres(room.lengthM)} m${room.ceilingM ? `, plafond à ${metres(room.ceilingM)} m` : ''}`;
  const rulers = room.rulers.filter((ruler) => ruler.axis !== 'height').slice(0, 2).map((ruler) => ruler.what).join(' ; ');
  if (room.sizeSource === 'user') return `Salle à la taille que vous avez donnée : ${size}.`;
  if (room.sizeSource === 'said') return `Taille dite dans la vidéo : ${size}.`;
  if (room.sizeSource === 'measured') return `Salle mesurée dans la vidéo : ${size}${rulers ? ` (${rulers})` : ''}.`;
  return `Taille estimée, à vérifier : ${size}${rulers ? ` (${rulers})` : ''}.`;
}

const IMAGE_UPLOAD_SEGMENT = '/image/upload/';

/** Même image Cloudinary, tournée dans le sens horaire (téléphone tourné pendant le tournage). */
export function turnedFrameUrl(url: string, turn: RoomPlanVideoCamera['turn']): string {
  const index = url.indexOf(IMAGE_UPLOAD_SEGMENT);
  if (!turn || index < 0 || !url.startsWith('https://res.cloudinary.com/')) return url;
  const head = url.slice(0, index + IMAGE_UPLOAD_SEGMENT.length);
  return `${head}a_${turn}/${url.slice(index + IMAGE_UPLOAD_SEGMENT.length)}`;
}

/** Même image Cloudinary, ramenée à `side` px de grand côté : plus nette que nécessaire, elle coûte sans rien montrer. */
export function sizedFrameUrl(url: string, side: number): string {
  const index = url.indexOf(IMAGE_UPLOAD_SEGMENT);
  if (index < 0 || !url.startsWith('https://res.cloudinary.com/')) return url;
  const head = url.slice(0, index + IMAGE_UPLOAD_SEGMENT.length);
  return `${head}c_limit,w_${side},h_${side},q_auto:best/${url.slice(index + IMAGE_UPLOAD_SEGMENT.length)}`;
}

/** Taille saisie dans le formulaire : deux côtés plausibles, sinon rien. */
export function readKnownRoomSize(raw: unknown): RoomPlanKnownSize | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const row = raw as Record<string, unknown>;
  const widthM = finite(row.widthM);
  const lengthM = finite(row.lengthM);
  if (widthM == null || lengthM == null) return undefined;
  if (widthM < 2 || lengthM < 2 || widthM > VENUE_SIDE_MAX_M || lengthM > VENUE_SIDE_MAX_M) return undefined;
  const size: RoomPlanKnownSize = {
    widthM: cm(clamp(widthM, ROOM_MIN_M, VENUE_SIDE_MAX_M)),
    lengthM: cm(clamp(lengthM, ROOM_MIN_M, VENUE_SIDE_MAX_M)),
  };
  const ceilingM = finite(row.ceilingM);
  if (ceilingM != null && ceilingM >= ROOM_CEILING_MIN_M && ceilingM <= VENUE_CEILING_MAX_M) size.ceilingM = cm(ceilingM);
  return size;
}
