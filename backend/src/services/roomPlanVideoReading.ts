/**
 * Comment lire une vidéo de salle selon le modèle d’IA actif.
 *
 * - « steps » (GPT-5.6 Luna, Claude Haiku) : petits modèles rapides et peu chers. Une seule tâche par lecture :
 *   mesurer, dessiner les murs, compter, placer, puis vérifier. Réflexion élevée.
 * - « lean » (GPT-6.1 Terra, GPT-6 Astra, Claude Sonnet et Opus) : grands modèles. Trois lectures complètes,
 *   consignes courtes. Le sens des meubles est vérifié à part quand le prix du modèle le permet.
 * - « standard » : Gemini, GPT-4o et les autres gardent les trois lectures d’origine.
 *
 * Hors « standard », les meubles sont placés en mètres, par leur centre : les pourcentages, l’emprise et le
 * sens sur le plan sont calculés ici, au lieu d’être demandés à l’IA.
 */
import { isAnthropicStudioModel } from './aiStudioModels.ts';
import { ROOM_PLAN_SEATING_CHECK } from './roomPlanVenueSeating.ts';
import { ROOM_PLAN_VIDEO_ROOM_CHECK, type RoomPlanVideoCamera } from './roomPlanVideoSurvey.ts';
import { openAiReasons, type OpenAiEffort } from './openaiJsonClient.ts';

export type RoomPlanVideoLogic = 'steps' | 'lean' | 'standard';

export interface RoomPlanVideoProfile {
  logic: RoomPlanVideoLogic;
  effort?: OpenAiEffort;
  /** Grand côté des images envoyées (px). */
  frameSide?: number;
  /** Délai maximal d’une lecture : une réflexion plus longue répond plus tard. */
  timeoutMs?: number;
  /** Sens des meubles vérifiés dans une lecture à part, en même temps que la relecture. */
  orientationApart?: boolean;
}

/** Au-delà, l’import est déclaré perdu par le suivi des travaux (15 min). */
export const ROOM_PLAN_VIDEO_BUDGET_MS = 12 * 60_000;

/** Node coupe un appel OpenAI resté muet pendant 5 min : chaque lecture s’arrête avant. */
const READING_TIMEOUT_MS = 280_000;

export function roomPlanVideoProfile(model: string | undefined): RoomPlanVideoProfile {
  const id = String(model || '').trim().toLowerCase();
  const claude = isAnthropicStudioModel(id);
  if (!claude && !openAiReasons(id)) return { logic: 'standard' };
  if (/luna|nano|mini|haiku/.test(id)) {
    return { logic: 'steps', effort: 'high', frameSide: 1440, timeoutMs: 240_000, orientationApart: true };
  }
  if (/terra|sonnet/.test(id)) {
    return { logic: 'lean', effort: 'high', frameSide: 1440, timeoutMs: READING_TIMEOUT_MS, orientationApart: true };
  }
  // Les plus chers (Astra, Opus) : moins d’appels et une réflexion moyenne, ils voient déjà juste.
  return { logic: 'lean', effort: 'medium', frameSide: claude ? 1440 : 1280, timeoutMs: READING_TIMEOUT_MS };
}

export type PlanSide = 'top' | 'right' | 'bottom' | 'left';
const SIDES: PlanSide[] = ['top', 'right', 'bottom', 'left'];
const asSide = (value: unknown): PlanSide | undefined => (SIDES.includes(value as PlanSide) ? value as PlanSide : undefined);
/** Côté obtenu après `quarters` quarts de tour vers la droite. */
const turnSide = (side: PlanSide, quarters: number): PlanSide => SIDES[(SIDES.indexOf(side) + quarters) % 4];
export const oppositeSide = (side: PlanSide): PlanSide => turnSide(side, 2);

const POINTS_QUARTERS: Record<string, number> = { away: 0, right: 1, camera: 2, left: 3 };

/**
 * Côté du plan vers lequel pointe un avant vu dans une image. L’IA dit seulement ce qu’elle voit
 * (« vers moi », « vers la gauche de l’image ») ; la rotation vers le plan est faite ici, sans erreur.
 */
export function sideSeenInFrame(camera: RoomPlanVideoCamera | undefined, points: unknown): PlanSide | undefined {
  const looks = asSide(camera?.facing);
  const quarters = typeof points === 'string' ? POINTS_QUARTERS[points] : undefined;
  return looks && camera?.readable && quarters != null ? turnSide(looks, quarters) : undefined;
}

// — Consignes communes aux lectures « steps » et « lean ». Chaque règle n’est écrite qu’une fois. —

