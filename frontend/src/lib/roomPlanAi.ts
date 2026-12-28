import { LANDSCAPE_STYLE_META, isPoolShape, type PoolShape } from '@/lib/roomOutdoorUtils';
import { barHasShelves, importedBarBox, importedBarLook, standStoolsAtBars } from '@/lib/roomImportedBar';
import { importedPlantHeightM, inferLandscapeStyle, isPottedPlant } from '@/lib/roomImportedPlant';
import { PLAIN_CHAIR, clearTableChairs, importedChairType, importedSeatLook, usualSeenChair, type SeenChair } from '@/lib/roomImportedChairs';
import { HOME_FURNITURE_META, homeFurnitureFootprintPct, isHomeFurnitureStyle, orientHomeFurniture, type HomeFurnitureStyle } from '@/lib/roomHomeFurniture';
import { api } from '@/lib/api';
import { isStudioJobAccepted, type StudioJobAccepted } from '@/lib/studioJobs';
import { applyServerAllowance, getOrCreateDeviceId, AI_ROOM_PLAN_TOKEN_COST, type AiAllowance } from '@/lib/aiTokens';
import { roomEditorCapabilities, type RoomEditorCapabilities } from '@/lib/roomEditorAccess';
import { normalizeDoorOrthogonal } from '@/lib/roomLayoutClearance';
import { importedBankGroups } from '@/lib/roomImportGroups';
import { isOpenSpace } from '@/lib/roomPlots';
import { tidyImportedFloorLayout, type LayoutSelectionItem } from '@/lib/roomSelectionUtils';
import { cleanWallBands, type RoomWallBand } from '@/lib/roomWallPaint';
import { planVideoMural, type VideoMural } from '@/lib/roomVideoMurals';
import { GRAFFITI_STYLE_LABELS, clampWallArt, createWallArt, type GraffitiStyle, type RoomWallArt } from '@/lib/roomWallArt';
import type { FloorType } from '@/lib/roomThemeUtils';
import { clipFloorsToRoom, hangVideoCurtains, IMPORTED_TABLE_LEGS, importedColumnLook, importedDoorLeaf, lowTvLook, standFreeScreens } from '@/lib/roomVideoLooks';
import { chairRotation, clearChairsOfWalls, clearFixturesOfWalls, orientImportedBox, quarterTurn, turnedByHand, type PlanSide } from '@/lib/roomImportOrientation';
import { IMPORTED_LIGHT, importedCeilingM, importedWallSegment, ROOM_SIZE_MIN_M } from '@/lib/roomVideoImport';
import {
  VENUE_SIDE_MAX_M,
  dropCountedSeating,
  fitDraftToVenue,
  planSeating,
  seatingObstacles,
  standSeatRows,
  type RoomPlanSeatingBlock,
  type RoomPlanVenue,
} from '@/lib/roomImportedSeating';
import { placeStand } from '@/lib/roomStands';
import { SPORT_FIELD_LABELS } from '@/lib/roomSportField';
import {
  createBlueprintChair,
  createBlueprintFixture,
  createBlueprintRow,
  createBlueprintTable,
  createBlueprintZone,
  createWallOpening,
  defaultRoomOutline,
  ensureBlueprintDefaults,
  makeLayoutId,
  refreshBlueprintMetadata,
  screenKindDefaultRatio,
  screenKindDefaults,
  wallLengthMeters,
  wallsFromRoomOutline,
  type AisleStyle,
  type ChairStyle,
  type ChairType,
  type ChandelierFixtureStyle,
  type RoofStyle,
  type RoomLayoutBlueprint,
  type RoomOutlineShape,
  type RoomWallOpening,
  type ScreenKind,
  type ScreenRatio,
  type SeatMaterial,
  type TableShape,
  type TableSurfaceStyle,
  type WallTextureStyle,
  type ZoneKind,
  type ZoneMaterial,
} from '@/lib/roomLayoutUtils';

export { AI_ROOM_PLAN_TOKEN_COST };
export const AI_ROOM_IMPORT_GROUP_ID = 'ai-import';
/** Hauteur d’une marche de gradin importée (m), comme les amphithéâtres générés. */
const IMPORTED_TIER_RISE_M = 0.3;
export const AI_ROOM_PLAN_DRAFT_KEY = 'em_ai_room_plan_draft';
export const ROOM_PLAN_BRIEF_MIN = 8;

export const ROOM_PLAN_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const ROOM_PLAN_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const ROOM_PLAN_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ROOM_PLAN_PHOTO_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/** `null` si le fichier peut être envoyé à la lecture IA. */
export function roomPlanPhotoError(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const typeOk = ROOM_PLAN_PHOTO_TYPES.has(file.type) || ROOM_PLAN_PHOTO_EXTS.has(ext);
  if (!typeOk) {
    return 'Utilisez une photo JPEG, PNG ou WebP. Les fichiers HEIC ne sont pas lus.';
  }
  if (file.size > ROOM_PLAN_PHOTO_MAX_BYTES) {
    return `« ${file.name} » dépasse 8 Mo. Compressez l’image ou choisissez-en une autre.`;
  }
  return null;
}

export const ROOM_PLAN_VIDEO_ACCEPT = 'video/mp4,video/quicktime,video/webm,video/x-m4v,video/3gpp,.mp4,.mov,.m4v,.webm,.3gp';
export const ROOM_PLAN_VIDEO_MAX_BYTES = 80 * 1024 * 1024;
/** Le serveur ne lit que les 90 premières secondes. */
export const ROOM_PLAN_VIDEO_MAX_SECONDS = 90;
const ROOM_PLAN_VIDEO_EXTS = new Set(['mp4', 'mov', 'm4v', 'webm', '3gp']);

/** `null` si la vidéo peut être envoyée à la lecture IA. */
export function roomPlanVideoError(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!file.type.startsWith('video/') && !ROOM_PLAN_VIDEO_EXTS.has(ext)) {
    return 'Utilisez une vidéo MP4, MOV ou WebM.';
  }
  if (file.size > ROOM_PLAN_VIDEO_MAX_BYTES) {
    return `« ${file.name} » dépasse 80 Mo. Filmez moins longtemps (30 à 90 secondes suffisent) ou baissez la qualité.`;
  }
  return null;
}

/** Durée de la vidéo lue par le navigateur (0 si inconnue). */
export function readVideoDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(0);
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (value: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(value) && value > 0 ? value : 0);
    };
    const timer = window.setTimeout(() => done(0), 8000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(video.duration);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    video.src = url;
  });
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

export interface RoomPlanVisionItem {
  kind: RoomPlanVisionItemKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  /** Côté du plan vers lequel l’avant de l’objet regarde ; plus sûr qu’un angle. */
  faces?: PlanSide;
  /** Tourné à la main après l’import : `faces` ne se discute plus. */
  turned?: boolean;
  seats?: number;
  shape?: string;
  label?: string;
  zoneKind?: string;
  color?: string;
  /** Dossier d’un canapé bicolore (`color` = assise). */
  backColor?: string;
  /** Poteau : forme et matière vues. */
  columnShape?: string;
  columnMaterial?: string;
  surface?: string;
  material?: string;
  /** Modèle de chaise ; `barStool` = tabouret haut. */
  chairStyle?: string;
  /** Chaises d’une table (`color` = nappe ou plateau). */
  chairColor?: string;
  seatMaterial?: string;
  /** Hauteur mesurée (m) : arbre, plante, comptoir. */
  heightM?: number;
  /** Piètement de la table. */
  tableLegs?: string;
  aisleStyle?: string;
  hasCenterpiece?: boolean;
  hasPetals?: boolean;
  hasSideLanterns?: boolean;
  stageShape?: string;
  decalKind?: string;
  pedestalStyle?: string;
  podiumStyle?: string;
  instrumentStyle?: string;
  barStyle?: string;
  /** Façade et plateau du comptoir tels que vus. */
  barFront?: string;
  barTop?: string;
  /** Étagères ou bouteilles derrière le comptoir. */
  barBack?: boolean;
  chandelierStyle?: string;
  /** Meuble de maison : lit, armoire, portant, valises… */
  homeStyle?: string;
  /** Écran : accroché, posé par terre ou sur un meuble bas ; `powered` = false quand il est noir. */
  mount?: 'wall' | 'floor' | 'stand';
  powered?: boolean;
  poolShape?: string;
  /** Rangée de gradin : 0 au pied de la scène, +1 par marche. */
  tier?: number;
  anchor?: 'box' | 'center';
  /** Certitude de l’IA sur la catégorie (0 → 1) ; sous 0,6 l’objet est marqué « ? ». */
  certainty?: number;
  /** Autre catégorie plausible quand l’IA hésite. */
  alternativeKind?: RoomPlanVisionItemKind;
  doubt?: string;
  /** Images de la vidéo où l’objet est visible (numéros). */
  frames?: number[];
}

export interface RoomPlanVisionOpening {
  kind: 'door' | 'window';
  t: number;
  widthM?: number;
  heightM?: number;
  sillM?: number;
  /** Porte ou portail : couleur et matière du vantail. */
  color?: string;
  material?: 'wood' | 'metal' | 'glass';
  /** Fenêtre : rideaux vus, avec leur couleur. */
  curtainColor?: string;
}

export interface RoomPlanVisionWallArt {
  kind: 'image' | 'graffiti';
  t: number;
  yM?: number;
  widthM?: number;
  heightM?: number;
  /** Fresque d’un bout à l’autre du mur : la partie décrite sert de motif. */
  coversWall?: boolean;
  /** Image de la vidéo où elle est la plus nette, et ses quatre coins (0 → 1). */
  frameUrl?: string;
  corners?: Array<[number, number]>;
  face?: 'inside' | 'outside';
  text?: string;
  style?: string;
  fillColor?: string;
  outlineColor?: string;
}

export interface RoomPlanVisionAppearance {
  imageRole: 'plan' | 'photo' | 'texture';
  floorType?: string;
  floorColor?: string;
  wallTexture?: string;
  wallColor?: string;
  tableSurface?: string;
  roofStyle?: string;
  tableColor?: string;
  curtainColor?: string;
}

export interface RoomPlanVisionDraft {
  /** Objets vus dans la vidéo sans équivalent au catalogue, recréés en éléments personnalisés. */
  customObjects?: import('@/lib/roomPlanCustomObjects').RoomPlanVisionCustomObject[];
  view: RoomPlanVisionView;
  canvas: { widthM: number; heightM: number };
  outline: { shape: string; x: number; y: number; w: number; h: number };
  appearance?: RoomPlanVisionAppearance;
  items: RoomPlanVisionItem[];
  walls: Array<{
    start: { x: number; y: number };
    end: { x: number; y: number };
    doors: number[];
    windows: number[];
    /** Portes et fenêtres avec leurs vraies dimensions (mètres). */
    openings?: RoomPlanVisionOpening[];
    /** Images et graffitis vus sur le mur, côté salle ou extérieur. */
    art?: RoomPlanVisionWallArt[];
    /** Bandes peintes : soubassement, filets, frise. */
    bands?: RoomWallBand[];
    /** Paroi vitrée, garde-corps bas ou côté sans mur ; absent : mur plein. */
    type?: 'wall' | 'glass' | 'railing' | 'open';
    /** Hauteur propre à ce mur (garde-corps, muret). */
    heightM?: number;
    texture?: string;
    color?: string;
  }>;
  confidence: number;
  warnings: string[];
  /** « video » : plan relevé dans une vidéo, dont les écarts réels sont gardés tels quels. */
  source?: 'video';
  /** Salle relevée dans la vidéo : taille, plafond, lumière et repères de mesure. */
  room?: RoomPlanVisionRoom;
  /** « architecture » : salle vide, sans mobilier. */
  scope?: 'full' | 'architecture';
  /** Images lues par l’IA, redressées, dans l’ordre de leurs numéros. */
  frameUrls?: string[];
  /** Grand lieu : théâtre, amphithéâtre, aréna, stade, avec sa capacité connue. */
  venue?: RoomPlanVenue;
  /** Gradins et parterre comptés (rangs, blocs, places) plutôt que dessinés rang par rang. */
  seating?: RoomPlanSeatingBlock[];
}

