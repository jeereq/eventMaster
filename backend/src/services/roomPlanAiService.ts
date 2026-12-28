import {
  deleteGeminiFile,
  loadGeminiInlineImage,
  parseGeminiJson,
  requestGeminiJson,
  getGeminiApiKey,
  uploadGeminiFile,
} from './geminiJsonClient.ts';
import {
  ROOM_PLAN_VIDEO_FRAMES_MAX,
  ROOM_PLAN_VIDEO_INLINE_MAX_BYTES,
  clampRoomPlanVideoSeconds,
  fetchRoomPlanCompactVideo,
  roomPlanVideoAudioUrl,
  roomPlanVideoFrameUrl,
  roomPlanVideoKeyframeUrls,
} from './roomPlanVideo.ts';
import {
  ROOM_MIN_M,
  ROOM_PLAN_VIDEO_ROOM_CHECK,
  ROOM_PLAN_VIDEO_ROOM_REVIEW_SYSTEM,
  ROOM_PLAN_VIDEO_SIZE_SYSTEM,
  ROOM_PLAN_VIDEO_SURVEY_SYSTEM,
  roomPlanVideoWallsSystem,
  VIDEO_STRUCTURE_KINDS,
  applyVideoRoomCheck,
  emptyDraftFromSurvey,
  mergeFurnitureIntoSurvey,
  readFrameRefs,
  readRoomPlanVideoSurvey,
  roomPlanVideoRoomText,
  roomPlanVideoSizeNote,
  roomPlanVideoSurveyText,
  sizedFrameUrl,
  turnedFrameUrl,
  type RoomPlanKnownSize,
  type RoomPlanVideoCamera,
  type RoomPlanVideoRoom,
  type RoomPlanVideoScope,
  type RoomPlanVideoSurvey,
} from './roomPlanVideoSurvey.ts';
import {
  HOME_RULES,
  bedroomScale,
  fitRoomToBed,
  headBedsToWall,
  homeInventoryKind,
  homeObjectsAsItems,
  isHomeBed,
  readHomeStyle,
  type RoomPlanHomeStyle,
} from './roomPlanHomeFurniture.ts';
import { tidyVideoReading } from './roomPlanVideoDoubles.ts';
import { placeVideoScreens, realVideoSizes, resolveMuralFrames, uprightVideoSofas } from './roomPlanVideoObjects.ts';
import {
  ROOM_PLAN_SEATING_CHECK,
  ROOM_PLAN_SEATING_FIELDS,
  ROOM_PLAN_SEATING_RULES,
  VENUE_SIDE_MAX_M,
  isLargeVenue,
  knownVenueText,
  resolveRoomPlanVenue,
  type RoomPlanSeatingBlock,
  type RoomPlanVenue,
} from './roomPlanVenueSeating.ts';
import { getAnthropicApiKey, getAnthropicJsonModel, loadAnthropicImage, requestAnthropicJson } from './anthropicJsonClient.ts';
import { requestOpenAiJson, getOpenAiApiKey, getOpenAiJsonModel, transcribeOpenAiAudio, type OpenAiEffort } from './openaiJsonClient.ts';
import {
  ROOM_PLAN_VIDEO_BUDGET_MS,
  ROOM_PLAN_VIDEO_FURNITURE_SYSTEM,
  ROOM_PLAN_VIDEO_INVENTORY_SYSTEM,
  ROOM_PLAN_VIDEO_ORIENTATION_SYSTEM,
  ROOM_PLAN_VIDEO_PLACEMENT_SYSTEM,
  askInPixels,
  fractionsFromPixels,
  oppositeSide,
  piecesWithFront,
  pixelLabels,
  planFromMetricReading,
  readVideoOrientations,
  reviewFromMetricReading,
  roomPlanVideoCheckSystem,
  roomPlanVideoCheckText,
  roomPlanVideoFurnitureText,
  roomPlanVideoOrientationText,
  roomPlanVideoProfile,
  type RoomPlanVideoOrientation,
  type RoomPlanVideoPiece,
} from './roomPlanVideoReading.ts';
import { AVAILABLE_ROOM_PLAN_MODELS, isAnthropicStudioModel, isOpenAiStudioModel } from './aiStudioModels.ts';
import {
  ROOM_PLAN_BRIEF_REFORMULATION_SYSTEM,
  applyRoomPlanEnglishSceneBrief,
  buildRoomPlanBriefReformulationUserText,
  parseRoomPlanEnglishSceneBriefFromJson,
  processRoomPlanBrief,
} from './roomPlanPromptFidelity.ts';

type HttpError = Error & { status?: number };

export const ROOM_PLAN_AI_GROUP_ID = 'ai-import';
export const ROOM_PLAN_VISION_ITEM_MAX = 120;
export const ROOM_PLAN_CANVAS_MIN_M = ROOM_MIN_M;
export const ROOM_PLAN_CANVAS_MAX_M = 80;
export const ROOM_PLAN_DATA_URL_MAX_CHARS = 12_000_000;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 4;
const rateBuckets = new Map<string, { count: number; startedAt: number }>();

const ROOM_TYPES = new Set(['SIMPLE', 'BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT', 'CUSTOM']);
const OUTLINE_SHAPES = new Set([
  'rectangle',
  'square',
  'circle',
  'ellipse',
  'lShape',
  'uShape',
  'hexagon',
  'octagon',
  'trapezoid',
  'stadium',
]);
const TABLE_SHAPES = new Set(['round', 'rectangular', 'square', 'oval', 'cocktail', 'highTop', 'arc']);
const ZONE_KINDS = new Set(['dance', 'vip', 'buffet', 'carpet', 'custom', 'plot']);
const FLOOR_TYPES = new Set([
  'parquet', 'marbre', 'moquette', 'carrelage', 'beton', 'herbe',
  'damier', 'terrazzo', 'sable', 'brique', 'bois', 'pierre', 'epoxy',
  'gravier', 'gravierFonce', 'pelouse', 'chevron', 'marbreCalacatta',
]);
const TABLE_SURFACES = new Set(['wood', 'linen', 'walnut', 'marble', 'darkWood', 'whiteLacquer', 'glass']);
const ZONE_MATERIALS = new Set(['wood', 'carpet', 'vinyl', 'led', 'marble', 'concrete', 'parquet', 'epoxy', 'grass', 'gravel', 'brick', 'tile', 'metal', 'plastic']);
const WALL_TEXTURES = new Set([
  'plaster', 'brick', 'wood', 'concrete', 'wallpaper', 'stone',
  'tadelakt', 'travertine', 'metroTile', 'woodPanel',
]);
const TABLE_LEGS = new Set(['steel', 'wood', 'pedestal', 'hairpin', 'trestle']);
const CHAIR_STYLES = new Set([
  'classic', 'chiavari', 'napoleon', 'ghost', 'lounge', 'crossback', 'louis', 'ovalBack',
  'throne', 'peacock', 'egg', 'tulip', 'ladderBack', 'barrel', 'shell', 'acapulco', 'parsons',
  'slatted', 'woven', 'barStool',
]);
/** Façade et plateau d’un comptoir. */
const BAR_FRONTS = new Set(['tiles', 'wood', 'bamboo', 'paint', 'concrete', 'stone', 'metal', 'backlit']);
const BAR_TOPS = new Set(['wood', 'marble', 'tiles', 'darkStone', 'metal', 'concrete']);
/** Objets dont la hauteur change l’allure ; les autres gardent celle du catalogue. */
const TALL_KINDS = new Set(['landscape', 'flower', 'bar']);
const COLUMN_SHAPES = new Set(['round', 'square', 'octagonal', 'truss']);
const COLUMN_MATERIALS = new Set(['stone', 'marble', 'concrete', 'plaster', 'wood', 'metal', 'painted']);
const SEAT_MATERIALS = new Set(['velvet', 'wood', 'fabric', 'leather', 'plastic', 'linen']);
const AISLE_STYLES = new Set([
  'royalRed', 'whiteMirror', 'botanicalRunner', 'rusticWood', 'damaskGold', 'ledRunway', 'blackVelvet',
]);
const NAMED_COLORS: Record<string, string> = {
  red: '#9b1c1c',
  burgundy: '#7f1d1d',
  gold: '#c4a06a',
  cream: '#f5f0e8',
  ivory: '#f8f4ec',
  white: '#f4f4f5',
  black: '#1c1917',
  wood: '#8b6914',
  walnut: '#5c3d1e',
  green: '#3f6b4a',
  blue: '#1e3a5f',
  grey: '#78716c',
  gray: '#78716c',
};
const ITEM_KINDS = new Set([
  'table',
  'row',
  'chair',
  'zone',
  'stage',
  'podium',
  'aisle',
  'door',
  'entrance',
  'carpet',
  'buffet',
  'column',
  'stairs',
  'balcony',
  'chandelier',
  'flower',
  'arch',
  'partition',
  'decal',
  'pedestal',
  'stringLight',
  'fountain',
  'gazebo',
  'djBooth',
  'screen',
  'instrument',
  'bar',
  'corridor',
  'perimeter',
  'orderCounter',
  'pickupCounter',
  'pizzaOven',
  'kitchenLine',
  'displayCase',
  'stylingStation',
  'washBasin',
  'condimentStation',
  'loungeSofa',
  'coffeeTable',
  'car',
  'parasol',
  'landscape',
  'homeFurniture',
]);

/** Styles reconnus pour les éléments du rendu 3D (valeurs inconnues ignorées). */
const ROOF_STYLES = new Set([
  'flat', 'tentSwag', 'pagoda', 'gabled', 'coffered', 'glassCanopy', 'dome', 'pergola', 'mansard', 'skylight', 'fabricStretch',
]);
const BAR_STYLES = new Set([
  'cocktail', 'wine', 'champagne', 'beer', 'coffee', 'whiskey', 'island', 'lShaped', 'juice', 'mocktail', 'tapas', 'tea',
  'tiki', 'gin', 'dessert', 'iceCream', 'neonClub', 'oyster', 'cart',
]);
const PODIUM_STYLES = new Set(['speaker', 'lectern', 'couple', 'circular', 'runway', 'bandRiser', 'honor', 'steps']);
const INSTRUMENT_STYLES = new Set([
  'piano', 'upright', 'keyboard', 'drums', 'guitar', 'bass', 'doubleBass', 'cello', 'harp',
  'micStand', 'sax', 'trumpet', 'violin', 'conga', 'cajon', 'mixer', 'amp', 'speaker',
]);
const CHANDELIER_STYLES = new Set([
  'crystalCascade', 'brassRings', 'bohoPampas', 'botanicalHalo', 'fairyCanopy', 'candleCandelabra', 'modernMinimal', 'lantern',
]);
const POOL_SHAPES = new Set(['rectangle', 'rounded', 'oval', 'round', 'kidney', 'lShape', 'freeform']);

/** Vocabulaire courant renvoyé par les modèles vision → kind EventMaster. */
const KIND_ALIASES: Record<string, RoomPlanVisionItemKind> = {
  // Tables et mobilier restaurant
  table: 'table',
  tables: 'table',
  diningtable: 'table',
  banquettable: 'table',
  roundtable: 'table',
  longtable: 'table',
  cocktailtable: 'table',
  hightop: 'table',
  hightoptable: 'table',
  mangeedebout: 'table',
  desk: 'table',
  bureau: 'table',
  twotop: 'table',
  fourtop: 'table',
  sixtop: 'table',
  eighttop: 'table',
  communaltable: 'table',
  communal: 'table',
  umbrellatable: 'table',
  umbrella: 'parasol',
  parasol: 'parasol',
  mesas: 'table',
  mesassala: 'table',
  mesa: 'table',
  bed: 'homeFurniture',
  lit: 'homeFurniture',
  litdouble: 'homeFurniture',
  mattress: 'homeFurniture',
  matelas: 'homeFurniture',
  wardrobe: 'homeFurniture',
  closet: 'homeFurniture',
  armoire: 'homeFurniture',
  dressing: 'homeFurniture',
  dresser: 'homeFurniture',
  commode: 'homeFurniture',
  nightstand: 'homeFurniture',
  chevet: 'homeFurniture',
  clothesrack: 'homeFurniture',
  portant: 'homeFurniture',
  suitcase: 'homeFurniture',
  luggage: 'homeFurniture',
  valise: 'homeFurniture',
  tvunit: 'homeFurniture',
  bathtub: 'homeFurniture',
  baignoire: 'homeFurniture',

  // Rangées, banquettes, cabines & canapés
  row: 'row',
  rows: 'row',
  chairrow: 'row',
  seating: 'row',
  seatingrow: 'row',
  bench: 'row',
  benches: 'row',
  banquette: 'row',
  banquettes: 'row',
  booth: 'row',
  booths: 'row',
  box: 'row',
  alcove: 'row',
  pew: 'row',
  pews: 'row',
  bleacher: 'row',
  bleachers: 'row',
  theaterseats: 'row',
  rangee: 'row',
  rangees: 'row',
  // Aménagements extérieurs (style déduit du libellé côté éditeur)
  landscape: 'landscape',
  pool: 'landscape',
  swimmingpool: 'landscape',
  piscine: 'landscape',
  bassin: 'landscape',
  pond: 'landscape',
  tree: 'landscape',
  arbre: 'landscape',
  palm: 'landscape',
  palmier: 'landscape',
  shrub: 'landscape',
  planter: 'landscape',
  jardiniere: 'landscape',
  gradin: 'row',
  gradins: 'row',
  amphitheater: 'row',
  amphitheatre: 'row',
  waiting: 'row',
  attente: 'row',

  // Chaises et tabourets
  chairs: 'chair',
  chaises: 'chair',
  chaise: 'chair',
  chair: 'chair',
  fauteuil: 'chair',
  armchair: 'chair',
  loungechair: 'chair',
  stool: 'chair',
  stools: 'chair',
  barstool: 'chair',
  barstools: 'chair',
  tabouret: 'chair',
  tabourets: 'chair',

  // Canapés et salons
  sofa: 'loungeSofa',
  couch: 'loungeSofa',
  canape: 'loungeSofa',
  canapé: 'loungeSofa',
  loungesofa: 'loungeSofa',
  salonsofa: 'loungeSofa',
  coffeetable: 'coffeeTable',
  tablebasse: 'coffeeTable',
  tablebassesalon: 'coffeeTable',
  tabledesalon: 'coffeeTable',
  lowtable: 'coffeeTable',
  loungetable: 'coffeeTable',
  centertable: 'coffeeTable',
  mesabaja: 'coffeeTable',

  // Bars, comptoirs, buffets et stations
  bar: 'bar',
  barra: 'bar',
  comptoir: 'bar',
  counter: 'bar',
  servicecounter: 'bar',
  sushibar: 'bar',
  winebar: 'bar',
  circularbar: 'bar',
  cocktailbar: 'bar',
  buffet: 'buffet',
  catering: 'buffet',
  station: 'buffet',
  credenza: 'buffet',
  dispensary: 'buffet',

  // Comptoirs spécialisés restaurant & vente
  ordercounter: 'orderCounter',
  order: 'orderCounter',
  comptoircommande: 'orderCounter',
  sellingarea: 'orderCounter',
  pickupcounter: 'pickupCounter',
  pickup: 'pickupCounter',
  comptoirretrait: 'pickupCounter',
  retrait: 'pickupCounter',

  // Équipements de cuisine & restauration
  pizzaoven: 'pizzaOven',
  fourpizza: 'pizzaOven',
  fourabois: 'pizzaOven',
  woodfiredoven: 'pizzaOven',
  oven: 'pizzaOven',
  four: 'pizzaOven',
  kitchenline: 'kitchenLine',
  cookingarea: 'kitchenLine',
  hotcooking: 'kitchenLine',
  chipsmaking: 'kitchenLine',
  hamburgermaking: 'kitchenLine',
  pastaprep: 'kitchenLine',
  fryer: 'kitchenLine',
  grill: 'kitchenLine',

  // Vitrines, beauté et stations
  showcase: 'displayCase',
  vitrine: 'displayCase',
  pastrydisplay: 'displayCase',
  pastrycase: 'displayCase',
  displaycase: 'displayCase',
  productdisplay: 'displayCase',
  stylingstation: 'stylingStation',
  coiffeuse: 'stylingStation',
  stationcoiffure: 'stylingStation',
  washbasin: 'washBasin',
  shampoobowl: 'washBasin',
  baclavage: 'washBasin',
  shampoostation: 'washBasin',
  washstation: 'washBasin',
  shampoo: 'washBasin',
  stylist: 'stylingStation',
  condiments: 'condimentStation',
  condimentstation: 'condimentStation',
  waterstation: 'condimentStation',

  // Véhicules & Extérieur
  car: 'car',
  voiture: 'car',
  vehicule: 'car',

  // Accueil, caisse, podiums et estrades
  podium: 'podium',
  lectern: 'podium',
  speaker: 'podium',
  hostess: 'podium',
  hostessstand: 'podium',
  reception: 'podium',
  receptiondesk: 'podium',
  frontdesk: 'podium',
  cashier: 'orderCounter',
  caisse: 'orderCounter',
  pos: 'orderCounter',
  stage: 'stage',
  scene: 'stage',
  escenario: 'stage',
  platform: 'stage',

  // Zones, cuisines, terrasses et espaces spécialisés
  zone: 'zone',
  dancefloor: 'zone',
  dance: 'zone',
  piste: 'zone',
  pistededanse: 'zone',
  vip: 'zone',
  lounge: 'zone',
  livingroom: 'zone',
  patio: 'zone',
  terrace: 'zone',
  terraza: 'zone',
  terrasse: 'zone',
  outdoor: 'zone',
  kitchen: 'zone',
  cuisine: 'zone',
  cocina: 'zone',
  workzone: 'zone',
  zonadetrabajo: 'zone',
  prep: 'zone',
  dishwash: 'zone',
  storage: 'zone',
  almacen: 'zone',
  stockage: 'zone',
  restroom: 'zone',
  restrooms: 'zone',
  toilet: 'zone',
  toilets: 'zone',
  wc: 'zone',
  aseo: 'zone',
  aseos: 'zone',
  bathroom: 'zone',
  salledebain: 'zone',
  cloakroom: 'zone',
  vestiaire: 'zone',
  bedroom: 'zone',
  chambre: 'zone',
  laundry: 'zone',
  buanderie: 'zone',
  massage: 'zone',
  facial: 'zone',
  waxing: 'zone',

  // Instruments
  piano: 'instrument',
  keyboard: 'instrument',
  drums: 'instrument',
  batterie: 'instrument',
  guitar: 'instrument',
  instrument: 'instrument',

  // Circulations, allées et périmètres
  aisle: 'aisle',
  allee: 'aisle',
  runner: 'aisle',
  carpetrunner: 'aisle',
  corridor: 'corridor',
  couloir: 'corridor',
  hallway: 'corridor',
  perimeter: 'perimeter',
  perimetre: 'perimeter',

  // Portes & accès
  door: 'door',
  porte: 'door',
  entrance: 'entrance',
  entree: 'entrance',
  lobby: 'entrance',

  // Sols & décors
  carpet: 'carpet',
  tapis: 'carpet',
  moquette: 'carpet',
  column: 'column',
  colonne: 'column',
  pillar: 'column',
  pilier: 'column',
  stairs: 'stairs',
  escalier: 'stairs',
  staircase: 'stairs',
  balcony: 'balcony',
  balcon: 'balcony',
  chandelier: 'chandelier',
  lustre: 'chandelier',
  flower: 'flower',
  flowers: 'flower',
  fleurs: 'flower',
  bouquet: 'flower',
  plant: 'flower',
  plants: 'flower',
  arch: 'arch',
  arche: 'arch',
  floralarch: 'arch',
  partition: 'partition',
  cloison: 'partition',
  hedge: 'partition',
  retail: 'partition',
  decal: 'decal',
  motif: 'decal',
  floordecal: 'decal',
  pedestal: 'pedestal',
  piedestal: 'pedestal',
  stringlight: 'stringLight',
  stringlights: 'stringLight',
  lights: 'stringLight',
  lighting: 'stringLight',
  fairylights: 'stringLight',
  guirlande: 'stringLight',
  guirlandes: 'stringLight',
  edison: 'stringLight',
  fountain: 'fountain',
  fontaine: 'fountain',
  gazebo: 'gazebo',
  gloriette: 'gazebo',
  pergola: 'gazebo',
  tent: 'gazebo',
  tente: 'gazebo',
  chapiteau: 'gazebo',
  djbooth: 'djBooth',
  dj: 'djBooth',
  djtable: 'djBooth',
  mixer: 'djBooth',
  regie: 'djBooth',
  screen: 'screen',
  ecran: 'screen',
  tv: 'screen',
  television: 'screen',
  curvedscreen: 'screen',
  projector: 'screen',
};

const SHAPE_ALIASES: Record<string, string> = {
  round: 'round',
  circular: 'round',
  circle: 'round',
  ronde: 'round',
  rond: 'round',
  rectangular: 'rectangular',
  rectangle: 'rectangular',
  rect: 'rectangular',
  long: 'rectangular',
  banquet: 'rectangular',
  square: 'square',
  carre: 'square',
  oval: 'oval',
  ovale: 'oval',
  cocktail: 'cocktail',
  hightop: 'highTop',
  mangdebout: 'highTop',
  mangeedebout: 'highTop',
  arc: 'arc',
  curved: 'arc',
  curve: 'arc',
  cshape: 'arc',
};

const ZONE_KIND_ALIASES: Record<string, string> = {
  plot: 'plot',
  emplacement: 'plot',
  stand: 'plot',
  dance: 'dance',
  dancefloor: 'dance',
  piste: 'dance',
  vip: 'vip',
  lounge: 'vip',
  buffet: 'buffet',
  catering: 'buffet',
  bar: 'buffet',
  carpet: 'carpet',
  tapis: 'carpet',
  moquette: 'carpet',
  custom: 'custom',
};

function normalizeAliasKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

export function normalizeRoomPlanVisionKind(raw: unknown): RoomPlanVisionItemKind | undefined {
  if (typeof raw !== 'string') return undefined;
  const key = normalizeAliasKey(raw);
  if (!key) return undefined;
  if (ITEM_KINDS.has(raw)) return raw as RoomPlanVisionItemKind;
  return KIND_ALIASES[key] ?? KIND_ALIASES[key.replace(/s$/, '')];
}

const SEAT_ROW_SPAN_MIN = 16;
const SEAT_ROW_DEPTH_MAX = 10;
const SEAT_CHAIR_SPAN_MAX = 12;

/** Rangée longue et étroite → row ; petit footprint → chaise isolée. */
export function refineSeatKindFromFootprint(
  kind: RoomPlanVisionItemKind,
  w?: number,
  h?: number,
): RoomPlanVisionItemKind {
  if (kind !== 'chair' && kind !== 'row') return kind;
  if (w == null || h == null) return kind;
  const span = Math.max(w, h);
  const depth = Math.min(w, h);
  if (kind === 'chair' && span >= SEAT_ROW_SPAN_MIN && depth <= SEAT_ROW_DEPTH_MAX) {
    return 'row';
  }
  if (kind === 'row' && span < SEAT_CHAIR_SPAN_MAX && depth < SEAT_CHAIR_SPAN_MAX) {
    return 'chair';
  }
  return kind;
}

function resolveTableShape(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (TABLE_SHAPES.has(raw)) return raw;
  return SHAPE_ALIASES[normalizeAliasKey(raw)];
}

function resolveZoneKind(raw: unknown, kindHint?: string): string | undefined {
  if (typeof raw === 'string') {
    if (ZONE_KINDS.has(raw)) return raw;
    const aliased = ZONE_KIND_ALIASES[normalizeAliasKey(raw)];
    if (aliased) return aliased;
  }
  if (!kindHint) return undefined;
  return ZONE_KIND_ALIASES[normalizeAliasKey(kindHint)];
}

/** Plateau de table en mètres (empreinte vue sur le plan) → couverts. */
function inferTableSeats(spanM: number | undefined, shape?: string): number {
  if (shape === 'cocktail' || shape === 'highTop') return 2;
  const span = spanM ?? 2;
  if (shape === 'rectangular' || shape === 'arc') {
    return Math.round(clamp(Math.floor(span / 0.6) * 2, 4, 16));
  }
  if (span <= 1.1) return 2;
  if (span <= 1.7) return 4;
  if (span <= 2.2) return 8;
  if (span <= 2.8) return 10;
  return 12;
}

/** Fauteuils d’une seule rangée, comme dans l’éditeur. */
const ROW_SEATS_MAX = 60;

/** Longueur de rangée en mètres → sièges (pas de 0,55 m, comme la vue 3D). */
function inferRowSeats(spanM: number | undefined): number {
  if (spanM == null) return 10;
  return Math.round(clamp(spanM / 0.55, 4, ROW_SEATS_MAX));
}

export type RoomPlanVisionView = 'top' | 'perspective' | 'unclear';

export type RoomPlanVisionItemKind =
  | 'table'
  | 'row'
  | 'chair'
  | 'zone'
  | 'stage'
  | 'podium'
  | 'aisle'
  | 'door'
  | 'entrance'
  | 'carpet'
  | 'buffet'
  | 'column'
  | 'stairs'
  | 'balcony'
  | 'chandelier'
  | 'flower'
  | 'arch'
  | 'partition'
  | 'decal'
  | 'pedestal'
  | 'stringLight'
  | 'fountain'
  | 'gazebo'
  | 'djBooth'
  | 'screen'
  | 'instrument'
  | 'bar'
  | 'corridor'
  | 'perimeter'
  | 'orderCounter'
  | 'pickupCounter'
  | 'pizzaOven'
  | 'kitchenLine'
  | 'displayCase'
  | 'stylingStation'
  | 'washBasin'
  | 'condimentStation'
  | 'loungeSofa'
  | 'coffeeTable'
  | 'car'
  | 'parasol'
  | 'landscape'
  | 'homeFurniture';

export type RoomPlanScreenMount = 'wall' | 'floor' | 'stand';

export type RoomPlanSide = 'top' | 'right' | 'bottom' | 'left';

export interface RoomPlanVisionItem {
  kind: RoomPlanVisionItemKind;
  /** Coin haut-gauche de l’empreinte (0–100), sauf si `anchor` = center. */
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  seats?: number;
  shape?: string;
  label?: string;
  zoneKind?: string;
  color?: string;
  surface?: string;
  material?: string;
  /** Dossier d’un canapé, quand il n’a pas la couleur de l’assise. */
  backColor?: string;
  /** Modèle de chaise ; `barStool` = tabouret haut. */
  chairStyle?: string;
  /** Couleur des chaises d’une table (`color` = sa nappe ou son plateau). */
  chairColor?: string;
  /** Hauteur mesurée (m) : arbre, plante, comptoir. */
  heightM?: number;
  /** Piètement de la table. */
  tableLegs?: string;
  seatMaterial?: string;
  /** Colonne ou poteau : section et matière vues. */
  columnShape?: string;
  columnMaterial?: string;
  aisleStyle?: string;
  hasCenterpiece?: boolean;
  hasPetals?: boolean;
  hasSideLanterns?: boolean;
  stageShape?: string;
  decalKind?: string;
  pedestalStyle?: string;
  podiumStyle?: string;
  instrumentStyle?: string;
  /** Meuble de maison (kind="homeFurniture") : lit, armoire, portant, valises… */
  /** Côté du plan vers lequel l’avant de l’objet regarde ; plus sûr qu’un angle, dont le sens est ambigu. */
  faces?: RoomPlanSide;
  homeStyle?: RoomPlanHomeStyle;
  /** Écran : accroché au mur, posé par terre ou sur un meuble bas. */
  mount?: RoomPlanScreenMount;
  /** Écran noir dans la vidéo : il reste éteint. */
  powered?: boolean;
  barStyle?: string;
  /** Façade et plateau du comptoir. */
  barFront?: string;
  barTop?: string;
  /** Étagères ou bouteilles derrière le comptoir. */
  barBack?: boolean;
  chandelierStyle?: string;
  /** Forme du bassin (kind="landscape" piscine). */
  poolShape?: string;
  /** Rangée de gradin : 0 = premier rang au niveau de la scène, puis +1 par marche. */
  tier?: number;
  anchor?: 'box' | 'center';
  /** Certitude de l’IA sur la catégorie (0 → 1). Sous 0,6, l’objet est marqué « à vérifier ». */
  certainty?: number;
  /** Autre catégorie plausible quand l’IA hésite. */
  alternativeKind?: RoomPlanVisionItemKind;
  /** Raison du doute, en français. */
  doubt?: string;
  /** Images de la vidéo où l’objet est visible (numéros, lecture vidéo). */
  frames?: number[];
}