const LISTING_RULES = `WHAT TO LIST
- Only furniture and equipment that at least one frame clearly shows, never what is merely "typical" of such a place. When unsure, leave it out and say so in "warnings".
- The camera passes the same object several times. Follow it from frame to frame (same color, same neighbours, same place) and count it once.
- One line per model of object: ten identical tables = one line with "count": 10. Same model = same color.
- Two armchairs side by side are two units, not a sofa: one back and one seat cushion per person = armchairs; one long back over several cushions = one sofa.
- People hide furniture: list the sofa, bed or chair they use, at its full size.
- In a home, list everything that stands on the floor, even untidy: clothes rack, wardrobe, piles of suitcases or bags, TV on the ground.
- Skip people, whatever stands on a table, cushions, blankets, hand bags, what is seen through a window, and the building itself (walls, doors, windows, columns, stairs, partitions, ceiling lamps, tiered seating, and every floor covering: tiles, artificial grass, paving): it is already drawn.

SIZES, in meters. "widthM" = side to side for someone standing in front of the object, "depthM" = front to back.
Sofa 1.6 (2 seats) or 2.2 (3 seats) × 0.9; armchair 0.8–1 × 0.85; coffee table 0.6–1.2; dining table for four 0.8; round table for eight 1.8; double bed 1.4–1.6 × 2, single 0.9 × 1.9; clothes rack 1–1.5 × 0.5; bar counter 0.6 deep; 55-inch TV 1.23 wide. A table is measured without its chairs.

"kind", one of:
- "loungeSofa": sofa, or one-person lounge armchair (then "name": "Fauteuil").
- "chair": dining chair, bar stool ("chairStyle": "barStool", never counted with the bar) or office chair that belongs to no table. "row": bench or banquette fixed to a wall, or a row of loose chairs.
- "table": table with chairs around it; "seats" = the chairs you see. "coffeeTable": knee-high table, no chairs.
- "bar", "orderCounter", "pickupCounter", "buffet" (self-service food), "podium" (reception or cash desk, lectern), "displayCase", "kitchenLine", "pizzaOven", "condimentStation", "washBasin" (hair salon only), "stylingStation". Shelves and bottles behind a bar are part of it ("barBack": true), never a line of their own.
- "screen": TV or projection screen, with "mount" ("wall", also when it hangs from a post, "floor" when it stands on or leans from the ground, "stand" on a cabinet) and "powered": false when black. A mirror or a window is not a screen.
- "stage", "djBooth", "instrument" ("instrumentStyle": "piano"|"keyboard"|"drums"|"guitar"|"bass"|"micStand"|"sax"|"violin"|"amp"|"speaker").
- "homeFurniture", always with "homeStyle": "bed", "lowBed" (mattress on the floor or on pallets), "nightstand", "wardrobe" (open), "closet" (with doors), "clothesRack", "dresser", "luggage" (one unit per pile), "desk", "tvUnit" (low cabinet with its TV), "kitchenRun", "kitchenIsland", "bathtub", "shower", "toilet", "vanity", "handWash" (hand-wash point: a bucket with a tap on a stand, or a small basin).
- "carpet" (a rug that lies on the floor), "aisle" (floor runner), "zone" (dance floor, or marked plot of an open space, with "zoneKind": "dance"|"plot"|"custom").
- "flower", "landscape" (tree, hedge, planter, pond, pool; indoors "Plante en pot", "Sapin de Noël"), "parasol", "arch", "gazebo", "fountain", "pedestal", "stringLight", "car".
What fits none of these (billiard table, aquarium, statue, hookah, floor lamp, sign…) goes in "customObjects" instead: at most 8, 0.4 m or more.

LOOK, read from the frames and left out when you cannot see it: "color" (seat, top or body, #rrggbb), "backColor" (sofa back when different), "chairColor" (chairs of a table: its "color" is the cloth or the top), "material" ("wood" = sofa on a wooden plinth, "metal" = visible metal tubes, "plastic"), "seatMaterial" ("velvet"|"wood"|"fabric"|"leather"|"plastic"|"linen"), "chairStyle" ("classic"|"chiavari" = thin gilded reception chair|"napoleon"|"ghost"|"lounge"|"crossback"|"louis"|"ovalBack"|"throne"|"peacock"|"egg"|"tulip"|"ladderBack" = straw seat|"barrel"|"shell"|"acapulco"|"parsons"|"slatted" = garden or terrace chair with slats|"woven" = plastic armchair with an openwork, woven back that wraps around|"barStool" = high stool), "shape" ("round"|"rectangular"|"square"|"oval"|"highTop"), "surface" ("wood"|"linen"|"walnut"|"marble"|"darkWood"|"whiteLacquer"|"glass"), "tableLegs" ("steel"|"wood"|"pedestal"|"hairpin"|"trestle"), "barStyle" ("cocktail"|"wine"|"beer"|"coffee"|"island"|"lShaped"|"juice"|"tiki"|"neonClub"|"cart"), "barFront" ("tiles"|"wood"|"bamboo"|"paint"|"concrete"|"stone"|"metal"|"backlit"), "barTop" ("wood"|"marble"|"tiles"|"darkStone"|"metal"|"concrete"), "barBack" (true when shelves or bottles stand behind the counter, false when nothing does), "heightM" of a bar, tree or plant.
Tables of one color but with different chairs are two lines: the chairs of each table count as much as its cloth.
"name": the common French name, 1 to 3 words, no color or material ("Canapé 3 places", "Table basse", "Narguilé"). "certainty": 0-1 for the kind; below 0.6 add "alternativeKind" and "doubt" (short French).`;