/** Ce que l’IA a mesuré de la salle elle-même. */
export interface RoomPlanVisionRoom {
  widthM: number;
  lengthM: number;
  ceilingM?: number;
  /** Donnée par la personne, dite dans la vidéo, mesurée sur des repères, ou estimée. */
  sizeSource: 'user' | 'said' | 'measured' | 'estimated';
  sizeConfidence: number;
  rulers: Array<{ what: string; meters: number; axis: 'width' | 'length' | 'height'; frames: number[] }>;
  partial?: boolean;
  light?: 'day' | 'evening' | 'night';
  /** Cour, terrasse : rien au-dessus. */
  openSky?: boolean;
  /** Usage de la pièce : chambre, séjour, restaurant… */
  use?: string;
  sides?: { top?: string; right?: string; bottom?: string; left?: string };
}

export type RoomPlanAiResult = {
  draft: RoomPlanVisionDraft;
  historyId?: string | null;
  remaining?: number;
  allowance?: Partial<AiAllowance>;
  tokenCost?: number;
};

export type RoomPlanAiDraft = {
  draft: RoomPlanVisionDraft;
  prompt?: string;
  roomType?: RoomLayoutBlueprint['roomType'];
  widthM?: number;
  heightM?: number;
  imageUrl?: string;
  /** Thème de la soirée choisi dans le simulateur. */
  guestDressCode?: import('@/lib/roomGuestSimulation').GuestDressCodeSetting;
  /** Invités avec photo ajoutés dans le simulateur. */
  guestPortraits?: import('@/lib/roomGuestSimulation').GuestPortrait[];
  /** Invités simulés affichés dans le simulateur (remplissage, danse). */
  guestSimulation?: import('@/lib/roomGuestSimulation').GuestSimulationSettings;
  savedAt: string;
};

export function roomPlanFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire l’image.'));
    reader.readAsDataURL(file);
  });
}

const FIXTURE_KINDS = new Set<RoomLayoutBlueprint['fixtures'][number]['kind']>([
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
  'car',
  'parasol',
  'landscape',
  'homeFurniture',
]);