/** Porte ou fenêtre avec ses vraies dimensions (mètres), quand elles sont visibles. */
export interface RoomPlanVisionOpening {
  kind: 'door' | 'window';
  t: number;
  widthM?: number;
  heightM?: number;
  sillM?: number;
  /** Porte ou portail : couleur et matière du vantail. */
  color?: string;
  material?: 'wood' | 'metal' | 'glass';
  /** Fenêtre : couleur des rideaux qui y pendent, seulement s’ils ont été vus. */
  curtainColor?: string;
}

export const WALL_ART_GRAFFITI_STYLES = new Set([
  'bubble', 'drip', 'neon', 'stencil', 'wild', 'chrome', 'retro', 'tag', 'throwup', 'comic',
]);

/** Image ou graffiti vu sur un mur, côté salle ou côté extérieur (façade). */
export interface RoomPlanVisionWallArt {
  kind: 'image' | 'graffiti';
  t: number;
  yM?: number;
  widthM?: number;
  face: 'inside' | 'outside';
  text?: string;
  style?: string;
  fillColor?: string;
  outlineColor?: string;
  /** Fresque : hauteur peinte, et `coversWall` quand elle occupe tout le mur. */
  heightM?: number;
  coversWall?: boolean;
  /** Image de la vidéo où elle est la plus nette, et ses quatre coins dedans (0 → 1, sens horaire depuis le haut gauche). */
  frame?: number;
  frameUrl?: string;
  corners?: Array<[number, number]>;
}

/** Bande peinte sur toute la longueur d’un mur (soubassement, liseré), du sol vers le haut. */
export interface RoomPlanVisionWallBand {
  fromM: number;
  toM: number;
  color: string;
}

/** Mur plein, paroi vitrée, garde-corps bas ou côté sans mur. */
export type RoomPlanVisionWallType = 'wall' | 'glass' | 'railing' | 'open';

export interface RoomPlanVisionWall {
  start: { x: number; y: number };
  end: { x: number; y: number };
  doors: number[];
  windows: number[];
  openings?: RoomPlanVisionOpening[];
  art?: RoomPlanVisionWallArt[];
  /** Absent : mur plein. */
  type?: RoomPlanVisionWallType;
  /** Hauteur propre à ce mur (garde-corps, muret) ; sinon hauteur du plafond. */
  heightM?: number;
  /** Matière et couleur propres à ce mur, quand il diffère des autres. */
  texture?: string;
  color?: string;
  /** Bandes de couleur peintes sur ce mur. */
  bands?: RoomPlanVisionWallBand[];
}

export interface RoomPlanVisionAppearance {
  imageRole: 'plan' | 'photo' | 'texture';
  floorType?: string;
  floorColor?: string;
  wallTexture?: string;
  wallColor?: string;
  tableSurface?: string;
  tableColor?: string;
  roofStyle?: string;
  curtainColor?: string;
}

/**
 * Objet vu dans la vidéo sans équivalent dans le catalogue (billard, aquarium, statue…).
 * L’éditeur le recrée en élément personnalisé à partir de l’image où il est le plus net.
 */
export type RoomPlanCustomObjectShape = 'cutout' | 'panel' | 'box' | 'cylinder';

export interface RoomPlanVisionCustomObject {
  name: string;
  /** Image (https) où l’objet est le plus visible. */
  frameUrl: string;
  /** Cadre de l’objet dans cette image (0 → 1, coin haut-gauche). */
  box: { x: number; y: number; w: number; h: number };
  /** Silhouette tracée par l’IA dans la même image (0 → 1), pour détourer les objets fins. */
  outline?: Array<[number, number]>;
  /** Emprise au sol sur le plan (0 → 100, coin haut-gauche), comme les autres objets. */
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  widthM: number;
  depthM: number;
  heightM: number;
  elevationM?: number;
  shape: RoomPlanCustomObjectShape;
}

export const ROOM_PLAN_CUSTOM_OBJECTS_MAX = 8;
const CUSTOM_OBJECT_SHAPES = new Set<RoomPlanCustomObjectShape>(['cutout', 'panel', 'box', 'cylinder']);

/**
 * Lit les objets hors catalogue renvoyés par l’IA. `frameUrlFor` traduit l’image citée
 * (numéro d’image clé ou instant de la vidéo) en adresse https ; sans adresse, l’objet est ignoré.
 */
export function parseRoomPlanCustomObjects(
  raw: unknown,
  frameUrlFor: (ref: { frame?: number; timeS?: number }) => string | undefined,
): RoomPlanVisionCustomObject[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomPlanVisionCustomObject[] = [];
  for (const entry of raw) {
    if (out.length >= ROOM_PLAN_CUSTOM_OBJECTS_MAX) break;
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, 60) : '';
    if (!name) continue;
    const frame = typeof row.frame === 'number' && Number.isFinite(row.frame) ? Math.round(row.frame) : undefined;
    const timeS = typeof row.timeS === 'number' && Number.isFinite(row.timeS) ? row.timeS : undefined;
    const frameUrl = frameUrlFor({ frame, timeS });
    if (!frameUrl) continue;
    const boxRaw = row.box && typeof row.box === 'object' ? (row.box as Record<string, unknown>) : {};
    const unit = (v: unknown, fallback: number) => {
      const n = asNumber(v, fallback);
      // Accepte un cadre donné en % (0–100) au lieu de 0–1.
      return clamp(n > 1.5 ? n / 100 : n, 0, 1);
    };
    const bx = unit(boxRaw.x, 0);
    const by = unit(boxRaw.y, 0);
    const bw = Math.min(1 - bx, unit(boxRaw.w, 1));
    const bh = Math.min(1 - by, unit(boxRaw.h, 1));
    if (bw < 0.03 || bh < 0.03) continue;
    const shape = CUSTOM_OBJECT_SHAPES.has(row.shape as RoomPlanCustomObjectShape)
      ? (row.shape as RoomPlanCustomObjectShape)
      : 'box';
    const widthM = Math.round(clamp(asNumber(row.widthM, 1), 0.2, 20) * 100) / 100;
    const heightM = Math.round(clamp(asNumber(row.heightM, 1), 0.1, 10) * 100) / 100;
    const depthM = shape === 'cylinder'
      ? widthM
      : Math.round(clamp(asNumber(row.depthM, shape === 'panel' ? 0.05 : 0.6), 0.01, 20) * 100) / 100;
    const obj: RoomPlanVisionCustomObject = {
      name,
      frameUrl,
      box: {
        x: Math.round(bx * 1000) / 1000,
        y: Math.round(by * 1000) / 1000,
        w: Math.round(bw * 1000) / 1000,
        h: Math.round(bh * 1000) / 1000,
      },
      x: clampPct(row.x, 50),
      y: clampPct(row.y, 50),
      widthM,
      depthM,
      heightM,
      shape,
    };
    if (row.w != null) obj.w = clampPct(row.w, 5);
    if (row.h != null) obj.h = clampPct(row.h, 5);
    if (row.rotation != null) obj.rotation = Math.round(halfTurn(asNumber(row.rotation, 0)));
    if (row.elevationM != null) {
      const elevation = clamp(asNumber(row.elevationM, 0), 0, 10);
      if (elevation > 0) obj.elevationM = Math.round(elevation * 100) / 100;
    }
    const outline = parseCustomObjectOutline(row.outline);
    if (outline) obj.outline = outline;
    out.push(obj);
  }
  return out;
}

/** Lit une silhouette [[x, y], …] ou [{ x, y }, …] en fractions de l’image (accepte des %). */
export function parseCustomObjectOutline(raw: unknown): Array<[number, number]> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const points: Array<[number, number]> = [];
  for (const entry of raw.slice(0, 48)) {
    const pair = Array.isArray(entry)
      ? entry
      : entry && typeof entry === 'object'
        ? [(entry as Record<string, unknown>).x, (entry as Record<string, unknown>).y]
        : null;
    if (!pair) continue;
    const x = Number(pair[0]);
    const y = Number(pair[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    points.push([x, y]);
  }
  if (points.length < 3) return undefined;
  const percent = points.some(([x, y]) => x > 1.5 || y > 1.5);
  const unit = (v: number) => Math.round(clamp(percent ? v / 100 : v, 0, 1) * 1000) / 1000;
  const out = points.slice(0, 32).map(([x, y]) => [unit(x), unit(y)] as [number, number]);
  // Un contour plat (tous les points alignés) ne détoure rien.
  const xs = out.map(([x]) => x);
  const ys = out.map(([, y]) => y);
  if (Math.max(...xs) - Math.min(...xs) < 0.02 || Math.max(...ys) - Math.min(...ys) < 0.02) return undefined;
  return out;
}

export interface RoomPlanVisionDraft {
  view: RoomPlanVisionView;
  canvas: { widthM: number; heightM: number };
  outline: { shape: string; x: number; y: number; w: number; h: number };
  appearance: RoomPlanVisionAppearance;
  items: RoomPlanVisionItem[];
  walls: RoomPlanVisionWall[];
  confidence: number;
  warnings: string[];
  /** Objets hors catalogue à recréer en éléments personnalisés (lecture vidéo). */
  customObjects?: RoomPlanVisionCustomObject[];
  /** Origine du plan : « video » garde les écarts réels mesurés dans la vidéo. */
  source?: 'video';
  /** Salle relevée dans la vidéo : taille, plafond, lumière et repères de mesure. */
  room?: RoomPlanVideoRoom;
  /** « architecture » : salle vide demandée, sans mobilier. */
  scope?: RoomPlanVideoScope;
  /** Grand lieu et ses gradins, comptés par blocs plutôt que rang par rang. */
  venue?: RoomPlanVenue;
  seating?: RoomPlanSeatingBlock[];
  /** Images lues par l’IA, redressées, dans l’ordre de leurs numéros. */
  frameUrls?: string[];
}

function fail(status: number, message: string): never {
  const error: HttpError = new Error(message);
  error.status = status;
  throw error;
}

export function parseModelJson(raw: string): unknown {
  return parseGeminiJson(raw);
}

export function rateLimitRoomPlanAi(userId: string) {
  const now = Date.now();
  const bucket = rateBuckets.get(userId);
  if (!bucket || now - bucket.startedAt > RATE_WINDOW_MS) {
    rateBuckets.set(userId, { count: 1, startedAt: now });
    return;
  }
  if (bucket.count >= RATE_MAX) {
    fail(429, 'Trop de lectures de plan. Réessayez dans une minute.');
  }
  bucket.count += 1;
}

export function normalizeRoomPlanImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') {
    fail(400, 'Fournissez l’URL ou la photo du plan de salle.');
  }
  const url = raw.trim();
  if (!url) fail(400, 'Fournissez l’URL ou la photo du plan de salle.');
  if (url.startsWith('data:image/')) {
    if (url.length > ROOM_PLAN_DATA_URL_MAX_CHARS) {
      fail(413, 'L’image est trop lourde. Importez-la d’abord (upload), puis relancez la lecture IA.');
    }
    return url;
  }
  if (!/^https:\/\//i.test(url)) {
    fail(400, 'L’image du plan doit être une URL https ou une photo importée.');
  }
  return url;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Angle ramené entre −180° et 180° : borner 270° à 180° retournait un canapé qui regarde à gauche. */
function halfTurn(deg: number): number {
  const turn = ((deg % 360) + 360) % 360;
  return turn > 180 ? turn - 360 : turn;
}

function clampPct(value: unknown, fallback: number): number {
  return Math.round(clamp(asNumber(value, fallback), 0, 100) * 10) / 10;
}

function unwrapVisionRoot(raw: unknown): Record<string, unknown> {
  if (Array.isArray(raw)) {
    return { items: raw };
  }
  let source = raw && typeof raw === 'object'
    ? { ...(raw as Record<string, unknown>) }
    : {};
  for (const key of [
    'plan', 'layout', 'data', 'draft', 'result', 'roomPlan', 'floorPlan',
    'room', 'room_plan', 'floor_plan', 'venue', 'event', 'layout_plan',
    'roomLayout', 'floorLayout', 'response', 'output',
  ]) {
    const nested = source[key];
    if (!nested || typeof nested !== 'object' || Array.isArray(nested)) continue;
    const nestedObj = nested as Record<string, unknown>;
    if (
      nestedObj.items != null
      || nestedObj.furniture != null
      || nestedObj.fixtures != null
      || nestedObj.tables != null
      || nestedObj.elements != null
      || nestedObj.outline != null
      || nestedObj.canvas != null
    ) {
      source = { ...source, ...nestedObj };
    }
  }
  return source;
}

function collectVisionItemRows(source: Record<string, unknown>): unknown[] {
  const rows: unknown[] = [];
  const seen = new Set<unknown>();

  const push = (value: unknown) => {
    if (!value) return;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === 'object' && !seen.has(item)) {
          seen.add(item);
          rows.push(item);
        }
      }
      return;
    }
    if (typeof value === 'object') {
      for (const nested of Object.values(value as Record<string, unknown>)) {
        if (Array.isArray(nested)) {
          for (const item of nested) {
            if (item && typeof item === 'object' && !seen.has(item)) {
              seen.add(item);
              rows.push(item);
            }
          }
        }
      }
    }
  };

  // Push all relevant object collections
  push(source.items);
  push(source.furniture);
  push(source.fixtures);
  push(source.elements);
  push(source.objects);
  push(source.tables);
  push(source.chairs);
  push(source.rows);
  push(source.zones);
  push(source.doors);
  push(source.decorations);
  push(source.installations);
  push(source.equipment);

  return rows;
}

type ItemGeometry = { x: unknown; y: unknown; w: unknown; h: unknown; anchor?: 'box' | 'center'; pct?: boolean };

function readItemGeometry(row: Record<string, unknown>): ItemGeometry {
  // 1. Boîte native Gemini [ymin, xmin, ymax, xmax], toujours en 0–1000 : convertie ici en %,
  //    pour ne pas fausser l’échelle du contour et des murs renvoyés en %.
  const box2d = row.box_2d || row.box2d;
  if (Array.isArray(box2d) && box2d.length >= 4) {
    const [ymin, xmin, ymax, xmax] = box2d.map((v) => Number(v) || 0);
    return {
      x: xmin / 10,
      y: ymin / 10,
      w: Math.max(0.01, (xmax - xmin) / 10),
      h: Math.max(0.01, (ymax - ymin) / 10),
      anchor: 'box',
      pct: true,
    };
  }

  // 2. Bounding box array: [ymin, xmin, ymax, xmax] or [x, y, w, h] or [xmin, ymin, xmax, ymax]
  const bboxArr = Array.isArray(row.bbox) ? row.bbox : Array.isArray(row.box) ? row.box : Array.isArray(row.rect) ? row.rect : null;
  if (bboxArr && bboxArr.length >= 4) {
    const [a, b, c, d] = bboxArr.map((v) => Number(v) || 0);
    if (c > a && d > b && c <= 1000 && d <= 1000) {
      return {
        x: b,
        y: a,
        w: Math.max(0.1, d - b),
        h: Math.max(0.1, c - a),
        anchor: 'box',
      };
    }
    return {
      x: a,
      y: b,
      w: c,
      h: d,
      anchor: 'box',
    };
  }

  // 3. Object-based nested geometry
  const posObj = (row.position && typeof row.position === 'object' && !Array.isArray(row.position))
    ? row.position as Record<string, unknown>
    : null;
  const boxObj = (row.bbox && typeof row.bbox === 'object' && !Array.isArray(row.bbox))
    ? row.bbox as Record<string, unknown>
    : (row.box && typeof row.box === 'object' && !Array.isArray(row.box))
      ? row.box as Record<string, unknown>
      : (row.rect && typeof row.rect === 'object' && !Array.isArray(row.rect))
        ? row.rect as Record<string, unknown>
        : (row.bounds && typeof row.bounds === 'object' && !Array.isArray(row.bounds))
          ? row.bounds as Record<string, unknown>
          : null;
  const coordObj = (row.coordinates && typeof row.coordinates === 'object' && !Array.isArray(row.coordinates))
    ? row.coordinates as Record<string, unknown>
    : (row.coords && typeof row.coords === 'object' && !Array.isArray(row.coords))
      ? row.coords as Record<string, unknown>
      : (row.location && typeof row.location === 'object' && !Array.isArray(row.location))
        ? row.location as Record<string, unknown>
        : (row.point && typeof row.point === 'object' && !Array.isArray(row.point))
          ? row.point as Record<string, unknown>
          : null;

  const from = boxObj || posObj || coordObj || row;

  // Horizontal coordinate (supports left, xmin, cx, posX)
  const x = from.x ?? from.left ?? from.xmin ?? from.posX ?? from.cx ?? row.x ?? row.left ?? row.xmin ?? row.cx;
  // Vertical coordinate (supports top, ymin, cy, posY)
  const y = from.y ?? from.top ?? from.ymin ?? from.posY ?? from.cy ?? row.y ?? row.top ?? row.ymin ?? row.cy;

  // Span
  let w = from.w ?? from.width ?? from.spanX ?? row.w ?? row.width;
  let h = from.h ?? from.height ?? from.spanY ?? row.h ?? row.height;

  if (w == null && from.xmax != null && from.xmin != null) {
    w = Number(from.xmax) - Number(from.xmin);
  }
  if (h == null && from.ymax != null && from.ymin != null) {
    h = Number(from.ymax) - Number(from.ymin);
  }

  // Array coordinates [x, y]
  if (x == null && Array.isArray(row.position) && row.position.length >= 2) {
    return { x: row.position[0], y: row.position[1], w, h, anchor: 'box' };
  }
  if (x == null && Array.isArray(row.coordinates) && row.coordinates.length >= 2) {
    return { x: row.coordinates[0], y: row.coordinates[1], w, h, anchor: 'box' };
  }

  const isCenter = from.cx != null || row.cx != null || row.anchor === 'center';

  return {
    x,
    y,
    w,
    h,
    anchor: isCenter ? 'center' : 'box',
  };
}

function takeFiniteNumbers(values: unknown[]): number[] {
  return values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
}

type UnitScaleMode = 'pct' | 'unit01' | 'unit1000';

function shouldScaleUnitInterval(values: number[]): boolean {
  if (values.length < 2) return false;
  return Math.max(...values) <= 1.5;
}

function detectUnitScaleMode(values: number[]): UnitScaleMode {
  if (values.length < 2) return 'pct';
  const max = Math.max(...values);
  if (max <= 1.5) return 'unit01';
  if (max > 105 && max <= 1000) return 'unit1000';
  return 'pct';
}

function clampPctMaybeUnit(value: unknown, fallback: number, scaleModeOrScale01: UnitScaleMode | boolean): number {
  const n = asNumber(value, fallback);
  let pct = n;
  if (typeof scaleModeOrScale01 === 'boolean') {
    if (scaleModeOrScale01 && n <= 1.5) pct = n * 100;
  } else if (scaleModeOrScale01 === 'unit01' && n <= 1.5) {
    pct = n * 100;
  } else if (scaleModeOrScale01 === 'unit1000') {
    pct = n / 10;
  }
  return clampPct(pct, fallback);
}

function clampMeters(value: unknown, fallback: number, max = ROOM_PLAN_CANVAS_MAX_M): number {
  return Math.round(clamp(asNumber(value, fallback), ROOM_PLAN_CANVAS_MIN_M, max) * 10) / 10;
}

function asString(value: unknown, max = 80): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

export function parseHexColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim().toLowerCase();
  if (NAMED_COLORS[raw]) return NAMED_COLORS[raw];
  const hex = raw.startsWith('#') ? raw.slice(1) : raw;
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  if (/^[0-9a-f]{8}$/.test(hex)) return `#${hex.slice(0, 6)}`;
  return undefined;
}

function asKnown(value: unknown, allowed: Set<string>): string | undefined {
  return typeof value === 'string' && allowed.has(value) ? value : undefined;
}

function parseAppearance(raw: unknown, view: RoomPlanVisionView): RoomPlanVisionAppearance {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const role = source.imageRole === 'plan' || source.imageRole === 'photo' || source.imageRole === 'texture'
    ? source.imageRole
    : view === 'top' ? 'plan' : 'photo';
  const appearance: RoomPlanVisionAppearance = { imageRole: role };
  const floorType = asKnown(source.floorType, FLOOR_TYPES);
  if (floorType) appearance.floorType = floorType;
  const floorColor = parseHexColor(source.floorColor);
  if (floorColor) appearance.floorColor = floorColor;
  const wallTexture = asKnown(source.wallTexture, WALL_TEXTURES);
  if (wallTexture) appearance.wallTexture = wallTexture;
  const wallColor = parseHexColor(source.wallColor);
  if (wallColor) appearance.wallColor = wallColor;
  const tableSurface = asKnown(source.tableSurface, TABLE_SURFACES);
  if (tableSurface) appearance.tableSurface = tableSurface;
  const tableColor = parseHexColor(source.tableColor);
  if (tableColor) appearance.tableColor = tableColor;
  const roofStyle = asKnown(source.roofStyle, ROOF_STYLES);
  if (roofStyle) appearance.roofStyle = roofStyle;
  const curtainColor = parseHexColor(source.curtainColor);
  if (curtainColor) appearance.curtainColor = curtainColor;
  return appearance;
}

function optionalMeters(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.round(clamp(value, min, max) * 100) / 100;
}

/** Portes et fenêtres détaillées (position 0–1 et tailles en mètres). */
export function parseWallOpenings(value: unknown): RoomPlanVisionOpening[] {
  if (!Array.isArray(value)) return [];
  const out: RoomPlanVisionOpening[] = [];
  for (const entry of value.slice(0, 12)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const kind = row.kind === 'window' ? 'window' : row.kind === 'door' ? 'door' : null;
    if (!kind || typeof row.t !== 'number' || !Number.isFinite(row.t)) continue;
    const opening: RoomPlanVisionOpening = { kind, t: Math.round(clamp(row.t, 0.05, 0.95) * 100) / 100 };
    const widthM = optionalMeters(row.widthM, 0.5, 6);
    const heightM = optionalMeters(row.heightM, 0.4, 4);
    const sillM = optionalMeters(row.sillM, 0, 2.5);
    if (widthM !== undefined) opening.widthM = widthM;
    if (heightM !== undefined) opening.heightM = heightM;
    if (sillM !== undefined) opening.sillM = kind === 'door' ? 0 : sillM;
    const color = kind === 'door' ? parseHexColor(row.color) : undefined;
    if (color) opening.color = color;
    if (kind === 'door' && (row.material === 'wood' || row.material === 'metal' || row.material === 'glass')) opening.material = row.material;
    const curtainColor = kind === 'window' ? parseHexColor(row.curtainColor) : undefined;
    if (curtainColor) opening.curtainColor = curtainColor;
    out.push(opening);
  }
  return out;
}

const WALL_TYPES = new Set(['wall', 'glass', 'railing', 'open']);

/** Bandes peintes d’un mur, du sol vers le haut, sans celles qui sont vides ou à l’envers. */
export function parseWallBands(value: unknown): RoomPlanVisionWallBand[] {
  if (!Array.isArray(value)) return [];
  const out: RoomPlanVisionWallBand[] = [];
  for (const entry of value.slice(0, 5)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const fromM = optionalMeters(row.fromM, 0, 12);
    const toM = optionalMeters(row.toM, 0, 12);
    const color = parseHexColor(row.color);
    if (fromM === undefined || toM === undefined || !color || toM - fromM < 0.02) continue;
    out.push({ fromM, toM, color });
  }
  return out.sort((a, b) => a.fromM - b.fromM);
}

/** Quatre coins d’une fresque dans une image (fractions ou %), sinon rien. */
function parseMuralCorners(value: unknown): Array<[number, number]> | undefined {
  const points = Array.isArray(value) && value.length === 4 ? parseCustomObjectOutline(value) : undefined;
  return points?.length === 4 ? points : undefined;
}

/** Nature du mur : vitré, garde-corps, ouvert, et sa matière quand elle diffère des autres. */
function parseWallNature(row: Record<string, unknown>): Pick<RoomPlanVisionWall, 'type' | 'heightM' | 'texture' | 'color' | 'bands'> {
  const type = asKnown(row.type, WALL_TYPES) as RoomPlanVisionWallType | undefined;
  const heightM = optionalMeters(row.heightM, 0.5, 12);
  const texture = asKnown(row.texture, WALL_TEXTURES);
  const color = parseHexColor(row.color);
  const bands = parseWallBands(row.bands);
  return {
    ...(bands.length ? { bands } : {}),
    ...(type && type !== 'wall' ? { type } : {}),
    ...(heightM !== undefined ? { heightM } : {}),
    ...(texture ? { texture } : {}),
    ...(color ? { color } : {}),
  };
}

/** Images et graffitis vus sur un mur (texte lisible, style, couleurs, face). */
export function parseWallArt(value: unknown): RoomPlanVisionWallArt[] {
  if (!Array.isArray(value)) return [];
  const out: RoomPlanVisionWallArt[] = [];
  for (const entry of value.slice(0, 6)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const kind = row.kind === 'graffiti' ? 'graffiti' : row.kind === 'image' ? 'image' : null;
    if (!kind || typeof row.t !== 'number' || !Number.isFinite(row.t)) continue;
    const art: RoomPlanVisionWallArt = {
      kind,
      t: Math.round(clamp(row.t, 0.05, 0.95) * 100) / 100,
      face: row.face === 'outside' ? 'outside' : 'inside',
    };
    const yM = optionalMeters(row.yM, 0.3, 6);
    const widthM = optionalMeters(row.widthM, 0.2, 12);
    if (yM !== undefined) art.yM = yM;
    if (widthM !== undefined) art.widthM = widthM;
    if (kind === 'image') {
      const heightM = optionalMeters(row.heightM, 0.2, 12);
      const [frame] = readFrameRefs([row.frame]);
      const corners = parseMuralCorners(row.corners);
      if (heightM !== undefined) art.heightM = heightM;
      if (row.coversWall === true) art.coversWall = true;
      if (frame != null && corners) {
        art.frame = frame;
        art.corners = corners;
      }
    }
    if (kind === 'graffiti') {
      const text = typeof row.text === 'string' ? row.text.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
      if (text) art.text = text;
      if (typeof row.style === 'string' && WALL_ART_GRAFFITI_STYLES.has(row.style)) art.style = row.style;
      const fill = parseHexColor(row.fillColor);
      const outline = parseHexColor(row.outlineColor);
      if (fill) art.fillColor = fill;
      if (outline) art.outlineColor = outline;
    }
    out.push(art);
  }
  return out;
}

function asRatioList(value: unknown, max = 4): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
    .map((item) => Math.round(clamp(item, 0.08, 0.92) * 100) / 100)
    .slice(0, max);
}

/** Meubles qu’un modèle range faute de mieux dans ces catégories alors que leur nom dit « Lit » ou « Armoire ». */
const HOME_FALLBACK_KINDS = new Set<RoomPlanVisionItemKind>(['table', 'zone', 'pedestal', 'partition']);

function homeFurnitureKind(row: Record<string, unknown>, kind: RoomPlanVisionItemKind | undefined): RoomPlanVisionItemKind | undefined {
  if (kind && kind !== 'homeFurniture' && !HOME_FALLBACK_KINDS.has(kind)) return kind;
  const style = readHomeStyle(row.homeStyle, row.label, row.name, row.kind, row.type);
  // Sans modèle connu, l’objet est signalé « à placer à la main » plutôt que posé en lit.
  return style ? 'homeFurniture' : kind === 'homeFurniture' ? undefined : kind;
}