const LISTING_JSON = `  "inventory": [{ "id": "t0", "name": "Canapé 3 places", "kind": "loungeSofa", "count": 2, "frames": [0, 3, 7], "widthM": 2.2, "depthM": 0.9, "certainty": 0.9, …look }],
  "customObjects": [{ "id": "c0", "name": "Billard", "frame": 3, "box": { "x": 0-1, "y": 0-1, "w": 0-1, "h": 0-1 }, "shape": "box"|"cylinder"|"panel"|"cutout", "outline": [[x, y], …], "widthM": m, "depthM": m, "heightM": m, "elevationM": m }],
  "appearance": { "tableSurface": "wood"|"linen"|"walnut"|"marble"|"darkWood"|"whiteLacquer"|"glass", "tableColor": "#rrggbb" },`;

const CUSTOM_OBJECT_RULES = `CUSTOM OBJECTS are cut out of the video: "frame" is the image where the object is the sharpest and fully in view, "box" a tight box around it alone (fractions of the image from its top-left corner), "shape" "panel" when flat on a wall (with "elevationM"), "cylinder" for a bulky round volume, "cutout" for a thin or irregular silhouette, which also needs "outline" (8 to 24 points along the silhouette, same fractions), "box" otherwise.`;

const DIRECTION_RULES = `DIRECTIONS. The camera list says which side of the plan each frame looks at:
- towards "top": image left = plan left, image right = plan right.
- towards "right": image left = plan top, image right = plan bottom.
- towards "bottom": image left = plan right, image right = plan left.
- towards "left": image left = plan bottom, image right = plan top.
What is far away in the image is near the side the camera looks at.`;

const FRONT_RULES = `FRONT of an object: the way a seated person looks (sofa, chair, toilet: opposite to the backrest); the foot of a bed (opposite to the headboard and pillows); where customers stand (bar, counter, buffet); the audience side (stage, screen, DJ booth, lectern); the side you use it from (wardrobe, clothes rack, desk, kitchen, sink, keyboard); the bonnet of a car.
"points" = where that front points IN THE IMAGE: "camera" when you see the front, "away" when you see the back, "left" or "right" when it points to that edge of the image.`;

const PLACING_RULES = `HOW TO PLACE each unit of each line, in this order:
1. "frame": the image that shows best where it stands, and "points" in that image (leave "points" out for an object without a front).
2. "against": the wall its BACK touches ("top", "right", "bottom" or "left"), or "none".
3. "faces": the side of the plan its front looks at. With its back against the left wall it faces "right".
4. "x", "y": the CENTRE of the object, in meters from the left wall and from the top wall. Measure from the nearest wall and from its neighbours: floor tiles (often 0.6 m), doors (0.9 m), ceiling bays, lamps above tables, people (shoulders 0.45 m).
5. "long": "x" or "y", only for a long object without a front (rectangular table, rug): the direction of its long side.

- "count" is the number of units to place: no more, no less.
- Keep the real gaps. Never spread objects out to fill the room: a part that was not filmed stays empty.
- Armchairs that touch in the video touch on the plan, on one line. Tables of one row share the same line and the same pitch. The walkway keeps its width. Two objects never overlap.
- Sofas around a coffee table look at it, usually 0.3–0.6 m from it. A TV faces the seats.
- Nothing crosses a wall nor blocks a door.`;

const PLACING_JSON = `  "placed": [{ "id": "t0", "units": [{ "frame": 3, "points": "right", "against": "left", "faces": "right", "x": 0.5, "y": 2.4 }] }],`;

const NOTES_JSON = `  "confidence": 0-1,
  "warnings": ["short French notes: what was not filmed or stays uncertain"]`;

/** « steps », 3e lecture : quels objets, combien, à quoi ils ressemblent. */
export const ROOM_PLAN_VIDEO_INVENTORY_SYSTEM = `You list the furniture of ONE venue (Central Africa / RDC) filmed with a phone. You receive numbered frames of the video. Your only task: WHICH objects are there, HOW MANY, and what they look like. Someone else places them. Return ONLY valid JSON.

Go through the frames in order. For each frame, name what you see, then decide what is new and what was already counted. Only then write the list.

${LISTING_RULES}

${CUSTOM_OBJECT_RULES}

JSON:
{
${LISTING_JSON}
${NOTES_JSON}
}`;