const OUTLINE_SHAPES = new Set<RoomOutlineShape>([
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

const TABLE_SURFACES = new Set<TableSurfaceStyle>([
  'wood', 'linen', 'walnut', 'marble', 'darkWood', 'whiteLacquer', 'glass',
]);
const ZONE_MATERIALS = new Set<ZoneMaterial>([
  'wood', 'carpet', 'vinyl', 'led', 'marble', 'concrete', 'parquet', 'epoxy', 'grass', 'gravel', 'brick', 'tile',
]);
const WALL_TEXTURES = new Set<WallTextureStyle>([
  'plaster', 'brick', 'wood', 'concrete', 'wallpaper', 'stone',
  'tadelakt', 'travertine', 'metroTile', 'woodPanel',
]);
const CHAIR_STYLES = new Set<ChairStyle>([
  'classic', 'chiavari', 'napoleon', 'ghost', 'lounge', 'crossback', 'louis', 'ovalBack',
  'wishbone', 'tiffany', 'phoenix', 'panton', 'tolix', 'club', 'bergere', 'modern',
  'windsor', 'bistro', 'scandi',
  'throne', 'peacock', 'egg', 'tulip', 'ladderBack', 'slatted', 'woven', 'barrel', 'shell', 'acapulco', 'parsons',
]);
const SEAT_MATERIALS = new Set<SeatMaterial>([
  'velvet', 'wood', 'fabric', 'leather', 'plastic', 'linen',
]);
const AISLE_STYLES = new Set<AisleStyle>([
  'royalRed', 'whiteMirror', 'botanicalRunner', 'rusticWood', 'damaskGold', 'ledRunway', 'blackVelvet',
  'sequinGold', 'marbleInlay', 'fairyLight', 'herringbone', 'silkIvory',
]);

const FLOOR_ALIASES: Record<string, FloorType> = {
  parquet: 'parquet',
  wood: 'bois',
  bois: 'bois',
  boisblond: 'boisBlond',
  boisrustique: 'boisRustique',
  herringbone: 'chevron',
  chevron: 'chevron',
  chevrongris: 'chevronGris',
  marble: 'marbre',
  marbre: 'marbre',
  calacatta: 'marbreCalacatta',
  marbrecalacatta: 'marbreCalacatta',
  carpet: 'moquette',
  moquette: 'moquette',
  tile: 'carrelage',
  carrelage: 'carrelage',
  concrete: 'beton',
  beton: 'beton',
  grass: 'herbe',
  herbe: 'herbe',
  lawn: 'herbe',
  pelouse: 'pelouse',
  gazon: 'herbe',
  checker: 'damier',
  damier: 'damier',
  terrazzo: 'terrazzo',
  sand: 'sable',
  sable: 'sable',
  brick: 'brique',
  brique: 'brique',
  gravel: 'gravier',
  gravier: 'gravier',
  gravierfonce: 'gravierFonce',
  stone: 'pierre',
  pierre: 'pierre',
  epoxy: 'epoxy',
  miroirnoir: 'miroirNoir',
  blackmirror: 'miroirNoir',
  versailles: 'parquetVersailles',
  parquetversailles: 'parquetVersailles',
  betoncire: 'betonCire',
  travertin: 'travertin',
  moquetterouge: 'moquetteRouge',
  tapisrouge: 'moquetteRouge',
  dancefloorled: 'dancefloorLed',
  starlight: 'dancefloorLed',
};

const DEFAULT_FOOTPRINT: Record<string, { w: number; h: number }> = {
  table: { w: 10, h: 10 },
  row: { w: 28, h: 6 },
  chair: { w: 3, h: 3 },
  zone: { w: 26, h: 16 },
};

const VISION_KIND_ALIASES: Record<string, RoomPlanVisionItemKind> = {
  // Tables & restaurant
  table: 'table',
  tables: 'table',
  diningtable: 'table',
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
  desk: 'table',
  bureau: 'table',
  bed: 'homeFurniture',
  lit: 'homeFurniture',

  // Sièges, banquettes & rangées
  chairs: 'chair',
  chaises: 'chair',
  chaise: 'chair',
  chair: 'chair',
  stool: 'chair',
  stools: 'chair',
  barstool: 'chair',
  barstools: 'chair',
  tabouret: 'chair',
  tabourets: 'chair',
  fauteuil: 'chair',
  armchair: 'chair',
  loungechair: 'chair',
  stylist: 'chair',
  shampoo: 'chair',
  row: 'row',
  rows: 'row',
  rangee: 'row',
  rangees: 'row',
  banquette: 'row',
  banquettes: 'row',
  booth: 'row',
  booths: 'row',
  box: 'row',
  alcove: 'row',
  amphitheater: 'row',
  amphitheatre: 'row',
  waiting: 'row',
  attente: 'row',

  // Salons & canapés
  sofa: 'loungeSofa',
  couch: 'loungeSofa',
  canape: 'loungeSofa',
  canapé: 'loungeSofa',
  loungesofa: 'loungeSofa',
  coffeetable: 'coffeeTable',
  tablebasse: 'coffeeTable',
  lowtable: 'coffeeTable',

  // Bars & comptoirs
  bar: 'bar',
  barra: 'bar',
  comptoir: 'bar',
  counter: 'bar',
  servicecounter: 'bar',
  ordercounter: 'orderCounter',
  order: 'orderCounter',
  comptoircommande: 'orderCounter',
  pickupcounter: 'pickupCounter',
  pickup: 'pickupCounter',
  comptoirretrait: 'pickupCounter',
  retrait: 'pickupCounter',
  sushibar: 'bar',
  winebar: 'bar',

  // Buffets & stations
  buffet: 'buffet',
  station: 'buffet',
  waterstation: 'condimentStation',
  condiments: 'condimentStation',
  condimentstation: 'condimentStation',
  credenza: 'buffet',
  dispensary: 'buffet',
  showcase: 'displayCase',
  displaycase: 'displayCase',
  vitrine: 'displayCase',
  oven: 'pizzaOven',
  pizzaoven: 'pizzaOven',
  fourpizza: 'pizzaOven',
  kitchenline: 'kitchenLine',
  stylingstation: 'stylingStation',
  washbasin: 'washBasin',
  car: 'car',
  voiture: 'car',

  // Accueil, caisse, podium
  podium: 'podium',
  lectern: 'podium',
  speaker: 'podium',
  hostess: 'podium',
  hostessstand: 'podium',
  reception: 'podium',
  receptiondesk: 'podium',
  frontdesk: 'podium',
  cashier: 'podium',
  caisse: 'podium',
  pos: 'podium',

  // Scène
  stage: 'stage',
  scene: 'stage',
  escenario: 'stage',

  // Zones & espaces
  zone: 'zone',
  dancefloor: 'zone',
  dance: 'zone',
  piste: 'zone',
  vip: 'zone',
  lounge: 'zone',
  livingroom: 'zone',
  patio: 'zone',
  terrace: 'zone',
  terraza: 'zone',
  terrasse: 'zone',
  kitchen: 'zone',
  cuisine: 'zone',
  cocina: 'zone',
  storage: 'zone',
  almacen: 'zone',
  restroom: 'zone',
  restrooms: 'zone',
  toilet: 'zone',
  toilets: 'zone',
  wc: 'zone',
  aseo: 'zone',
  aseos: 'zone',
  bathroom: 'zone',
  cloakroom: 'zone',
  bedroom: 'zone',
  washstation: 'zone',
  massage: 'zone',

  // Décor & structure
  dj: 'djBooth',
  djbooth: 'djBooth',
  lights: 'stringLight',
  lighting: 'stringLight',
  guirlandes: 'stringLight',
  allee: 'aisle',
  corridor: 'corridor',
  couloir: 'corridor',
  hallway: 'corridor',
  perimeter: 'perimeter',
  perimetre: 'perimeter',
  porte: 'door',
  entree: 'entrance',
  ecran: 'screen',
  television: 'screen',
  tv: 'screen',
  fontaine: 'fountain',
  lustre: 'chandelier',
  tent: 'gazebo',
  tente: 'gazebo',
  chapiteau: 'gazebo',
  piano: 'instrument',
  batterie: 'instrument',
  instrument: 'instrument',
  stairs: 'stairs',
  escalier: 'stairs',
  balcony: 'balcony',
  column: 'column',
  colonne: 'column',
  flower: 'flower',
  plant: 'flower',
  arch: 'arch',
  partition: 'partition',
  cloison: 'partition',
  retail: 'partition',

  // Aménagements extérieurs
  tree: 'landscape',
  trees: 'landscape',
  arbre: 'landscape',
  arbres: 'landscape',
  palm: 'landscape',
  palmier: 'landscape',
  olivier: 'landscape',
  cypres: 'landscape',
  hedge: 'landscape',
  haie: 'landscape',
  shrub: 'landscape',
  massif: 'landscape',
  jardiniere: 'landscape',
  planter: 'landscape',
  pool: 'landscape',
  piscine: 'landscape',
  pond: 'landscape',
  bassin: 'landscape',
  brasero: 'landscape',
  firepit: 'landscape',
  torch: 'landscape',
  torche: 'landscape',
  fence: 'landscape',
  cloture: 'landscape',
  barriere: 'landscape',
  rock: 'landscape',
  rocks: 'landscape',
  rocher: 'landscape',
  rochers: 'landscape',
};

const ZONE_KIND_ALIASES: Record<string, ZoneKind> = {
  dance: 'dance',
  dancefloor: 'dance',
  piste: 'dance',
  vip: 'vip',
  lounge: 'vip',
  buffet: 'buffet',
  carpet: 'carpet',
  tapis: 'carpet',
  moquette: 'carpet',
  custom: 'custom',
  plot: 'plot',
  emplacement: 'plot',
  stand: 'plot',
  lot: 'plot',
  kitchen: 'custom',
  cuisine: 'custom',
  cocina: 'custom',
  terrace: 'custom',
  terraza: 'custom',
  terrasse: 'custom',
  patio: 'custom',
  restroom: 'custom',
  toilet: 'custom',
  wc: 'custom',
  storage: 'custom',
  salon: 'vip',
};

const CANVAS_MIN_M = ROOM_SIZE_MIN_M;
const CANVAS_MAX_M = VENUE_SIDE_MAX_M;
const CANVAS_KEEP_RELATIVE_DELTA = 0.15;
const CANVAS_KEEP_CONFIDENCE_BELOW = 0.2;
const IMPORTED_CHAIR_PER_ROW = 6;
const IMPORTED_CHAIR_FLOOR = 8;
const SEAT_ROW_SPAN_MIN = 16;
const SEAT_ROW_DEPTH_MAX = 10;
const SEAT_CHAIR_SPAN_MAX = 12;

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
}

function scalePctIfUnit(value: number | undefined, scale01: boolean): number | undefined {
  if (value == null || !Number.isFinite(value)) return value;
  return clampPct(scale01 && value <= 1.5 ? value * 100 : value);
}

function scaleImportedDraftUnits(draft: RoomPlanVisionDraft): RoomPlanVisionDraft {
  const nums: number[] = [];
  for (const item of draft.items || []) {
    for (const value of [item.x, item.y, item.w, item.h]) {
      if (typeof value === 'number' && Number.isFinite(value)) nums.push(value);
    }
  }
  for (const value of [draft.outline?.x, draft.outline?.y, draft.outline?.w, draft.outline?.h]) {
    if (typeof value === 'number' && Number.isFinite(value)) nums.push(value);
  }
  if (nums.length < 2) return draft;
  const max = Math.max(...nums);
  if (max <= 1.5) {
    // 0-1 unit interval
    return {
      ...draft,
      outline: {
        ...draft.outline,
        x: clampPct((draft.outline?.x ?? 5) * 100),
        y: clampPct((draft.outline?.y ?? 5) * 100),
        w: clampPct((draft.outline?.w ?? 0.9) * 100),
        h: clampPct((draft.outline?.h ?? 0.9) * 100),
      },
      items: (draft.items || []).map((item) => ({
        ...item,
        x: clampPct(item.x * 100),
        y: clampPct(item.y * 100),
        w: item.w != null ? clampPct(item.w * 100) : undefined,
        h: item.h != null ? clampPct(item.h * 100) : undefined,
      })),
      walls: (draft.walls || []).map((wall) => ({
        ...wall,
        start: { x: clampPct(wall.start.x * 100), y: clampPct(wall.start.y * 100) },
        end: { x: clampPct(wall.end.x * 100), y: clampPct(wall.end.y * 100) },
      })),
    };
  }
  if (max > 105 && max <= 1000) {
    // 0-1000 Gemini box_2d interval
    return {
      ...draft,
      outline: {
        ...draft.outline,
        x: clampPct((draft.outline?.x ?? 50) / 10),
        y: clampPct((draft.outline?.y ?? 50) / 10),
        w: clampPct((draft.outline?.w ?? 900) / 10),
        h: clampPct((draft.outline?.h ?? 900) / 10),
      },
      items: (draft.items || []).map((item) => ({
        ...item,
        x: clampPct(item.x / 10),
        y: clampPct(item.y / 10),
        w: item.w != null ? clampPct(item.w / 10) : undefined,
        h: item.h != null ? clampPct(item.h / 10) : undefined,
      })),
      walls: (draft.walls || []).map((wall) => ({
        ...wall,
        start: { x: clampPct(wall.start.x / 10), y: clampPct(wall.start.y / 10) },
        end: { x: clampPct(wall.end.x / 10), y: clampPct(wall.end.y / 10) },
      })),
    };
  }
  return draft;
}

function asTableSurface(value: string | undefined): TableSurfaceStyle | undefined {
  return value && TABLE_SURFACES.has(value as TableSurfaceStyle) ? value as TableSurfaceStyle : undefined;
}

function asZoneMaterial(value: string | undefined): ZoneMaterial | undefined {
  return value && ZONE_MATERIALS.has(value as ZoneMaterial) ? value as ZoneMaterial : undefined;
}

function asWallTexture(value: string | undefined): WallTextureStyle | undefined {
  return value && WALL_TEXTURES.has(value as WallTextureStyle) ? value as WallTextureStyle : undefined;
}

function asChairStyle(value: string | undefined): ChairStyle | undefined {
  return value && CHAIR_STYLES.has(value as ChairStyle) ? value as ChairStyle : undefined;
}

function asSeatMaterial(value: string | undefined): SeatMaterial | undefined {
  return value && SEAT_MATERIALS.has(value as SeatMaterial) ? value as SeatMaterial : undefined;
}

function asAisleStyle(value: string | undefined): AisleStyle | undefined {
  return value && AISLE_STYLES.has(value as AisleStyle) ? value as AisleStyle : undefined;
}

function asFloorType(value: string | undefined): FloorType | undefined {
  if (!value) return undefined;
  return FLOOR_ALIASES[value] ?? FLOOR_ALIASES[aliasKey(value)];
}

function aliasKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function looksLikeSeatRow(item: RoomPlanVisionItem): boolean {
  const w = item.w ?? DEFAULT_FOOTPRINT.chair.w;
  const h = item.h ?? DEFAULT_FOOTPRINT.chair.h;
  return Math.max(w, h) >= SEAT_ROW_SPAN_MIN && Math.min(w, h) <= SEAT_ROW_DEPTH_MAX;
}

function looksLikeIsolatedChair(item: RoomPlanVisionItem): boolean {
  if (item.w == null || item.h == null) return false;
  return Math.max(item.w, item.h) < SEAT_CHAIR_SPAN_MAX && Math.min(item.w, item.h) < SEAT_CHAIR_SPAN_MAX;
}

function resolveImportedKind(item: RoomPlanVisionItem): RoomPlanVisionItemKind {
  let kind = item.kind;
  if (
    !FIXTURE_KINDS.has(kind as RoomLayoutBlueprint['fixtures'][number]['kind'])
    && kind !== 'table'
    && kind !== 'row'
    && kind !== 'chair'
    && kind !== 'zone'
  ) {
    kind = VISION_KIND_ALIASES[aliasKey(kind)] ?? kind;
  }
  if (kind === 'chair' && looksLikeSeatRow(item)) return 'row';
  if (kind === 'row' && looksLikeIsolatedChair(item)) return 'chair';
  return kind;
}

function maxImportedChairs(caps: RoomEditorCapabilities): number {
  return Math.max(IMPORTED_CHAIR_FLOOR, caps.maxRows * IMPORTED_CHAIR_PER_ROW + caps.maxTables);
}

function resolveZoneKind(item: RoomPlanVisionItem, fallback?: ZoneKind): ZoneKind | undefined {
  if (item.zoneKind && ZONE_KIND_ALIASES[aliasKey(item.zoneKind)]) {
    return ZONE_KIND_ALIASES[aliasKey(item.zoneKind)];
  }
  const fromKind = ZONE_KIND_ALIASES[aliasKey(item.kind)];
  if (fromKind) return fromKind;
  return fallback;
}

function inferTableCapacity(item: RoomPlanVisionItem, shape: TableShape): number {
  if (item.seats != null) return Math.max(2, Math.min(16, Math.round(item.seats)));
  if (shape === 'cocktail' || shape === 'highTop') return 2;
  const w = item.w ?? DEFAULT_FOOTPRINT.table.w;
  const h = item.h ?? DEFAULT_FOOTPRINT.table.h;
  if (shape === 'square') {
    const span = Math.max(w, h);
    return span <= 6 ? 2 : 4;
  }
  if (shape === 'rectangular' || shape === 'arc') {
    if (w >= 15) return 14;
    if (w >= 12) return 10;
    return 8;
  }
  const span = Math.max(w, h);
  if (span <= 6) return 4;
  const fromSpan = Math.round((span - 5) / 0.55);
  return Math.max(4, Math.min(16, fromSpan || 8));
}

function inferRowSeatCount(item: RoomPlanVisionItem, canvas: RoomLayoutBlueprint['canvas']): number {
  if (item.seats != null) return Math.max(2, Math.min(40, Math.round(item.seats)));
  if (item.w == null) return 10;
  const spanM = Math.max((item.w / 100) * canvas.widthM, ((item.h ?? 0) / 100) * canvas.heightM);
  return Math.max(4, Math.min(40, Math.round(spanM / 0.55)));
}

function inferTableShape(item: RoomPlanVisionItem, allowed: TableShape[]): TableShape {
  if (item.shape) return asTableShape(item.shape, allowed);
  const w = item.w ?? 10;
  const h = item.h ?? 10;
  const ratio = w / Math.max(h, 0.1);
  if (ratio > 1.45 || ratio < 0.7) return asTableShape('rectangular', allowed);
  if (Math.abs(ratio - 1) < 0.25 && (w <= 8 || h <= 8) && allowed.includes('square')) {
    return 'square';
  }
  return allowed[0] ?? 'round';
}

function shouldKeepUserCanvasAxis(currentM: number, draftM: number, confidence: number): boolean {
  if (confidence < CANVAS_KEEP_CONFIDENCE_BELOW) return true;
  const delta = Math.abs(draftM - currentM) / Math.max(currentM, 1);
  return delta <= CANVAS_KEEP_RELATIVE_DELTA;
}

function applyDraftCanvas(
  current: RoomLayoutBlueprint['canvas'],
  draft: RoomPlanVisionDraft,
): RoomLayoutBlueprint['canvas'] {
  const widthM = Number.isFinite(draft.canvas?.widthM) ? draft.canvas.widthM : current.widthM;
  const heightM = Number.isFinite(draft.canvas?.heightM) ? draft.canvas.heightM : current.heightM;
  // Plan vidéo : le serveur a placé et mesuré chaque objet en mètres sur SA toile (la taille
  // annoncée sert déjà d’indice à l’IA). Garder une autre toile étirerait tous les objets.
  if (draft.source === 'video' && Number.isFinite(draft.canvas?.widthM) && Number.isFinite(draft.canvas?.heightM)) {
    return {
      widthM: Math.min(CANVAS_MAX_M, Math.max(CANVAS_MIN_M, widthM)),
      heightM: Math.min(CANVAS_MAX_M, Math.max(CANVAS_MIN_M, heightM)),
    };
  }
  const confidence = Number.isFinite(draft.confidence) ? draft.confidence : 0;
  return {
    widthM: shouldKeepUserCanvasAxis(current.widthM, widthM, confidence)
      ? current.widthM
      : Math.min(CANVAS_MAX_M, Math.max(CANVAS_MIN_M, widthM)),
    heightM: shouldKeepUserCanvasAxis(current.heightM, heightM, confidence)
      ? current.heightM
      : Math.min(CANVAS_MAX_M, Math.max(CANVAS_MIN_M, heightM)),
  };
}

function fixtureAsZoneLabel(kind: RoomPlanVisionItemKind, label?: string): string {
  if (label) return label;
  const names: Partial<Record<RoomPlanVisionItemKind, string>> = {
    stage: 'Scène',
    podium: 'Podium',
    carpet: 'Moquette',
    buffet: 'Buffet',
    arch: 'Arche',
    partition: 'Cloison',
    decal: 'Motif au sol',
    fountain: 'Fontaine',
    gazebo: 'Gloriette',
    djBooth: 'Régie DJ',
    screen: 'Écran',
    instrument: 'Instrument',
    bar: 'Bar',
    flower: 'Fleurs',
    pedestal: 'Piédestal',
    corridor: 'Couloir',
    perimeter: 'Périmètre',
  };
  return names[kind] ?? 'Zone';
}

function looksGold(color?: string): boolean {
  if (!color) return false;
  const hex = color.replace('#', '');
  if (hex.length !== 6) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r > 150 && g > 110 && b < 120 && r - b > 40;
}

function looksRed(color?: string): boolean {
  if (!color) return false;
  const hex = color.replace('#', '');
  if (hex.length !== 6) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r > 110 && r > g + 30 && r > b + 30;
}

/**
 * Taille mesurée d’une table vue en vidéo (empreinte du plateau, sans les chaises).
 * Sans elle, l’éditeur reprend la taille type du nombre de places (une table d’hôtes
 * de 3 m pour 8 devenait une table de 2,25 m).
 */
export function measuredTableSize(
  item: Pick<RoomPlanVisionItem, 'w' | 'h'>,
  shape: TableShape,
  rotation: number | undefined,
  canvas: RoomLayoutBlueprint['canvas'],
): { customWidthM?: number; customDepthM?: number } {
  if (item.w == null || item.h == null) return {};
  const turn = quarterTurn(rotation ?? 0);
  if (turn == null) return {};
  const xM = (item.w / 100) * canvas.widthM;
  const yM = (item.h / 100) * canvas.heightM;
  // Dimensions locales : un quart de tour échange largeur et profondeur.
  const [wM, dM] = turn === 90 || turn === 270 ? [yM, xM] : [xM, yM];
  const ok = (m: number) => Number.isFinite(m) && m >= 0.4 && m <= 8;
  const round = (m: number) => Math.round(m * 100) / 100;
  if (shape === 'round' || shape === 'cocktail' || shape === 'highTop') {
    const diameter = (wM + dM) / 2;
    return ok(diameter) ? { customWidthM: round(diameter) } : {};
  }
  if (!ok(wM) || !ok(dM)) return {};
  return { customWidthM: round(wM), customDepthM: round(dM) };
}

/**
 * Écran vu sur la photo ou la vidéo : une télévision accrochée au mur dans la plupart des salles
 * (restaurant, bar, salon). Le mur LED scénique, posé au sol, est réservé aux grands écrans.
 */
export function importedScreenLook(
  item: Pick<RoomPlanVisionItem, 'w' | 'h' | 'label' | 'mount' | 'powered'>,
  canvas: RoomLayoutBlueprint['canvas'],
): { screenPowered?: boolean; screenKind: ScreenKind; screenElevationM: number; screenTiltDeg: number; screenRatio?: ScreenRatio } {
  const label = (item.label || '').toLowerCase();
  const widthM = Math.max(((item.w ?? 0) / 100) * canvas.widthM, ((item.h ?? 0) / 100) * canvas.heightM);
  const pick = (screenKind: ScreenKind) => ({
    screenKind,
    screenElevationM: screenKindDefaults[screenKind].elevationM,
    screenTiltDeg: screenKindDefaults[screenKind].tiltDeg,
    ...(screenKindDefaultRatio[screenKind] ? { screenRatio: screenKindDefaultRatio[screenKind] } : {}),
    ...(item.powered === false ? { screenPowered: false } : {}),
  });
  if (/projec|toile|cin[ée]ma/.test(label)) return pick('cinemaScreen');
  if (/led|mur d.?images|mur vid|video ?wall/.test(label)) return pick(widthM >= 3 ? 'stageLedWall' : 'videoWall');
  const low = lowTvLook(item.mount, widthM);
  if (low) return { ...pick('wallTv'), ...low };
  return pick(widthM > 0 && widthM <= 2.6 ? 'wallTv' : 'stageLedWall');
}

/** Table longue ou rangée dessinée de haut en bas : quart de tour (les sièges suivent). */
function seatingRotation(
  item: RoomPlanVisionItem,
  canvas: RoomLayoutBlueprint['canvas'],
  elongated: boolean,
): number | undefined {
  const turn = quarterTurn(item.rotation);
  if (!elongated || item.w == null || item.h == null) return item.rotation;
  if (item.rotation != null && turn == null) return item.rotation;
  const wM = (item.w / 100) * canvas.widthM;
  const hM = (item.h / 100) * canvas.heightM;
  if (hM > wM * 1.3 && turn !== 90 && turn !== 270) return 90;
  return item.rotation;
}

/** Empreinte : l’IA envoie le coin haut-gauche (box), l’éditeur tables/chaises/rangées utilise le centre. */
export function itemFootprint(
  item: Pick<RoomPlanVisionItem, 'x' | 'y' | 'w' | 'h' | 'anchor'>,
  fallback: { w: number; h: number },
): { x: number; y: number; cx: number; cy: number; w: number; h: number } {
  const w = item.w ?? fallback.w;
  const h = item.h ?? fallback.h;
  if (item.anchor === 'center') {
    return {
      x: clampPct(item.x - w / 2),
      y: clampPct(item.y - h / 2),
      cx: clampPct(item.x),
      cy: clampPct(item.y),
      w,
      h,
    };
  }
  return {
    x: clampPct(item.x),
    y: clampPct(item.y),
    cx: clampPct(item.x + w / 2),
    cy: clampPct(item.y + h / 2),
    w,
    h,
  };
}

function defaultChairType(roomType: RoomLayoutBlueprint['roomType']): ChairType {
  return roomType === 'CONFERENCE' || roomType === 'AMPHITHEATER' ? 'THEATER' : 'BANQUET';
}

function asTableShape(value: string | undefined, allowed: TableShape[]): TableShape {
  if (value && (allowed as string[]).includes(value)) return value as TableShape;
  return allowed[0] ?? 'round';
}

function resolveImageRole(draft: RoomPlanVisionDraft): RoomPlanVisionAppearance['imageRole'] {
  if (draft.appearance?.imageRole) return draft.appearance.imageRole;
  return draft.view === 'top' ? 'plan' : 'photo';
}

function neutralizeAisle(
  fixture: RoomLayoutBlueprint['fixtures'][number],
  item: RoomPlanVisionItem,
): RoomLayoutBlueprint['fixtures'][number] {
  const style = asAisleStyle(item.aisleStyle);
  const color = item.color;
  return {
    ...fixture,
    aisleStyle: style,
    color: color ?? (style === 'royalRed' ? '#991b1b' : style === 'damaskGold' ? '#c4a06a' : '#78716c'),
    material: asZoneMaterial(item.material) ?? 'carpet',
    hasGoldBorder: style === 'damaskGold',
    hasSideLanterns: item.hasSideLanterns === true,
    hasPetals: item.hasPetals === true,
  };
}

function isTentStructureItem(
  item: RoomPlanVisionItem,
  kind: RoomPlanVisionItemKind,
): boolean {
  const label = aliasKey(item.label || '');
  if (label.includes('tente') || label.includes('tent') || label.includes('chapiteau')) {
    return true;
  }
  const area = (item.w ?? 0) * (item.h ?? 0);
  return kind === 'gazebo' && area >= 2400;
}

/**
 * Amphithéâtre importé sans marches renseignées : on étage les rangées depuis la scène
 * (rang le plus proche = pied de gradin), pour obtenir des gradins au lieu de rangées à plat.
 */
function assignImportedTiers(
  furniture: RoomLayoutBlueprint['furniture'],
  fixtures: RoomLayoutBlueprint['fixtures'],
  roomType: RoomLayoutBlueprint['roomType'],
): void {
  const rows = furniture.filter((f): f is Extract<typeof f, { kind: 'row' }> => f.kind === 'row');
  if (roomType !== 'AMPHITHEATER' || rows.length < 2 || rows.some((r) => (r.tier ?? 0) > 0)) return;
  const stage = fixtures.find((f) => f.kind === 'stage') ?? fixtures.find((f) => f.kind === 'podium');
  const focus = stage
    ? { x: stage.x + stage.w / 2, y: stage.y + stage.h / 2 }
    : { x: 50, y: Math.min(...rows.map((r) => r.y)) - 10 };
  const ordered = [...rows].sort(
    (a, b) => Math.hypot(a.x - focus.x, a.y - focus.y) - Math.hypot(b.x - focus.x, b.y - focus.y),
  );
  let tier = 0;
  let lastDist = -Infinity;
  for (const row of ordered) {
    const dist = Math.hypot(row.x - focus.x, row.y - focus.y);
    // Deux rangées à la même distance (de part et d’autre d’une allée) partagent la marche.
    if (dist - lastDist > 3) {
      if (lastDist > -Infinity) tier += 1;
      lastDist = dist;
    }
    row.tier = tier;
    row.elevationM = Number((tier * IMPORTED_TIER_RISE_M).toFixed(2));
    row.focusX = focus.x;
    row.focusY = focus.y;
  }
}

/** Toitures que le rendu 3D sait construire (tout style reconnu par l’IA est conservé). */
const IMPORTED_ROOF_STYLES = new Set<RoofStyle>([
  'tentSwag', 'pagoda', 'gabled', 'coffered', 'glassCanopy', 'dome', 'pergola', 'mansard', 'skylight', 'fabricStretch', 'clearTent', 'barrel', 'sawtooth',
]);

const IMPORTED_CHANDELIER_STYLES = new Set<ChandelierFixtureStyle>([
  'crystalCascade', 'brassRings', 'bohoPampas', 'botanicalHalo', 'fairyCanopy', 'candleCandelabra', 'modernMinimal', 'lantern', 'industrialDome',
]);

/** Forme de piscine : valeur de l’IA, sinon déduite du libellé (« Piscine haricot »…). */
function inferPoolShape(item: RoomPlanVisionItem): PoolShape {
  if (item.poolShape && isPoolShape(item.poolShape)) return item.poolShape;
  const t = (item.label ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/haricot|kidney|rein/.test(t)) return 'kidney';
  if (/ovale|oval/.test(t)) return 'oval';
  if (/ronde|round|circul/.test(t)) return 'round';
  if (/\bl\b|en l|l-shape|lshape/.test(t)) return 'lShape';
  if (/libre|freeform|organi|lagon|lagoon/.test(t)) return 'freeform';
  if (/arrondi|rounded/.test(t)) return 'rounded';
  return 'rectangle';
}

function resolveImportedRoof(
  appearance: RoomPlanVisionAppearance | undefined,
  current: RoomLayoutBlueprint,
  tentSeen: boolean,
): { roofStyle: RoomLayoutBlueprint['metadata']['roofStyle']; showRoof: boolean | undefined } {
  const style = tentSeen && !appearance?.roofStyle ? 'tentSwag' : appearance?.roofStyle;
  if (style === 'flat') {
    return { roofStyle: 'flat', showRoof: false };
  }
  if (style && IMPORTED_ROOF_STYLES.has(style as RoofStyle)) {
    return { roofStyle: style as RoofStyle, showRoof: true };
  }
  return { roofStyle: current.metadata.roofStyle, showRoof: current.metadata.showRoof };
}

function createNeutralFixtureForImport(
  kind: RoomLayoutBlueprint['fixtures'][number]['kind'],
): RoomLayoutBlueprint['fixtures'][number] {
  const created = createBlueprintFixture(kind);
  if (kind === 'door' || kind === 'entrance') {
    return {
      ...created,
      doorStyle: kind === 'entrance' ? 'double' : 'single',
      doorSwing: kind === 'entrance' ? 'double' : 'left',
      hasMat: false,
      matColor: undefined,
    };
  }
  if (kind === 'aisle' || kind === 'corridor') {
    return {
      ...created,
      aisleStyle: undefined,
      hasGoldBorder: false,
      hasSideLanterns: false,
      hasPetals: false,
      color: '#78716c',
    };
  }
  if (kind === 'chandelier') {
    return {
      ...created,
      chandelierStyle: 'modernMinimal',
      lightWarmth: 'neutral',
      color: '#a8a29e',
    };
  }
  return created;
}

function applyFixtureLook(
  created: RoomLayoutBlueprint['fixtures'][number],
  item: RoomPlanVisionItem,
): RoomLayoutBlueprint['fixtures'][number] {
  const material = asZoneMaterial(item.material);
  let next: RoomLayoutBlueprint['fixtures'][number] = {
    ...created,
    color: item.color ?? created.color,
    material: material ?? created.material,
  };
  if (item.kind === 'aisle') {
    next = neutralizeAisle(next, item);
  }
  if (item.kind === 'column') {
    next = { ...next, ...importedColumnLook(item) };
  }
  if (item.kind === 'partition') {
    // Cloison vue dans un lieu réel : un panneau droit, pas le muret fleuri des réceptions.
    next = { ...next, partitionStyle: 'straight', heightM: 1.1, color: item.color ?? '#e7e2d8' };
  }
  if (item.kind === 'loungeSofa' && item.material === 'metal') {
    next = { ...next, sofaStyle: 'metalFrame' };
  }
  if (item.kind === 'loungeSofa' && item.backColor) {
    next = { ...next, backColor: item.backColor };
  }
  if ((item.kind === 'flower' || item.kind === 'arch' || item.kind === 'pedestal') && item.color) {
    next = { ...next, flowerColor: item.color };
  }
  if (item.kind === 'decal') {
    next = {
      ...next,
      decalKind: item.decalKind === 'butterfly' || item.decalKind === 'custom' ? item.decalKind : 'rose',
    };
  }
  if (item.kind === 'pedestal') {
    next = {
      ...next,
      pedestalStyle: item.pedestalStyle === 'columnGold' ? 'columnGold' : 'squareWhite',
    };
  }
  if ((item.kind === 'stage' || item.kind === 'podium') && (item.stageShape === 'semiCircle' || item.shape === 'semiCircle')) {
    next = { ...next, stageShape: 'semiCircle' };
  }
  if (item.kind === 'podium' && item.podiumStyle) {
    const allowed: RoomLayoutBlueprint['fixtures'][number]['podiumStyle'][] = [
      'speaker', 'lectern', 'couple', 'circular', 'runway', 'bandRiser', 'honor', 'steps',
    ];
    if (allowed.includes(item.podiumStyle as typeof allowed[number])) {
      next = { ...next, podiumStyle: item.podiumStyle as typeof allowed[number] };
    }
  }
  if (item.kind === 'instrument' && item.instrumentStyle) {
    const allowed: RoomLayoutBlueprint['fixtures'][number]['instrumentStyle'][] = [
      'piano', 'upright', 'keyboard', 'drums', 'guitar', 'bass', 'doubleBass', 'cello', 'harp',
      'micStand', 'sax', 'trumpet', 'violin', 'conga', 'cajon', 'mixer', 'amp', 'speaker',
    ];
    if (allowed.includes(item.instrumentStyle as typeof allowed[number])) {
      next = { ...next, instrumentStyle: item.instrumentStyle as typeof allowed[number] };
    }
  }
  if (item.kind === 'bar' && item.barStyle) {
    const allowed: RoomLayoutBlueprint['fixtures'][number]['barStyle'][] = [
      'cocktail', 'wine', 'champagne', 'beer', 'coffee', 'whiskey',
      'island', 'lShaped', 'juice', 'mocktail', 'tapas', 'tea',
      'tiki', 'gin', 'dessert', 'iceCream', 'neonClub', 'oyster', 'cart',
    ];
    if (allowed.includes(item.barStyle as typeof allowed[number])) {
      next = { ...next, barStyle: item.barStyle as typeof allowed[number] };
    }
  }
  if (item.kind === 'chandelier' && item.chandelierStyle && IMPORTED_CHANDELIER_STYLES.has(item.chandelierStyle as ChandelierFixtureStyle)) {
    next = { ...next, chandelierStyle: item.chandelierStyle as ChandelierFixtureStyle, lightWarmth: 'warm' };
  }
  if (item.kind === 'chandelier' && item.color && !looksGold(item.color)) {
    next = { ...next, lightWarmth: 'neutral', color: item.color };
  }
  if ((item.kind === 'door' || item.kind === 'entrance') && !item.color) {
    next = { ...next, hasMat: false, matColor: undefined };
  }
  return next;
}

/** Éléments qui n'existent que sur un mur : écartés pour un espace ouvert. */
const WALL_BOUND_FIXTURES = new Set<string>(['door', 'balcony']);

type ImportedWall = RoomPlanVisionDraft['walls'][number];

/**
 * Portes et fenêtres d'un mur importé : tailles réelles quand l'IA les donne
 * (porte de 1,4 m et plus = double), sinon positions seules avec les tailles par défaut.
 */
export function importedWallOpenings(wall: ImportedWall, project: (t: number) => number = (t) => t): RoomWallOpening[] {
  if (wall.openings && wall.openings.length > 0) {
    return wall.openings.map((o) => (o.kind === 'door'
      ? createWallOpening('door', {
          t: project(o.t),
          style: (o.widthM ?? 0) >= 1.4 ? 'double' : 'single',
          ...(o.widthM ? { widthM: o.widthM } : {}),
          ...(o.heightM ? { heightM: o.heightM } : {}),
          ...importedDoorLeaf(o),
        })
      : {
          ...createWallOpening('window', {
            t: project(o.t),
            ...(o.widthM ? { widthM: o.widthM } : {}),
            ...(o.heightM ? { heightM: o.heightM } : {}),
            ...(o.sillM !== undefined ? { sillM: o.sillM } : {}),
          }),
          ...(o.curtainColor ? { hasCurtains: true, curtainColor: o.curtainColor } : {}),
        }));
  }
  return [
    ...wall.doors.map((t) => createWallOpening('door', { t: project(t), style: 'single' })),
    ...wall.windows.map((t) => createWallOpening('window', { t: project(t) })),
  ];
}

const IMPORT_GRAFFITI_STYLES = new Set<string>(Object.keys(GRAFFITI_STYLE_LABELS));

/**
 * Graffitis vus par l'IA, posés à leur place et sur la bonne face. Les fresques filmées sont placées
 * sans leur image (`murals`) ; les autres images, sans fichier, sont comptées pour le signaler.
 */
export function importedWallArt(
  wall: ImportedWall,
  lengthM: number,
  heightM: number,
  project: (t: number) => number = (t) => t,
  target?: { id: string; color?: string; bands?: RoomWallBand[] },
): { art: RoomWallArt[]; murals: VideoMural[]; skippedImages: number } {
  const art: RoomWallArt[] = [];
  const murals: VideoMural[] = [];
  let skippedImages = 0;
  for (const a of wall.art ?? []) {
    if (a.kind === 'image') {
      // Fresque filmée : son image sera redressée et posée juste après l’import.
      const mural = target ? planVideoMural({ ...a, t: project(a.t) }, { ...target, lengthM, heightM }) : null;
      if (mural) murals.push(mural);
      else skippedImages += 1;
      continue;
    }
    const style = a.style && IMPORT_GRAFFITI_STYLES.has(a.style) ? (a.style as GraffitiStyle) : 'bubble';
    const base = createWallArt('graffiti', { text: a.text, style, wallLengthM: lengthM, wallHeightM: heightM });
    art.push(clampWallArt({
      ...base,
      t: project(a.t),
      ...(a.yM ? { yM: a.yM } : {}),
      ...(a.widthM ? { widthM: a.widthM } : {}),
      ...(a.fillColor ? { fillColor: a.fillColor } : {}),
      ...(a.outlineColor ? { outlineColor: a.outlineColor } : {}),
      face: a.face === 'outside' ? 'outside' : 'inside',
    }, lengthM, heightM));
  }
  return { art, murals, skippedImages };
}

/** Reporte les ouvertures de murs partiels sur le mur du contour le plus proche et parallèle. */
function mergeOpeningsOntoOutlineWalls(
  outlineWalls: RoomLayoutBlueprint['walls'],
  partial: ImportedWall[],
  canvas: { widthM: number; heightM: number },
  onSkippedImages?: (n: number) => void,
  onMurals?: (murals: VideoMural[]) => void,
): NonNullable<RoomLayoutBlueprint['walls']> {
  const result = (outlineWalls ?? []).map((wall) => ({ ...wall, openings: [...(wall.openings ?? [])], art: [...(wall.art ?? [])] }));
  for (const wall of partial) {
    const dx = wall.end.x - wall.start.x;
    const dy = wall.end.y - wall.start.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    let best: { index: number; score: number } | null = null;
    result.forEach((target, index) => {
      const tx = target.end.x - target.start.x;
      const ty = target.end.y - target.start.y;
      const tLen = Math.hypot(tx, ty);
      if (tLen < 0.5) return;
      const parallel = Math.abs((dx * tx + dy * ty) / (len * tLen));
      if (parallel < 0.9) return;
      const mx = (wall.start.x + wall.end.x) / 2;
      const my = (wall.start.y + wall.end.y) / 2;
      // Distance du milieu du mur importé à la droite du mur de contour.
      const dist = Math.abs((mx - target.start.x) * ty - (my - target.start.y) * tx) / tLen;
      if (!best || dist < best.score) best = { index, score: dist };
    });
    if (!best) continue;
    const target = result[(best as { index: number }).index];
    const tx = target.end.x - target.start.x;
    const ty = target.end.y - target.start.y;
    const tLen2 = tx * tx + ty * ty;
    const project = (t: number) => {
      const px = wall.start.x + dx * t;
      const py = wall.start.y + dy * t;
      const u = ((px - target.start.x) * tx + (py - target.start.y) * ty) / tLen2;
      return Math.round(Math.min(0.92, Math.max(0.08, u)) * 100) / 100;
    };
    target.openings.push(...importedWallOpenings(wall, project));
    if (wall.color) target.color = wall.color;
    const bands = cleanWallBands(wall.bands, target.heightM);
    if (bands.length) target.bands = bands;
    const decor = importedWallArt(wall, wallLengthMeters(target, canvas), target.heightM, project, target);
    target.art.push(...decor.art);
    if (decor.murals.length) onMurals?.(decor.murals);
    if (decor.skippedImages) onSkippedImages?.(decor.skippedImages);
  }
  return result.map((wall) => (wall.art.length ? wall : { ...wall, art: undefined }));
}

export async function analyzeRoomPlanFromPhoto(input: {
  imageUrl: string;
  roomType: RoomLayoutBlueprint['roomType'];
  widthM: number;
  heightM: number;
  brief?: string;
}): Promise<RoomPlanAiResult> {
  const deviceId = getOrCreateDeviceId();
  const data = await api.post('/rooms/ai/from-photo', {
    deviceId,
    imageUrl: input.imageUrl,
    roomType: input.roomType,
    widthM: input.widthM,
    heightM: input.heightM,
    brief: input.brief,
  });
  if (data?.allowance) applyServerAllowance(data.allowance);
  return data as RoomPlanAiResult;
}

export function emptyRoomPlanSeed(
  roomType: RoomLayoutBlueprint['roomType'] = 'BANQUET',
  widthM = 20,
  heightM = 16,
): RoomLayoutBlueprint {
  return ensureBlueprintDefaults({
    version: 1,
    roomType,
    canvas: { widthM, heightM },
    fixtures: [],
    furniture: [],
    metadata: { totalSeats: 0 },
  });
}

export async function composeRoomPlanWithAi(input: {
  brief: string;
  imageUrl?: string;
  /** Vidéo déjà importée (Cloudinary) : le serveur la lit à la place d’une photo. */
  videoUrl?: string;
  /** Images clés tirées de la vidéo dans le navigateur, déjà importées. */
  videoFrameUrls?: string[];
  videoDurationS?: number;
  /** « architecture » : la salle vide seulement. */
  videoScope?: 'full' | 'architecture';
  /** Taille donnée par la personne ; sinon l’IA la mesure dans la vidéo. */
  knownSize?: { widthM: number; lengthM: number; ceilingM?: number };
  roomType: RoomLayoutBlueprint['roomType'];
  widthM: number;
  heightM: number;
}): Promise<RoomPlanAiResult | StudioJobAccepted> {
  const deviceId = getOrCreateDeviceId();
  const data = await api.post('/rooms/ai/compose', {
    deviceId,
    brief: input.brief,
    imageUrl: input.videoUrl || input.videoFrameUrls?.length ? undefined : input.imageUrl,
    videoUrl: input.videoUrl,
    videoFrameUrls: input.videoFrameUrls,
    videoDurationS: input.videoDurationS,
    videoScope: input.videoScope,
    knownSize: input.knownSize,
    roomType: input.roomType,
    widthM: input.widthM,
    heightM: input.heightM,
    background: true,
  });
  if (isStudioJobAccepted(data)) return data;
  if (data?.allowance) applyServerAllowance(data.allowance);
  return data as RoomPlanAiResult;
}

export async function composeRoomPlanWithAiPublic(input: {
  brief: string;
  file?: File | null;
  roomType: RoomLayoutBlueprint['roomType'];
  widthM: number;
  heightM: number;
}): Promise<RoomPlanAiResult | StudioJobAccepted> {
  const deviceId = getOrCreateDeviceId();
  const imageDataUrl = input.file ? await roomPlanFileToDataUrl(input.file) : undefined;
  const data = await api.post('/public/rooms/ai/compose', {
    deviceId,
    brief: input.brief,
    imageDataUrl,
    roomType: input.roomType,
    widthM: input.widthM,
    heightM: input.heightM,
    background: true,
  });
  if (isStudioJobAccepted(data)) return data;
  if (data?.allowance) applyServerAllowance(data.allowance);
  return data as RoomPlanAiResult;
}

export function saveRoomPlanAiDraft(draft: RoomPlanVisionDraft, extra: Omit<RoomPlanAiDraft, 'draft' | 'savedAt'> = {}) {
  if (typeof window === 'undefined') return;
  const payload: RoomPlanAiDraft = {
    draft,
    ...extra,
    savedAt: new Date().toISOString(),
  };
  try {
    sessionStorage.setItem(AI_ROOM_PLAN_DRAFT_KEY, JSON.stringify(payload));
  } catch {
    if (!extra.imageUrl) return;
    try {
      const withoutImage = { ...extra };
      delete withoutImage.imageUrl;
      sessionStorage.setItem(AI_ROOM_PLAN_DRAFT_KEY, JSON.stringify({
        draft,
        ...withoutImage,
        savedAt: payload.savedAt,
      }));
    } catch {
      /* quota / private mode */
    }
  }
}

export function loadRoomPlanAiDraft(): RoomPlanAiDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(AI_ROOM_PLAN_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RoomPlanAiDraft;
    if (!parsed?.draft) return null;
    if (!Array.isArray(parsed.draft.items)) {
      parsed.draft = { ...parsed.draft, items: [] };
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearRoomPlanAiDraft() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(AI_ROOM_PLAN_DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

export function previewRoomPlanDraft(
  draft: RoomPlanVisionDraft,
  roomType: RoomLayoutBlueprint['roomType'] = 'BANQUET',
  options: { imageUrl?: string } = {},
): { blueprint: RoomLayoutBlueprint; warnings: string[] } {
  const seed = emptyRoomPlanSeed(roomType, draft.canvas.widthM, draft.canvas.heightM);
  return applyRoomPlanVisionDraft(seed, draft, roomEditorCapabilities('complete'), options);
}

/** L’IA n’est pas sûre de la catégorie de cet objet. */
export function isDoubtfulVisionItem(item: Pick<RoomPlanVisionItem, 'certainty'>): boolean {
  return item.certainty != null && item.certainty < 0.6;
}

/**
 * Portes relevées comme objets alors que les murs viennent du contour : on les ouvre dans le mur le
 * plus proche, à leur place et à leur largeur, au lieu de les laisser debout devant lui.
 */
function anchorDoorsToWalls(
  walls: NonNullable<RoomLayoutBlueprint['walls']>,
  fixtures: RoomLayoutBlueprint['fixtures'],
  selection: LayoutSelectionItem[],
  canvas: RoomLayoutBlueprint['canvas'],
): NonNullable<RoomLayoutBlueprint['walls']> {
  const next = walls.map((wall) => ({ ...wall, openings: [...(wall.openings ?? [])] }));
  const m = (p: { x: number; y: number }) => ({ x: (p.x / 100) * canvas.widthM, y: (p.y / 100) * canvas.heightM });
  for (let i = fixtures.length - 1; i >= 0; i -= 1) {
    const door = fixtures[i];
    if (door.kind !== 'door' && door.kind !== 'entrance') continue;
    const c = m({ x: door.x + door.w / 2, y: door.y + door.h / 2 });
    let best: { index: number; t: number; dist: number; length: number } | null = null;
    next.forEach((wall, index) => {
      const a = m(wall.start);
      const b = m(wall.end);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1.2) return;
      const t = Math.min(1, Math.max(0, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (length * length)));
      const dist = Math.hypot(a.x + (b.x - a.x) * t - c.x, a.y + (b.y - a.y) * t - c.y);
      if (!best || dist < best.dist) best = { index, t, dist, length };
    });
    const spot = best as { index: number; t: number; dist: number; length: number } | null;
    if (!spot || spot.dist > 1.6) continue;
    const seen = Math.max((door.w / 100) * canvas.widthM, (door.h / 100) * canvas.heightM);
    const widthM = Math.round(Math.min(2.4, Math.max(door.kind === 'entrance' ? 1.6 : 0.9, seen), spot.length * 0.6) * 100) / 100;
    const edge = (widthM / 2 + 0.15) / spot.length;
    next[spot.index].openings.push(createWallOpening('door', {
      t: Math.round(Math.min(1 - edge, Math.max(edge, spot.t)) * 1000) / 1000,
      widthM,
      style: widthM >= 1.4 ? 'double' : 'single',
    }));
    fixtures.splice(i, 1);
    const at = selection.findIndex((sel) => sel.kind === 'fixture' && sel.id === door.id);
    if (at >= 0) selection.splice(at, 1);
  }
  return next;
}

/**
 * Grande salle : place les gradins comptés, le terrain et les rangées, agrandit la salle s’il le faut
 * et reporte le reste du relevé aux bonnes distances.
 */
function importVenueSeating(
  draft: RoomPlanVisionDraft,
  canvas: RoomLayoutBlueprint['canvas'],
  storyId: string | undefined,
  warnings: string[],
): { canvas: RoomLayoutBlueprint['canvas']; draft: RoomPlanVisionDraft; furniture: RoomLayoutBlueprint['furniture'] } | null {
  const seating = (draft.seating ?? []).filter((block) => block.rows > 0 && block.seatsPerRow > 0);
  if (!seating.length && !draft.venue?.field) return null;
  const stage = draft.items.find((item) => item.kind === 'stage') ?? draft.items.find((item) => item.kind === 'podium');
  const plan = planSeating({
    canvas,
    seating,
    venue: draft.venue,
    stage: stage ? { x: stage.x, y: stage.y, w: stage.w ?? DEFAULT_FOOTPRINT.stage.w, h: stage.h ?? DEFAULT_FOOTPRINT.stage.h } : null,
    fixedSize: draft.room?.sizeSource === 'user',
  });
  if (!plan.pieces.length && !plan.field) return null;

  const placed = plan.pieces.map((piece) => ({ piece, spec: piece.spec, zone: placeStand(piece.spec, piece.front, piece.angleDeg, plan.canvas) }));
  const fitted = fitDraftToVenue(draft, canvas, plan);
  const items = dropCountedSeating(fitted.items, placed, plan.canvas);
  const stageNow = items.find((item) => item.kind === 'stage') ?? items.find((item) => item.kind === 'podium');
  const focus = stageNow
    ? { x: stageNow.x + (stageNow.w ?? 0) / 2, y: stageNow.y + (stageNow.h ?? 0) * 0.6 }
    : { x: 50, y: plan.field ? 50 : 4 };
  const obstacles = seatingObstacles(items, plan.canvas);

  const furniture: RoomLayoutBlueprint['furniture'] = [];
  if (plan.field) {
    furniture.push({
      ...createBlueprintZone(SPORT_FIELD_LABELS[plan.field.kind], 1, { zoneKind: 'sport', color: plan.field.color }),
      ...plan.field.box,
      rotation: plan.field.rotation,
      sportField: plan.field.kind,
      groupId: `${AI_ROOM_IMPORT_GROUP_ID}-field`,
      storyId,
    });
  }
  placed.forEach(({ piece, spec, zone }, index) => {
    const groupId = `${AI_ROOM_IMPORT_GROUP_ID}-stand-${index + 1}`;
    const base = {
      ...createBlueprintZone(piece.name, index + 1, { zoneKind: 'stand', color: piece.block.color }),
      ...zone,
      stand: spec,
      groupId,
      storyId,
    };
    furniture.push(base);
    if (!plan.bookable) return;
    furniture.push(...standSeatRows(spec, base, plan.canvas, {
      id: () => makeLayoutId('row'),
      focus,
      chairStyle: asChairStyle(piece.block.chairStyle),
      seatMaterial: asSeatMaterial(piece.block.seatMaterial),
      seatColor: piece.block.color,
      // Un poteau du parterre ne perce pas le balcon : seuls les objets du même niveau comptent.
      obstacles: spec.suspended ? [] : obstacles,
    }));
  });

  if (plan.enlarged) {
    const m = (v: number) => String(Math.round(v)).replace('.', ',');
    warnings.push(`Salle portée à ${m(plan.canvas.widthM)} × ${m(plan.canvas.heightM)} m pour loger les rangs comptés et leurs allées.`);
  }
  const wanted = draft.venue?.capacity;
  const total = furniture.reduce((n, f) => n + (f.kind === 'row' ? f.seatCount : f.kind === 'zone' ? f.stand?.seats ?? 0 : 0), 0);
  if (wanted && Math.abs(total / wanted - 1) > 0.1) {
    warnings.push(`${total.toLocaleString('fr-FR')} places tiennent dans cette salle, pour ${wanted.toLocaleString('fr-FR')} annoncées.`);
  }
  return { canvas: plan.canvas, draft: { ...fitted, items }, furniture };
}

/** Chaise telle que l’IA l’a décrite. */
function seenChair(item: RoomPlanVisionItem, color: string | undefined): SeenChair {
  return { chairStyle: asChairStyle(item.chairStyle), seatMaterial: asSeatMaterial(item.seatMaterial), color };
}

/** Plus grande dimension (m) d’un objet sur le plan. */
function itemSpanM(item: RoomPlanVisionItem, canvas: RoomLayoutBlueprint['canvas']): number {
  return Math.max(((item.w ?? 0) / 100) * canvas.widthM, ((item.h ?? 0) / 100) * canvas.heightM) || 1;
}

export function applyRoomPlanVisionDraft(
  current: RoomLayoutBlueprint,
  draft: RoomPlanVisionDraft,
  caps: RoomEditorCapabilities,
  options: { imageUrl?: string } = {},
): { blueprint: RoomLayoutBlueprint; warnings: string[]; selection: LayoutSelectionItem[]; murals: VideoMural[] } {
  const warnings = [...(draft.warnings || [])];
  const murals: VideoMural[] = [];
  const existingCount = (current.furniture?.length ?? 0) + (current.fixtures?.length ?? 0);
  if (existingCount > 0) {
    warnings.push(
      `L’import remplace ${existingCount} élément${existingCount > 1 ? 's' : ''} existant${existingCount > 1 ? 's' : ''}.`,
    );
  }
  const appearance = draft.appearance;
  let scaledDraft = scaleImportedDraftUnits(draft);
  const chairType = defaultChairType(current.roomType);
  const storyId = current.metadata.activeStoryId;
  const furniture: RoomLayoutBlueprint['furniture'] = [];
  const fixtures: RoomLayoutBlueprint['fixtures'] = [];
  const selection: LayoutSelectionItem[] = [];
  const defaultSurface = asTableSurface(appearance?.tableSurface);
  const defaultTableColor = appearance?.tableColor;

  let tableCount = 0;
  let rowCount = 0;
  let zoneCount = 0;
  let chairCount = 0;

  let tentSeen = appearance?.roofStyle === 'tentSwag' || appearance?.roofStyle === 'pagoda';
  let canvas = applyDraftCanvas(current.canvas, draft);
  const venueSeating = importVenueSeating(scaledDraft, canvas, storyId, warnings);
  if (venueSeating) {
    canvas = venueSeating.canvas;
    scaledDraft = venueSeating.draft;
    furniture.push(...venueSeating.furniture);
    venueSeating.furniture.forEach((item) => selection.push({ kind: item.kind as 'zone' | 'row', id: item.id }));
    rowCount = venueSeating.furniture.filter((item) => item.kind === 'row').length;
    zoneCount = venueSeating.furniture.length - rowCount;
  }
  const roomBox = {
    x: scaledDraft.outline?.x ?? 5, y: scaledDraft.outline?.y ?? 5, w: scaledDraft.outline?.w ?? 90, h: scaledDraft.outline?.h ?? 90,
  };
  const roomCenter = { x: roomBox.x + roomBox.w / 2, y: roomBox.y + roomBox.h / 2 };
  const tableBoxes = scaledDraft.items
    .filter((item) => item.kind === 'table' || item.kind === 'coffeeTable')
    .map((item) => itemFootprint(item, DEFAULT_FOOTPRINT.table));

  // Lieu vu en photo ou en vidéo : rien n’est ajouté à ce que l’image montre. Un plan composé garde ses décors.
  const seenPlace = draft.source === 'video' || draft.view === 'perspective' || appearance?.imageRole === 'photo';
  const usualChair = usualSeenChair(scaledDraft.items.flatMap((item) => (
    item.kind === 'table' ? [{ ...seenChair(item, item.chairColor), count: item.seats ?? 1 }]
      : item.kind === 'chair' && importedChairType(item, chairType) === chairType ? [{ ...seenChair(item, item.color), count: 1 }] : []
  )));
  let plainChairs = 0;
  const tableChairs = (item: RoomPlanVisionItem) => {
    const look = importedSeatLook(seenChair(item, item.chairColor));
    if (!seenPlace || item.seats === 0 || look.chairStyle || look.chairSeatColor) return look;
    if (usualChair) return importedSeatLook(usualChair);
    plainChairs += 1;
    return PLAIN_CHAIR;
  };

  for (const rawItem of scaledDraft.items) {
    const kind = rawItem.kind === 'flower' && isPottedPlant(rawItem.label) ? 'landscape' : resolveImportedKind(rawItem);
    const resolved = kind === rawItem.kind ? rawItem : { ...rawItem, kind };
    // Catégorie douteuse : le « ? » dans le nom invite à vérifier l’objet sur le plan.
    const item = isDoubtfulVisionItem(resolved) && resolved.label && !resolved.label.endsWith('?')
      ? { ...resolved, label: `${resolved.label} ?` }
      : resolved;
    if (isTentStructureItem(item, kind)) {
      tentSeen = true;
      continue;
    }
    if (kind === 'coffeeTable' || FIXTURE_KINDS.has(kind as RoomLayoutBlueprint['fixtures'][number]['kind'])) {
      // Table basse de salon : meuble « maison », sans chaises autour.
      const fixtureKind = kind === 'coffeeTable'
        ? 'homeFurniture'
        : kind as RoomLayoutBlueprint['fixtures'][number]['kind'];
      const isArchitectural =
        fixtureKind === 'door' ||
        fixtureKind === 'entrance' ||
        fixtureKind === 'partition' ||
        fixtureKind === 'column' ||
        fixtureKind === 'corridor' ||
        fixtureKind === 'stairs' ||
        fixtureKind === 'aisle';
      const allowed = isArchitectural || (caps.canFixtures && caps.fixtureKinds.includes(fixtureKind as RoomEditorCapabilities['fixtureKinds'][number]));
      if (!allowed) {
        const box = itemFootprint(item, DEFAULT_FOOTPRINT.zone);
        const zoneKind = resolveZoneKind(item, kind === 'carpet' ? 'carpet' : kind === 'buffet' ? 'buffet' : 'custom');
        const zone = {
          ...createBlueprintZone(fixtureAsZoneLabel(kind, item.label), zoneCount + 1, {
            zoneKind,
            material: asZoneMaterial(item.material) ?? (zoneKind === 'carpet' ? 'carpet' : undefined),
            color: item.color,
            w: box.w,
            h: box.h,
          }),
          x: box.x,
          y: box.y,
          rotation: item.rotation,
          storyId,
        };
        zoneCount += 1;
        furniture.push(zone);
        selection.push({ kind: 'zone', id: zone.id });
        warnings.push(`« ${zone.label} » importé comme zone — élément hors forfait décor.`);
        continue;
      }
      let created = applyFixtureLook(createNeutralFixtureForImport(fixtureKind), item);
      if (fixtureKind === 'landscape') {
        const style = kind === rawItem.kind ? inferLandscapeStyle(item.label) : 'pottedPlant';
        const meta = LANDSCAPE_STYLE_META[style];
        created = { ...created, landscapeStyle: style, label: meta.label, heightM: seenPlace ? importedPlantHeightM(style, item.heightM, itemSpanM(item, canvas)) : meta.heightM, color: item.color ?? meta.color };
        if (style === 'pool') created = { ...created, poolShape: inferPoolShape(item) };
      }
      if (fixtureKind === 'bar' && seenPlace) {
        created = { ...created, ...importedBarLook(item) };
      }
      if (fixtureKind === 'screen') {
        created = { ...created, ...importedScreenLook(item, canvas) };
      }
      if (kind === 'coffeeTable') {
        const style: HomeFurnitureStyle = item.material === 'plastic'
          ? 'plasticTable'
          : item.shape === 'round' || item.shape === 'oval' ? 'coffeeTable' : 'coffeeTableSquare';
        const meta = HOME_FURNITURE_META[style];
        created = { ...created, homeStyle: style, label: meta.label, heightM: meta.heightM, color: item.color ?? meta.color };
      }
      const homeStyle = kind === 'homeFurniture' && isHomeFurnitureStyle(item.homeStyle) ? item.homeStyle : undefined;
      if (kind === 'homeFurniture' && !homeStyle) {
        warnings.push(`« ${item.label || 'Meuble'} » non reconnu — à placer à la main.`);
        continue;
      }
      if (homeStyle) {
        const meta = HOME_FURNITURE_META[homeStyle];
        // La couleur lue sur un lit est celle du linge, pas de son cadre en bois.
        created = { ...created, homeStyle, label: meta.label, heightM: meta.heightM, color: homeStyle === 'bed' ? meta.color : item.color ?? meta.color };
      }
      const footprint = itemFootprint(item, homeStyle
        ? homeFurnitureFootprintPct(homeStyle, canvas.widthM, canvas.heightM)
        : { w: created.w, h: created.h });
      const turned = turnedByHand(item, footprint, canvas) ?? (homeStyle
        ? orientHomeFurniture(homeStyle, footprint, canvas, item.rotation, item.faces)
        : orientImportedBox(kind, footprint, item.rotation, canvas, roomCenter, item.faces, roomBox));
      const box = fixtureKind === 'bar' && seenPlace && item.barStyle !== 'island' && item.barStyle !== 'cart'
        ? importedBarBox(turned, barHasShelves(item), canvas, roomBox)
        : turned;
      const rot = (fixtureKind === 'door' || fixtureKind === 'entrance')
        ? normalizeDoorOrthogonal(box.rotation ?? 0)
        : box.rotation;
      const fixture = {
        ...created,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        rotation: rot,
        label: item.label || created.label,
        storyId,
      };
      fixtures.push(fixture);
      selection.push({ kind: 'fixture', id: fixture.id });
      continue;
    }

    if (kind === 'table') {
      const maxTablesCap = Math.max(caps.maxTables, 80);
      if (tableCount >= maxTablesCap) {
        warnings.push(`Limite de ${maxTablesCap} tables — tables supplémentaires ignorées.`);
        continue;
      }
      tableCount += 1;
      const box = itemFootprint(item, DEFAULT_FOOTPRINT.table);
      const shape = inferTableShape(item, caps.tableShapes);
      const tableRotation = seatingRotation(item, canvas, shape === 'rectangular' || shape === 'oval' || shape === 'arc');
      const table = {
        ...createBlueprintTable(tableCount, {
          shape,
          capacity: inferTableCapacity(item, shape),
          chairType,
        }),
        name: item.label || `Table ${tableCount}`,
        x: box.cx,
        y: box.cy,
        rotation: tableRotation,
        ...(draft.source === 'video' ? measuredTableSize(item, shape, tableRotation, canvas) : {}),
        tableColor: item.color ?? defaultTableColor,
        tableSurface: asTableSurface(item.surface) ?? defaultSurface,
        ...tableChairs(item),
        ...(item.tableLegs && IMPORTED_TABLE_LEGS[item.tableLegs] ? { tableBase: IMPORTED_TABLE_LEGS[item.tableLegs] } : {}),
        hasCenterpiece: item.hasCenterpiece === true,
        hasParasol: Boolean((item as any).hasParasol || item.label?.toLowerCase().includes('parasol') || item.label?.toLowerCase().includes('umbrella')),
        storyId,
      };
      furniture.push(table);
      selection.push({ kind: 'table', id: table.id });
      continue;
    }

    if (kind === 'row') {
      const maxRowsCap = Math.max(caps.maxRows, 40) + (venueSeating?.furniture.length ?? 0);
      if (rowCount >= maxRowsCap) {
        warnings.push(`Limite de ${maxRowsCap} rangées — rangées supplémentaires ignorées.`);
        continue;
      }
      rowCount += 1;
      const box = itemFootprint(item, DEFAULT_FOOTPRINT.row);
      const row = {
        ...createBlueprintRow(rowCount, {
          seatCount: inferRowSeatCount(item, canvas),
          chairType: importedChairType(item, chairType),
          x: box.cx,
          y: box.cy,
          label: item.label,
        }),
        rotation: seatingRotation(item, canvas, true),
        ...importedSeatLook(seenChair(item, item.color)),
        ...(typeof item.tier === 'number' && item.tier > 0
          ? { tier: item.tier, elevationM: Number((item.tier * IMPORTED_TIER_RISE_M).toFixed(2)) }
          : {}),
        storyId,
      };
      furniture.push(row);
      selection.push({ kind: 'row', id: row.id });
      continue;
    }

    if (kind === 'chair') {
      const chairCap = maxImportedChairs(caps);
      if (chairCount >= chairCap) {
        warnings.push(`Limite de ${chairCap} chaises isolées — les suivantes sont ignorées.`);
        continue;
      }
      chairCount += 1;
      const box = itemFootprint(item, DEFAULT_FOOTPRINT.chair);

      // Si une chaise est empilée au même endroit qu'une autre chaise déjà ajoutée, décaler initialement
      let initialCx = box.cx;
      let initialCy = box.cy;
      const duplicateCount = furniture.filter(
        (f) => f.kind === 'chair' && Math.hypot(f.x - initialCx, f.y - initialCy) < 0.5,
      ).length;
      if (duplicateCount > 0) {
        const offsetAngle = (((duplicateCount * 3) % 8) * Math.PI) / 4;
        initialCx = Math.max(2, Math.min(98, initialCx + Math.cos(offsetAngle) * 2.5));
        initialCy = Math.max(2, Math.min(98, initialCy + Math.sin(offsetAngle) * 2.5));
      }

      const chair = {
        ...createBlueprintChair(chairCount, {
          chairType: importedChairType(item, chairType),
          x: initialCx,
          y: initialCy,
          rotation: chairRotation(box, item, tableBoxes, canvas, roomBox),
        }),
        ...importedSeatLook(seenChair(item, item.color)),
        ...(item.label ? { label: item.label } : {}),
        storyId,
      };
      furniture.push(chair);
      selection.push({ kind: 'chair', id: chair.id });
      continue;
    }

    if (kind === 'zone') {
      if (!caps.canZones) {
        warnings.push(`« ${item.label || 'Zone'} » importée comme zone — édition limitée sur votre forfait.`);
      }
      zoneCount += 1;
      const box = itemFootprint(item, DEFAULT_FOOTPRINT.zone);
      const zone = {
        ...createBlueprintZone(item.label || 'Zone', zoneCount, {
          zoneKind: resolveZoneKind(item),
          material: asZoneMaterial(item.material),
          color: item.color,
          w: box.w,
          h: box.h,
        }),
        x: box.x,
        y: box.y,
        rotation: item.rotation,
        storyId,
      };
      furniture.push(zone);
      selection.push({ kind: 'zone', id: zone.id });
      continue;
    }

    warnings.push(`« ${item.label || kind} » non reconnu — non importé.`);
  }

  if (plainChairs > 0) warnings.push('Chaises non décrites : un modèle simple a été posé autour des tables. Touchez une table pour en choisir un autre.');

  const outlineShape = OUTLINE_SHAPES.has(scaledDraft.outline?.shape as RoomOutlineShape)
    ? scaledDraft.outline.shape as RoomOutlineShape
    : 'rectangle';
  const outline = {
    ...defaultRoomOutline(outlineShape),
    shape: outlineShape,
    x: scaledDraft.outline?.x ?? 5,
    y: scaledDraft.outline?.y ?? 5,
    w: scaledDraft.outline?.w ?? 90,
    h: scaledDraft.outline?.h ?? 90,
  };

  const wallTexture = asWallTexture(appearance?.wallTexture);
  const wallColor = appearance?.wallColor;
  const ceilingM = importedCeilingM(draft);
  const existingWalls = current.walls ?? [];
  let walls = existingWalls;
  let skippedWallImages = 0;
  // Espace ouvert (plein air) : on ne reproduit ni murs, ni portes, ni balcons ; seuls les éléments sont importés.
  // Un stade est à ciel ouvert : ses tribunes ferment l’espace, pas des murs de salle.
  const wasOpen = isOpenSpace(current.metadata);
  // Une cour filmée a de vrais murs, même si le plan de départ n’en avait pas : on les garde, sans toit.
  const filmedWalls = draft.source === 'video' && !venueSeating
    && (scaledDraft.walls ?? []).some((wall) => wall.type !== 'open' && wall.type !== 'railing');
  const openSpace = (wasOpen && !filmedWalls) || Boolean(draft.venue?.openAir && venueSeating);
  // Rien au-dessus de la cour : ni plafond ni toit, sauf si la vidéo en montre un.
  const openSky = filmedWalls && (draft.room?.openSky ?? wasOpen) && !appearance?.roofStyle;
  if (wasOpen && filmedWalls) warnings.push('Espace ouvert : les murs filmés ont été posés, sans toit.');
  if (openSpace) {
    if (venueSeating) walls = [];
    const before = fixtures.length;
    for (let i = fixtures.length - 1; i >= 0; i -= 1) {
      if (WALL_BOUND_FIXTURES.has(fixtures[i].kind)) fixtures.splice(i, 1);
    }
    if (fixtures.length < before && !venueSeating) warnings.push('Espace ouvert : portes et balcons vus sur la photo non importés.');
    for (let i = selection.length - 1; i >= 0; i -= 1) {
      const sel = selection[i];
      if (sel.kind === 'fixture' && !fixtures.some((f) => f.id === sel.id)) selection.splice(i, 1);
    }
  } else if (scaledDraft.walls && scaledDraft.walls.length > 0 && scaledDraft.walls.length < 3) {
    // Un ou deux murs seulement (« only VISIBLE walls ») : on ferme la salle avec le contour
    // et on reporte leurs portes et fenêtres sur le mur du contour correspondant.
    walls = mergeOpeningsOntoOutlineWalls(
      wallsFromRoomOutline(outline, {
        withEntrance: false,
        heightM: ceilingM,
        texture: wallTexture ?? existingWalls[0]?.texture ?? 'plaster',
      }).map((wall) => (draft.source === 'video' ? { ...wall, openings: [] } : wall)),
      scaledDraft.walls,
      canvas,
      (n) => { skippedWallImages += n; },
      (list) => { murals.push(...list); },
    ).map((wall) => ({ ...wall, color: wall.color ?? wallColor, storyId }));
    walls.forEach((wall) => selection.push({ kind: 'wall', id: wall.id }));
  } else if (scaledDraft.walls && scaledDraft.walls.length > 0) {
    walls = scaledDraft.walls.filter((wall) => wall.type !== 'open').map((wall) => {
      const segment = importedWallSegment({ ...wall, texture: asWallTexture(wall.texture) }, importedWallOpenings(wall), canvas, {
        heightM: ceilingM ?? 3,
        texture: wallTexture ?? existingWalls[0]?.texture ?? 'plaster',
        color: wallColor,
      });
      const decor = importedWallArt(wall, wallLengthMeters(segment, canvas), segment.heightM, undefined, segment);
      skippedWallImages += decor.skippedImages;
      murals.push(...decor.murals);
      return { ...segment, ...(decor.art.length ? { art: decor.art } : {}), storyId };
    });
    walls.forEach((wall) => selection.push({ kind: 'wall', id: wall.id }));
  } else {
    walls = wallsFromRoomOutline(outline, {
      withEntrance: false,
      heightM: ceilingM,
      texture: wallTexture ?? existingWalls[0]?.texture ?? 'plaster',
    }).map((wall) => ({ ...wall, color: wallColor, storyId }));
    // Les fenêtres du contour sont un décor par défaut : une salle de spectacle ou filmée n’en a pas.
    if (venueSeating || draft.source === 'video') walls = walls.map((wall) => ({ ...wall, openings: [] }));
    walls = anchorDoorsToWalls(walls, fixtures, selection, canvas);
    if (!existingWalls.length) {
      warnings.push('Contour généré automatiquement d’après l’analyse IA.');
    }
  }

  if (draft.source === 'video') standFreeScreens(fixtures, openSpace ? [] : walls, canvas);
  const curtains = draft.source === 'video'
    ? hangVideoCurtains(walls, appearance?.curtainColor, canvas)
    : { walls, showCurtains: appearance?.curtainColor ? true : current.metadata.showCurtains };
  walls = curtains.walls;

  if (skippedWallImages > 0) {
    warnings.push(`${skippedWallImages} image${skippedWallImages > 1 ? 's' : ''} murale${skippedWallImages > 1 ? 's' : ''} repérée${skippedWallImages > 1 ? 's' : ''} : ajoutez vos photos depuis « Images et graffitis » du mur.`);
  }

  // Un mur de cour n’a ni plinthe ni corniche.
  if (openSky) walls = walls.map((wall) => ({ ...wall, trim: 'none' as const }));

  assignImportedTiers(furniture, fixtures, current.roomType);
  // Chaque objet importé se déplace seul ; seules les rangées d’un même gradin restent ensemble.
  const banks = importedBankGroups(furniture);
  for (const item of furniture) {
    if (banks.has(item.id)) item.groupId = banks.get(item.id);
  }

  const imageRole = resolveImageRole(draft);
  const seenFloor = asFloorType(appearance?.floorType);
  // Moquette vue avec sa couleur : fibre écrue teintée, quelle que soit la couleur (même très claire).
  const observedFloor = (seenFloor === 'moquette' || seenFloor === 'moquetteRouge') && appearance?.floorColor ? 'moquetteUnie' : seenFloor;
  const importedImage = options.imageUrl;
  const keepExistingFloor = Boolean(current.metadata.floorImageUrl)
    && current.metadata.floorImageUrl !== importedImage
    && current.metadata.floorImageFit !== 'cover';

  if (draft.view === 'perspective' || imageRole === 'photo') {
    warnings.push('Photo en perspective : le sol reprend la matière et la couleur vues, sans poser l’image en fond.');
  }

  const roof = resolveImportedRoof(appearance, current, tentSeen);
  if (current.roomType !== 'TENT' && roof.showRoof && (roof.roofStyle === 'tentSwag' || roof.roofStyle === 'pagoda')) {
    warnings.push('Tente reconnue : parois en toile et éclairage de tente appliqués.');
  }
  const chandelierFixtures = fixtures.filter((fixture) => fixture.kind === 'chandelier');

  // Une salle filmée garde ses vrais écarts (banquette contre le mur, tables serrées) :
  // les normes de placement pour réception ne s’appliquent qu’aux plans composés.
  const aligned = tidyImportedFloorLayout(ensureBlueprintDefaults({
    ...current,
    roomOutline: outline,
    walls,
    furniture: draft.source === 'video' && !openSpace ? clipFloorsToRoom(furniture, outline) : furniture,
    fixtures,
    canvas,
    metadata: {
      ...current.metadata,
      defaultTableColor: defaultTableColor ?? current.metadata.defaultTableColor,
      defaultTableSurface: defaultSurface ?? current.metadata.defaultTableSurface,
      wallPaintColor: wallColor ?? current.metadata.wallPaintColor,
      floorColor: appearance?.floorColor ?? current.metadata.floorColor,
      floorImageUrl: keepExistingFloor ? current.metadata.floorImageUrl : undefined,
      floorType: observedFloor ?? current.metadata.floorType,
      floorImageFit: keepExistingFloor ? current.metadata.floorImageFit : undefined,
      roofStyle: roof.roofStyle,
      showRoof: openSpace || openSky ? false : roof.showRoof,
      ...(openSpace && venueSeating ? { showWalls: false } : wasOpen && filmedWalls ? { showWalls: true } : {}),
      openSky: openSky || undefined,
      // Tente vue par l’IA : parois en toile et éclairage de tente, sans changer le type de salle.
      tentVenue: current.roomType !== 'TENT'
        && !openSpace
        && roof.showRoof === true
        && (roof.roofStyle === 'tentSwag' || roof.roofStyle === 'pagoda')
        ? true
        : undefined,
      curtainColor: appearance?.curtainColor ?? current.metadata.curtainColor,
      showCurtains: curtains.showCurtains,
      // Les lustres importés sont dessinés à leur place : pas de jeu d’ambiance en double par-dessus.
      showChandeliers: chandelierFixtures.length > 0 ? false : current.metadata.showChandeliers,
      ...(draft.room?.light
        ? { lightingPreset: IMPORTED_LIGHT[draft.room.light] }
        // Grande salle importée : lumière de salle allumée, pour voir les rangs et non le noir du spectacle.
        : venueSeating ? { lightingPreset: openSpace ? 'day' as const : 'conference' as const } : {}),
      // Salle relevée dans une vidéo : rien que ce qui a été filmé, sans plantes ni projecteurs d’ambiance.
      ...(draft.room ? { showDecorPlants: false, showUplights: false } : {}),
    },
  }), { keepRealSpacing: draft.source === 'video' || Boolean(venueSeating) });
  if (!openSpace && !venueSeating) {
    aligned.fixtures = clearFixturesOfWalls(aligned.fixtures, walls, canvas);
    aligned.furniture = clearChairsOfWalls(aligned.furniture, walls, canvas);
  }
  if (draft.source === 'video' && !venueSeating) {
    aligned.furniture = clearTableChairs(standStoolsAtBars(aligned.furniture, aligned.fixtures, canvas), aligned.fixtures, canvas, openSpace ? undefined : roomBox);
  }

  return {
    blueprint: refreshBlueprintMetadata(aligned),
    warnings: warnings.filter((item, index, all) => all.indexOf(item) === index),
    selection,
    murals,
  };
}