/** Angle de l’éditeur pour un avant tourné vers ce côté du plan. */
const SIDE_DEG: Record<RoomPlanSide, number> = { bottom: 0, right: 90, top: 180, left: 270 };

function sideOfRotation(rotation: number | undefined): RoomPlanSide | undefined {
  if (rotation == null) return undefined;
  const turn = ((Math.round(rotation) % 360) + 360) % 360;
  return (Object.keys(SIDE_DEG) as RoomPlanSide[]).find((side) => SIDE_DEG[side] === turn);
}

/**
 * Côté regardé lu par l’IA. Un canapé garde un angle : les étapes suivantes le tournent vers sa table basse.
 * Pour les autres, le côté remplace l’angle droit donné avec lui, dont le sens (horaire ou non) est ambigu.
 */
function applyItemFacing(item: RoomPlanVisionItem, value: unknown): void {
  const side = typeof value === 'string' && value in SIDE_DEG ? value as RoomPlanSide : undefined;
  if (!side) return;
  if (item.rotation != null && !sideOfRotation(item.rotation)) return;
  if (item.kind === 'loungeSofa') {
    item.rotation = SIDE_DEG[side];
    delete item.faces;
    return;
  }
  item.faces = side;
  delete item.rotation;
}

function readScreenMount(value: unknown): RoomPlanScreenMount | undefined {
  return value === 'wall' || value === 'floor' || value === 'stand' ? value : undefined;
}

/** Ce qui a été vu d’une chaise, d’un comptoir ou d’une plante. */
function readSeatAndBarLook(item: RoomPlanVisionItem, row: Record<string, unknown>): void {
  const chairStyle = asKnown(row.chairStyle, CHAIR_STYLES);
  if (chairStyle) item.chairStyle = chairStyle;
  const seatMaterial = asKnown(row.seatMaterial, SEAT_MATERIALS);
  if (seatMaterial) item.seatMaterial = seatMaterial;
  const chairColor = item.kind === 'table' ? parseHexColor(row.chairColor) : undefined;
  if (chairColor) item.chairColor = chairColor;
  const heightM = TALL_KINDS.has(item.kind) && row.heightM != null ? asNumber(row.heightM, 0) : 0;
  if (heightM >= 0.2 && heightM <= 15) item.heightM = Math.round(heightM * 100) / 100;
  if (item.kind !== 'bar') return;
  const barFront = asKnown(row.barFront, BAR_FRONTS);
  if (barFront) item.barFront = barFront;
  const barTop = asKnown(row.barTop, BAR_TOPS);
  if (barTop) item.barTop = barTop;
  if (typeof row.barBack === 'boolean') item.barBack = row.barBack;
}

export function parseRoomPlanVisionDraft(
  raw: unknown,
  known: { widthM: number; heightM: number },
  /** Note ou narration : un lieu nommé apporte sa capacité publique. */
  spoken?: string,
): RoomPlanVisionDraft {
  const source = unwrapVisionRoot(raw);
  const large = resolveRoomPlanVenue(source.venue, source.seating, spoken);
  const canvasRaw = source.canvas && typeof source.canvas === 'object'
    ? (source.canvas as Record<string, unknown>)
    : {};
  const outlineRaw = source.outline && typeof source.outline === 'object'
    ? (source.outline as Record<string, unknown>)
    : {};
  const view = source.view === 'top' || source.view === 'perspective' || source.view === 'unclear'
    ? source.view
    : 'unclear';
  const warnings = Array.isArray(source.warnings)
    ? source.warnings.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim().slice(0, 180))
      .slice(0, 8)
    : [];

  warnings.push(...large.warnings);

  // Une taille par défaut n’est jamais agrandie ; seul un grand lieu reconnu dépasse 80 m.
  const sideMax = isLargeVenue(large.venue) ? VENUE_SIDE_MAX_M : ROOM_PLAN_CANVAS_MAX_M;
  const canvas = {
    widthM: clampMeters(canvasRaw.widthM, known.widthM, sideMax),
    heightM: clampMeters(canvasRaw.heightM, known.heightM, sideMax),
  };
  const itemsRaw = collectVisionItemRows(source);
  const geometryByIndex: ItemGeometry[] = itemsRaw.map((entry) => (
    entry && typeof entry === 'object' ? readItemGeometry(entry as Record<string, unknown>) : { x: undefined, y: undefined, w: undefined, h: undefined }
  ));
  const scaleMode = detectUnitScaleMode(takeFiniteNumbers([
    ...geometryByIndex.filter((geo) => !geo.pct).flatMap((geo) => [geo.x, geo.y, geo.w, geo.h]),
    outlineRaw.x,
    outlineRaw.y,
    outlineRaw.w,
    outlineRaw.h,
  ]));
  const items: RoomPlanVisionItem[] = [];
  const unknownKinds = new Set<string>();
  for (const [index, entry] of itemsRaw.entries()) {
    if (items.length >= ROOM_PLAN_VISION_ITEM_MAX) {
      warnings.push(`Plus de ${ROOM_PLAN_VISION_ITEM_MAX} objets visibles — le reste a été ignoré.`);
      break;
    }
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const kindRaw = homeFurnitureKind(row, normalizeRoomPlanVisionKind(row.kind ?? row.type ?? row.category ?? row.object));
    // Un balcon garni de fauteuils est déjà compté dans les gradins.
    if (kindRaw === 'balcony' && large.seating?.some((block) => block.balcony)) continue;
    if (!kindRaw) {
      const label = row.label ?? row.name ?? row.kind ?? row.type;
      if (typeof label === 'string' && label.trim()) unknownKinds.add(label.trim().slice(0, 40));
      continue;
    }
    const geo = geometryByIndex[index] ?? readItemGeometry(row);
    const itemScale: UnitScaleMode = geo.pct ? 'pct' : scaleMode;
    const w = geo.w != null ? clampPctMaybeUnit(geo.w, 10, itemScale) : undefined;
    const h = geo.h != null ? clampPctMaybeUnit(geo.h, 8, itemScale) : undefined;
    const kind = refineSeatKindFromFootprint(kindRaw, w, h);
    const item: RoomPlanVisionItem = {
      kind,
      x: clampPctMaybeUnit(geo.x, 50, itemScale),
      y: clampPctMaybeUnit(geo.y, 50, itemScale),
    };
    if (w != null) item.w = w;
    if (h != null) item.h = h;
    if (row.rotation != null) {
      const rawRot = halfTurn(asNumber(row.rotation, 0));
      item.rotation = (kind === 'door' || kind === 'entrance')
        ? ((Math.round(rawRot / 90) * 90) % 360 + 360) % 360
        : Math.round(rawRot);
    }
    applyItemFacing(item, row.faces ?? row.facing);
    const shape = resolveTableShape(row.shape)
      ?? (kind === 'table' && typeof row.kind === 'string' ? resolveTableShape(row.kind) : undefined)
      ?? (kind === 'table' && typeof row.type === 'string' ? resolveTableShape(row.type) : undefined);
    if (shape) item.shape = shape;
    else if (kind === 'table' && item.w != null && item.h != null) {
      const ratio = item.w / Math.max(item.h, 0.1);
      if (ratio > 1.45 || ratio < 0.7) item.shape = 'rectangular';
      else if (Math.abs(ratio - 1) < 0.25 && (item.w <= 8 || item.h <= 8)) item.shape = 'square';
    }
    const spanM = item.w != null && item.h != null
      ? Math.max((item.w / 100) * canvas.widthM, (item.h / 100) * canvas.heightM)
      : item.w != null ? (item.w / 100) * canvas.widthM : undefined;
    if (row.seats != null) {
      item.seats = Math.round(clamp(asNumber(row.seats, kind === 'row' ? 10 : 8), 2, kind === 'row' ? ROW_SEATS_MAX : 16));
    } else if (kind === 'table') {
      item.seats = inferTableSeats(spanM, item.shape);
    } else if (kind === 'row') {
      item.seats = inferRowSeats(spanM);
    }
    const label = asString(row.label, 40) ?? asString(row.name, 40);
    if (label) item.label = label;
    const zoneKind = resolveZoneKind(
      row.zoneKind,
      typeof row.kind === 'string' ? row.kind : typeof row.type === 'string' ? row.type : kind,
    );
    if (zoneKind) item.zoneKind = zoneKind;
    const color = parseHexColor(row.color);
    if (color) item.color = color;
    const surface = asKnown(row.surface, TABLE_SURFACES);
    if (surface) item.surface = surface;
    const material = asKnown(row.material, ZONE_MATERIALS);
    if (material) item.material = material;
    const backColor = kind === 'loungeSofa' ? parseHexColor(row.backColor) : undefined;
    if (backColor && backColor !== color) item.backColor = backColor;
    const columnShape = kind === 'column' ? asKnown(row.columnShape ?? row.shape, COLUMN_SHAPES) : undefined;
    if (columnShape) item.columnShape = columnShape;
    const columnMaterial = kind === 'column' ? asKnown(row.columnMaterial ?? row.material, COLUMN_MATERIALS) : undefined;
    if (columnMaterial) item.columnMaterial = columnMaterial;
    readSeatAndBarLook(item, row);
    const tableLegs = kind === 'table' ? asKnown(row.tableLegs, TABLE_LEGS) : undefined;
    if (tableLegs) item.tableLegs = tableLegs;
    const aisleStyle = asKnown(row.aisleStyle, AISLE_STYLES);
    if (aisleStyle) item.aisleStyle = aisleStyle;
    if (row.hasCenterpiece === true) item.hasCenterpiece = true;
    if (row.hasPetals === true) item.hasPetals = true;
    if (row.hasSideLanterns === true) item.hasSideLanterns = true;
    if (row.stageShape === 'semiCircle' || row.shape === 'semiCircle') item.stageShape = 'semiCircle';
    if (row.decalKind === 'rose' || row.decalKind === 'butterfly' || row.decalKind === 'custom') {
      item.decalKind = row.decalKind;
    }
    if (row.pedestalStyle === 'squareWhite' || row.pedestalStyle === 'columnGold') {
      item.pedestalStyle = row.pedestalStyle;
    }
    const podiumStyle = kind === 'podium' ? asKnown(row.podiumStyle, PODIUM_STYLES) : undefined;
    if (podiumStyle) item.podiumStyle = podiumStyle;
    const instrumentStyle = kind === 'instrument' ? asKnown(row.instrumentStyle, INSTRUMENT_STYLES) : undefined;
    if (instrumentStyle) item.instrumentStyle = instrumentStyle;
    const barStyle = kind === 'bar' ? asKnown(row.barStyle, BAR_STYLES) : undefined;
    if (barStyle) item.barStyle = barStyle;
    const chandelierStyle = kind === 'chandelier' ? asKnown(row.chandelierStyle, CHANDELIER_STYLES) : undefined;
    if (chandelierStyle) item.chandelierStyle = chandelierStyle;
    if (kind === 'homeFurniture') {
      item.homeStyle = readHomeStyle(row.homeStyle, row.label, row.name, row.kind, row.type);
      delete item.shape;
      delete item.seats;
    }
    if (kind === 'screen') {
      const mount = readScreenMount(row.mount);
      if (mount) item.mount = mount;
      if (row.powered === false) item.powered = false;
    }
    const poolShape = kind === 'landscape' ? asKnown(row.poolShape, POOL_SHAPES) : undefined;
    if (poolShape) item.poolShape = poolShape;
    if (kind === 'row' && row.tier != null) {
      const tier = Math.round(asNumber(row.tier, 0));
      if (Number.isFinite(tier) && tier >= 0) item.tier = Math.min(30, tier);
    }
    const certaintyRaw = row.certainty ?? row.categoryConfidence;
    if (certaintyRaw != null) {
      const c = asNumber(certaintyRaw, 1);
      item.certainty = Math.round(clamp(c > 1.5 ? c / 100 : c, 0, 1) * 100) / 100;
    }
    const alternative = normalizeRoomPlanVisionKind(row.alternativeKind ?? row.alternative);
    if (alternative && alternative !== kind) item.alternativeKind = alternative;
    const doubt = asString(row.doubt, 90);
    if (doubt) item.doubt = doubt;
    const frames = readFrameRefs(row.frames);
    if (frames.length) item.frames = frames;
    if (geo.anchor === 'center' || geo.anchor === 'box') item.anchor = geo.anchor;
    else if (row.anchor === 'center' || row.anchor === 'box') item.anchor = row.anchor;
    else item.anchor = 'box';
    items.push(item);
  }

  const wallsRaw = Array.isArray(source.walls) ? source.walls : [];
  const walls: RoomPlanVisionWall[] = [];
  for (const entry of wallsRaw.slice(0, 16)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const start = row.start && typeof row.start === 'object' ? row.start as Record<string, unknown> : null;
    const end = row.end && typeof row.end === 'object' ? row.end as Record<string, unknown> : null;
    if (!start || !end) continue;
    const openings = parseWallOpenings(row.openings);
    const art = parseWallArt(row.art);
    let doors = asRatioList(row.doors, 4);
    let windows = asRatioList(row.windows, 8);
    // Ouvertures détaillées : elles font foi (les listes simples restent pour les anciens clients).
    if (openings.length > 0) {
      doors = openings.filter((o) => o.kind === 'door').map((o) => o.t).slice(0, 4);
      windows = openings.filter((o) => o.kind === 'window').map((o) => o.t).slice(0, 8);
    }
    walls.push({
      start: { x: clampPctMaybeUnit(start.x, 8, scaleMode), y: clampPctMaybeUnit(start.y, 8, scaleMode) },
      end: { x: clampPctMaybeUnit(end.x, 92, scaleMode), y: clampPctMaybeUnit(end.y, 8, scaleMode) },
      doors,
      windows,
      ...(openings.length ? { openings } : {}),
      ...(art.length ? { art } : {}),
      ...parseWallNature(row),
    });
  }

  const outlineShape = typeof outlineRaw.shape === 'string' && OUTLINE_SHAPES.has(outlineRaw.shape)
    ? outlineRaw.shape
    : 'rectangle';

  if (unknownKinds.size > 0) {
    warnings.push(`Sans équivalent dans le catalogue, à placer à la main : ${[...unknownKinds].slice(0, 8).join(', ')}.`);
  }
  if (items.length === 0 && !large.seating) {
    warnings.push('Aucun objet de salle clairement visible. L’image sert de repère — placez le mobilier à la main.');
  }
  if (view === 'perspective') {
    warnings.push('Photo en perspective : les positions sont une estimation. Vérifiez l’échelle et les allées.');
  }

  return {
    view,
    canvas,
    outline: {
      shape: outlineShape,
      x: clampPctMaybeUnit(outlineRaw.x, 5, scaleMode),
      y: clampPctMaybeUnit(outlineRaw.y, 5, scaleMode),
      w: clampPctMaybeUnit(outlineRaw.w, 90, scaleMode),
      h: clampPctMaybeUnit(outlineRaw.h, 90, scaleMode),
    },
    appearance: parseAppearance(source.appearance, view),
    items,
    walls,
    confidence: Math.round(clamp(asNumber(source.confidence, 0.4), 0, 1) * 100) / 100,
    warnings,
    ...(large.venue ? { venue: large.venue } : {}),
    ...(large.seating ? { seating: large.seating } : {}),
  };
}

/** Format JSON d’un plan, commun à la lecture d’une photo et d’une vidéo. */
const ROOM_PLAN_FACES_RULE = `- "faces" = the side of the PLAN ("top", "right", "bottom" or "left") that the FRONT of the object looks at. Give it for every sofa, armchair, chair, bench, bed, bar, counter, buffet, stage, podium, screen, DJ booth, piano, wardrobe, desk, kitchen, sink, toilet, car and staircase. The front is: the way a seated person looks (sofa, chair, toilet); the foot of a bed (its head is on the opposite side); where the customers stand (bar, counter, buffet); the audience side (stage, screen, DJ booth, podium); the side you use it from (wardrobe, clothes rack, desk, kitchen, sink, piano keyboard); the bonnet of a car; for stairs, the side you walk towards while going UP. An object with its back against the top wall faces "bottom", against the left wall it faces "right". Apart from stairs, nothing faces the wall it touches.`;

const ROOM_PLAN_JSON_FIELDS = `Required JSON fields:
{
  "view": "top" | "perspective" | "unclear",
  "canvas": { "widthM": number, "heightM": number },
  ${ROOM_PLAN_SEATING_FIELDS},
  "outline": { "shape": "rectangle"|"square"|"circle"|"ellipse"|"lShape"|"uShape"|"hexagon"|"octagon"|"trapezoid"|"stadium", "x":0-100, "y":0-100, "w":0-100, "h":0-100 },
  "appearance": {
    "imageRole": "plan"|"photo"|"texture",
    "floorType": "parquet"|"chevron"|"marbre"|"marbreCalacatta"|"moquette"|"carrelage"|"beton"|"herbe"|"pelouse"|"gravier"|"gravierFonce"|"damier"|"terrazzo"|"sable"|"brique"|"bois"|"pierre"|"epoxy",
    "floorColor": "#rrggbb",
    "wallTexture": "plaster"|"brick"|"wood"|"concrete"|"wallpaper"|"stone"|"tadelakt"|"travertine"|"metroTile"|"woodPanel",
    "wallColor": "#rrggbb",
    "tableSurface": "wood"|"linen"|"walnut"|"marble"|"darkWood"|"whiteLacquer"|"glass",
    "tableColor": "#rrggbb",
    "roofStyle": "flat"|"tentSwag"|"pagoda"|"gabled"|"coffered"|"glassCanopy"|"dome"|"pergola"|"mansard"|"skylight"|"fabricStretch",
    "curtainColor": "#rrggbb"
  },
  "items": [{
    "kind": "table"|"row"|"chair"|"zone"|"stage"|"podium"|"aisle"|"corridor"|"perimeter"|"door"|"entrance"|"carpet"|"buffet"|"column"|"stairs"|"balcony"|"chandelier"|"flower"|"arch"|"partition"|"decal"|"pedestal"|"stringLight"|"fountain"|"gazebo"|"djBooth"|"screen"|"instrument"|"bar"|"orderCounter"|"pickupCounter"|"pizzaOven"|"kitchenLine"|"displayCase"|"stylingStation"|"washBasin"|"condimentStation"|"loungeSofa"|"coffeeTable"|"car"|"parasol"|"landscape"|"homeFurniture",
    "x":0-100, "y":0-100, "w":0-100, "h":0-100, "anchor":"box",
    "faces": "top"|"right"|"bottom"|"left", "rotation":-180-180, "seats":number,
    "shape": "round"|"rectangular"|"square"|"oval"|"cocktail"|"highTop"|"arc",
    "hasCenterpiece": true,
    "stageShape": "rect"|"semiCircle",
    "label": string, "zoneKind": "dance"|"vip"|"buffet"|"carpet"|"custom"|"plot",
    "color": "#rrggbb", "surface": "wood"|"linen"|"walnut"|"marble"|"darkWood"|"whiteLacquer"|"glass",
    "material": "wood"|"carpet"|"vinyl"|"led"|"marble"|"concrete"|"parquet"|"epoxy"|"grass"|"tile"|"gravel"|"brick"|"metal"|"plastic",
    "backColor": "#rrggbb" (sofa whose back differs from its seat),
    "columnShape": "round"|"square"|"octagonal"|"truss", "columnMaterial": "stone"|"marble"|"concrete"|"plaster"|"wood"|"metal"|"painted",
    "chairStyle": "classic"|"chiavari"|"napoleon"|"ghost"|"lounge"|"crossback"|"louis"|"ovalBack"|"throne"|"peacock"|"egg"|"tulip"|"ladderBack"|"barrel"|"shell"|"acapulco"|"parsons"|"slatted"|"woven"|"barStool",
    "chairColor": "#rrggbb" (chairs of a table, whose "color" is its cloth or top),
    "tableLegs": "steel"|"wood"|"pedestal"|"hairpin"|"trestle",
    "seatMaterial": "velvet"|"wood"|"fabric"|"leather"|"plastic"|"linen",
    "aisleStyle": "royalRed"|"whiteMirror"|"botanicalRunner"|"rusticWood"|"damaskGold"|"ledRunway"|"blackVelvet",
    "hasPetals": true,
    "hasSideLanterns": true,
    "decalKind": "rose"|"butterfly",
    "pedestalStyle": "squareWhite"|"columnGold",
    "podiumStyle": "speaker"|"lectern"|"couple"|"circular"|"runway"|"bandRiser"|"honor"|"steps",
    "instrumentStyle": "piano"|"keyboard"|"drums"|"guitar"|"bass"|"micStand"|"sax"|"violin"|"amp"|"speaker",
    "barStyle": "cocktail"|"wine"|"champagne"|"beer"|"coffee"|"whiskey"|"island"|"lShaped"|"juice"|"mocktail"|"tapas"|"tea"|"tiki"|"gin"|"dessert"|"iceCream"|"neonClub"|"oyster"|"cart",
    "barFront": "tiles"|"wood"|"bamboo"|"paint"|"concrete"|"stone"|"metal"|"backlit", "barTop": "wood"|"marble"|"tiles"|"darkStone"|"metal"|"concrete", "barBack": true|false (shelves or bottles stand behind the counter),
    "heightM": meters (landscape, flower and bar only),
    "chandelierStyle": "crystalCascade"|"brassRings"|"bohoPampas"|"botanicalHalo"|"fairyCanopy"|"candleCandelabra"|"modernMinimal"|"lantern",
    "poolShape": "rectangle"|"rounded"|"oval"|"round"|"kidney"|"lShape"|"freeform",
    "homeStyle": "bed"|"lowBed"|"nightstand"|"wardrobe"|"closet"|"clothesRack"|"dresser"|"luggage"|"desk"|"tvUnit"|"kitchenRun"|"kitchenIsland"|"bathtub"|"shower"|"toilet"|"vanity"|"handWash" (kind="homeFurniture" only),
    "mount": "wall"|"floor"|"stand", "powered": false (screens only),
    "tier": 0-30,
    "certainty": 0-1, "alternativeKind": "<other plausible kind>", "doubt": "short French reason"
  }],
  "walls": [{
    "start": {"x","y"}, "end": {"x","y"}, "doors": [0-1], "windows": [0-1],
    "openings": [{ "kind": "door"|"window", "t": 0-1, "widthM": m, "heightM": m, "sillM": m }],
    "art": [{ "kind": "image"|"graffiti", "t": 0-1, "yM": m, "widthM": m, "face": "inside"|"outside", "text": "...", "style": "bubble"|"drip"|"neon"|"stencil"|"wild"|"chrome"|"retro"|"tag"|"throwup"|"comic", "fillColor": "#rrggbb", "outlineColor": "#rrggbb" }]
  }],
  "confidence": 0-1,
  "warnings": ["..."]
}`;

/** Matières, murs, noms et certitude : mêmes règles pour une photo et une vidéo. */
const ROOM_PLAN_LOOK_RULES = `Appearance rules:
- floorType / floorColor / wallTexture / wallColor / curtainColor: only when clearly visible.
- Colors as hex (#rrggbb) from the observed tint — not an EventMaster theme color.
- tableSurface = visible cloth / top (linen if fabric cloth, wood if bare wood, marble if marble).
- roofStyle = tentSwag for a framed marquee/reception tent with draped lining, pagoda for peaked pagoda/pointed tents, fabricStretch for stretch/sail canopies, gabled for a pitched tiled roof, mansard for a mansard roof, pergola for a louvred pergola, glassCanopy for a glass-roofed hall/greenhouse, dome for a dome, skylight for a flat roof with a roof lantern, coffered for coffers, flat for a flat ceiling. A tent is NOT a gazebo item: set canvas.widthM/heightM to the real tent size.
- Chandeliers: one chandelier item per visible ceiling fixture. chandelierStyle only when recognizable: crystalCascade (crystal drops), candleCandelabra (candle arms), brassRings (metal rings/halos), bohoPampas (pampas/rattan), botanicalHalo (flowers/greenery ring), fairyCanopy (string-light canopy), lantern (lantern), modernMinimal (plain pendants). Do not invent crystal or gold.
- bar: barStyle when the counter type is recognizable (island = counter open on all sides, lShaped = L counter, beer = tap tower, coffee = espresso machine, wine/champagne/whiskey = bottle display). barFront / barTop = the front and the top you see, color = the front. barBack = false for a plain counter with nothing behind it. Stools standing at the counter are separate "chair" items with "chairStyle": "barStool".
- landscape = outdoor tree, hedge, planter, pond or swimming pool; label says which ("Piscine", "Palmier", "Haie"), with its heightM. An indoor plant is a "landscape" named "Plante en pot", a decorated fir tree a "landscape" named "Sapin de Noël". For a pool, poolShape follows the visible outline (kidney = bean shape, freeform = organic).
- Stepped / raked seating (amphitheater, gradins, auditorium, stadium): counted by blocks in "seating", never as "row" items.
- Table w/h = real floor footprint converted to % (cocktail ≈ 0.8 m, round 8 seats ≈ 1.8 m, long banquet ≈ 2.4–3.6 m × 0.9 m).
- Walls: return every wall of the room outline when you can see them (a closed perimeter), with doors/windows as 0–1 positions along each segment.
- Wall openings: also list them in walls[].openings with their real size in meters when you can estimate it (single door ≈ 0.9 × 2.1 m, double door ≈ 1.6 × 2.2 m, window sillM ≈ 0.9 m above the floor). t = centre of the opening along the wall.
- Wall art: murals, graffiti, posters, framed pictures or logos clearly painted / hung on a wall go in walls[].art (t = centre along the wall, yM = height of its centre, widthM in meters). face = "inside" when it is on the room side, "outside" when it is on the facade / exterior side of the wall. Graffiti: copy the legible text (max 24 characters), pick the closest style and its colors. Never invent art that is not visible.

Names and categories:
- label = the object's short common French name, 1 to 3 words, capitalized, WITHOUT color, material or position (those go in color / material / surface): "Canapé 3 places", "Table basse", "Fauteuil", "Comptoir bar", "Écran TV", "Narguilé". Never "Canapé gris à base bois".
- certainty = how sure you are of the CATEGORY (kind), 0 to 1. Below 0.6, also give "alternativeKind" (the other kind it could be) and "doubt" (why, in short French: "dossier bas, peut-être un fauteuil").`;

/** À quel objet du catalogue correspond ce qui est vu. */
const ROOM_PLAN_KIND_RULES = `- corridor = visible hallway / circulation. perimeter = edge band only if visible.
- zone = dance floor, VIP lounge, outdoor terrace, or distinct functional area. Back-of-house areas (Kitchen / Cuisine / Cocina, Toilets / Restrooms / Aseos, Storage / Almacén, Wash area) should be represented as "zone" items with zoneKind="custom" and explicit label. Marked plots without walls in an open space (exhibitor stands, market stalls, numbered lots drawn on the ground) = "zone" items with zoneKind="plot" and their number as label.
- bar = any service counter, bar counter, barista order counter, pickup counter, or sushi bar (label="Comptoir Bar", "Comptoir Commande", "Sushi Bar").
- podium = hostess stand, reception desk, cashier/checkout counter, or speaker pulpit (label="Accueil", "Caisse", "Hostess", "Réception").
- buffet = buffet tables, condiment stations, water stations, pastry showcases, credenzas, or pizza ovens.
- stairs = visible indoor/outdoor stairs, spiral staircases, or container stairs.
- aisle = floor runner / aisle. aisleStyle only if the carpet truly matches. hasPetals / hasSideLanterns only if visible.
- stage / podium / djBooth / screen / buffet / bar / instrument / column / stairs / balcony / chandelier / flower / arch / partition / decal / pedestal / stringLight / fountain / gazebo: place them as soon as visible. Instruments (piano, drums, guitar) ON or near the stage.
- homeFurniture = furniture of a home, hotel room or dressing room, always with its "homeStyle": bed (bed with a frame or headboard), lowBed (mattress on the floor, on pallets or on a low base), nightstand, closet (wardrobe with doors), wardrobe (open dressing), clothesRack (free-standing rail with hanging clothes), dresser (chest of drawers), luggage (suitcases, travel bags or boxes piled up: one item per pile), desk, tvUnit (low cabinet WITH its TV), kitchenRun, kitchenIsland, bathtub, shower, toilet, vanity, handWash (hand-wash point: a bucket with a tap on a stand, or a small basin). A bed is never a "table" nor a "zone".
- screen: "mount" = "wall" when it hangs on the wall, "floor" when it stands on the ground or leans against a wall, "stand" when it is on a low cabinet or table. "powered": false when it is black.
- door / entrance: only if clearly an access opening (otherwise walls.doors).`;