/** « steps », 4e lecture : où se trouve chaque objet compté. */
export const ROOM_PLAN_VIDEO_PLACEMENT_SYSTEM = `You place furniture on the top plan of a room that is already measured and drawn. You receive numbered frames of a phone video, the room, and the LIST of objects somebody counted. The list is a fact: place every unit of every line, custom objects ("c0"…) included, and add nothing. Return ONLY valid JSON.

${DIRECTION_RULES}

${FRONT_RULES}

${PLACING_RULES}

JSON:
{
${PLACING_JSON}
  "warnings": ["short French notes: what stays uncertain"]
}`;

/** « lean » : le mobilier compté et placé en une seule lecture. */
export const ROOM_PLAN_VIDEO_FURNITURE_SYSTEM = `You draw the furniture of ONE venue (Central Africa / RDC) on a top plan, exactly as a phone video shows it. The room is already measured and drawn (see ROOM). First count the distinct objects, then place each of them. Return ONLY valid JSON.

${LISTING_RULES}

${CUSTOM_OBJECT_RULES}

${DIRECTION_RULES}

${FRONT_RULES}

${PLACING_RULES}

JSON, with one "placed" line per inventory line and per custom object:
{
${LISTING_JSON}
${PLACING_JSON}
${NOTES_JSON}
}`;

const ORIENTATION_RULES = `ORIENTATION. For each object that has a front, look at the frames that show it (up to 3) and say what you SEE, without trying to guess the plan:
${FRONT_RULES}
Leave the object out when its front cannot be recognised.`;

const ORIENTATION_JSON = '"orientations": [{ "id": "i3", "views": [{ "frame": 4, "points": "left" }, { "frame": 7, "points": "camera" }] }]';

/** Le sens de chaque meuble, vérifié à part. */
export const ROOM_PLAN_VIDEO_ORIENTATION_SYSTEM = `You check which way the furniture of a venue points. You receive numbered frames of a phone video and a list of objects with their place in the room. Return ONLY valid JSON.

${ORIENTATION_RULES}

JSON: { ${ORIENTATION_JSON} }`;

/** Relecture : ce qui est vraiment là, ce qui manque, et la salle (avec les sens, s’ils ne sont pas vérifiés à part). */
export function roomPlanVideoCheckSystem({ withOrientation, tiered }: { withOrientation: boolean; tiered: boolean }): string {
  return `You check a furniture plan against the frames of the phone video it was made from. Return ONLY valid JSON.

For each item ("i0", "i1"…), columns and lamps included:
- "keep" when you can name a frame that clearly shows it.
- "remove" when no frame shows it, when it is the same object as another item seen from another angle, a person, or something standing on a table.
- "fix" when it is there but wrong. Give only what changes: "kind", "name", "seats", "homeStyle", "mount", "powered", "color", "chairStyle", "chairColor", "barBack", "heightM", "widthM", "depthM", or "x" and "y" (its centre, in meters) when it stands on the wrong side of the room or more than 1 m away from its real place.
"missing": objects clearly visible but forgotten, at most 6, each with "name", "kind", "widthM", "depthM", "frame", "points", "against", "faces", "x", "y" (centre, in meters). "points" = where its front points in that image ("camera", "away", "left" or "right"), "against" = the wall its back touches or "none", "faces" = the side of the plan its front looks at. Look for what people hide (the sofa or the bed they use), and in a bedroom for the clothes rack, the wardrobe, piles of bags and a TV on the floor.
For each custom object ("c0"…): "remove" when it is not there, is a person or a catalog object; otherwise "keep", with a better "frame", "box", "outline" (fractions of the image, 0-1) or sizes when the draft is off.
Frequent mistakes: two armchairs drawn as one sofa (fix the sofa's "widthM" and add the other armchair in "missing"); a knee-high table named "table" instead of "coffeeTable"; a mirror or a window taken for a screen; chairs of a table given the wrong "chairStyle" or "chairColor".
Catalog kinds: loungeSofa, chair, row (banquette), table, coffeeTable, bar, buffet, podium (reception desk), screen, stage, djBooth, homeFurniture (with "homeStyle"), carpet, zone, flower, landscape, parasol.
${withOrientation ? `\n${DIRECTION_RULES}\n\n${ORIENTATION_RULES}\n` : ''}
${ROOM_PLAN_VIDEO_ROOM_CHECK}
${tiered ? `\n${ROOM_PLAN_SEATING_CHECK}\n` : ''}
JSON:
{
  "checks": [{ "id": "i0", "verdict": "keep"|"remove"|"fix", "frames": [0, 2], "reason": "short French reason", "fix": { … } }],
  "missing": [{ … }],
  "customObjects": [{ "id": "c0", "verdict": "keep"|"remove", "frame": 3, "box": { "x": 0-1, "y": 0-1, "w": 0-1, "h": 0-1 } }],${withOrientation ? `\n  ${ORIENTATION_JSON},` : ''}
  "room": { … },${tiered ? '\n  "seating": [ … ],' : ''}
  "warnings": ["short French notes about what could not be checked"]
}`;
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.filter(isRow) : []);
const num = (value: unknown): number | undefined => {
  const n = typeof value === 'string' && value.trim() ? Number(value.replace(',', '.')) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, value));

// — Messages envoyés avec les images —

/** Objet du brouillon, décrit en mètres (centre) comme dans les consignes. */
export interface RoomPlanVideoPiece {
  id: string;
  kind: string;
  label?: string;
  x: number;
  y: number;
  widthM?: number;
  depthM?: number;
  faces?: PlanSide;
  frames?: number[];
  notes?: string[];
}

const imagesText = (list: unknown): string => {
  const frames = Array.isArray(list) ? list.filter((n) => typeof n === 'number') : [];
  return frames.length ? `, images ${frames.join(', ')}` : '';
};

const m = (value: number) => Math.round(value * 100) / 100;

function sourceText(frames: number, durationS: number): string {
  return `You receive ${frames} key frames in chronological order from a ${Math.round(durationS)} s walkthrough video, each preceded by its label ("Image 0" is the first).`;
}

/** Message des lectures du mobilier : ce qui a été dit, la salle en mètres, et la liste à placer s’il y en a une. */
export function roomPlanVideoFurnitureText(input: {
  frames: number;
  durationS: number;
  transcript?: string;
  rawBrief?: string;
  roomType: string;
  roomText: string;
  /** Objets déjà comptés : il ne reste qu’à les placer. */
  listing?: Row;
}): string {
  const { listing } = input;
  const line = (row: Row, id: string, kind: unknown) => {
    const size = num(row.widthM) != null && num(row.depthM) != null ? `, ${num(row.widthM)} m wide × ${num(row.depthM)} m deep` : '';
    return `${id} ×${Math.max(1, Math.round(num(row.count) ?? 1))} "${row.name ?? row.label ?? 'objet'}" (${kind ?? 'custom'})${size}${typeof row.color === 'string' ? `, ${row.color}` : ''}${imagesText(row.frames ?? [row.frame])}`;
  };
  const list = listing
    ? [
      ...rows(listing.inventory).map((row, index) => line(row, String(row.id ?? `t${index}`), row.homeStyle ?? row.kind)),
      ...rows(listing.customObjects).map((row, index) => line(row, String(row.id ?? `c${index}`), undefined)),
    ]
    : [];
  return [
    sourceText(input.frames, input.durationS),
    input.transcript ? `WHAT THE PERSON SAID WHILE FILMING (dimensions and counts said out loud are facts):\n"""\n${input.transcript.slice(0, 2000)}\n"""` : '',
    `Type of venue declared by the person (a hint, the video wins): ${input.roomType}.`,
    input.rawBrief ? `NOTE FROM THE PERSON (it may explain what you see, never add what no frame shows):\n"""\n${input.rawBrief.slice(0, 1500)}\n"""` : '',
    input.roomText,
    list.length ? `LIST OF OBJECTS TO PLACE (×number of units):\n${list.join('\n')}` : '',
    listing
      ? 'Place every unit of this list and return the JSON.'
      : 'Go through all the frames, then return the JSON.',
  ].filter(Boolean).join('\n\n');
}

function pieceText(piece: RoomPlanVideoPiece): string {
  const size = piece.widthM != null && piece.depthM != null ? `, ${m(piece.widthM)} m wide × ${m(piece.depthM)} m deep` : '';
  const notes = piece.notes?.length ? `, ${piece.notes.join(', ')}` : '';
  return `${piece.id} ${piece.kind}${piece.label ? ` "${piece.label}"` : ''} centre (${m(piece.x)}, ${m(piece.y)})${size}${piece.faces ? `, faces ${piece.faces}` : ''}${notes}${imagesText(piece.frames)}`;
}

/** Message de la relecture : le brouillon en mètres, objet par objet. */
export function roomPlanVideoCheckText(input: { frames: number; durationS: number; roomText: string; pieces: RoomPlanVideoPiece[]; customObjects: string[] }): string {
  return [
    sourceText(input.frames, input.durationS),
    input.roomText,
    `DRAFT ITEMS (centre x, y in meters):\n${input.pieces.map(pieceText).join('\n') || '(none)'}`,
    `CUSTOM OBJECTS:\n${input.customObjects.join('\n') || '(none)'}`,
    'Check every item and custom object against the frames, then return the JSON.',
  ].join('\n\n');
}

/** Objets dont le sens compte ; vide, il n’y a rien à demander. */
export function piecesWithFront(pieces: RoomPlanVideoPiece[]): RoomPlanVideoPiece[] {
  return pieces.filter((piece) => !hasNoFront(piece.kind) && !BUILDING_KINDS.has(piece.kind));
}