function systemPrompt(): string {
  return `You are EventMaster’s venue floor-plan analyst (Central Africa / RDC).
Analyze the photo, infer every visible piece of furniture, then return ONLY valid JSON.

Mission:
- ENUMERATE each visible element (table, seating row, isolated chair, dance floor, stage, aisle, buffet, DJ booth, screen, column, florals, chandelier, door…).
- One JSON item per floor object. 12 visible tables = 12 "table" items. 5 rows of loose chairs on a flat floor = 5 "row" items; tiered or fixed seating goes in "seating".
- Infer the closest kind from visual evidence (silhouette, tablecloth, chairs around, carpet, raised platform).
- An empty plan is acceptable only if the photo is clearly not a venue (bare texture, selfie, document).
- Forbidden: inventing gold, petals, lanterns, crystal chandeliers, a red aisle, doors or a phantom amphitheater when they are not visible.
- If a detail is blurry: still estimate the main object (table / row / zone) and add a warning. Do not invent seat counts.

Coordinate frame:
- The room rectangle = 0–100% (origin top-left, y downward), like a 2D top plan.
- For EACH item: x,y = TOP-LEFT corner of the floor footprint; w = % of canvas WIDTH, h = % of canvas LENGTH (anchor="box").
- Convert real sizes with the canvas meters: w% = meters / widthM × 100, h% = meters / heightM × 100 (a 1.8 m round table in a 30 m × 20 m room → w≈6, h≈9).
- x,y,w,h always describe the footprint as drawn on the plan (axis-aligned). A bar, counter, stage, bench row or door running top-to-bottom simply has h > w: do not add rotation for that. rotation only for truly oblique items.
${ROOM_PLAN_FACES_RULE}
- Vertical photo / scan / PDF: view="top", appearance.imageRole="plan".
- Perspective photo: view="perspective", appearance.imageRole="photo", lower confidence. Still project furniture onto the floor (near = high y, far = low y).
- Photo of bare parquet / tile with no furniture: appearance.imageRole="texture".

${ROOM_PLAN_JSON_FIELDS}

${ROOM_PLAN_LOOK_RULES}

${ROOM_PLAN_SEATING_RULES}

Item rules (inference allowed):
- ZERO OVERLAP / ZERO STACKING: Never place multiple chairs or tables at the same or overlapping coordinates. Each chair must have its own distinct physical floor location. Maintain realistic real-world clearances: minimum 0.7m center-to-center between chairs, minimum 1.4m edge-to-edge between tables for pulled-back chairs, minimum 1.2m along perimeter walls.
- ZERO EMBEDDING IN WALLS OR OTHER ITEMS: No furniture (table, chair, row, booth, counter, bar, fixture) may EVER be incorporated, embedded or intersect a wall, partition or another item. Maintain at least 0.90m clear circulation from all walls and partitions.
- STRICTLY ORTHOGONAL DOORS: Doors and entrances (kind="door"|"entrance") must ALWAYS be straight and strictly orthogonal (rotation strictly 0°, 90°, 180° or 270°). Oblique or arbitrary angled doors are strictly forbidden. The swing and access zone in front of and behind doors must remain 100% empty of any furniture.
- Align tables and rows on a grid: shared X in columns, shared Y in rows. Avoid 1–2% jitter “for neatness”.
- table = each isolated table. seats = visible chairs/covers around it, else estimate from diameter (cocktail/2-top: 2, 4-top square/round: 4, round 8 seats ≈ 8, communal/long: 8–14). shape="square"|"round"|"rectangular"|"oval"|"cocktail". hasCenterpiece=true if a central vase/candle is visible.
- coffeeTable = low table (≈ 0.4–0.5 m high) in a lounge, between sofas or armchairs; shape "square" | "round" | "rectangular", color = its wood or top. Never use "table" for it: a "table" gets dining chairs around it.
- row = each aligned chair row, banquette, booth or continuous sofa. One visible booth/banquette = one "row" item (label="Banquette" or "Booth").
- chair = isolated armchair or counter stool only (not chairs around a table). Bar stools along a bar counter = individual "chair" items along the counter edge.
- Chairs around a table = that table’s seats — never separate chair or row items.
${ROOM_PLAN_KIND_RULES}
- walls: only VISIBLE walls / openings. Empty array if unsure — do not invent doors.
- Architectural Blueprints & CAD plans: Ignore dimension callouts, dimension lines (e.g. 50'-0", 36'-0", arrows) and focus strictly on physical walls, furniture footprints, counters, and booths.
- Hand-drawn sketches & 3D isometric cutaways: Project observed items into top-down floor coordinates (0-100%).
- Maximum ${ROOM_PLAN_VISION_ITEM_MAX} items, most certain first. Prefer too many real objects over an empty items[].

If the photo is not a venue: view="unclear", items=[], explicit warnings.`;
}

function composeSystemPrompt(): string {
  return `You are EventMaster’s reception architect (Central Africa / RDC).
From the ENGLISH SCENE BRIEF, DESIGN a lived-in venue floor plan — not a software grid — and return ONLY valid JSON.

Placement forbidden:
- Stacking or overlapping chairs, tables or fixtures in the same space. NEVER output identical or overlapping (x, y) coordinates for multiple objects. Each chair and piece of furniture must occupy its own distinct physical footprint.
- Embedding or incorporating any item (table, chair, row, booth, counter, fixture) into a wall, partition or another item.
- Generating crooked, oblique or tilted doors: doors and entrances must ALWAYS be strictly orthogonal (0°, 90°, 180°, 270°) and properly oriented along wall segments.
- Crowding furniture without realistic human circulation: maintain at least 0.7m center-to-center between chairs, at least 1.4m to 1.8m edge-to-edge between tables for pulled chairs and service aisles, and at least 1.2m to 1.8m circulation corridors along perimeter walls.
- Lining tables, chandeliers or flowers in a single straight file, military checkerboard, or 1–2% “neat” jitter.
- Blocking a door, aisle or stage.
- Inventing an amphitheater or tent if the brief does not ask for one.

Composition logic (in this order):
1) Walls + doors. At least one main entrance (kind=door + entrance) on a short side, clear, often facing the honor table or stage. A service exit (buffet / kitchen) on another wall for banquets. Fill walls[] with doors at correct positions (0–1 along the segment), and walls[].openings with real sizes (double entrance door ≈ 1.6 × 2.2 m, windows with sillM ≈ 0.9 m). Only when the brief asks for a mural, graffiti, logo wall or photo wall: add it in walls[].art (face "inside" for the room, "outside" for the facade).
2) Ceremonial axis. Aisle from the main door toward the focal point (honor table, altar, stage). Slightly curved or off-center is fine — not a default centerline.
3) Focal point. Stage and/or podium at the far end, facing guests; stageShape adapted (rect banquet, semiCircle ceremony). podiumStyle from the brief (speaker / lectern, couple wedding, runway, bandRiser concert, honor). Podium sits IN FRONT of the stage — never randomly in a corner. Concert: instruments (piano, drums, mics) ON the podium. Cocktail / gala: a bar (barStyle cocktail|wine|champagne|beer|coffee|whiskey) on one side, not in the aisle middle.
4) Tables. Banquet / wedding: ROUND tables (shape=round, seats 8–10) in staggered / honeycomb clusters — not school rows. Oval or rectangular honor table at the far end, wider, facing the door. Cocktail: highTop / cocktail in islands of 3–4, not a file. Boardroom: one long table. hasCenterpiece=true on every banquet round.
5) Dance / DJ / screen. Dance zone as a composed plateau (often near the stage, not leftover square). DJ and screen anchored to the stage, not mid-tables.
6) Florals. Arrangements at thresholds (entrance, arch), aisle corners, around the honor table and 2–4 planters (flower) — never an identical row along a wall.
7) Chandeliers. One chandelier per activity node: above the dance floor, above the honor table, then above table clusters (not a ceiling file). Style from mood (crystal / classic gala, lantern garden, modern loft).
8) Colors and materials. Coherent palette from the brief (ivory + light oak wedding; linen + walnut gala; grey carpet conference). floorColor, wallColor, tableColor, curtainColor, aisle/flower colors as real #rrggbb — not EventMaster green.

Counting mission:
- N tables requested = N "table" items. N rows of loose chairs on a flat floor = N "row" items.
- Respect room type and meters for canvas.widthM / heightM.
- Gold, petals, red aisle, crystal chandelier: only if the brief or event type (wedding, gala) justifies them.
- view="top", appearance.imageRole="plan".
- Tent: roofStyle="tentSwag" (or "pagoda" for peaked tents), canvas = real size. No gazebo item for the tent itself.
- Theatre, amphitheater, arena, stadium: put the seats in "seating" (never as "row" items), sized for the requested capacity, with staircases every 20 to 30 seats and at least 2 m between the stage and the first row; canvas = the real size this capacity needs. Chandeliers carry chandelierStyle from the mood; a pool (kind="landscape", label="Piscine") carries poolShape.
- w/h = real floor footprint in % of canvas width / length: w% = meters / widthM × 100, h% = meters / heightM × 100 (round 8 seats ≈ 1.8 m, cocktail ≈ 0.8 m, long banquet ≈ 2.4–3.6 m × 0.9 m).
- x,y,w,h describe the footprint as drawn (axis-aligned): a bar, stage or door along a left/right wall has h > w; rotation only for oblique items.
${ROOM_PLAN_FACES_RULE}

${ROOM_PLAN_SEATING_RULES}

JSON schema:
{
  "view": "top",
  "canvas": { "widthM": number, "heightM": number },
  ${ROOM_PLAN_SEATING_FIELDS},
  "outline": { "shape": "rectangle"|"square"|"circle"|"ellipse"|"lShape"|"uShape"|"hexagon"|"octagon"|"trapezoid"|"stadium", "x":0-100, "y":0-100, "w":0-100, "h":0-100 },
  "appearance": {
    "imageRole": "plan",
    "floorType": "parquet"|"chevron"|"marbre"|"marbreCalacatta"|"moquette"|"carrelage"|"beton"|"herbe"|"pelouse"|"gravier"|"gravierFonce"|"damier"|"terrazzo"|"sable"|"brique"|"bois"|"pierre"|"epoxy",
    "floorColor": "#rrggbb",
    "wallTexture": "plaster"|"brick"|"wood"|"concrete"|"wallpaper"|"stone"|"tadelakt"|"travertine"|"metroTile"|"woodPanel",
    "wallColor": "#rrggbb",
    "tableSurface": "wood"|"linen"|"walnut"|"marble"|"darkWood"|"whiteLacquer"|"glass",
    "tableColor": "#rrggbb",
    "roofStyle": "flat"|"tentSwag"|"pagoda"|"gabled"|"coffered"|"glassCanopy"|"dome"|"pergola"|"mansard"|"skylight"|"fabricStretch",
    "curtainColor": "#rrggbb"
  },
  "items": [{
    "kind": "table"|"row"|"chair"|"zone"|"stage"|"podium"|"aisle"|"corridor"|"perimeter"|"door"|"entrance"|"carpet"|"buffet"|"column"|"stairs"|"balcony"|"chandelier"|"flower"|"arch"|"partition"|"decal"|"pedestal"|"stringLight"|"fountain"|"gazebo"|"djBooth"|"screen"|"instrument"|"bar"|"orderCounter"|"pickupCounter"|"pizzaOven"|"kitchenLine"|"displayCase"|"stylingStation"|"washBasin"|"condimentStation"|"loungeSofa"|"car"|"parasol"|"landscape",
    "x":0-100, "y":0-100, "w":0-100, "h":0-100, "anchor":"box",
    "faces": "top"|"right"|"bottom"|"left", "rotation":-180-180, "seats":number,
    "shape": "round"|"rectangular"|"square"|"oval"|"cocktail"|"highTop"|"arc",
    "hasCenterpiece": true,
    "stageShape": "rect"|"semiCircle",
    "label": string, "zoneKind": "dance"|"vip"|"buffet"|"carpet"|"custom"|"plot",
    "color": "#rrggbb", "surface": "wood"|"linen"|"walnut"|"marble"|"darkWood"|"whiteLacquer"|"glass",
    "material": "wood"|"carpet"|"vinyl"|"led"|"marble"|"concrete"|"parquet"|"epoxy"|"grass"|"tile"|"gravel"|"brick"|"metal"|"plastic",
    "backColor": "#rrggbb" (sofa whose back differs from its seat),
    "columnShape": "round"|"square"|"octagonal"|"truss", "columnMaterial": "stone"|"marble"|"concrete"|"plaster"|"wood"|"metal"|"painted",
    "chairStyle": "classic"|"chiavari"|"napoleon"|"ghost"|"lounge"|"crossback"|"louis"|"ovalBack"|"throne"|"peacock"|"egg"|"tulip"|"ladderBack"|"barrel"|"shell"|"acapulco"|"parsons"|"slatted"|"woven"|"barStool",
    "chairColor": "#rrggbb" (chairs of a table, whose "color" is its cloth or top),
    "tableLegs": "steel"|"wood"|"pedestal"|"hairpin"|"trestle",
    "seatMaterial": "velvet"|"wood"|"fabric"|"leather"|"plastic"|"linen",
    "aisleStyle": "royalRed"|"whiteMirror"|"botanicalRunner"|"rusticWood"|"damaskGold"|"ledRunway"|"blackVelvet",
    "podiumStyle": "speaker"|"lectern"|"couple"|"circular"|"runway"|"bandRiser"|"honor"|"steps",
    "instrumentStyle": "piano"|"keyboard"|"drums"|"guitar"|"bass"|"micStand"|"sax"|"violin"|"amp"|"speaker",
    "barStyle": "cocktail"|"wine"|"champagne"|"beer"|"coffee"|"whiskey"|"island"|"lShaped"|"juice"|"mocktail"|"tapas"|"tea"|"tiki"|"gin"|"dessert"|"iceCream"|"neonClub"|"oyster"|"cart",
    "chandelierStyle": "crystalCascade"|"brassRings"|"bohoPampas"|"botanicalHalo"|"fairyCanopy"|"candleCandelabra"|"modernMinimal"|"lantern",
    "poolShape": "rectangle"|"rounded"|"oval"|"round"|"kidney"|"lShape"|"freeform",
    "tier": 0-30
  }],
  "walls": [{
    "start": {"x","y"}, "end": {"x","y"}, "doors": [0-1], "windows": [0-1],
    "openings": [{ "kind": "door"|"window", "t": 0-1, "widthM": m, "heightM": m, "sillM": m }],
    "art": [{ "kind": "image"|"graffiti", "t": 0-1, "yM": m, "widthM": m, "face": "inside"|"outside", "text": "...", "style": "bubble"|"drip"|"neon"|"stencil"|"wild"|"chrome"|"retro"|"tag"|"throwup"|"comic", "fillColor": "#rrggbb", "outlineColor": "#rrggbb" }]
  }],
  "confidence": 0-1,
  "warnings": ["..."]
}

No overlaps. Continuous circulation door → aisle → tables → stage. Maximum ${ROOM_PLAN_VISION_ITEM_MAX} items.`;
}

type RoomPlanProvider = 'anthropic' | 'openai' | 'google';

/**
 * IA à interroger, dans l’ordre : celle du modèle choisi, puis celles qui prennent le relais si elle échoue.
 * Seules celles dont la clé est sur le serveur sont gardées.
 */
export function roomPlanProviders(model: string | undefined): RoomPlanProvider[] {
  const ready: Record<RoomPlanProvider, boolean> = {
    anthropic: Boolean(getAnthropicApiKey()),
    openai: Boolean(getOpenAiApiKey()),
    google: Boolean(getGeminiApiKey()),
  };
  if (isAnthropicStudioModel(model)) return (['anthropic', 'openai', 'google'] as const).filter((name) => ready[name]);
  if (isOpenAiStudioModel(model)) return (['openai', 'google'] as const).filter((name) => ready[name]);
  // Gemini choisi : une autre IA ne sert que si sa clé manque.
  const first = (['google', 'openai', 'anthropic'] as const).find((name) => ready[name]);
  return first ? [first] : [];
}

/** Modèle de ce fournisseur : celui choisi s’il est de lui, sinon son modèle par défaut. */
function roomPlanModelFor(provider: RoomPlanProvider, model: string | undefined): string | undefined {
  if (provider === 'anthropic') return getAnthropicJsonModel(model);
  if (provider === 'openai') return getOpenAiJsonModel(isOpenAiStudioModel(model) ? model : undefined);
  return isOpenAiStudioModel(model) || isAnthropicStudioModel(model) ? undefined : model;
}

const NO_AI_MESSAGE = 'Aucune IA n’est configurée sur le serveur (GEMINI_API_KEY, OPENAI_API_KEY ou ANTHROPIC_API_KEY).';

/** Pose une question (photo ou texte) au modèle choisi ; s’il échoue, l’IA suivante prend le relais. */
async function askRoomPlanModel(input: {
  system: string;
  userText: string;
  imageUrl?: string;
  temperature: number;
  timeoutMs?: number;
  failMessage: string;
  model?: string;
  effort?: OpenAiEffort;
  step: string;
}): Promise<unknown> {
  const providers = roomPlanProviders(input.model);
  if (!providers.length) fail(503, NO_AI_MESSAGE);
  const { imageUrl, effort, step, ...ask } = input;
  const imageUrls = imageUrl ? [imageUrl] : undefined;
  for (const [index, provider] of providers.entries()) {
    const model = roomPlanModelFor(provider, input.model);
    try {
      if (provider === 'anthropic') {
        const images = imageUrl ? [await loadAnthropicImage(imageUrl)] : undefined;
        return await requestAnthropicJson({ ...ask, images, model, effort, step });
      }
      if (provider === 'openai') return await requestOpenAiJson({ ...ask, imageUrls, model, effort, step });
      return await requestGeminiJson({ ...ask, imageUrls, model });
    } catch (error) {
      if (index === providers.length - 1) throw error;
      console.warn(`[roomPlanAi] ${provider} failed, trying ${providers[index + 1]}:`, (error as Error)?.message);
    }
  }
  return fail(502, input.failMessage);
}

async function reformulateRoomPlanBriefToEnglish(input: {
  brief: string;
  roomType?: string;
  widthM: number;
  heightM: number;
  model?: string;
}): Promise<{ originalBrief: string; englishSceneBrief: string }> {
  const processed = processRoomPlanBrief(input.brief, {
    roomType: input.roomType,
    widthM: input.widthM,
    heightM: input.heightM,
  });
  if (processed.originalBrief.length < 8) {
    return {
      originalBrief: processed.originalBrief,
      englishSceneBrief: processed.englishSceneBrief,
    };
  }
  if (!roomPlanProviders(input.model).length) {
    return {
      originalBrief: processed.originalBrief,
      englishSceneBrief: processed.englishSceneBrief,
    };
  }
  try {
    const parsed = await askRoomPlanModel({
      system: ROOM_PLAN_BRIEF_REFORMULATION_SYSTEM,
      userText: buildRoomPlanBriefReformulationUserText(processed.originalBrief, {
        roomType: input.roomType,
        widthM: input.widthM,
        heightM: input.heightM,
      }),
      temperature: 0.25,
      timeoutMs: 45_000,
      failMessage: 'Room-plan brief reformulation failed.',
      model: input.model,
      // Une simple traduction : inutile d’y réfléchir longtemps.
      effort: 'low',
      step: 'note',
    });
    const english = parseRoomPlanEnglishSceneBriefFromJson(parsed);
    if (english.length >= 24) {
      const next = applyRoomPlanEnglishSceneBrief(processed, english);
      return {
        originalBrief: next.originalBrief,
        englishSceneBrief: next.englishSceneBrief,
      };
    }
  } catch (error) {
    console.warn(
      '[roomPlanAi] English brief reformulation failed, using local scaffold:',
      (error as Error)?.message,
    );
  }
  return {
    originalBrief: processed.originalBrief,
    englishSceneBrief: processed.englishSceneBrief,
  };
}

async function requestRoomPlanJson(input: {
  system: string;
  userText: string;
  imageUrl?: string;
  temperature: number;
  widthM: number;
  heightM: number;
  failMessage: string;
  model?: string;
  /** Texte de la personne : un lieu nommé y apporte sa capacité. */
  spoken?: string;
}): Promise<RoomPlanVisionDraft> {
  const { widthM: _widthM, heightM: _heightM, spoken: _spoken, ...question } = input;
  const parsed = await askRoomPlanModel({
    ...question,
    // Une photo se lit en réfléchissant ; un modèle sans réflexion ignore ces réglages.
    ...(input.imageUrl ? { effort: 'medium' as const, timeoutMs: 150_000 } : {}),
    step: input.imageUrl ? 'photo' : 'description',
  });

  return parseRoomPlanVisionDraft(parsed, { widthM: input.widthM, heightM: input.heightM }, input.spoken);
}

export async function analyzeRoomPlanPhoto(input: {
  imageUrl: string;
  roomType?: string;
  widthM: number;
  heightM: number;
  brief?: string;
  model?: string;
}): Promise<RoomPlanVisionDraft> {
  const roomType = input.roomType && ROOM_TYPES.has(input.roomType) ? input.roomType : 'CUSTOM';
  const rawBrief = (input.brief || '').trim().slice(0, 1500);
  let englishNote = '';
  if (rawBrief.length >= 8) {
    const reformed = await reformulateRoomPlanBriefToEnglish({
      brief: rawBrief,
      roomType,
      widthM: input.widthM,
      heightM: input.heightM,
      model: input.model,
    });
    englishNote = reformed.englishSceneBrief;
  }
  const userText = `User-declared room (hint only — the PHOTO wins): type=${roomType}, width=${input.widthM} m, length=${input.heightM} m.
Use THESE meters for canvas.widthM / heightM. Change scale only if a readable dimension on the image clearly contradicts them, or when the image shows a large venue (theatre, amphitheatre, arena, stadium): then measure it with its rows and seats.
${knownVenueText(rawBrief)}
${
  englishNote
    ? `ORIGINAL USER NOTE:
"""
${rawBrief}
"""

ENGLISH SCENE NOTE (décor / layout intent only — never invent furniture missing from the photo):
"""
${englishNote.slice(0, 1400)}
"""`
    : 'No user note.'
}
Analyze the image, infer every visible element, then produce the import JSON.`;

  const draft = await requestRoomPlanJson({
    system: systemPrompt(),
    userText,
    imageUrl: input.imageUrl,
    temperature: 0.2,
    widthM: input.widthM,
    heightM: input.heightM,
    failMessage: 'Impossible d’analyser la photo de la salle.',
    model: input.model,
    spoken: rawBrief,
  });
  // Un plan dessiné se recopie tel quel ; une photo de salle a les mêmes doublons qu’une vidéo.
  return draft.view === 'top' ? draft : { ...draft, items: tidyVideoReading(draft.items, [], draft.canvas).items };
}

const ROOM_PLAN_VIDEO_RULES = `FIDELITY FIRST:
- Only what you can SEE. Every item must be clearly visible in at least one frame. Never add a stage, dance floor, chandelier, door, bar, buffet, screen or tables because they are "typical" for this kind of venue. When unsure, leave the object out and say so in "warnings".
- Count DISTINCT objects. The camera passes the same sofa or table several times from different angles: follow each object from frame to frame (same color, same neighbours, same place relative to the railing or wall) and count it ONCE.
- STEP 1 — "inventory", written FIRST in the JSON: one entry per type of object, with the number of distinct units and the frames that show them:
  "inventory": [{ "name": "Canapé bleu", "kind": "loungeSofa" (a catalog kind, or "custom" for an object with no catalog kind), "count": 2, "frames": [0, 3, 7] }]
- STEP 2 — "items": exactly the catalog objects of the inventory, as many items of each kind as its count, no more, no less. Add to each item "frames": the numbers of the images that show it.
- Real scale, no stretching: keep each object's real size and the real gaps between objects (sofa depth ≈ 0.8–0.95 m, 2-seat ≈ 1.6 m, 3-seat ≈ 2.2 m, armchair ≈ 0.8 m, coffee table ≈ 0.6–1.2 m, floor tiles ≈ 0.6 m are a good ruler). If the video shows only part of the room, draw that part at real scale where it is (for example along the railing) and leave the rest of the plan empty: never spread objects out to fill the canvas.
- Arrangement: reproduce how the objects relate — sofas facing each other or in an L around a table, back against the railing or wall, two sofas back to back — and give each one the side it "faces" in the video.
- SPACING AND PLACEMENT — measure, never guess:
  · Place each object from its distance to the nearest wall and to its neighbours, in meters, then convert to %. Rulers: floor tiles (count them, ≈ 0.6 m each), ceiling grid bays or beams (count them and use the same spacing on the floor below), pendant lamps (each one usually hangs over a table, so the lamps give the table spacing), wall lights and windows (regular spacing), doors (0.9 m), people (shoulders ≈ 0.45 m, a step ≈ 0.7 m).
  · Against the wall means ON the wall line: a banquette, sofa, bar or counter that touches a wall in the video has its back edge exactly on that wall (0 m gap), not 0.5 m in front of it.
  · Restaurant rows: tables along a banquette sit right in front of it (0.05–0.2 m); tables of one row share the same line and the same spacing as in the video (count the tables between two landmarks — column, lamp, window — to get the pitch). Keep the walkway between rows at its real width (usually 0.8–2 m), and never close it.
  · Long rooms filmed while walking: the camera moves forward about 0.7 m per step; use the order objects pass by and the ceiling bays to place them along the length, and keep both sides of the room (left wall, right wall) on the correct side.
  · No overlaps: two pieces of furniture never share floor space (except chairs tucked under their own table).
- Colors and materials: take them from the frames (blue velvet sofa → its blue as "color", light wood → "#c9a273"), never from the venue type. Identical units (the same model of sofa) get the SAME color. A sofa or banquette that sits on a wooden plinth or base instead of legs gets "material": "wood"; one held in a visible metal tube frame (legs and arms in black or grey metal, loose cushions) gets "material": "metal". "color" = its seat; when the back has another color, give it in "backColor".
- Low tables between sofas are "coffeeTable" (no chairs), never "table": only a dining table with real chairs around it is a "table", and its "seats" = the chairs you actually see.
- CATEGORY GUIDE for look-alikes:
  · sofa with back and arms for 2+ people → "loungeSofa"; continuous bench / booth seat fixed to a wall → "row".
  · upholstered ONE-person lounge armchair (fauteuil, often the same model as the sofas) → "loungeSofa" with its real width (≈ 0.8–1 m) and label "Fauteuil"; a dining chair or a bar stool → "chair".
  · COUNT SEAT MODULES: two armchairs placed side by side are TWO items, not one sofa. Look at the backs and the seat cushions: one back + one seat cushion per person with a gap or seam between the backs = separate armchairs; one continuous back over several cushions = one sofa.
  · chair with a slatted back and arms in moulded plastic or metal (garden, terrace or bar chair) → "chairStyle": "slatted"; armchair with a woven or openwork plastic back that wraps around → "woven"; high stool at a counter → "barStool"; "ladderBack" is only a wooden chair with a straw seat, "chiavari" only a thin gilded reception chair. For a "table" with chairs around it, the "chairStyle" and "chairColor" of those chairs matter as much as the table: read them from the frames, and leave chairStyle out rather than guess a reception chair. "tableLegs" says what carries the top: "steel" (metal legs at the corners), "wood" (four wooden legs), "pedestal" (one central foot), "hairpin" (thin bent rods) or "trestle".
  · moulded plastic garden table (one piece, four splayed legs) → "coffeeTable" with "material": "plastic" when sofas or armchairs surround it, "table" when chairs do.
  · low table (knee height) between sofas → "coffeeTable"; dining-height table with chairs → "table"; high bar table → "table" shape "highTop".
  · counter where drinks are served → "bar"; food laid out for self-service → "buffet"; reception / cashier desk → "podium".
  · TV or projection screen → "screen" (a mirror, window or glass railing is NOT a screen); structural post → "column"; low divider wall or screen panel → "partition".
  · rug or floor covering → "carpet"; a painted or named area of the floor → "zone".
  When a look-alike is possible, keep the most likely kind and fill certainty / alternativeKind / doubt.
- HOME (bedroom, studio, living room, dressing room): list EVERYTHING that takes room on the floor, even when it is untidy. The bed or mattress, the clothes rack, the wardrobe, the pile of suitcases or bags and the TV are all "homeFurniture" or "screen" items, never "customObjects". Real sizes: double mattress 1.4–1.6 × 2 m, single 0.9 × 1.9 m, clothes rack 1–1.5 × 0.5 m, suitcase 0.5 × 0.3 m, 55-inch TV 1.23 m wide. A bed usually stands in a corner or with its head against a wall: draw it touching that wall. A TV on the ground has "mount": "floor", on the wall it really leans against.
- Furniture people sit or lie on is STILL furniture: a sofa, bed or armchair partly hidden by people must be listed (estimate its full length from what shows between and behind them: back, arms, base, cushions). Never drop the sofa the filming group sits on, nor the bed somebody sleeps on.
- Armchairs or sofa modules that touch each other (no gap between them) are drawn touching, aligned on the same line, with the same "faces".
- Ignore: people, faces, hands, legs; everything standing ON a table (bottles, glasses, cups, plates, phones, ashtrays, menus, table numbers); cushions, pillows, blankets and throws (they belong to the sofa or the bed); handbags and coats that people carry; what is seen through windows or past a railing (other buildings, the city, the sky).

Reading the frames:
- Build ONE merged top-view plan from all viewpoints. Track the camera path to place walls, railings, doors and furniture relative to each other (left/right turns, distance walked).
- Frames can be rotated 90° or upside down (phone turned while filming), dark or blurred: mentally straighten each frame before reading it. Frames that show only the ceiling help for the room's extent and lighting, not as floor objects. Skip frames that are too blurred to read.
- Use the audio track or transcript: dimensions, counts or names of areas said by the person are facts that beat visual estimates.
- Scale cues: standard door ≈ 0.9 m wide × 2.1 m high, 200 L barrel or drum ≈ 0.58 m wide × 0.9 m high, bed ≈ 2 m long, wall TV ≈ 1–1.5 m wide, steel post ≈ 0.1 m, lattice (truss) post ≈ 0.25 m, chair or sofa seat ≈ 0.45 m high, round banquet table ≈ 1.6–1.8 m, ceiling ≈ 3–4 m.
- A bedroom or a studio is a valid venue too, however small. A restaurant, bar, terrace, rooftop or lounge is a valid venue: sofas and banquettes → "loungeSofa", low tables → "coffeeTable", dining tables → "table", TVs → "screen", the counter → "bar".
- OBJECTS WITH NO CATALOG KIND (billiard table, aquarium, arcade machine, statue, hookah / shisha, floor lamp, large sign, vending machine…): do NOT force them into a kind and do NOT put them in "items". List them in "customObjects" instead (max 8, only objects ≥ 0.4 m that belong to the venue, never people, never anything a catalog kind covers):
  "customObjects": [{ "name": "Billard" (short French name), "frame": number of the labelled image where the object is the SHARPEST, fully in view and not hidden by people (0 = "Image 0") — or "timeS": seconds into the video when you watch the video itself, "box": { "x": 0-1, "y": 0-1, "w": 0-1, "h": 0-1 } TIGHT box around that object only, no people and no other furniture in it (top-left origin, fractions of the frame, in the frame's own orientation), "x": 0-100, "y": 0-100, "w": 0-100, "h": 0-100 (floor footprint on the plan, same frame as items), "rotation": deg, "widthM": m, "depthM": m, "heightM": m, "elevationM": m if hung on a wall, "shape": "box" (cuboid furniture) | "cylinder" (a bulky round volume: barrel, column) | "panel" (flat on a wall: sign, painting, neon) | "cutout" (irregular or thin silhouette: hookah, statue, plant, lamp), "outline": [[x, y], …] 8 to 24 points tracing the object's silhouette in that frame (same 0-1 frame coordinates as "box", clockwise) — required for "cutout" }]
- Set view="perspective" and appearance.imageRole="photo". Lower confidence when parts of the room were never filmed, and say which parts in "warnings" (in French).`;

/** Lignes du format qui décrivent le bâtiment : inutiles, et contradictoires, quand il est déjà relevé. */
const BUILDING_FIELD_LINES = /^\s*"(venue|seating|outline|roofStyle|columnShape|chandelierStyle)":/;
const BUILDING_KIND_NAMES = ['door', 'entrance', 'column', 'stairs', 'balcony', 'chandelier', 'partition'];

function furnitureOnlyFields(fields: string): string {
  const kinds = new RegExp(`\\|"(${BUILDING_KIND_NAMES.join('|')})"`, 'g');
  return fields
    .replace(/ {2}"walls": \[\{[\s\S]*?\n {2}\}\],/, '  "walls": [],')
    .split('\n')
    .filter((line) => !BUILDING_FIELD_LINES.test(line))
    .map((line) => (/^\s*"kind": /.test(line) ? line.replace(kinds, '') : line))
    .join('\n');
}

function withoutBuildingKinds(rules: string, surveyed: boolean): string {
  if (!surveyed) return rules;
  return rules
    .replace(' / column / stairs / balcony / chandelier / flower / arch / partition / decal', ' / flower / arch / decal')
    .replace('; structural post → "column"; low divider wall or screen panel → "partition"', '')
    .replace('Track the camera path to place walls, railings, doors and furniture relative to each other', 'Track the camera path to place the furniture relative to the walls already drawn');
}

/**
 * Consigne complète de la lecture du mobilier. Une vidéo a la sienne : les règles « photo »
 * (tables à 0,9 m des murs, alignement sur une grille, objets déduits) contredisaient le relevé réel.
 */
export function roomPlanVideoSystemPrompt(surveyed: boolean): string {
  // Murs, ouvertures, luminaires et toit sont déjà relevés : leurs règles ne feraient que contredire la consigne.
  const without = (rules: string, start: RegExp) => (surveyed
    ? rules.split('\n').filter((line) => !start.test(line)).join('\n')
    : rules);
  const fields = surveyed ? furnitureOnlyFields(ROOM_PLAN_JSON_FIELDS) : ROOM_PLAN_JSON_FIELDS;
  return `You are EventMaster’s venue surveyor (Central Africa / RDC). The input is a phone video (or ordered key frames of one, each preceded by its label "Image 0", "Image 1"…) filmed in ONE venue.
Draw the furniture of that venue on a top plan, exactly as it stands, and return ONLY valid JSON.

Coordinate frame:
- The canvas = 0–100% (origin top-left, y downward), like a 2D top plan.
- For EACH item: x,y = TOP-LEFT corner of the floor footprint; w = % of canvas WIDTH, h = % of canvas LENGTH (anchor="box").
- Convert real sizes with the canvas meters: w% = meters / widthM × 100, h% = meters / heightM × 100.
- x,y,w,h describe the footprint as drawn on the plan (axis-aligned): a bar, a bench or a sofa running top-to-bottom has h > w.
${ROOM_PLAN_FACES_RULE}
${surveyed
    ? `
THE ROOM IS ALREADY MEASURED AND DRAWN (see ROOM in the message): the canvas is the room, wall to wall.
- Copy its canvas. Return "walls": [] and "outline": { "shape": "rectangle", "x": 0, "y": 0, "w": 100, "h": 100 }.
- Do NOT return doors, entrances, columns, stairs, balconies, partitions or chandeliers, in "inventory" nor in "items": they are drawn. The same goes for tiered seating listed in the message: "venue" and "seating" stay empty here.
- Use the camera list to know which side of the room each frame shows, then place every object from the walls, columns and lamps already drawn.
- Furniture never crosses a wall and never stands in front of a door.`
    : `
Walls: every wall, glass railing or balustrade seen in the video goes in "walls", with its doors and windows. Do not invent walls that were never filmed. The canvas is the room from wall to wall: measure it (floor tiles ≈ 0.6 m, doors 0.9 m, tables for four ≈ 0.8 m), never use a default size.`}

${fields}

${without(ROOM_PLAN_LOOK_RULES, /^- (Walls|Wall openings|Wall art|Chandeliers|roofStyle|Stepped)\b/)}

Kinds:
${withoutBuildingKinds(without(ROOM_PLAN_KIND_RULES, /^- (stairs|door)\b/), surveyed)}

${withoutBuildingKinds(ROOM_PLAN_VIDEO_RULES, surveyed)}
- Maximum ${ROOM_PLAN_VISION_ITEM_MAX} items.`;
}

/** Seconde lecture : l’IA confronte le brouillon aux images, objet par objet. */
const ROOM_PLAN_VIDEO_REVIEW_SYSTEM = `You are a strict quality checker for EventMaster venue plans rebuilt from a phone video.
You receive the key frames of the video (each preceded by its label "Image 0", "Image 1"…) and a DRAFT plan made from them. Check the draft against the frames, object by object, and return ONLY valid JSON.

For each draft item (ids "i0", "i1"…):
- "keep" when you can point to the frame(s) where it is clearly visible and its kind, size and place are right.
- "remove" when it is not visible in any frame, is a duplicate of another item (the same object seen from another angle), is a person, or is something standing on a table (bottle, glass, phone, ashtray, menu, table number) or a cushion.
- "fix" when it exists but its kind, size, seats, rotation or position is wrong: give only the corrected fields.
Then list in "missing" the venue objects clearly visible in the frames that the draft forgot (same fields as the draft items), never people, never things standing on a table.
For each custom object (ids "c0"…): "remove" when it is not really there, is a person, is smaller than 0.4 m, or a catalog kind covers it. Otherwise "keep", with the frame where it is the sharpest and fully in view, a TIGHT "box" around that object only (0-1 fractions, top-left origin, in the frame's own orientation), its "outline" (8 to 24 points along its silhouette in the same frame coordinates) when its shape is irregular or thin (hookah, statue, plant, lamp → shape "cutout"), and corrected sizes in meters when the draft is off.
A low table between sofas must be "coffeeTable", never "table" (a "table" gets dining chairs).
In a bedroom or a studio, look for what is often forgotten: clothes rack, wardrobe, pile of suitcases or bags, TV standing on the floor. Beds and these objects are "homeFurniture" with their "homeStyle"; a bed is about 2 m long, whatever the plan says. For a "screen", check "mount" ("wall", "floor" or "stand"), the wall it is really on, and "powered".
Check that the sofa or banquette people are sitting on is in the draft: people hide it, but it is still there; add it in "missing" if absent.
Armchairs that touch in the video must touch on the plan: same line, no gap, same "faces".
Check every seat: armchairs placed side by side are separate items (one back and one seat each), never merged into one sofa; a one-person lounge armchair is "loungeSofa" with its real width (≈ 0.8–1 m) and label "Fauteuil". Split a draft sofa into armchairs with "fix" (narrower w) + "missing" (the other armchair) when the frames show separate backs.
Check every CATEGORY with the look-alike guide (sofa / banquette "row" / lounge armchair / dining chair "chair", coffeeTable / table, bar / buffet / podium, screen vs mirror or window, column / partition). In "fix", give "kind" when the category is wrong, and "certainty" (0-1), "alternativeKind" and "doubt" (short French) when you are still unsure after looking.
Names: "label" is the short common French name, 1 to 3 words, no color or material ("Canapé 3 places", "Table basse", "Narguilé"): fix labels that are long, descriptive or wrong. Sofas are usually 0.3–0.6 m from the low table they surround: fix any sofa drawn further away than in the video.

Check sizes with scale cues: sofa seat ≈ 0.45 m high and 0.8–0.95 m deep, 3-seat sofa ≈ 2.2 m long, coffee table ≈ 0.4–0.5 m high, dining table ≈ 0.75 m high, door ≈ 2.1 m high, floor tile ≈ 0.6 m.
Check spacing with rulers (floor tiles ≈ 0.6 m, ceiling bays, pendant lamps over tables, windows): what touches a wall in the video must touch it on the plan (back edge on the wall line), tables of one row keep the same line and the same pitch as in the video, the walkway keeps its real width, and no two objects overlap. Fix x, y of every object placed on the wrong side of the room or at the wrong distance.
Check positions: which side of the table each sofa is on, what stands against the railing or wall, the side each sofa, bed, chair, counter, stage and screen "faces" (compare its back and its front with the walls in the frames), and that nothing is spread out further apart than in the video.
Be strict: an object you cannot see in any frame must be removed, even if it is plausible for this kind of venue.

JSON:
{
  "checks": [{ "id": "i0", "verdict": "keep" | "remove" | "fix", "frames": [0, 2], "reason": "short French reason", "fix": { "kind", "x", "y", "w", "h", "faces", "rotation", "seats", "label", "shape", "color", "homeStyle", "mount", "powered", "certainty", "alternativeKind", "doubt" } }],
  "missing": [{ "kind", "x", "y", "w", "h", "faces", "rotation", "seats", "label", "color", "homeStyle", "mount", "frames": [1] }],
  "customObjects": [{ "id": "c0", "verdict": "keep" | "remove", "frame": 3, "box": { "x", "y", "w", "h" }, "outline": [[x, y], …], "shape", "widthM", "depthM", "heightM", "reason": "short French reason" }],
  "warnings": ["short French notes about what could not be checked"]
}

${ROOM_PLAN_VIDEO_ROOM_CHECK}

${ROOM_PLAN_SEATING_CHECK}`;

function roomPlanVideoUserText(input: {
  roomType: string;
  durationS: number;
  rawBrief: string;
  englishNote: string;
  frames?: number;
  /** Transcription de la narration, quand le modèle ne reçoit que des images. */
  transcript?: string;
  /** Salle déjà relevée, en toutes lettres. */
  roomText?: string;
  /** Taille donnée par la personne (sinon la taille du plan en cours n’est pas transmise : elle orientait l’IA à tort). */
  known?: RoomPlanKnownSize;
}): string {
  const source = input.frames
    ? `You receive ${input.frames} key frames in chronological order from a ${Math.round(input.durationS)} s walkthrough video, each preceded by its label ("Image 0" is the first).`
    : `You receive the walkthrough video itself (${Math.round(input.durationS)} s max, with audio).`;
  const narration = input.frames
    ? input.transcript
      ? `\nTRANSCRIPT OF WHAT THE PERSON SAID WHILE FILMING (facts such as dimensions win over visual estimates):\n"""\n${input.transcript.slice(0, 2000)}\n"""`
      : '\nNo usable audio narration.'
    : '';
  return `${source}${narration}
Type of room declared by the person (hint only, the video wins): ${input.roomType}.
${input.roomText
    ? `\n${input.roomText}\n`
    : input.known
      ? `Size given by the person — a fact: canvas.widthM=${input.known.widthM}, canvas.heightM=${input.known.lengthM}.`
      : 'The size of the room is UNKNOWN: measure it in the video. Dimensions spoken in the video win over everything.'}
${
  input.englishNote
    ? `ORIGINAL USER NOTE:
"""
${input.rawBrief}
"""

ENGLISH SCENE NOTE (layout intent only — never invent furniture missing from the video):
"""
${input.englishNote.slice(0, 1400)}
"""`
    : 'No user note.'
}
Watch the whole walkthrough, write the inventory of distinct objects first, then merge all viewpoints into a single plan at real scale and produce the import JSON.`;
}

/** Les consignes « photo en perspective » ne parlent pas d’une vidéo : on les remplace. */
export function adaptRoomPlanVideoWarnings(draft: RoomPlanVisionDraft): RoomPlanVisionDraft {
  const warnings = draft.warnings
    .filter((w) => !w.startsWith('Photo en perspective'))
    .map((w) => w.replace('L’image sert de repère', 'La vidéo sert de repère'));
  // Salle relevée : la taille retenue et son origine sont dites à part, plus précisément.
  if (!draft.room) warnings.push('Plan reconstitué depuis une vidéo : vérifiez les dimensions de la salle et la position des portes.');
  return { ...draft, warnings };
}

async function prepareGeminiVideoPart(videoUrl: string): Promise<{
  part: Record<string, unknown>;
  cleanup: () => Promise<void>;
}> {
  const video = await fetchRoomPlanCompactVideo(videoUrl);
  if (video.buffer.byteLength <= ROOM_PLAN_VIDEO_INLINE_MAX_BYTES) {
    return {
      part: { inline_data: { mime_type: video.mimeType, data: video.buffer.toString('base64') } },
      cleanup: async () => undefined,
    };
  }
  const file = await uploadGeminiFile({
    buffer: video.buffer,
    mimeType: video.mimeType,
    displayName: 'eventmaster-room-walkthrough.mp4',
  });
  return {
    part: { file_data: { mime_type: file.mimeType, file_uri: file.uri } },
    cleanup: () => deleteGeminiFile(file.name),
  };
}

/**
 * Télécharge les images clés côté serveur et les renvoie en data URL.
 * Les images tirées d’une vidéo Cloudinary sont fabriquées au premier appel : OpenAI,
 * qui les télécharge lui-même avec un délai court, abandonnait souvent (« Timeout while
 * downloading »). On les récupère donc nous-mêmes, avec une nouvelle tentative.
 */
export async function loadRoomPlanFramesAsDataUrls(urls: string[]): Promise<string[]> {
  return (await loadRoomPlanFrames(urls)).map((frame) => frame.dataUrl);
}

/** Comme `loadRoomPlanFramesAsDataUrls`, en gardant l’adresse d’origine de chaque image lue. */
export async function loadRoomPlanFrames(urls: string[], side?: number): Promise<Array<{ url: string; dataUrl: string }>> {
  const loadOne = async (url: string): Promise<string | null> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const img = await loadGeminiInlineImage(side ? sizedFrameUrl(url, side) : url, 'Impossible de lire une image de la vidéo.');
        return `data:${img.inline_data.mime_type};base64,${img.inline_data.data}`;
      } catch (error) {
        if (attempt === 1) {
          console.warn('[roomPlanAi] frame skipped:', (error as Error)?.message);
        }
      }
    }
    return null;
  };
  const loaded = await Promise.all(urls.map(async (url) => ({ url, dataUrl: await loadOne(url) })));
  return loaded.filter((frame): frame is { url: string; dataUrl: string } => Boolean(frame.dataUrl));
}

/** Une ligne de l’inventaire vidéo : un type d’objet, compté une seule fois même vu sous plusieurs angles. */
export interface RoomPlanVideoInventoryEntry {
  name: string;
  /** Type du catalogue ; absent pour un objet hors catalogue. */
  kind?: RoomPlanVisionItemKind;
  count: number;
  frames: number[];
}

export function parseRoomPlanVideoInventory(raw: unknown): RoomPlanVideoInventoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomPlanVideoInventoryEntry[] = [];
  for (const entry of raw.slice(0, 40)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const name = asString(row.name, 60) ?? asString(row.label, 60) ?? (typeof row.kind === 'string' ? row.kind : '');
    const kindRaw = typeof row.kind === 'string' ? row.kind.trim() : '';
    const kind = (kindRaw && kindRaw.toLowerCase() !== 'custom' ? normalizeRoomPlanVisionKind(kindRaw) : undefined) ?? homeInventoryKind(name);
    if (!name && !kind) continue;
    const count = Math.round(clamp(asNumber(row.count ?? row.quantity, 1), 0, 80));
    const frames = Array.isArray(row.frames)
      ? row.frames.filter((f): f is number => typeof f === 'number' && Number.isFinite(f)).map((f) => Math.round(f)).slice(0, 12)
      : [];
    out.push({ name: name || String(kind), ...(kind ? { kind } : {}), count, frames });
  }
  return out;
}

/** Sièges : la même banquette peut sortir en « row », « chair » ou « loungeSofa » selon sa taille. */
const VIDEO_SEAT_KINDS = new Set<string>(['row', 'chair', 'loungeSofa']);
/** Ce qui n’est pas un meuble qu’on compte (zones, passages, ouvertures). */
const VIDEO_INVENTORY_EXEMPT_KINDS = new Set<string>(['zone', 'aisle', 'corridor', 'perimeter', 'carpet', 'door', 'entrance', 'decal']);

function videoInventoryFamily(kind: string): string {
  if (VIDEO_SEAT_KINDS.has(kind)) return 'seat';
  return kind === 'coffeeTable' ? 'table' : kind;
}

/**
 * Garde-fou contre les objets inventés ou comptés deux fois : les meubles du plan ne
 * dépassent pas les quantités de l’inventaire que l’IA a dressé image par image.
 * Sans inventaire exploitable, le plan reste tel quel.
 */
export function reconcileRoomPlanItemsWithInventory(
  items: RoomPlanVisionItem[],
  inventory: RoomPlanVideoInventoryEntry[],
): { items: RoomPlanVisionItem[]; duplicates: number; unseen: string[] } {
  const allowed = new Map<string, number>();
  for (const entry of inventory) {
    if (!entry.kind) continue;
    const family = videoInventoryFamily(entry.kind);
    allowed.set(family, (allowed.get(family) ?? 0) + entry.count);
  }
  if (allowed.size === 0) return { items, duplicates: 0, unseen: [] };
  const used = new Map<string, number>();
  const kept: RoomPlanVisionItem[] = [];
  const unseen = new Set<string>();
  let duplicates = 0;
  for (const item of items) {
    if (VIDEO_INVENTORY_EXEMPT_KINDS.has(item.kind)) {
      kept.push(item);
      continue;
    }
    const family = videoInventoryFamily(item.kind);
    const max = allowed.get(family);
    if (max == null) {
      unseen.add(item.label || item.kind);
      continue;
    }
    const count = used.get(family) ?? 0;
    if (count >= max) {
      duplicates += 1;
      continue;
    }
    used.set(family, count + 1);
    kept.push(item);
  }
  return { items: kept, duplicates, unseen: [...unseen] };
}

/** Emprise (coin haut-gauche, en %) telle qu’elle est montrée à l’IA qui vérifie. */
function itemTopLeftBox(item: RoomPlanVisionItem): { x: number; y: number; w?: number; h?: number } {
  if (item.anchor === 'center' && item.w != null && item.h != null) {
    return { x: item.x - item.w / 2, y: item.y - item.h / 2, w: item.w, h: item.h };
  }
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function roomPlanVideoReviewText(input: {
  draft: RoomPlanVisionDraft;
  customObjects: RoomPlanVisionCustomObject[];
  frameUrls: string[];
  inventory: RoomPlanVideoInventoryEntry[];
  frames: number;
  cameras?: RoomPlanVideoCamera[];
}): string {
  const { draft } = input;
  const { widthM, heightM } = draft.canvas;
  const items = draft.items.map((item, index) => {
    const box = itemTopLeftBox(item);
    const size = box.w != null && box.h != null
      ? ` (≈ ${round1((box.w / 100) * widthM)} × ${round1((box.h / 100) * heightM)} m)`
      : '';
    const extras = [
      item.label ? `"${item.label}"` : '',
      `x=${round1(box.x)} y=${round1(box.y)}`,
      box.w != null ? `w=${round1(box.w)}` : '',
      box.h != null ? `h=${round1(box.h)}${size}` : '',
      item.faces ?? sideOfRotation(item.rotation) ? `faces=${item.faces ?? sideOfRotation(item.rotation)}` : '',
      item.rotation && !sideOfRotation(item.rotation) ? `rotation=${item.rotation}` : '',
      item.seats != null ? `seats=${item.seats}` : '',
      item.shape ? `shape=${item.shape}` : '',
      item.homeStyle ? `homeStyle=${item.homeStyle}` : '',
      item.mount ? `mount=${item.mount}` : '',
      item.color ? `color=${item.color}` : '',
    ].filter(Boolean).join(' ');
    return `i${index} ${item.kind} ${extras}`;
  });
  const objects = input.customObjects.map((obj, index) => {
    const frame = input.frameUrls.indexOf(obj.frameUrl);
    const where = frame >= 0
      ? `Image ${frame} box x=${obj.box.x} y=${obj.box.y} w=${obj.box.w} h=${obj.box.h}`
      : 'no frame chosen yet';
    return `c${index} "${obj.name}" ${where}; ${obj.widthM} × ${obj.depthM} m, ${obj.heightM} m high; shape=${obj.shape}; plan x=${round1(obj.x)} y=${round1(obj.y)}`;
  });
  const inventory = input.inventory.map((entry) => `${entry.count} × ${entry.name}${entry.kind ? ` (${entry.kind})` : ' (custom)'}${entry.frames.length ? ` — images ${entry.frames.join(', ')}` : ''}`);
  return `You receive ${input.frames} key frames in chronological order, each preceded by its label ("Image 0" is the first).
${draft.room ? `${roomPlanVideoRoomText({ ...draft, items: [] }, input.cameras ?? [])}

` : `Plan: ${widthM} m wide (x) × ${heightM} m long (y). `}Items: x,y = top-left corner of the floor footprint in % of the plan, w = % of the width, h = % of the length.

INVENTORY WRITTEN BY THE FIRST PASS:
${inventory.length ? inventory.join('\n') : '(none)'}

DRAFT ITEMS:
${items.length ? items.join('\n') : '(none)'}

CUSTOM OBJECTS:
${objects.length ? objects.join('\n') : '(none)'}

Check every item and custom object against the frames, then return the review JSON.`;
}

export interface RoomPlanVideoReviewResult {
  draft: RoomPlanVisionDraft;
  customObjects: RoomPlanVisionCustomObject[];
  removed: number;
  fixed: number;
  added: number;
}

/** Applique la seconde lecture : retire ce qui n’est pas visible, corrige, ajoute les oublis. */
export function applyRoomPlanVideoReview(
  draft: RoomPlanVisionDraft,
  customObjects: RoomPlanVisionCustomObject[],
  rawReview: unknown,
  frameUrls: string[],
): RoomPlanVideoReviewResult {
  const review = unwrapVisionRoot(rawReview);
  const checks = Array.isArray(review.checks) ? review.checks : [];
  const verdicts = new Map<number, Record<string, unknown>>();
  for (const entry of checks) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const match = /^i(\d+)$/.exec(String(row.id ?? '').trim());
    if (match) verdicts.set(Number(match[1]), row);
  }
  let removed = 0;
  let fixed = 0;
  const items: RoomPlanVisionItem[] = [];
  for (const [index, item] of draft.items.entries()) {
    const check = verdicts.get(index);
    const verdict = typeof check?.verdict === 'string' ? check.verdict.toLowerCase() : 'keep';
    if (verdict === 'remove') {
      removed += 1;
      continue;
    }
    const fix = verdict === 'fix' && check?.fix && typeof check.fix === 'object'
      ? (check.fix as Record<string, unknown>)
      : null;
    const seenIn = readFrameRefs(check?.frames, frameUrls.length);
    if (!fix) {
      items.push(seenIn.length ? { ...item, frames: seenIn } : item);
      continue;
    }
    const next: RoomPlanVisionItem = { ...item, ...(seenIn.length ? { frames: seenIn } : {}) };
    const kind = normalizeRoomPlanVisionKind(fix.kind);
    if (kind) next.kind = kind;
    // Reclassé en canapé : son côté devient un angle, comme pour les autres canapés.
    if (next.faces) applyItemFacing(next, next.faces);
    if (next.kind === 'homeFurniture') {
      next.homeStyle = readHomeStyle(fix.homeStyle, fix.label, fix.kind) ?? next.homeStyle ?? readHomeStyle(undefined, item.label);
      // Meuble de maison sans modèle connu : la catégorie d’origine reste la bonne.
      if (!next.homeStyle) next.kind = item.kind;
    }
    if (next.kind !== 'homeFurniture') delete next.homeStyle;
    if (next.kind === 'screen') {
      next.mount = readScreenMount(fix.mount) ?? next.mount;
      if (typeof fix.powered === 'boolean') next.powered = fix.powered;
    }
    if (['x', 'y', 'w', 'h'].some((key) => fix[key] != null)) {
      const box = itemTopLeftBox(item);
      next.x = clampPct(fix.x, box.x);
      next.y = clampPct(fix.y, box.y);
      if (fix.w != null || box.w != null) next.w = clampPct(fix.w, box.w ?? 5);
      if (fix.h != null || box.h != null) next.h = clampPct(fix.h, box.h ?? 5);
      next.anchor = 'box';
    }
    if (fix.rotation != null) next.rotation = Math.round(halfTurn(asNumber(fix.rotation, 0)));
    applyItemFacing(next, fix.faces);
    if (fix.seats != null) next.seats = Math.round(clamp(asNumber(fix.seats, next.seats ?? 4), 1, 40));
    const label = asString(fix.label, 40);
    if (label) next.label = label;
    const shape = resolveTableShape(fix.shape);
    if (shape) next.shape = shape;
    const color = parseHexColor(fix.color);
    if (color) next.color = color;
    readSeatAndBarLook(next, fix);
    if (fix.certainty != null) {
      const c = asNumber(fix.certainty, 1);
      next.certainty = Math.round(clamp(c > 1.5 ? c / 100 : c, 0, 1) * 100) / 100;
    }
    const alternative = normalizeRoomPlanVisionKind(fix.alternativeKind ?? fix.alternative);
    if (alternative && alternative !== next.kind) next.alternativeKind = alternative;
    else if (kind && next.alternativeKind === kind) delete next.alternativeKind;
    const doubt = asString(fix.doubt, 90);
    if (doubt) next.doubt = doubt;
    items.push(next);
    fixed += 1;
  }

  const missingRaw = Array.isArray(review.missing) ? review.missing.slice(0, 6) : [];
  const added = missingRaw.length
    ? parseRoomPlanVisionDraft({ items: missingRaw, canvas: draft.canvas }, draft.canvas).items
      .filter((item) => draft.scope !== 'architecture' || VIDEO_STRUCTURE_KINDS.has(item.kind))
      .slice(0, Math.max(0, ROOM_PLAN_VISION_ITEM_MAX - items.length))
    : [];
  items.push(...added);

  const objectChecks = new Map<number, Record<string, unknown>>();
  for (const entry of Array.isArray(review.customObjects) ? review.customObjects : []) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const match = /^c(\d+)$/.exec(String(row.id ?? '').trim());
    if (match) objectChecks.set(Number(match[1]), row);
  }
  const objects: RoomPlanVisionCustomObject[] = [];
  for (const [index, obj] of customObjects.entries()) {
    const check = objectChecks.get(index);
    if (!check) {
      objects.push(obj);
      continue;
    }
    if (String(check.verdict ?? '').toLowerCase() === 'remove') {
      removed += 1;
      continue;
    }
    const frame = typeof check.frame === 'number' && Number.isFinite(check.frame) ? Math.round(check.frame) : -1;
    const frameUrl = frame >= 0 && frame < frameUrls.length ? frameUrls[frame] : obj.frameUrl;
    // Un nouveau cadre n’a de sens que sur l’image qu’il désigne.
    const box = check.box && typeof check.box === 'object' && (frame >= 0 || frameUrl === obj.frameUrl)
      ? check.box
      : obj.box;
    // Le contour d’origine ne vaut que pour son image : on le garde seulement si l’image ne change pas.
    const outline = check.outline ?? (frameUrl === obj.frameUrl ? obj.outline : undefined);
    const [refined] = parseRoomPlanCustomObjects([{
      ...obj,
      box,
      outline,
      shape: typeof check.shape === 'string' ? check.shape : obj.shape,
      widthM: check.widthM ?? obj.widthM,
      depthM: check.depthM ?? obj.depthM,
      heightM: check.heightM ?? obj.heightM,
    }], () => frameUrl);
    objects.push(refined ?? obj);
  }

  return { draft: { ...draft, items }, customObjects: objects, removed, fixed, added: added.length };
}