/** Message de la vérification des sens. Le sens du brouillon n’y est pas : l’IA dit ce qu’elle voit, sans le recopier. */
export function roomPlanVideoOrientationText(input: { frames: number; durationS: number; roomText: string; pieces: RoomPlanVideoPiece[] }): string {
  return [
    sourceText(input.frames, input.durationS),
    input.roomText,
    `OBJECTS (centre x, y in meters):\n${input.pieces.map((piece) => pieceText({ ...piece, faces: undefined, notes: undefined })).join('\n')}`,
    'Look at each object in the frames that show it, then return the JSON.',
  ].join('\n\n');
}

// — Repères dans les images : Claude les donne en pixels, le plan les garde en fractions —

type PixelSize = { width: number; height: number };

const PIXEL_WORDING: Array<[string, string]> = [
  ['([x, y] fractions of the image, clockwise', '([x, y] in pixels of that image, clockwise'],
  ['(fractions of the image from its top-left corner)', '(in pixels of that image, from its top-left corner)'],
  ['along the silhouette, same fractions)', 'along the silhouette, same pixels)'],
  ['(fractions of the image, 0-1)', '(in pixels of that image)'],
  ['"box": { "x": 0-1, "y": 0-1, "w": 0-1, "h": 0-1 }', '"box": { "x": px, "y": px, "w": px, "h": px }'],
];

/** Claude situe mieux un objet en pixels qu’en fractions : la consigne change d’unité, le reste est identique. */
export function askInPixels(system: string): string {
  return PIXEL_WORDING.reduce((text, [from, to]) => text.replaceAll(from, to), system);
}

/** Étiquettes « Image 3 (1440 × 810 px) », pour que les pixels aient une échelle. */
export function pixelLabels(sizes: Array<PixelSize | null>): string[] {
  return sizes.map((size, index) => (size ? `Image ${index} (${size.width} × ${size.height} px)` : `Image ${index}`));
}

/** Remet en fractions (0–1) les cadres, contours et coins donnés en pixels, dans toute la réponse. */
export function fractionsFromPixels(value: unknown, sizes: Array<PixelSize | null>): unknown {
  if (Array.isArray(value)) return value.map((entry) => fractionsFromPixels(entry, sizes));
  if (!isRow(value)) return value;
  const size = sizes[num(value.frame) ?? -1] ?? null;
  const points = (list: unknown[]): unknown => {
    const pairs = list.map((point) => (Array.isArray(point) ? [num(point[0]), num(point[1])] : isRow(point) ? [num(point.x), num(point.y)] : []));
    if (!pairs.some(([x = 0, y = 0]) => x > 1.5 || y > 1.5)) return list;
    return size ? pairs.map(([x = 0, y = 0]) => [x / size.width, y / size.height]) : undefined;
  };
  const box = (row: Row): unknown => {
    const [x = 0, y = 0, w = 0, h = 0] = [num(row.x), num(row.y), num(row.w), num(row.h)];
    // Déjà en fractions : l’IA n’a pas suivi l’unité demandée, mais sa réponse reste juste.
    if (Math.max(x, y, w, h) <= 1.5) return row;
    return size ? { x: x / size.width, y: y / size.height, w: w / size.width, h: h / size.height } : undefined;
  };
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
    if (key === 'box' && isRow(entry)) return [key, box(entry)];
    if ((key === 'outline' || key === 'corners') && Array.isArray(entry)) return [key, points(entry)];
    return [key, fractionsFromPixels(entry, sizes)];
  }));
}

// — Des mètres au plan —

/** Sans avant : leur sens ne veut rien dire, seule leur longueur compte. */
const FRONTLESS = new Set(['table', 'coffeeTable', 'carpet', 'aisle', 'zone', 'flower', 'landscape', 'parasol', 'pedestal', 'stringLight', 'fountain', 'gazebo', 'arch']);
const hasNoFront = (kind: string | undefined) => FRONTLESS.has(kind ?? '');
/** Parties du bâtiment : déjà relevées avec la salle. */
const BUILDING_KINDS = new Set(['door', 'entrance', 'column', 'stairs', 'balcony', 'partition', 'chandelier', 'corridor', 'perimeter', 'decal']);
/** Emprise d’un objet dont l’IA n’a pas donné la taille (largeur × profondeur, m). */
const USUAL_SIZE: Record<string, [number, number]> = {
  loungeSofa: [1.9, 0.9], chair: [0.5, 0.5], row: [2, 0.6], table: [0.9, 0.9], coffeeTable: [0.9, 0.6], bar: [2.5, 0.6],
  buffet: [2, 0.7], podium: [1.4, 0.7], screen: [1.2, 0.1], stage: [4, 2.5], djBooth: [1.6, 0.8], homeFurniture: [1.2, 0.6],
  carpet: [2, 1.4], zone: [3, 3], car: [1.8, 4.4], parasol: [2.5, 2.5],
};

interface MetricSpot {
  x: number;
  y: number;
  w: number;
  h: number;
  faces?: PlanSide;
}