type MeterBox = { x0: number; y0: number; x1: number; y1: number };

function itemMeterBox(item: RoomPlanVisionItem, canvas: { widthM: number; heightM: number }): MeterBox | null {
  const box = itemTopLeftBox(item);
  if (box.w == null || box.h == null) return null;
  const x0 = (box.x / 100) * canvas.widthM;
  const y0 = (box.y / 100) * canvas.heightM;
  return { x0, y0, x1: x0 + (box.w / 100) * canvas.widthM, y1: y0 + (box.h / 100) * canvas.heightM };
}

/** Un dos à moins de cette distance d’un mur dit déjà le sens de l’objet. */
const BACK_TO_WALL_M = 0.25;

/**
 * Sens vus dans les images, reportés sur le plan. Une image suffit pour retourner un meuble posé à l’envers ;
 * pour un quart de tour, deux images doivent le dire. Un meuble déjà adossé à un mur garde son sens.
 */
export function applyVideoOrientation(
  draft: RoomPlanVisionDraft,
  orientations: RoomPlanVideoOrientation[],
): { draft: RoomPlanVisionDraft; turned: number } {
  const { widthM, heightM } = draft.canvas;
  const room = videoRoomRect(draft);
  const seen = new Map(orientations.map((orientation) => [orientation.index, orientation]));
  let turned = 0;
  const items = draft.items.map((item, index) => {
    const view = seen.get(index);
    const now = item.faces ?? sideOfRotation(item.rotation);
    if (!view || view.side === now || (item.rotation != null && !sideOfRotation(item.rotation))) return item;
    const box = itemMeterBox(item, draft.canvas);
    const flipped = now && view.side === oppositeSide(now);
    if (now && !flipped && view.votes < 2) return item;
    if (now && box) {
      const back = {
        top: box.y0 - room.y0,
        left: box.x0 - room.x0,
        bottom: room.y1 - box.y1,
        right: room.x1 - box.x1,
      }[oppositeSide(now)];
      if (back <= BACK_TO_WALL_M) return item;
    }
    const next = { ...item };
    // Quart de tour : largeur et profondeur s’échangent autour du centre.
    if (now && !flipped && box) {
      const w = Math.min(box.y1 - box.y0, widthM);
      const h = Math.min(box.x1 - box.x0, heightM);
      next.x = round1((clamp((box.x0 + box.x1 - w) / 2, 0, widthM - w) / widthM) * 100);
      next.y = round1((clamp((box.y0 + box.y1 - h) / 2, 0, heightM - h) / heightM) * 100);
      next.w = round1((w / widthM) * 100);
      next.h = round1((h / heightM) * 100);
      next.anchor = 'box';
    }
    applyItemFacing(next, view.side);
    if (now) turned += 1;
    return next;
  });
  return { draft: { ...draft, items }, turned };
}

/** Le brouillon décrit en mètres, par le centre et face à l’objet : l’unité des consignes « steps » et « lean ». */
function videoPieces(draft: RoomPlanVisionDraft): RoomPlanVideoPiece[] {
  return draft.items.map((item, index) => {
    const box = itemMeterBox(item, draft.canvas);
    const faces = item.faces ?? sideOfRotation(item.rotation);
    const sideways = faces === 'left' || faces === 'right';
    const [w, h] = box ? [box.x1 - box.x0, box.y1 - box.y0] : [undefined, undefined];
    return {
      id: `i${index}`,
      kind: item.kind,
      label: item.label,
      x: box ? (box.x0 + box.x1) / 2 : (item.x / 100) * draft.canvas.widthM,
      y: box ? (box.y0 + box.y1) / 2 : (item.y / 100) * draft.canvas.heightM,
      widthM: sideways ? h : w,
      depthM: sideways ? w : h,
      faces,
      frames: item.frames,
      notes: [
        item.homeStyle ? `homeStyle ${item.homeStyle}` : '',
        item.seats != null ? `${item.seats} seats` : '',
        item.mount ? `mount ${item.mount}` : '',
        item.color ?? '',
      ].filter(Boolean),
    };
  });
}

/** Un objet découpé dans la vidéo, décrit pour la relecture ; son cadre suit l’unité que l’IA sait lire. */
function customObjectText(
  object: RoomPlanVisionCustomObject,
  index: number,
  canvas: { widthM: number; heightM: number },
  frameUrls: string[],
  sizes?: Array<{ width: number; height: number } | null>,
): string {
  const frame = frameUrls.indexOf(object.frameUrl);
  const size = sizes?.[frame];
  const { box } = object;
  const cut = size
    ? `x=${Math.round(box.x * size.width)} y=${Math.round(box.y * size.height)} w=${Math.round(box.w * size.width)} h=${Math.round(box.h * size.height)} px`
    : `x=${box.x} y=${box.y} w=${box.w} h=${box.h}`;
  const centre = [
    Math.round((object.x + (object.w ?? 0) / 2) * canvas.widthM) / 100,
    Math.round((object.y + (object.h ?? 0) / 2) * canvas.heightM) / 100,
  ];
  return `c${index} "${object.name}" centre (${centre.join(', ')}), ${object.widthM} × ${object.depthM} m, ${object.heightM} m high, shape ${object.shape}, ${frame >= 0 ? `Image ${frame} box ${cut}` : 'no frame chosen yet'}`;
}

/** Écart bord à bord (m) entre deux emprises ; 0 si elles se touchent. */
function meterGap(a: MeterBox, b: MeterBox): number {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

function meterOverlap(a: MeterBox, b: MeterBox): boolean {
  return a.x0 < b.x1 - 0.02 && b.x0 < a.x1 - 0.02 && a.y0 < b.y1 - 0.02 && b.y0 < a.y1 - 0.02;
}

const LOW_TABLE_LABEL = /basse|coffee|low|salon|lounge/i;
/** Au-dessous de cette largeur, un siège de salon est un fauteuil (une place), pas un canapé. */
const LOUNGE_ARMCHAIR_MAX_M = 1.2;
/** Deux sièges de salon à moins de cet écart, côte à côte, forment une même rangée (fauteuils attachés). */
const LOUNGE_SEAT_JOIN_M = 0.8;
/** Distance entre un canapé et la table basse qu’il entoure, dans un salon réel. */
const LOUNGE_SOFA_GAP_M = 0.45;

/**
 * Coin salon vu en vidéo : une table entourée de canapés (sans chaises) est une table basse,
 * et les canapés que l’IA a posés trop loin sont rapprochés de leur table, comme dans la vidéo.
 */
export function arrangeVideoLounge(
  items: RoomPlanVisionItem[],
  canvas: { widthM: number; heightM: number },
): { items: RoomPlanVisionItem[]; converted: number; moved: number; turned: number; joined: number } {
  const next = items.map((item) => ({ ...item }));
  const boxes = next.map((item) => itemMeterBox(item, canvas));
  let converted = 0;
  let moved = 0;

  for (const [index, item] of next.entries()) {
    if (item.kind !== 'table') continue;
    const box = boxes[index];
    if (!box) continue;
    const near = (kind: string, maxGap: number) => next.some((other, j) => (
      j !== index && other.kind === kind && boxes[j] && meterGap(box, boxes[j]!) <= maxGap
    ));
    const lowByLabel = Boolean(item.label && LOW_TABLE_LABEL.test(item.label));
    // Une nappe ou des chaises décrites : on y mange, même à côté d’une banquette.
    const dining = item.surface === 'linen' || Boolean(item.chairStyle || item.chairColor);
    // Une table collée à une banquette est une table de restaurant, même si un canapé est dans la salle.
    const atBanquette = near('row', 0.5);
    if (lowByLabel || (!dining && near('loungeSofa', 1.5) && !near('chair', 1.5) && !atBanquette)) {
      next[index] = { ...item, kind: 'coffeeTable' };
      delete next[index].seats;
      delete next[index].chairStyle;
      converted += 1;
    }
  }

  const writeBox = (index: number, box: MeterBox, extra: Partial<RoomPlanVisionItem> = {}) => {
    boxes[index] = box;
    next[index] = {
      ...next[index],
      ...extra,
      x: Math.round((box.x0 / canvas.widthM) * 1000) / 10,
      y: Math.round((box.y0 / canvas.heightM) * 1000) / 10,
      w: Math.round(((box.x1 - box.x0) / canvas.widthM) * 1000) / 10,
      h: Math.round(((box.y1 - box.y0) / canvas.heightM) * 1000) / 10,
      anchor: 'box',
    };
  };
  const shift = (box: MeterBox, dx: number, dy: number): MeterBox => ({ x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy });
  const unionBox = (members: number[]): MeterBox => members.reduce<MeterBox>((acc, i) => ({
    x0: Math.min(acc.x0, boxes[i]!.x0), y0: Math.min(acc.y0, boxes[i]!.y0),
    x1: Math.max(acc.x1, boxes[i]!.x1), y1: Math.max(acc.y1, boxes[i]!.y1),
  }), { ...boxes[members[0]]! });
  const collidesOutside = (members: number[], candidate: MeterBox[]) => candidate.some((box) => boxes.some((other, j) => (
    other && !members.includes(j) && meterOverlap(box, other)
  )));

  // 1) Sièges posés côte à côte (fauteuils d’une même rangée) : un seul groupe, collés et alignés.
  const seats = next.map((item, i) => (item.kind === 'loungeSofa' && boxes[i] ? i : -1)).filter((i) => i >= 0);
  const parent = new Map<number, number>(seats.map((i) => [i, i]));
  const root = (i: number): number => (parent.get(i) === i ? i : root(parent.get(i)!));
  const axisOf = new Map<number, 'x' | 'y'>();
  const overlapShare = (a0: number, a1: number, b0: number, b1: number) => (
    Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(0.01, Math.min(a1 - a0, b1 - b0))
  );
  // Dos à dos (l’un regarde à l’opposé de l’autre), ce sont deux banquettes, pas une rangée.
  const backToBack = (a: number, b: number) => {
    const ra = next[a].rotation;
    const rb = next[b].rotation;
    return ra != null && rb != null && Math.abs((((ra - rb) % 360) + 360) % 360 - 180) < 30;
  };
  // Une rangée suit le long côté de ses canapés : deux rangs l’un derrière l’autre ou un angle n’en sont pas une.
  const flat = (box: MeterBox) => box.x1 - box.x0 > (box.y1 - box.y0) * 1.2;
  const tall = (box: MeterBox) => box.y1 - box.y0 > (box.x1 - box.x0) * 1.2;
  for (const a of seats) {
    for (const b of seats) {
      if (b <= a || backToBack(a, b)) continue;
      const A = boxes[a]!;
      const B = boxes[b]!;
      if (meterGap(A, B) > LOUNGE_SEAT_JOIN_M) continue;
      // Côte à côte le long de x (mêmes y) ou le long de y (mêmes x).
      const axis = overlapShare(A.y0, A.y1, B.y0, B.y1) >= 0.5 ? 'x' : overlapShare(A.x0, A.x1, B.x0, B.x1) >= 0.5 ? 'y' : null;
      if (!axis || (axis === 'y' ? flat(A) || flat(B) : tall(A) || tall(B))) continue;
      const ra = root(a);
      const rb = root(b);
      const known = axisOf.get(ra) ?? axisOf.get(rb);
      if (known && known !== axis) continue;
      parent.set(rb, ra);
      axisOf.set(ra, axis);
    }
  }
  const groups = new Map<number, number[]>();
  for (const i of seats) groups.set(root(i), [...(groups.get(root(i)) ?? []), i]);
  let joined = 0;
  for (const [key, members] of groups) {
    const axis = axisOf.get(key);
    if (members.length < 2 || !axis) continue;
    const before = unionBox(members);
    const sorted = [...members].sort((a, b) => (axis === 'x' ? boxes[a]!.x0 - boxes[b]!.x0 : boxes[a]!.y0 - boxes[b]!.y0));
    const along = (i: number) => (axis === 'x' ? boxes[i]!.x1 - boxes[i]!.x0 : boxes[i]!.y1 - boxes[i]!.y0);
    const across = (i: number) => (axis === 'x' ? boxes[i]!.y1 - boxes[i]!.y0 : boxes[i]!.x1 - boxes[i]!.x0);
    const total = sorted.reduce((sum, i) => sum + along(i), 0);
    const mid = axis === 'x' ? (before.x0 + before.x1) / 2 : (before.y0 + before.y1) / 2;
    const line = sorted.reduce((sum, i) => sum + (axis === 'x' ? (boxes[i]!.y0 + boxes[i]!.y1) / 2 : (boxes[i]!.x0 + boxes[i]!.x1) / 2), 0) / sorted.length;
    let cursor = mid - total / 2;
    const packed = sorted.map((i) => {
      const a0 = cursor;
      cursor += along(i);
      const c0 = line - across(i) / 2;
      return axis === 'x'
        ? { x0: a0, x1: a0 + along(i), y0: c0, y1: c0 + across(i) }
        : { y0: a0, y1: a0 + along(i), x0: c0, x1: c0 + across(i) };
    });
    if (collidesOutside(members, packed)) continue;
    // Même orientation pour toute la rangée (celle du premier siège orienté, sinon aucune).
    const rotation = sorted.map((i) => next[i].rotation).find((r) => r != null);
    sorted.forEach((i, k) => writeBox(i, packed[k], rotation != null ? { rotation } : {}));
    joined += members.length;
  }

  const tables = next.map((item, i) => (item.kind === 'coffeeTable' && boxes[i] ? i : -1)).filter((i) => i >= 0);
  if (tables.length === 0) return { items: next, converted, moved, turned: 0, joined };

  // 2) Chaque groupe (ou siège seul) se rapproche de sa table basse et la regarde.
  let turned = 0;
  // Deux passes : un canapé bloqué par son voisin au premier passage se recale au second.
  const movedSeats = new Set<number>();
  for (let pass = 0; pass < 2; pass += 1) for (const members of groups.values()) {
    let box = unionBox(members);
    // La table du siège est celle qu’il a EN FACE (recouvrement sur un axe), la plus proche ;
    // une table seulement en diagonale ne compte qu’à défaut, et ne sert pas à l’orienter.
    const facingShare = (t: number) => {
      const b = boxes[t]!;
      const along = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(0.01, Math.min(a1 - a0, b1 - b0));
      return Math.max(along(box.x0, box.x1, b.x0, b.x1), along(box.y0, box.y1, b.y0, b.y1));
    };
    let best = -1;
    let bestScore = Infinity;
    for (const t of tables) {
      const share = facingShare(t);
      // 1 m de pénalité sans vis-à-vis, et un vis-à-vis franc l’emporte à écart égal.
      const score = meterGap(box, boxes[t]!) + (share > 0.05 ? 0 : 1) - share * 0.2;
      if (score < bestScore) { best = t; bestScore = score; }
    }
    const bestGap = best >= 0 ? meterGap(box, boxes[best]!) : Infinity;
    if (best < 0 || bestGap > 4) continue;
    const table = boxes[best]!;
    const overlapX = box.x0 < table.x1 - 0.05 && table.x0 < box.x1 - 0.05;
    const overlapY = box.y0 < table.y1 - 0.05 && table.y0 < box.y1 - 0.05;
    let side: 'above' | 'below' | 'left' | 'right' | null = null;
    if (overlapX && !overlapY) side = box.y1 <= table.y0 + 0.01 ? 'above' : 'below';
    else if (overlapY && !overlapX) side = box.x1 <= table.x0 + 0.01 ? 'left' : 'right';
    if (!side) continue; // en diagonale : on ne devine pas de quel côté il va
    // Un autre siège se trouve entre lui et la table : elle appartient à ce voisin (banquettes dos à dos).
    const between: MeterBox = side === 'above' || side === 'below'
      ? { x0: Math.max(box.x0, table.x0), x1: Math.min(box.x1, table.x1), y0: Math.min(box.y1, table.y1), y1: Math.max(box.y0, table.y0) }
      : { y0: Math.max(box.y0, table.y0), y1: Math.min(box.y1, table.y1), x0: Math.min(box.x1, table.x1), x1: Math.max(box.x0, table.x0) };
    if (seats.some((i) => !members.includes(i) && meterOverlap(between, boxes[i]!))) continue;
    // Un canapé fait face au milieu de sa table basse : l’IA le décale souvent d’un demi-canapé.
    {
      const horizontal = side === 'above' || side === 'below';
      const offset = horizontal
        ? (table.x0 + table.x1) / 2 - (box.x0 + box.x1) / 2
        : (table.y0 + table.y1) / 2 - (box.y0 + box.y1) / 2;
      const seatSpan = horizontal ? box.x1 - box.x0 : box.y1 - box.y0;
      const tableSpan = horizontal ? table.x1 - table.x0 : table.y1 - table.y0;
      if (Math.abs(offset) > 0.25 && tableSpan <= seatSpan + 0.2) {
        const target = members.map((i) => shift(boxes[i]!, horizontal ? offset : 0, horizontal ? 0 : offset));
        if (!collidesOutside(members, target)) {
          members.forEach((i, k) => writeBox(i, target[k]));
          box = unionBox(members);
          members.forEach((i) => movedSeats.add(i));
        }
      }
    }
    if (bestGap > 0.7) {
      const dx = side === 'left' ? table.x0 - LOUNGE_SOFA_GAP_M - box.x1 : side === 'right' ? table.x1 + LOUNGE_SOFA_GAP_M - box.x0 : 0;
      const dy = side === 'above' ? table.y0 - LOUNGE_SOFA_GAP_M - box.y1 : side === 'below' ? table.y1 + LOUNGE_SOFA_GAP_M - box.y0 : 0;
      const target = members.map((i) => shift(boxes[i]!, dx, dy));
      if (!collidesOutside(members, target)) {
        members.forEach((i, k) => writeBox(i, target[k]));
        box = unionBox(members);
        members.forEach((i) => movedSeats.add(i));
      }
    }
    if (meterGap(box, table) > 1.5) continue;
    // Face avant = +y local : au-dessus de la table 0°, en dessous 180°, à gauche 90°, à droite 270°.
    const rotation = side === 'above' ? 0 : side === 'below' ? 180 : side === 'left' ? 90 : 270;
    const sideways = side === 'left' || side === 'right';
    if (members.some((i) => (sideways ? flat(boxes[i]!) : tall(boxes[i]!)))) {
      // Emprise en travers de son orientation : le canapé pivote, long côté vers la table, sans s’en éloigner.
      const order = [...members].sort((a, b) => (sideways ? boxes[a]!.y0 - boxes[b]!.y0 : boxes[a]!.x0 - boxes[b]!.x0));
      const sizes = order.map((i) => {
        const b = boxes[i]!;
        const [u, v] = [b.x1 - b.x0, b.y1 - b.y0];
        return { long: Math.max(u, v), deep: Math.min(u, v) };
      });
      const total = sizes.reduce((sum, size) => sum + size.long, 0);
      let cursor = (sideways ? (box.y0 + box.y1) / 2 : (box.x0 + box.x1) / 2) - total / 2;
      const pivoted = sizes.map(({ long, deep }) => {
        const from = cursor;
        cursor += long;
        if (side === 'left') return { x0: box.x1 - deep, x1: box.x1, y0: from, y1: from + long };
        if (side === 'right') return { x0: box.x0, x1: box.x0 + deep, y0: from, y1: from + long };
        return side === 'above'
          ? { x0: from, x1: from + long, y0: box.y1 - deep, y1: box.y1 }
          : { x0: from, x1: from + long, y0: box.y0, y1: box.y0 + deep };
      });
      // Pas la place de pivoter : il garde l’emprise et le sens lus dans la vidéo.
      if (collidesOutside(members, pivoted)) continue;
      order.forEach((i, k) => writeBox(i, pivoted[k]));
    }
    for (const i of members) {
      if (next[i].rotation === rotation) continue;
      next[i] = { ...next[i], rotation };
      turned += 1;
    }
  }
  moved += movedSeats.size;
  return { items: next, converted, moved, turned, joined };
}

const BANQUETTE_LABEL = /banquette|banc|bench|booth|box|alc[oô]ve|canap|sofa|m[ée]ridienne/i;

/**
 * Banquette de restaurant filmée : un seul siège continu avec dossier, à sa vraie longueur et
 * dans sa couleur, et non une rangée de chaises de réception. Elle regarde ses tables,
 * ou, sans table, tourne le dos au mur le plus proche.
 */
export function videoBanquettesAsSofas(
  draft: Pick<RoomPlanVisionDraft, 'canvas' | 'outline' | 'walls' | 'items'>,
): { items: RoomPlanVisionItem[]; converted: number } {
  const canvas = draft.canvas;
  const room = videoRoomRect(draft);
  const boxes = draft.items.map((item) => itemMeterBox(item, canvas));
  let converted = 0;
  const items = draft.items.map((item, index) => {
    const box = boxes[index];
    if (item.kind !== 'row' || !box || (item.label && !BANQUETTE_LABEL.test(item.label))) return item;
    // Gradins et rangées de théâtre restent des rangées.
    if ((item.tier ?? 0) > 0) return item;
    const horizontal = box.x1 - box.x0 >= box.y1 - box.y0;
    const mid = horizontal ? (box.y0 + box.y1) / 2 : (box.x0 + box.x1) / 2;
    // Tables servies par la banquette : en face d’elle, à moins de 1,5 m.
    const sides = draft.items.flatMap((other, j) => {
      const b = boxes[j];
      if (!b || (other.kind !== 'table' && other.kind !== 'coffeeTable') || meterGap(box, b) > 1.5) return [];
      const facing = horizontal ? b.x0 < box.x1 && box.x0 < b.x1 : b.y0 < box.y1 && box.y0 < b.y1;
      if (!facing) return [];
      const c = horizontal ? (b.y0 + b.y1) / 2 : (b.x0 + b.x1) / 2;
      return [c > mid ? 1 : -1];
    });
    const towardTables = sides.reduce((sum, side) => sum + side, 0);
    const towardRoom = horizontal
      ? (box.y0 - room.y0 <= room.y1 - box.y1 ? 1 : -1)
      : (box.x0 - room.x0 <= room.x1 - box.x1 ? 1 : -1);
    const facing = towardTables !== 0 ? Math.sign(towardTables) : towardRoom;
    // Face avant = +y local : vers le bas 0°, vers le haut 180°, vers la droite 90°, vers la gauche 270°.
    const rotation = horizontal ? (facing > 0 ? 0 : 180) : (facing > 0 ? 90 : 270);
    converted += 1;
    const next: RoomPlanVisionItem = { ...item, kind: 'loungeSofa', rotation, label: item.label || 'Banquette' };
    delete next.faces;
    delete next.seats;
    delete next.chairStyle;
    return next;
  });
  return { items, converted };
}

/** Objets posés au sol qui ne peuvent pas se chevaucher (les revêtements, zones et luminaires suspendus en sont exclus). */
const VIDEO_SOLID_KINDS = new Set<RoomPlanVisionItemKind>([
  'table', 'row', 'chair', 'loungeSofa', 'coffeeTable', 'bar', 'buffet', 'column', 'partition', 'podium',
  'djBooth', 'instrument', 'pedestal', 'fountain', 'orderCounter', 'pickupCounter', 'pizzaOven', 'kitchenLine',
  'displayCase', 'stylingStation', 'washBasin', 'condimentStation', 'car', 'homeFurniture',
]);
/** Objets qui, dans une salle réelle, se posent contre le mur quand ils en sont tout près. */
const VIDEO_WALL_KINDS = new Set<RoomPlanVisionItemKind>([
  'loungeSofa', 'row', 'bar', 'buffet', 'displayCase', 'kitchenLine', 'orderCounter', 'pickupCounter',
  'condimentStation', 'washBasin', 'stylingStation', 'pizzaOven', 'homeFurniture',
]);
/** Éléments fixes du bâtiment : on déplace l’autre objet plutôt qu’eux. */
const VIDEO_FIXED_KINDS = new Set<RoomPlanVisionItemKind>(['column', 'bar', 'kitchenLine', 'pizzaOven']);
/** Un objet à moins de cet écart d’un mur y est adossé (l’IA estime mal les derniers décimètres). */
const VIDEO_WALL_SNAP_M = 0.6;
/** Meuble de coin déjà adossé : l’autre mur ne l’attire que s’il le touche presque. */
const VIDEO_CORNER_SNAP_M = 0.4;
/** Objets plus proches que cet écart : un même ensemble (banquette + tables, salon), déplacé d’un bloc. */
const VIDEO_CLUSTER_GAP_M = 0.5;
const VIDEO_LOUNGE_CLUSTER_GAP_M = 1.0;
/** Tables d’une même rangée : centres à moins de cet écart de la même ligne. */
const VIDEO_ROW_LINE_M = 0.4;
const VIDEO_ROW_MAX_GAP_M = 3.5;

type RoomRect = { x0: number; y0: number; x1: number; y1: number };

/** Demi-épaisseur d’un mur plein dans l’éditeur (20 cm). */
const HALF_WALL_M = 0.1;

/** Un mur est tracé par son axe : un canapé adossé s’arrête à sa face, pas au milieu de la maçonnerie. */
function insideWallFaces(rect: RoomRect, draft: Pick<RoomPlanVisionDraft, 'canvas' | 'walls'>): RoomRect {
  const next = { ...rect };
  for (const wall of draft.walls) {
    if (wall.type && wall.type !== 'wall') continue;
    const a = { x: (wall.start.x / 100) * draft.canvas.widthM, y: (wall.start.y / 100) * draft.canvas.heightM };
    const b = { x: (wall.end.x / 100) * draft.canvas.widthM, y: (wall.end.y / 100) * draft.canvas.heightM };
    const onLine = (p: number, q: number, line: number) => Math.abs(p - line) < 0.05 && Math.abs(q - line) < 0.05;
    if (onLine(a.x, b.x, rect.x0)) next.x0 = rect.x0 + HALF_WALL_M;
    if (onLine(a.x, b.x, rect.x1)) next.x1 = rect.x1 - HALF_WALL_M;
    if (onLine(a.y, b.y, rect.y0)) next.y0 = rect.y0 + HALF_WALL_M;
    if (onLine(a.y, b.y, rect.y1)) next.y1 = rect.y1 - HALF_WALL_M;
  }
  return next;
}

/** Murs de la salle en mètres : enveloppe des murs dessinés, sinon contour de la pièce. */
function videoRoomRect(draft: Pick<RoomPlanVisionDraft, 'canvas' | 'outline' | 'walls'>): RoomRect {
  const { widthM, heightM } = draft.canvas;
  const toM = (x: number, y: number) => ({ x: (x / 100) * widthM, y: (y / 100) * heightM });
  const points = (draft.walls || []).flatMap((wall) => [toM(wall.start.x, wall.start.y), toM(wall.end.x, wall.end.y)]);
  if ((draft.walls || []).length >= 3) {
    const rect = {
      x0: Math.min(...points.map((p) => p.x)), y0: Math.min(...points.map((p) => p.y)),
      x1: Math.max(...points.map((p) => p.x)), y1: Math.max(...points.map((p) => p.y)),
    };
    if (rect.x1 - rect.x0 >= 2 && rect.y1 - rect.y0 >= 2) return insideWallFaces(rect, draft);
  }
  const o = draft.outline;
  if (o && o.w >= 5 && o.h >= 5) {
    const a = toM(o.x, o.y);
    const b = toM(Math.min(100, o.x + o.w), Math.min(100, o.y + o.h));
    if (b.x - a.x >= 2 && b.y - a.y >= 2) return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  }
  return { x0: 0, y0: 0, x1: widthM, y1: heightM };
}

/**
 * Espacements et emplacements fidèles à la vidéo, en mètres réels :
 * objets ramenés dans la salle, adossés au mur quand ils en sont tout près (avec leur ensemble),
 * tables d’une même rangée alignées à intervalles réguliers, chevauchements supprimés.
 */
export function arrangeVideoSpacing(
  draft: Pick<RoomPlanVisionDraft, 'canvas' | 'outline' | 'walls' | 'items'>,
): { items: RoomPlanVisionItem[]; inside: number; walled: number; aligned: number; separated: number } {
  const canvas = draft.canvas;
  const room = videoRoomRect(draft);
  const next = draft.items.map((item) => ({ ...item }));
  const boxes = next.map((item) => (VIDEO_SOLID_KINDS.has(item.kind) ? itemMeterBox(item, canvas) : null));
  const solid = boxes.map((box, i) => (box ? i : -1)).filter((i) => i >= 0);
  const touched = new Set<number>();
  const shift = (box: MeterBox, dx: number, dy: number): MeterBox => ({ x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy });
  const insideRoom = (box: MeterBox) => box.x0 >= room.x0 - 0.01 && box.y0 >= room.y0 - 0.01 && box.x1 <= room.x1 + 0.01 && box.y1 <= room.y1 + 0.01;
  /** Chaises autour d’une table, tabourets au bar : ils se recouvrent normalement. */
  const mayOverlap = (a: number, b: number) => {
    const ka = next[a].kind;
    const kb = next[b].kind;
    const seat = (k: string) => k === 'chair';
    const host = (k: string) => k === 'table' || k === 'bar' || k === 'coffeeTable' || k === 'podium';
    return (seat(ka) && host(kb)) || (seat(kb) && host(ka));
  };
  const collides = (members: number[], moved: MeterBox[]) => moved.some((box, k) => solid.some((j) => (
    !members.includes(j) && !mayOverlap(members[k], j) && meterOverlap(box, boxes[j]!)
  )));
  const write = (index: number, box: MeterBox, extra: Partial<RoomPlanVisionItem> = {}) => {
    boxes[index] = box;
    touched.add(index);
    next[index] = {
      ...next[index],
      ...extra,
      x: Math.round((box.x0 / canvas.widthM) * 1000) / 10,
      y: Math.round((box.y0 / canvas.heightM) * 1000) / 10,
      w: Math.round(((box.x1 - box.x0) / canvas.widthM) * 1000) / 10,
      h: Math.round(((box.y1 - box.y0) / canvas.heightM) * 1000) / 10,
      anchor: 'box',
    };
  };

  // 1) Rien ne dépasse des murs.
  let inside = 0;
  for (const i of solid) {
    const box = boxes[i]!;
    if (insideRoom(box)) continue;
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    const x0 = w >= room.x1 - room.x0 ? (room.x0 + room.x1 - w) / 2 : clamp(box.x0, room.x0, room.x1 - w);
    const y0 = h >= room.y1 - room.y0 ? (room.y0 + room.y1 - h) / 2 : clamp(box.y0, room.y0, room.y1 - h);
    write(i, { x0, y0, x1: x0 + w, y1: y0 + h });
    inside += 1;
  }

  // 2) Ensembles : objets qui se touchent presque (banquette + ses tables, canapés + table basse).
  const parent = new Map<number, number>(solid.map((i) => [i, i]));
  const root = (i: number): number => (parent.get(i) === i ? i : root(parent.get(i)!));
  const lounge = (k: string) => k === 'loungeSofa' || k === 'coffeeTable';
  for (const a of solid) {
    for (const b of solid) {
      if (b <= a) continue;
      const limit = lounge(next[a].kind) && lounge(next[b].kind) ? VIDEO_LOUNGE_CLUSTER_GAP_M : VIDEO_CLUSTER_GAP_M;
      if (meterGap(boxes[a]!, boxes[b]!) <= limit) parent.set(root(b), root(a));
    }
  }
  const clusters = new Map<number, number[]>();
  for (const i of solid) clusters.set(root(i), [...(clusters.get(root(i)) ?? []), i]);

  // 3) Adossé au mur : l’objet le plus proche d’un mur s’y colle, et tout son ensemble le suit.
  // Un lit ou une armoire de coin touche deux murs : un second tour règle l’autre côté.
  let walled = 0;
  const corners = [...clusters.values()].filter((members) => members.some((i) => next[i].kind === 'homeFurniture'));
  const snapped = new Map<number[], 'x' | 'y'>();
  for (const members of [...clusters.values(), ...corners]) {
    const done = snapped.get(members);
    let best: { i: number; side: 'top' | 'bottom' | 'left' | 'right'; gap: number } | null = null;
    for (const i of members) {
      if (!VIDEO_WALL_KINDS.has(next[i].kind)) continue;
      const box = boxes[i]!;
      const wide = box.x1 - box.x0;
      const deep = box.y1 - box.y0;
      // Un canapé ou une banquette s’adosse par son long côté.
      const lengthwise = next[i].kind === 'loungeSofa' || next[i].kind === 'row' || (next[i].kind === 'homeFurniture' && !isHomeBed(next[i]));
      const square = Math.max(wide, deep) / Math.max(0.01, Math.min(wide, deep)) < 1.25;
      const sides = [
        { side: 'top' as const, gap: box.y0 - room.y0, ok: !lengthwise || square || wide >= deep },
        { side: 'bottom' as const, gap: room.y1 - box.y1, ok: !lengthwise || square || wide >= deep },
        { side: 'left' as const, gap: box.x0 - room.x0, ok: !lengthwise || square || deep >= wide },
        { side: 'right' as const, gap: room.x1 - box.x1, ok: !lengthwise || square || deep >= wide },
      ];
      for (const s of sides) {
        const axis = s.side === 'left' || s.side === 'right' ? 'x' : 'y';
        if (!s.ok && !done) continue;
        if (done === axis || s.gap <= 0.02 || s.gap > (done ? VIDEO_CORNER_SNAP_M : VIDEO_WALL_SNAP_M)) continue;
        if (done && next[i].kind !== 'homeFurniture') continue;
        if (!best || s.gap < best.gap) best = { i, side: s.side, gap: s.gap };
      }
    }
    if (!best) continue;
    const dx = best.side === 'left' ? -best.gap : best.side === 'right' ? best.gap : 0;
    const dy = best.side === 'top' ? -best.gap : best.side === 'bottom' ? best.gap : 0;
    const target = members.map((i) => shift(boxes[i]!, dx, dy));
    // Un ensemble qui touche déjà le mur d’en face (salle étroite et pleine) ne s’en décolle pas.
    const leavesWall = members.some((i, k) => {
      const a = boxes[i]!;
      const b = target[k];
      return (a.x0 - room.x0 <= 0.05 && b.x0 - room.x0 > 0.05) || (room.x1 - a.x1 <= 0.05 && room.x1 - b.x1 > 0.05)
        || (a.y0 - room.y0 <= 0.05 && b.y0 - room.y0 > 0.05) || (room.y1 - a.y1 <= 0.05 && room.y1 - b.y1 > 0.05);
    });
    if (leavesWall || !target.every(insideRoom) || collides(members, target)) continue;
    snapped.set(members, best.side === 'left' || best.side === 'right' ? 'x' : 'y');
    // Canapé seul contre le mur (sans table basse) : il tourne le dos au mur.
    const facing = best.side === 'top' ? 0 : best.side === 'bottom' ? 180 : best.side === 'left' ? 90 : 270;
    const alone = !members.some((i) => next[i].kind === 'coffeeTable');
    members.forEach((i, k) => write(i, target[k], (
      i === best!.i && alone && next[i].kind === 'loungeSofa' && next[i].rotation == null ? { rotation: facing } : {}
    )));
    if (!done) walled += 1;
  }

  // Personne ne s’assoit face au mur qu’il touche : ce sens-là a été lu à l’envers.
  for (const i of solid) {
    const side = next[i].kind === 'loungeSofa' ? sideOfRotation(next[i].rotation) : undefined;
    if (!side) continue;
    const box = boxes[i]!;
    const gaps = { top: box.y0 - room.y0, bottom: room.y1 - box.y1, left: box.x0 - room.x0, right: room.x1 - box.x1 };
    const behind = ({ top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const)[side];
    if (gaps[side] <= 0.15 && gaps[behind] > gaps[side] + 0.5) next[i] = { ...next[i], rotation: SIDE_DEG[behind] };
  }

  // 4) Tables en rangée : même ligne, intervalles réguliers (premier et dernier restent en place).
  let aligned = 0;
  const similar = (a: MeterBox, b: MeterBox) => {
    const ratio = (u: number, v: number) => Math.max(u, v) / Math.max(0.01, Math.min(u, v));
    return ratio(a.x1 - a.x0, b.x1 - b.x0) <= 1.3 && ratio(a.y1 - a.y0, b.y1 - b.y0) <= 1.3;
  };
  for (const kind of ['table', 'coffeeTable'] as const) {
    for (const axis of ['x', 'y'] as const) {
      const pool = solid.filter((i) => next[i].kind === kind);
      const along = (i: number) => (axis === 'x' ? (boxes[i]!.x0 + boxes[i]!.x1) / 2 : (boxes[i]!.y0 + boxes[i]!.y1) / 2);
      const across = (i: number) => (axis === 'x' ? (boxes[i]!.y0 + boxes[i]!.y1) / 2 : (boxes[i]!.x0 + boxes[i]!.x1) / 2);
      const used = new Set<number>();
      for (const start of [...pool].sort((a, b) => along(a) - along(b))) {
        if (used.has(start)) continue;
        const line = [start];
        for (const i of [...pool].sort((a, b) => along(a) - along(b))) {
          if (used.has(i) || line.includes(i) || along(i) <= along(line[line.length - 1])) continue;
          const last = line[line.length - 1];
          const edgeGap = axis === 'x' ? boxes[i]!.x0 - boxes[last]!.x1 : boxes[i]!.y0 - boxes[last]!.y1;
          if (Math.abs(across(i) - across(start)) <= VIDEO_ROW_LINE_M && edgeGap >= 0 && edgeGap <= VIDEO_ROW_MAX_GAP_M
            && similar(boxes[i]!, boxes[start]!)) line.push(i);
        }
        if (line.length < 3) continue;
        line.forEach((i) => used.add(i));
        const mid = [...line.map(across)].sort((a, b) => a - b)[Math.floor(line.length / 2)];
        const first = along(line[0]);
        const step = (along(line[line.length - 1]) - first) / (line.length - 1);
        const gaps = line.slice(1).map((i, k) => along(i) - along(line[k]));
        // Écarts vraiment irréguliers (une table isolée plus loin) : on n’invente pas de régularité.
        const regular = Math.max(...gaps) / Math.max(0.01, Math.min(...gaps)) <= 1.8;
        const target = line.map((i, k) => {
          const box = boxes[i]!;
          const da = regular ? first + step * k - along(i) : 0;
          const dc = mid - across(i);
          return axis === 'x' ? shift(box, da, dc) : shift(box, dc, da);
        });
        const moved = target.some((box, k) => Math.abs(box.x0 - boxes[line[k]]!.x0) > 0.02 || Math.abs(box.y0 - boxes[line[k]]!.y0) > 0.02);
        if (!moved || !target.every(insideRoom) || collides(line, target)) continue;
        line.forEach((i, k) => write(i, target[k]));
        aligned += line.length;
      }
    }
  }

  // 5) Chevauchements : l’objet le plus petit (ou mobile) sort par le plus court chemin.
  let separated = 0;
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const a of solid) {
      for (const b of solid) {
        if (b <= a || mayOverlap(a, b) || !meterOverlap(boxes[a]!, boxes[b]!)) continue;
        const area = (i: number) => (boxes[i]!.x1 - boxes[i]!.x0) * (boxes[i]!.y1 - boxes[i]!.y0);
        const fixedA = VIDEO_FIXED_KINDS.has(next[a].kind);
        const fixedB = VIDEO_FIXED_KINDS.has(next[b].kind);
        const mover = fixedA && !fixedB ? b : fixedB && !fixedA ? a : area(a) <= area(b) ? a : b;
        const other = mover === a ? b : a;
        const m = boxes[mover]!;
        const o = boxes[other]!;
        const options = [
          { dx: o.x0 - 0.05 - m.x1, dy: 0 },
          { dx: o.x1 + 0.05 - m.x0, dy: 0 },
          { dx: 0, dy: o.y0 - 0.05 - m.y1 },
          { dx: 0, dy: o.y1 + 0.05 - m.y0 },
        ].sort((p, q) => Math.abs(p.dx) + Math.abs(p.dy) - Math.abs(q.dx) - Math.abs(q.dy));
        const pick = options.find((p) => {
          const box = shift(m, p.dx, p.dy);
          return insideRoom(box) && !collides([mover], [box]);
        });
        if (!pick) continue;
        write(mover, shift(m, pick.dx, pick.dy));
        separated += 1;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return { items: next, inside, walled, aligned, separated };
}

/** Objets hors catalogue posés au sol : ils prennent place comme les autres, sans traverser un poteau ni un meuble. */
function customObjectsAsItems(objects: RoomPlanVisionCustomObject[], canvas: { widthM: number; heightM: number }): RoomPlanVisionItem[] {
  return objects.map((obj) => ({
    // Un objet accroché ou plat ne prend pas de place au sol.
    kind: obj.elevationM || obj.shape === 'panel' ? 'decal' : 'pedestal',
    x: obj.x,
    y: obj.y,
    w: obj.w ?? round1((obj.widthM / canvas.widthM) * 100),
    h: obj.h ?? round1((obj.depthM / canvas.heightM) * 100),
    anchor: 'box',
  }));
}

function customObjectsFromItems(objects: RoomPlanVisionCustomObject[], items: RoomPlanVisionItem[]): RoomPlanVisionCustomObject[] {
  const placed = items.slice(items.length - objects.length);
  return objects.map((obj, i) => {
    const item = placed[i];
    return item && (item.x !== obj.x || item.y !== obj.y) ? { ...obj, x: item.x, y: item.y, w: item.w, h: item.h } : obj;
  });
}

/** Nom français par défaut de chaque catégorie, quand l’IA n’en donne pas. */
const VIDEO_DEFAULT_NAMES: Partial<Record<RoomPlanVisionItemKind, string>> = {
  loungeSofa: 'Canapé',
  coffeeTable: 'Table basse',
  table: 'Table',
  chair: 'Fauteuil',
  row: 'Banquette',
  bar: 'Bar',
  buffet: 'Buffet',
  screen: 'Écran',
  column: 'Colonne',
  partition: 'Cloison',
  carpet: 'Tapis',
  stage: 'Scène',
  podium: 'Accueil',
  djBooth: 'Cabine DJ',
  chandelier: 'Luminaire',
  flower: 'Plante',
  parasol: 'Parasol',
  door: 'Porte',
  entrance: 'Entrée',
  stairs: 'Escalier',
};

const NAME_NOISE_WORDS = [
  '(?:gris|grise|grises|bleu|bleue|bleus|bleues|noir|noire|noirs|noires|blanc|blanche|blancs|blanches|rouge|rouges|vert|verte|verts|vertes|jaune|jaunes|beige|beiges|marron|doré|dorée|dorés|dorées|argenté|argentée|rose|roses|violet|violette|orange|crème|clair|claire|foncé|foncée|sombre|marine|turquoise|anthracite)',
  '(?:à|a|avec)\\s+(?:base|socle|pieds?|plateau|dossier|accoudoirs?)(?:\\s+(?:en\\s+)?\\p{L}+)?',
  '(?:en|de)\\s+(?:bois|velours|cuir|verre|métal|metal|tissu|marbre|laiton|rotin|acier|plastique)',
  '(?:de\\s+)?(?:gauche|droite)|du fond|au fond|(?:près de|contre) la rambarde',
];
/** Couleurs, matières et positions que l’IA glisse parfois dans un nom (mots entiers, accents compris). */
const NAME_NOISE = new RegExp(NAME_NOISE_WORDS.map((w) => `(?<!\\p{L})(?:${w})(?!\\p{L})`).join('|'), 'giu');

/** Nom court et propre : sans couleur ni matière, première lettre en capitale. */
export function cleanVideoObjectName(raw: string | undefined, kind?: RoomPlanVisionItemKind): string | undefined {
  const cleaned = (raw ?? '')
    .replace(NAME_NOISE, ' ')
    .replace(/[«»"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s,;:–-]+$/g, '')
    .trim();
  const name = cleaned || (kind ? VIDEO_DEFAULT_NAMES[kind] : undefined);
  if (!name) return undefined;
  return (name.charAt(0).toLocaleUpperCase('fr') + name.slice(1)).slice(0, 40);
}

/** Sous ce seuil, la catégorie choisie par l’IA est à vérifier. */
export const VIDEO_DOUBT_THRESHOLD = 0.6;

/**
 * Noms propres et numérotés (« Canapé 1 », « Canapé 2 ») pour les objets lus dans une vidéo,
 * et liste des objets dont la catégorie est douteuse, pour les signaler à l’utilisateur.
 */
export function nameVideoObjects(
  items: RoomPlanVisionItem[],
  customObjects: RoomPlanVisionCustomObject[] = [],
  canvas?: { widthM: number; heightM: number },
): { items: RoomPlanVisionItem[]; customObjects: RoomPlanVisionCustomObject[]; doubtful: string[] } {
  const named = items.map((item) => {
    let label = cleanVideoObjectName(item.label, item.kind) ?? (item.homeStyle && HOME_RULES[item.homeStyle].label);
    // Un « canapé » d’une seule place est un fauteuil.
    if (item.kind === 'loungeSofa' && canvas && (!label || /^canap[ée]/i.test(label))) {
      const box = itemMeterBox(item, canvas);
      if (box && Math.max(box.x1 - box.x0, box.y1 - box.y0) < LOUNGE_ARMCHAIR_MAX_M) label = 'Fauteuil';
    }
    return label ? { ...item, label } : { ...item };
  });
  const objects = customObjects.map((obj) => ({ ...obj, name: cleanVideoObjectName(obj.name) ?? obj.name }));
  // « Canapé 2 places 3 » se lit mal : le numéro s’annonce quand le nom contient déjà un chiffre.
  const numbered = (name: string, n: number) => `${name}${/\d/.test(name) ? ' n°' : ''} ${n}`.slice(0, 40);
  // Numérotation de haut en bas puis de gauche à droite, quand un nom se répète.
  type Member = { name: string; x: number; y: number; order: number; set: (name: string) => void };
  const groups = new Map<string, Member[]>();
  let order = 0;
  const track = (name: string | undefined, x: number, y: number, set: (name: string) => void) => {
    if (!name) return;
    const key = name.toLocaleLowerCase('fr');
    groups.set(key, [...(groups.get(key) ?? []), { name, x, y, order: order++, set }]);
  };
  named.forEach((item, index) => track(item.label, item.x, item.y, (name) => { named[index].label = name; }));
  objects.forEach((obj, index) => track(obj.name, obj.x, obj.y, (name) => { objects[index].name = name; }));
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    members
      .sort((a, b) => (Math.abs(a.y - b.y) > 3 ? a.y - b.y : a.x - b.x) || a.order - b.order)
      .forEach((member, i) => member.set(numbered(member.name, i + 1)));
  }
  const doubtful = named
    .filter((item) => item.certainty != null && item.certainty < VIDEO_DOUBT_THRESHOLD)
    .map((item) => {
      const alt = item.alternativeKind ? (VIDEO_DEFAULT_NAMES[item.alternativeKind] ?? item.alternativeKind) : '';
      const name = item.label ?? VIDEO_DEFAULT_NAMES[item.kind] ?? item.kind;
      return alt ? `${name} (ou ${alt.toLocaleLowerCase('fr')} ?)` : name;
    });
  return { items: named, customObjects: objects, doubtful };
}

/** Résumé en français de la vérification, affiché avec les autres avertissements. */
export function roomPlanVideoReviewWarning(result: { removed: number; fixed: number; added: number }, items = 1): string {
  const parts: string[] = [];
  if (result.removed) parts.push(`${result.removed} objet${result.removed > 1 ? 's' : ''} retiré${result.removed > 1 ? 's' : ''} (pas visible${result.removed > 1 ? 's' : ''} ou en double)`);
  if (result.fixed) parts.push(`${result.fixed} corrigé${result.fixed > 1 ? 's' : ''}`);
  if (result.added) parts.push(`${result.added} oublié${result.added > 1 ? 's' : ''} ajouté${result.added > 1 ? 's' : ''}`);
  return parts.length
    ? `Vérifié image par image : ${parts.join(', ')}.`
    : items === 0
      ? 'La salle a été vérifiée image par image.'
      : 'Vérifié image par image : chaque objet a été retrouvé dans la vidéo.';
}

/** Temps laissé au minimum à une lecture, même quand l’import a déjà été long. */
const VIDEO_READING_MIN_MS = 45_000;

export async function analyzeRoomPlanVideo(input: {
  /** Vidéo importée : sert au son (narration) et, pour Gemini, à la lecture complète. */
  videoUrl?: string;
  /** Images clés extraites dans le navigateur et importées (prioritaires sur celles de Cloudinary). */
  frameUrls?: string[];
  durationS?: number;
  roomType?: string;
  /** Toile du plan en cours : sert seulement de secours si l’IA ne mesure rien. */
  widthM: number;
  heightM: number;
  /** Taille donnée par la personne : elle l’emporte sur toute mesure. */
  knownSize?: RoomPlanKnownSize;
  /** « architecture » : la salle vide seulement (murs, ouvertures, colonnes, plafond). */
  scope?: RoomPlanVideoScope;
  brief?: string;
  model?: string;
}): Promise<RoomPlanVisionDraft> {
  const frameUrls = (input.frameUrls || []).slice(0, ROOM_PLAN_VIDEO_FRAMES_MAX);
  if (!input.videoUrl && frameUrls.length === 0) {
    fail(400, 'Ajoutez une vidéo de la salle.');
  }
  const roomType = input.roomType && ROOM_TYPES.has(input.roomType) ? input.roomType : 'CUSTOM';
  const durationS = clampRoomPlanVideoSeconds(input.durationS);
  const rawBrief = (input.brief || '').trim().slice(0, 1500);
  const failMessage = 'Impossible d’analyser la vidéo de la salle.';
  const deadline = Date.now() + ROOM_PLAN_VIDEO_BUDGET_MS;
  const providers = roomPlanProviders(input.model);
  if (!providers.length) fail(503, NO_AI_MESSAGE);
  // La façon de lire dépend du modèle qui va vraiment répondre.
  let profile = roomPlanVideoProfile(roomPlanModelFor(providers[0], input.model));
  let englishNote = '';
  if (rawBrief.length >= 8 && profile.logic === 'standard') {
    const reformed = await reformulateRoomPlanBriefToEnglish({
      brief: rawBrief,
      roomType,
      widthM: input.widthM,
      heightM: input.heightM,
      model: input.model,
    });
    englishNote = reformed.englishSceneBrief;
  }
  const known = input.knownSize;
  const emptyRoom = input.scope === 'architecture';
  const fallbackSize = known
    ? { widthM: known.widthM, heightM: known.lengthM }
    : { widthM: input.widthM, heightM: input.heightM };

  /** Images envoyées à l’IA : leurs numéros sont ceux que l’IA cite. */
  let sentFrameUrls = frameUrls.length > 0
    ? frameUrls
    : roomPlanVideoKeyframeUrls(input.videoUrl!, durationS);
  /** Les mêmes, téléchargées (data URLs) pour OpenAI et Claude ; null quand Gemini lit la vidéo. */
  let stills: string[] | null = null;
  let transcript = '';
  // OpenAI et Claude ne lisent pas la vidéo : images clés, et transcription de la narration si OpenAI est là.
  if (providers[0] !== 'google') {
    try {
      const [spoken, frames] = await Promise.all([
        input.videoUrl
          ? transcribeOpenAiAudio({
            audioUrl: roomPlanVideoAudioUrl(input.videoUrl),
            language: 'fr',
            prompt: 'Visite d’une salle de réception : dimensions en mètres, scène, portes, tables.',
          })
          : Promise.resolve(''),
        loadRoomPlanFrames(sentFrameUrls, profile.frameSide),
      ]);
      if (frames.length < 2) {
        fail(502, 'Impossible de lire les images de la vidéo. Réessayez, ou filmez en MP4.');
      }
      transcript = spoken;
      // Les numéros d’image cités par l’IA portent sur les images réellement envoyées.
      sentFrameUrls = frames.map((frame) => frame.url);
      stills = frames.map((frame) => frame.dataUrl);
    } catch (error) {
      console.warn('[roomPlanAi] video frames failed:', (error as Error)?.message);
      if (!getGeminiApiKey()) throw error;
      profile = roomPlanVideoProfile(undefined);
    }
  }

  const geminiModel = roomPlanModelFor('google', input.model);
  let geminiVideo: Awaited<ReturnType<typeof prepareGeminiVideoPart>> | null = null;
  let geminiVideoTried = false;
  /** IA en panne (clé refusée, surcharge, délai) : on ne la rappelle pas pour les lectures suivantes. */
  const down = new Set<RoomPlanProvider>();
  /** IA qui ont vraiment répondu : si ce n’est pas celle du modèle choisi, le plan le dit. */
  const answered = new Set<RoomPlanProvider>();
  type VideoQuestion = {
    /** Nom de la lecture, pour le journal. */
    step: string;
    system: string;
    /**
     * `frames` : nombre d’images envoyées ; absent quand l’IA regarde la vidéo elle-même.
     * `sizes` : taille de chaque image, quand l’IA lit ses repères en pixels.
     */
    text: (frames?: number, sizes?: Array<{ width: number; height: number } | null>) => string;
    temperature: number;
    timeoutMs: number;
    failMessage: string;
    /** Relire les images plutôt que la vidéo, pour que les numéros d’image aient un sens. */
    imagesOnly?: boolean;
  };
  /** Pose une question sur la vidéo ; dit aussi si les réponses citent des numéros d’image. */
  const askVideo = async (question: VideoQuestion): Promise<{ answer: unknown; byFrame: boolean }> => {
    const { text, imagesOnly, step, ...ask } = question;
    const timeoutMs = profile.timeoutMs
      ? Math.min(profile.timeoutMs, Math.max(VIDEO_READING_MIN_MS, deadline - Date.now()))
      : ask.timeoutMs;
    const readers = stills ? providers.filter((name) => name !== 'google' && !down.has(name)) : [];
    for (const [index, provider] of readers.entries()) {
      try {
        const shared = { ...ask, timeoutMs, model: roomPlanModelFor(provider, input.model), effort: profile.effort, step };
        if (provider === 'anthropic') {
          const images = await Promise.all(stills!.map((url) => loadAnthropicImage(url)));
          const sizes = images.map((image) => image.size);
          const answer = await requestAnthropicJson({
            ...shared,
            system: askInPixels(ask.system),
            userText: text(sizes.length, sizes),
            images,
            imageLabels: pixelLabels(sizes),
            reuseImages: true,
          });
          answered.add(provider);
          return { answer: fractionsFromPixels(answer, sizes), byFrame: true };
        }
        const answer = await requestOpenAiJson({
          ...shared,
          userText: text(stills!.length),
          imageUrls: stills!,
          imageLabels: frameLabels(stills!.length),
          maxImages: stills!.length,
        });
        answered.add(provider);
        return { answer, byFrame: true };
      } catch (error) {
        if (index === readers.length - 1 && !getGeminiApiKey()) throw error;
        if ([429, 503, 504].includes((error as HttpError)?.status ?? 0)) down.add(provider);
        console.warn(`[roomPlanAi] ${provider} video reading failed (${step}):`, (error as Error)?.message);
      }
    }
    // Hors parcours d’origine, les consignes parlent d’images numérotées : Gemini les reçoit aussi.
    const byImages = imagesOnly || profile.logic !== 'standard';
    if (!geminiVideoTried && input.videoUrl && !byImages) {
      geminiVideoTried = true;
      try {
        geminiVideo = await prepareGeminiVideoPart(input.videoUrl);
      } catch (error) {
        // Vidéo illisible pour Gemini : on retombe sur les images clés.
        console.warn('[roomPlanAi] video part unavailable, using key frames:', (error as Error)?.message);
      }
    }
    if (geminiVideo && !byImages) {
      const answer = await requestGeminiJson({ ...ask, userText: text(), mediaParts: [geminiVideo.part], model: geminiModel });
      answered.add('google');
      return { answer, byFrame: false };
    }
    const answer = await requestGeminiJson({
      ...ask,
      userText: text(sentFrameUrls.length),
      imageUrls: sentFrameUrls,
      imageLabels: frameLabels(sentFrameUrls.length),
      maxImages: sentFrameUrls.length,
      model: geminiModel,
    });
    answered.add('google');
    return { answer, byFrame: true };
  };

  /** Relevé de la salle. Un petit modèle le fait en deux lectures : la taille, puis les murs. */
  const surveyRoom = async (): Promise<{ raw: Record<string, unknown>; byFrame: boolean }> => {
    const about = { durationS, transcript, rawBrief, known };
    if (profile.logic === 'steps') {
      try {
        const sizeAnswer = await askVideo({
          step: 'mesures',
          system: ROOM_PLAN_VIDEO_SIZE_SYSTEM,
          text: (frames) => roomPlanVideoSurveyText({ ...about, frames }),
          temperature: 0.1,
          timeoutMs: 150_000,
          failMessage,
        });
        const size = unwrapVisionRoot(sizeAnswer.answer);
        const canvas = size.canvas as { widthM?: unknown } | undefined;
        if (!canvas?.widthM && !Array.isArray(size.rulers)) fail(502, 'La taille de la salle n’a pas été lue.');
        const frames = sentFrameUrls.length;
        const measured = readRoomPlanVideoSurvey(size, parseRoomPlanVisionDraft({ ...size, items: [], walls: [], view: 'perspective' }, fallbackSize), { frames, known });
        const tiered = size.tiered === true || Boolean(knownVenueText(`${rawBrief} ${transcript}`));
        const roomText = roomPlanVideoRoomText({ ...emptyDraftFromSurvey(measured), walls: [], items: [] }, measured.cameras);
        const { answer } = await askVideo({
          step: 'murs',
          system: roomPlanVideoWallsSystem(tiered),
          text: (count) => roomPlanVideoSurveyText({ ...about, frames: count, roomText }),
          temperature: 0.1,
          timeoutMs: 150_000,
          failMessage,
        });
        const walls = unwrapVisionRoot(answer);
        if (!Array.isArray(walls.walls) || !walls.walls.length) fail(502, 'Les murs n’ont pas été lus.');
        const notes = [size.warnings, walls.warnings].flatMap((list) => (Array.isArray(list) ? list : []));
        return { raw: { ...walls, ...size, warnings: notes }, byFrame: true };
      } catch (error) {
        console.warn('[roomPlanAi] survey in two steps failed, reading the room at once:', (error as Error)?.message);
      }
    }
    const { answer, byFrame } = await askVideo({
      step: 'salle',
      system: ROOM_PLAN_VIDEO_SURVEY_SYSTEM,
      text: (frames) => roomPlanVideoSurveyText({ ...about, frames }),
      temperature: 0.1,
      timeoutMs: 150_000,
      failMessage,
    });
    return { raw: unwrapVisionRoot(answer), byFrame };
  };

  /**
   * Mobilier compté puis placé en mètres dans la salle relevée : en deux lectures pour un petit modèle, en une
   * pour un grand. Renvoie null si la réponse est inutilisable : la lecture d’origine prend alors le relais.
   */
  const furnishRoom = async (base: RoomPlanVisionDraft, cameras: RoomPlanVideoCamera[]): Promise<Record<string, unknown> | null> => {
    const about = { durationS, transcript, rawBrief, roomType, roomText: roomPlanVideoRoomText(base, cameras, true) };
    const read = async (step: string, system: string, listing?: Record<string, unknown>) => {
      const { answer } = await askVideo({
        step,
        system,
        text: (frames) => roomPlanVideoFurnitureText({ ...about, frames: frames ?? sentFrameUrls.length, listing }),
        temperature: 0.2,
        timeoutMs: 180_000,
        failMessage,
      });
      return unwrapVisionRoot(answer);
    };
    try {
      if (profile.logic === 'lean') {
        const all = await read('mobilier', ROOM_PLAN_VIDEO_FURNITURE_SYSTEM);
        return planFromMetricReading(all, all, base.canvas, cameras);
      }
      const listing = await read('inventaire', ROOM_PLAN_VIDEO_INVENTORY_SYSTEM);
      const counted = [listing.inventory, listing.customObjects].some((list) => Array.isArray(list) && list.length > 0);
      const placing = counted ? await read('placement', ROOM_PLAN_VIDEO_PLACEMENT_SYSTEM, listing) : {};
      return planFromMetricReading(listing, placing, base.canvas, cameras);
    } catch (error) {
      console.warn('[roomPlanAi] metric furniture reading failed:', (error as Error)?.message);
      return null;
    }
  };

  let draft: RoomPlanVisionDraft;
  let customObjects: RoomPlanVisionCustomObject[] = [];
  let inventory: RoomPlanVideoInventoryEntry[] = [];
  let survey: RoomPlanVideoSurvey | null = null;
  try {
    // 1) La salle d’abord, vide : taille mesurée sur des repères, murs, ouvertures, colonnes, plafond.
    try {
      const { raw, byFrame } = await surveyRoom();
      if (raw.canvas || raw.rulers || raw.seating || (Array.isArray(raw.walls) && raw.walls.length > 0)) {
        const parsed = parseRoomPlanVisionDraft({ ...raw, view: 'perspective' }, fallbackSize, `${rawBrief} ${transcript}`);
        const notes = Array.isArray(raw.warnings)
          ? raw.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).map((w) => w.trim().slice(0, 180)).slice(0, 4)
          : [];
        const seatingNotes = resolveRoomPlanVenue(raw.venue, raw.seating, `${rawBrief} ${transcript}`).warnings;
        survey = readRoomPlanVideoSurvey(raw, { ...parsed, warnings: [...seatingNotes, ...notes].slice(0, 4) }, {
          frames: byFrame ? sentFrameUrls.length : undefined,
          known,
        });
        if (!byFrame) {
          survey.cameras = [];
          // Sans numéro d’image, on ne sait pas où découper les fresques.
          survey.walls = resolveMuralFrames(survey.walls, [], [], []);
        }
      }
    } catch (error) {
      if (emptyRoom) throw error;
      // Sans relevé, la lecture du mobilier dessine aussi les murs, comme avant.
      console.warn('[roomPlanAi] room survey skipped:', (error as Error)?.message);
    }

    // Les images filmées téléphone tourné sont redressées : les objets s’y lisent et s’y découpent debout.
    const originalFrameUrls = sentFrameUrls;
    const turned = (survey?.cameras ?? []).filter((camera) => camera.turn && turnedFrameUrl(sentFrameUrls[camera.frame], camera.turn) !== sentFrameUrls[camera.frame]);
    if (turned.length) {
      const upright = await Promise.all(turned.map(async (camera) => {
        const url = turnedFrameUrl(sentFrameUrls[camera.frame], camera.turn);
        const [frame] = await loadRoomPlanFrames([url], profile.frameSide);
        return frame ? { index: camera.frame, ...frame } : null;
      }));
      sentFrameUrls = [...sentFrameUrls];
      if (stills) stills = [...stills];
      for (const frame of upright) {
        if (!frame) continue;
        sentFrameUrls[frame.index] = frame.url;
        if (stills) stills[frame.index] = frame.dataUrl;
      }
    }

    if (survey) survey.walls = resolveMuralFrames(survey.walls, sentFrameUrls, originalFrameUrls, survey.cameras);

    if (emptyRoom) {
      if (!survey) fail(502, 'La salle n’a pas pu être relevée dans cette vidéo. Filmez les murs et le sol en marchant lentement.');
      draft = { ...emptyDraftFromSurvey(survey!), scope: 'architecture' };
    } else {
      // 2) Le mobilier, posé dans la salle relevée.
      const base = survey ? emptyDraftFromSurvey(survey) : null;
      const metric = base && survey && profile.logic !== 'standard' ? await furnishRoom(base, survey.cameras) : null;
      const { answer, byFrame } = metric ? { answer: metric, byFrame: true } : await askVideo({
        step: 'mobilier',
        system: roomPlanVideoSystemPrompt(Boolean(survey)),
        text: (frames) => roomPlanVideoUserText({
          roomType,
          durationS,
          rawBrief,
          englishNote,
          frames,
          transcript,
          known,
          roomText: base && survey ? roomPlanVideoRoomText(base, survey.cameras) : undefined,
        }),
        temperature: 0.2,
        timeoutMs: 180_000,
        failMessage,
      });
      draft = parseRoomPlanVisionDraft(answer, base?.canvas ?? fallbackSize, survey ? undefined : `${rawBrief} ${transcript}`);
      if (!byFrame) draft = { ...draft, items: draft.items.map((item) => ({ ...item, frames: undefined })) };
      const root = unwrapVisionRoot(answer);
      customObjects = parseRoomPlanCustomObjects(
        root.customObjects,
        ({ frame, timeS }) => {
          if (frame != null && frame >= 0 && frame < sentFrameUrls.length) return sentFrameUrls[frame];
          if (timeS != null && input.videoUrl) return roomPlanVideoFrameUrl(input.videoUrl, clamp(timeS, 0, durationS));
          return undefined;
        },
      );

      // Les quantités suivent l’inventaire dressé image par image (pas de doublons ni d’objets « typiques »).
      inventory = parseRoomPlanVideoInventory(root.inventory);
      const reconciled = reconcileRoomPlanItemsWithInventory(draft.items, inventory);
      if (reconciled.duplicates || reconciled.unseen.length) {
        const notes: string[] = [];
        if (reconciled.duplicates) {
          notes.push(`${reconciled.duplicates} objet${reconciled.duplicates > 1 ? 's' : ''} en double retiré${reconciled.duplicates > 1 ? 's' : ''} (même objet vu sous plusieurs angles)`);
        }
        if (reconciled.unseen.length) {
          notes.push(`retiré car absent de l’inventaire de la vidéo : ${reconciled.unseen.slice(0, 6).join(', ')}`);
        }
        draft = { ...draft, items: reconciled.items, warnings: [...draft.warnings, `${notes.join(' ; ')}.`] };
      }
      const home = homeObjectsAsItems(draft.items, customObjects, draft.canvas, (url) => sentFrameUrls.indexOf(url));
      customObjects = home.customObjects;
      draft = { ...draft, items: home.items };
      if (survey) ({ draft, customObjects } = mergeFurnitureIntoSurvey(survey, draft, customObjects));
    }
  } finally {
    // Affectée dans une fonction : TypeScript la croit toujours nulle ici.
    await (geminiVideo as { cleanup: () => Promise<void> } | null)?.cleanup();
  }
  draft = adaptRoomPlanVideoWarnings(draft);

  // 3) Relecture : la salle et chaque objet sont confrontés aux images (retirés, corrigés, oubliés).
  if (sentFrameUrls.length >= 2) {
    try {
      const read = { temperature: 0.1, timeoutMs: 120_000, failMessage: 'Vérification de la vidéo impossible.', imagesOnly: true };
      let review: unknown;
      let turned = 0;
      if (emptyRoom || profile.logic === 'standard') {
        ({ answer: review } = await askVideo({
          ...read,
          step: 'relecture',
          system: emptyRoom ? ROOM_PLAN_VIDEO_ROOM_REVIEW_SYSTEM : ROOM_PLAN_VIDEO_REVIEW_SYSTEM,
          text: (frames) => roomPlanVideoReviewText({
            draft,
            customObjects,
            frameUrls: sentFrameUrls,
            inventory,
            frames: frames ?? sentFrameUrls.length,
            cameras: survey?.cameras,
          }),
        }));
      } else {
        const cameras = survey?.cameras ?? [];
        const roomText = roomPlanVideoRoomText({ ...draft, items: [] }, cameras, true);
        const pieces = videoPieces(draft);
        const fronts = cameras.length ? piecesWithFront(pieces) : [];
        const apart = Boolean(profile.orientationApart);
        // Les deux vérifications partent ensemble : elles ne dépendent pas l’une de l’autre.
        const [checked, oriented] = await Promise.allSettled([
          askVideo({
            ...read,
            step: 'relecture',
            system: roomPlanVideoCheckSystem({ withOrientation: !apart && fronts.length > 0, tiered: Boolean(draft.seating?.length) }),
            text: (frames, sizes) => roomPlanVideoCheckText({
              frames: frames ?? sentFrameUrls.length,
              durationS,
              roomText,
              pieces,
              customObjects: customObjects.map((object, index) => customObjectText(object, index, draft.canvas, sentFrameUrls, sizes)),
            }),
          }),
          apart && fronts.length
            ? askVideo({
              ...read,
              step: 'sens',
              system: ROOM_PLAN_VIDEO_ORIENTATION_SYSTEM,
              text: (frames) => roomPlanVideoOrientationText({ frames: frames ?? sentFrameUrls.length, durationS, roomText, pieces: fronts }),
            })
            : null,
        ]);
        const answers = checked.status === 'fulfilled' ? unwrapVisionRoot(checked.value.answer) : {};
        const views = oriented.status === 'fulfilled' && oriented.value ? unwrapVisionRoot(oriented.value.answer) : answers;
        // Les sens d’abord : la relecture peut retirer des objets, et leurs numéros changeraient.
        ({ draft, turned } = applyVideoOrientation(draft, readVideoOrientations(views.orientations, cameras)));
        if (checked.status === 'rejected') throw checked.reason;
        review = reviewFromMetricReading(
          answers,
          draft.items.map((item) => ({ kind: item.kind, ...itemTopLeftBox(item), faces: item.faces ?? sideOfRotation(item.rotation) })),
          draft.canvas,
          cameras,
        );
      }
      const root = unwrapVisionRoot(review);
      const result = applyRoomPlanVideoReview(draft, customObjects, review, sentFrameUrls);
      const checkedRoom = applyVideoRoomCheck(result.draft, result.customObjects, root.room, parseWallOpenings, root.seating);
      const reviewNotes = Array.isArray(root.warnings)
        ? (root.warnings as unknown[])
          .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          .map((w) => w.trim().slice(0, 180))
          .slice(0, 3)
        : [];
      customObjects = checkedRoom.customObjects;
      draft = {
        ...checkedRoom.draft,
        warnings: [
          ...result.draft.warnings,
          roomPlanVideoReviewWarning(result, checkedRoom.draft.items.length + customObjects.length),
          ...(turned ? [`Sens vérifié : ${turned} meuble${turned > 1 ? 's' : ''} tourné${turned > 1 ? 's' : ''} comme dans la vidéo.`] : []),
          ...(checkedRoom.notes.length ? [`Salle vérifiée : ${checkedRoom.notes.join(', ')}.`] : []),
          ...reviewNotes,
        ].slice(0, 14),
      };
    } catch (error) {
      console.warn('[roomPlanAi] video review skipped:', (error as Error)?.message);
      draft = {
        ...draft,
        warnings: [...draft.warnings, 'La vérification image par image n’a pas abouti : contrôlez les objets un par un.'],
      };
    }
  }
  if (!emptyRoom) {
    const tidy = tidyVideoReading(draft.items, customObjects, draft.canvas);
    customObjects = tidy.customObjects;
    draft = { ...draft, items: tidy.items };
  }
  // Un lit de 4 m trahit une salle dessinée trop grande : le lit retrouve sa taille, puis la pièce suit.
  const bedScale = bedroomScale(draft);
  const videoSizes = emptyRoom ? null : realVideoSizes(uprightVideoSofas(draft.items, draft.canvas), customObjects, draft.canvas);
  if (videoSizes) {
    ({ draft, customObjects } = fitRoomToBed({ ...draft, items: videoSizes.items }, videoSizes.customObjects, bedScale));
  }
  const chosen = isAnthropicStudioModel(input.model) ? 'anthropic' : isOpenAiStudioModel(input.model) ? 'openai' : null;
  const others = [...answered].filter((name) => name !== chosen);
  if (chosen && others.length) {
    const label = AVAILABLE_ROOM_PLAN_MODELS.find((entry) => entry.id === input.model)?.label.split(' (')[0] ?? input.model;
    const names = { anthropic: 'Claude', openai: 'OpenAI', google: 'Gemini' };
    draft = { ...draft, warnings: [`${label} n’a pas répondu${answered.has(chosen) ? ' à toutes les étapes' : ''} : ${others.map((name) => names[name]).join(' puis ')} a pris le relais.`, ...draft.warnings] };
  }
  if (draft.room) draft = { ...draft, warnings: [roomPlanVideoSizeNote(draft.room), ...draft.warnings] };
  // Le plan vient d’une vidéo : l’éditeur garde les écarts mesurés au lieu d’imposer les normes de réception.
  draft = { ...draft, source: 'video', frameUrls: sentFrameUrls };

  if (emptyRoom) {
    const named = nameVideoObjects(draft.items, [], draft.canvas);
    return { ...draft, items: named.items };
  }

  // 4) Emprises justes d’abord (plus haut) : canapés tournés du bon côté, objets courants à leur vraie taille.
  const resized = videoSizes?.resized ?? 0;
  if (resized) {
    draft = { ...draft, warnings: [...draft.warnings, `Tailles : ${resized} objet${resized > 1 ? 's' : ''} ramené${resized > 1 ? 's' : ''} à ${resized > 1 ? 'leur' : 'sa'} taille réelle.`] };
  }

  // Coin salon : table basse sans chaises, canapés à leur vraie distance de la table.
  const lounge = arrangeVideoLounge(draft.items, draft.canvas);
  // Les sièges simplement tournés vers la table comptent aussi : le plan prend toujours ce résultat.
  draft = { ...draft, items: lounge.items };
  const notes: string[] = [];
  if (lounge.converted) notes.push(`${lounge.converted} table${lounge.converted > 1 ? 's' : ''} entre les canapés importée${lounge.converted > 1 ? 's' : ''} en table basse, sans chaises`);
  if (lounge.joined) notes.push(`${lounge.joined} sièges côte à côte collés en rangée`);
  if (lounge.moved) notes.push(`${lounge.moved} siège${lounge.moved > 1 ? 's' : ''} rapproché${lounge.moved > 1 ? 's' : ''} de la table`);
  if (notes.length) draft = { ...draft, warnings: [...draft.warnings, `Coin salon : ${notes.join(', ')}.`] };

  // 4 bis) Banquettes de restaurant : un siège continu à leur vraie longueur, tourné vers leurs tables.
  const banquettes = videoBanquettesAsSofas(draft);
  draft = { ...draft, items: banquettes.items };

  // 4 ter) Espacements réels : dans les murs, adossés au mur, rangées régulières, sans chevauchement.
  draft = { ...draft, items: headBedsToWall(placeVideoScreens(draft, videoRoomRect(draft)).items, draft.canvas, videoRoomRect(draft)) };
  const spacing = arrangeVideoSpacing({ ...draft, items: [...draft.items, ...customObjectsAsItems(customObjects, draft.canvas)] });
  customObjects = customObjectsFromItems(customObjects, spacing.items);
  draft = { ...draft, items: spacing.items.slice(0, draft.items.length) };
  const spaced: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  if (spacing.inside) spaced.push(`${plural(spacing.inside, 'objet ramené', 'objets ramenés')} dans la salle`);
  if (spacing.walled) spaced.push(`${plural(spacing.walled, 'ensemble adossé', 'ensembles adossés')} au mur`);
  if (spacing.aligned) spaced.push(`${plural(spacing.aligned, 'table alignée', 'tables alignées')} en rangée à intervalles réguliers`);
  if (spacing.separated) spaced.push(`${plural(spacing.separated, 'chevauchement corrigé', 'chevauchements corrigés')}`);
  if (spaced.length) draft = { ...draft, warnings: [...draft.warnings, `Espacements : ${spaced.join(', ')}.`] };

  // 5) Noms courts et numérotés ; les catégories douteuses sont signalées.
  const naming = nameVideoObjects(draft.items, customObjects, draft.canvas);
  customObjects = naming.customObjects;
  draft = { ...draft, items: naming.items };
  if (naming.doubtful.length) {
    draft = {
      ...draft,
      warnings: [
        ...draft.warnings,
        `Catégorie à vérifier (marquée « ? » sur le plan) : ${naming.doubtful.slice(0, 6).join(', ')}${naming.doubtful.length > 6 ? '…' : ''}.`,
      ],
    };
  }

  return customObjects.length ? { ...draft, customObjects } : draft;
}

function frameLabels(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `Image ${index}`);
}

export async function composeRoomPlanFromBrief(input: {
  brief: string;
  roomType?: string;
  widthM: number;
  heightM: number;
  model?: string;
}): Promise<RoomPlanVisionDraft> {
  const brief = input.brief.trim();
  if (brief.length < 8) {
    fail(400, 'Décrivez la salle en quelques mots (type d’événement, nombre de tables, ambiance).');
  }
  const roomType = input.roomType && ROOM_TYPES.has(input.roomType) ? input.roomType : 'BANQUET';
  const reformed = await reformulateRoomPlanBriefToEnglish({
    brief,
    roomType,
    widthM: input.widthM,
    heightM: input.heightM,
    model: input.model,
  });
  const userText = `ORIGINAL USER BRIEF (facts to preserve — any language):
"""
${reformed.originalBrief.slice(0, 1500)}
"""

ENGLISH SCENE BRIEF (Nano Banana narrative — use this as the creative layout brief):
"""
${reformed.englishSceneBrief.slice(0, 1600)}
"""

Room: type=${roomType}, width=${input.widthM} m, length=${input.heightM} m.
Use THESE meters for canvas.widthM / heightM, unless the brief asks for a capacity of tiered seats that does not fit: then use the size it needs.
${knownVenueText(brief)}
Compose as a reception architect: doors and exits, podium/stage with sightlines, staggered round tables (not a straight file), florals at thresholds and honor, chandeliers above activity nodes, color palette from the brief.
Produce the import JSON.`;

  return requestRoomPlanJson({
    system: composeSystemPrompt(),
    userText,
    temperature: 0.4,
    widthM: input.widthM,
    heightM: input.heightM,
    failMessage: 'Impossible de composer le plan de salle.',
    model: input.model,
    spoken: brief,
  });
}

export async function composeRoomPlanAi(input: {
  brief?: string;
  imageUrl?: string;
  roomType?: string;
  widthM: number;
  heightM: number;
  model?: string;
  videoUrl?: string;
  videoFrameUrls?: string[];
  videoDurationS?: number;
  videoScope?: RoomPlanVideoScope;
  knownSize?: RoomPlanKnownSize;
}): Promise<RoomPlanVisionDraft> {
  const brief = (input.brief || '').trim();
  if (input.videoUrl || input.videoFrameUrls?.length) {
    return analyzeRoomPlanVideo({
      videoUrl: input.videoUrl,
      frameUrls: input.videoFrameUrls,
      durationS: input.videoDurationS,
      roomType: input.roomType,
      widthM: input.widthM,
      heightM: input.heightM,
      knownSize: input.knownSize,
      scope: input.videoScope,
      brief,
      model: input.model,
    });
  }
  if (input.imageUrl) {
    return analyzeRoomPlanPhoto({
      imageUrl: input.imageUrl,
      roomType: input.roomType,
      widthM: input.widthM,
      heightM: input.heightM,
      brief,
      model: input.model,
    });
  }
  return composeRoomPlanFromBrief({
    brief,
    roomType: input.roomType,
    widthM: input.widthM,
    heightM: input.heightM,
    model: input.model,
  });
}