/** Emprise sur le plan (mètres) et sens d’une unité placée par son centre. */
export function spotOfUnit(
  unit: Row,
  size: { kind?: string; widthM?: number; depthM?: number },
  canvas: { widthM: number; heightM: number },
  cameras: RoomPlanVideoCamera[],
): MetricSpot | null {
  const cx = num(unit.x);
  const cy = num(unit.y);
  if (cx == null || cy == null) return null;
  const usual = USUAL_SIZE[size.kind ?? ''] ?? [1, 0.6];
  const width = clamp(num(unit.widthM) ?? size.widthM ?? usual[0], 0.05, 60);
  const depth = clamp(num(unit.depthM) ?? size.depthM ?? usual[1], 0.03, 60);
  const wall = asSide(unit.against);
  let faces: PlanSide | undefined;
  if (!hasNoFront(size.kind)) {
    const said = asSide(unit.faces);
    const seen = sideSeenInFrame(cameras.find((camera) => camera.frame === num(unit.frame)), unit.points);
    // Le dos au mur ne trompe pas ; ensuite, l’avant vu dans l’image corrige un demi-tour.
    faces = wall ? oppositeSide(wall) : seen && (!said || seen === oppositeSide(said)) ? seen : said ?? seen;
  }
  // Sans avant : « long » donne l’axe du grand côté, sinon il suit le mur touché.
  const along = unit.long === 'x' || unit.long === 'y' ? unit.long : wall ? (wall === 'top' || wall === 'bottom' ? 'x' : 'y') : undefined;
  const sideways = faces ? faces === 'left' || faces === 'right' : along ? (along === 'x') !== (width >= depth) : false;
  const w = Math.min(sideways ? depth : width, canvas.widthM);
  const h = Math.min(sideways ? width : depth, canvas.heightM);
  let x = clamp(cx - w / 2, 0, canvas.widthM - w);
  let y = clamp(cy - h / 2, 0, canvas.heightM - h);
  if (wall === 'left') x = 0;
  else if (wall === 'right') x = canvas.widthM - w;
  else if (wall === 'top') y = 0;
  else if (wall === 'bottom') y = canvas.heightM - h;
  return { x, y, w, h, faces };
}

/** Emprise [ymin, xmin, ymax, xmax] sur 1 000 : la seule que la lecture du plan ne réinterprète jamais. */
function boxOnPlan(spot: MetricSpot, canvas: { widthM: number; heightM: number }): number[] {
  const px = (meters: number) => Math.round((meters / canvas.widthM) * 1_000_000) / 1000;
  const py = (meters: number) => Math.round((meters / canvas.heightM) * 1_000_000) / 1000;
  return [py(spot.y), px(spot.x), py(spot.y + spot.h), px(spot.x + spot.w)];
}

const pctOf = (meters: number, total: number) => Math.round((meters / total) * 10_000) / 100;

function itemRow(look: Row, unit: Row, canvas: { widthM: number; heightM: number }, cameras: RoomPlanVideoCamera[]): Row | null {
  const kind = typeof look.kind === 'string' ? look.kind : undefined;
  const spot = spotOfUnit(unit, { kind, widthM: num(look.widthM), depthM: num(look.depthM) }, canvas, cameras);
  if (!spot) return null;
  const { id: _id, count: _count, units: _units, x: _x, y: _y, faces: _faces, frame: _frame, points: _points, against: _against, box: _box, ...kept } = look;
  const seen = [num(unit.frame), ...(Array.isArray(look.frames) ? look.frames : [])].filter((f) => typeof f === 'number');
  return {
    ...kept,
    label: look.name ?? look.label,
    ...(num(unit.seats) != null ? { seats: num(unit.seats) } : {}),
    box_2d: boxOnPlan(spot, canvas),
    ...(spot.faces ? { faces: spot.faces } : {}),
    frames: [...new Set(seen)],
  };
}

/**
 * Inventaire et placement en mètres, réécrits au format que lit déjà l’import (`parseRoomPlanVisionDraft`,
 * `parseRoomPlanCustomObjects`, `parseRoomPlanVideoInventory`). Renvoie null si rien n’a été placé.
 */
export function planFromMetricReading(
  listing: Row,
  placing: Row,
  canvas: { widthM: number; heightM: number },
  cameras: RoomPlanVideoCamera[],
): Row | null {
  const inventory = rows(listing.inventory);
  const objects = rows(listing.customObjects);
  if (!Array.isArray(listing.inventory) && !objects.length) return null;
  const placed = new Map(rows(placing.placed).map((line) => [String(line.id ?? '').trim(), rows(line.units)]));
  const items: Row[] = [];
  const left: string[] = [];
  inventory.forEach((line, index) => {
    const count = Math.round(clamp(num(line.count) ?? 1, 0, 80));
    const units = (placed.get(String(line.id ?? `t${index}`).trim()) ?? []).slice(0, count);
    const drawn = units.map((unit) => itemRow(line, unit, canvas, cameras)).filter((row): row is Row => row !== null);
    items.push(...drawn);
    const name = typeof line.name === 'string' ? line.name.trim().slice(0, 40) : '';
    if (name && drawn.length < count) left.push(`${name} (${count - drawn.length} sur ${count})`);
  });
  const customObjects = objects.map((object, index) => {
    const [unit] = placed.get(String(object.id ?? `c${index}`).trim()) ?? [];
    const spot = unit && spotOfUnit(unit, { widthM: num(object.widthM), depthM: num(object.depthM) }, canvas, cameras);
    if (!spot) return object;
    return {
      ...object,
      x: pctOf(spot.x, canvas.widthM),
      y: pctOf(spot.y, canvas.heightM),
      w: pctOf(spot.w, canvas.widthM),
      h: pctOf(spot.h, canvas.heightM),
    };
  });
  if (inventory.length && !items.length) return null;
  return {
    view: 'perspective',
    canvas: { widthM: canvas.widthM, heightM: canvas.heightM },
    appearance: { imageRole: 'photo', ...(isRow(listing.appearance) ? listing.appearance : {}) },
    inventory,
    items,
    customObjects,
    walls: [],
    confidence: listing.confidence,
    warnings: [
      ...(left.length ? [`Vu dans la vidéo mais pas placé : ${left.slice(0, 5).join(', ')}.`] : []),
      ...(Array.isArray(listing.warnings) ? listing.warnings : []),
      ...(placing !== listing && Array.isArray(placing.warnings) ? placing.warnings : []),
    ],
  };
}

/** Réponse de la relecture (mètres, centre), réécrite au format d’origine (%, coin haut-gauche). */
export function reviewFromMetricReading(
  raw: Row,
  items: Array<{ kind: string; x: number; y: number; w?: number; h?: number; faces?: PlanSide }>,
  canvas: { widthM: number; heightM: number },
  cameras: RoomPlanVideoCamera[],
): Row {
  const checks = rows(raw.checks).map((check) => {
    if (!isRow(check.fix)) return check;
    const { x, y, widthM, depthM, name, ...fix } = check.fix;
    const item = items[Number(/^i(\d+)$/.exec(String(check.id ?? '').trim())?.[1] ?? -1)];
    const box: Row = {};
    if (item && item.w != null && item.h != null && [x, y, widthM, depthM].some((value) => num(value) != null)) {
      const now = { w: (item.w / 100) * canvas.widthM, h: (item.h / 100) * canvas.heightM };
      const sideways = item.faces === 'left' || item.faces === 'right';
      const spot = spotOfUnit({
        x: num(x) ?? (item.x / 100) * canvas.widthM + now.w / 2,
        y: num(y) ?? (item.y / 100) * canvas.heightM + now.h / 2,
        faces: item.faces,
        // La taille est donnée face à l’objet ; sans avant, elle suit les axes du plan.
        widthM: num(widthM) ?? (sideways ? now.h : now.w),
        depthM: num(depthM) ?? (sideways ? now.w : now.h),
      }, { kind: item.kind }, canvas, cameras);
      if (spot) {
        box.x = pctOf(spot.x, canvas.widthM);
        box.y = pctOf(spot.y, canvas.heightM);
        box.w = pctOf(spot.w, canvas.widthM);
        box.h = pctOf(spot.h, canvas.heightM);
      }
    }
    // Le sens est vérifié à part, sur ce qui se voit dans les images.
    const { faces: _faces, rotation: _rotation, ...rest } = fix;
    return { ...check, fix: { ...rest, ...(name != null ? { label: name } : {}), ...box } };
  });
  const missing = rows(raw.missing)
    .map((row) => itemRow(row, row, canvas, cameras))
    .filter((row): row is Row => row !== null);
  return { ...raw, checks, missing };
}

export interface RoomPlanVideoOrientation {
  /** Numéro de l’objet dans le brouillon. */
  index: number;
  side: PlanSide;
  /** Nombre d’images qui disent la même chose. */
  votes: number;
}

/** Sens vus dans les images ; un objet dont les images se contredisent est laissé tel quel. */
export function readVideoOrientations(raw: unknown, cameras: RoomPlanVideoCamera[]): RoomPlanVideoOrientation[] {
  const out: RoomPlanVideoOrientation[] = [];
  for (const row of rows(raw)) {
    const index = /^i(\d+)$/.exec(String(row.id ?? '').trim());
    if (!index) continue;
    const seen = new Map<number, PlanSide>();
    for (const view of rows(row.views)) {
      const frame = num(view.frame);
      const side = frame == null ? undefined : sideSeenInFrame(cameras.find((camera) => camera.frame === frame), view.points);
      if (frame != null && side) seen.set(frame, side);
    }
    const sides = [...seen.values()];
    if (sides.length && sides.every((side) => side === sides[0])) out.push({ index: Number(index[1]), side: sides[0], votes: sides.length });
  }
  return out;
}
