import type { RoomWallArt } from './roomWallArt.ts';
import { LANDSCAPE_STYLE_META, landscapeFootprintPct, type LandscapeStyle } from './roomOutdoorUtils.ts';
import { HOME_FURNITURE_META } from './roomHomeFurniture.ts';
import { concentricRowCurvePercent, rowSeatCode, seatsGrownForTier } from './roomAmphitheaterGeom.ts';
import { getTableSeatPlacement3D, tablePlateSizeMeters, type TableSeatingSide } from './tablePlanUtils.ts';
export type { TableSeatingSide } from '@/lib/tablePlanUtils';
import { enforceRealLayoutClearances, estimateTableSizeMeters, estimateRowSizeMeters } from './roomLayoutClearance.ts';
import { releaseImportedGroups } from './roomImportGroups.ts';
import { loungeSeats } from './roomLoungeSeats.ts';
import { standSeats } from './roomStands.ts';
import { MAX_SEATS_BETWEEN_AISLES, exitUnits, requiredExits, requiredPmrPlaces } from './roomSafetyNorms.ts';

export { estimateAmphitheaterSeats, rowCurveFactor, rowCurvePercent, rowSeatCode } from './roomAmphitheaterGeom.ts';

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
export type TableShape = 'round' | 'rectangular' | 'square' | 'oval' | 'cocktail' | 'highTop' | 'arc';
/** Piètement de table (banquet, rectangulaire, ovale). */
export type TableBaseStyle = 'pedestal' | 'fourLegs' | 'trestle' | 'hairpin' | 'cross' | 'steelLegs';
export const tableBaseLabels: Record<TableBaseStyle, string> = {
  pedestal: 'Pied central',
  fourLegs: '4 pieds bois',
  trestle: 'Tréteaux',
  hairpin: 'Pieds épingle (métal)',
  cross: 'Croisillon',
  steelLegs: '4 pieds acier (carrés)',
};
/** Teinte par défaut de chaque piètement. */
export const tableBaseDefaultColor: Record<TableBaseStyle, string> = {
  pedestal: '#6b7280',
  fourLegs: '#7a5536',
  trestle: '#9a7552',
  hairpin: '#1f1f1f',
  cross: '#b08d57',
  steelLegs: '#8b8f95',
};
/** Les formes qui acceptent un piètement au choix. */
export function tableAcceptsBase(shape: TableShape): boolean {
  return shape === 'round' || shape === 'rectangular' || shape === 'square' || shape === 'oval';
}
/** Finition du plateau de table (3D). */
export type TableSurfaceStyle = 'wood' | 'linen' | 'walnut' | 'marble' | 'darkWood' | 'whiteLacquer' | 'glass';
/** Style de fauteuil / chaise (surtout fauteuils). */
export type ChairStyle =
  | 'classic'
  | 'lounge'
  | 'club'
  | 'bergere'
  | 'modern'
  | 'chiavari'
  | 'napoleon'
  | 'crossback'
  | 'tolix'
  | 'ghost'
  | 'panton'
  | 'louis'
  | 'ovalBack'
  | 'wishbone'
  | 'tiffany'
  | 'phoenix'
  | 'windsor'
  | 'bistro'
  | 'scandi'
  | 'cinema'
  | 'throne'
  | 'peacock'
  | 'egg'
  | 'tulip'
  | 'ladderBack'
  | 'slatted'
  | 'woven'
  | 'barrel'
  | 'shell'
  | 'acapulco'
  | 'parsons';
/** Matériau d’assise. */
export type SeatMaterial =
  | 'velvet'
  | 'leather'
  | 'linen'
  | 'fabric'
  | 'wood'
  | 'plastic'
  | 'boucle'
  | 'suede'
  | 'mesh'
  | 'rattan';
export type TableArrangePreset = 'grid' | 'banquet' | 'ushape' | 'circle' | 'longBanquet';
export type ArrangeDensity = 'compact' | 'comfortable' | 'ample';
export type TableStyleField =
  | 'shape'
  | 'chairType'
  | 'chairStyle'
  | 'seatMaterial'
  | 'tableColor'
  | 'tableSurface'
  | 'capacity'
  | 'hasCouverts'
  | 'couvertStyle'
  | 'hasCenterpiece'
  | 'centerpieceStyle'
  | 'dimensions'
  | 'pmr';
export type StageShape = 'rect' | 'semiCircle';
/** Variantes d’estrade événementielle (orateur, couple, passerelle…). */
export type PodiumStyle =
  | 'speaker'
  | 'lectern'
  | 'couple'
  | 'circular'
  | 'runway'
  | 'bandRiser'
  | 'honor'
  | 'steps';
/** Instruments de concert posables au sol ou sur un podium. */
export type InstrumentStyle =
  | 'piano'
  | 'upright'
  | 'keyboard'
  | 'drums'
  | 'guitar'
  | 'bass'
  | 'doubleBass'
  | 'cello'
  | 'harp'
  | 'micStand'
  | 'sax'
  | 'trumpet'
  | 'violin'
  | 'conga'
  | 'cajon'
  | 'mixer'
  | 'amp'
  | 'speaker';
/** Comptoir de bar et verrerie associée. */
export type BarStyle =
  | 'cocktail'
  | 'wine'
  | 'champagne'
  | 'beer'
  | 'coffee'
  | 'whiskey'
  | 'island'
  | 'lShaped'
  | 'juice'
  | 'mocktail'
  | 'tapas'
  | 'tea'
  | 'tiki'
  | 'gin'
  | 'dessert'
  | 'iceCream'
  | 'neonClub'
  | 'oyster'
  | 'cart';
export type RoofStyle =
  | 'flat'
  | 'tentSwag'
  | 'pagoda'
  | 'gabled'
  | 'coffered'
  | 'glassCanopy'
  | 'dome'
  | 'pergola'
  | 'mansard'
  | 'skylight'
  | 'fabricStretch'
  | 'clearTent'
  | 'barrel'
  | 'sawtooth';

export type ScreenKind =
  | 'stageLedWall'
  | 'wallTv'
  | 'tableMonitor'
  | 'laptop'
  | 'desktopPc'
  | 'cinemaScreen'
  | 'ledCurvedWall'
  | 'videoWall'
  | 'motorizedScreen'
  | 'tripodScreen'
  | 'ledTotem'
  | 'tvCart'
  | 'inflatableScreen';
export type ScreenRatio = '16:9' | '21:9' | '9:16' | '32:9' | '1.43:1';
export type ScreenContent = 'presentation' | 'video' | 'matrix' | 'off' | 'glow';

export const screenKindLabels: Record<ScreenKind, string> = {
  stageLedWall: 'Mur LED scénique (Truss)',
  wallTv: 'Télévision murale (Accrochée)',
  tableMonitor: 'Écran de table / Régie',
  laptop: 'Ordinateur portable (Laptop)',
  desktopPc: 'Ordinateur fixe (PC tout-en-un)',
  cinemaScreen: 'Grand écran de cinéma (toile tendue)',
  ledCurvedWall: 'Mur LED incurvé (immersif)',
  videoWall: 'Mur d’images 3 × 3 (dalles bord fin)',
  motorizedScreen: 'Toile motorisée + vidéoprojecteur',
  tripodScreen: 'Écran de projection sur trépied',
  ledTotem: 'Totem LED vertical (affichage)',
  tvCart: 'Télévision sur pied roulant',
  inflatableScreen: 'Écran gonflable (cinéma plein air)',
};

export const screenRatioLabels: Record<ScreenRatio, string> = {
  '16:9': 'Paysage standard (16:9)',
  '21:9': 'Cinéma ultra-large (21:9)',
  '9:16': 'Portrait vertical / Totem (9:16)',
  '32:9': 'Double écran panoramique (32:9)',
  '1.43:1': 'Grand format IMAX (1.43:1)',
};

/**
 * Réglages par défaut à la pose d’un écran : hauteur du bas de l’image (m) et inclinaison (°).
 * Les écrans de table prennent la hauteur du plateau sur lequel ils sont posés.
 */
export const screenKindDefaults: Record<ScreenKind, { elevationM: number; tiltDeg: number; tabletop?: boolean }> = {
  stageLedWall: { elevationM: 0, tiltDeg: 0 },
  wallTv: { elevationM: 1.6, tiltDeg: 4 },
  tableMonitor: { elevationM: 0.76, tiltDeg: 6, tabletop: true },
  laptop: { elevationM: 0.76, tiltDeg: 0, tabletop: true },
  desktopPc: { elevationM: 0.76, tiltDeg: 4, tabletop: true },
  cinemaScreen: { elevationM: 1.2, tiltDeg: 0 },
  ledCurvedWall: { elevationM: 0.5, tiltDeg: 0 },
  videoWall: { elevationM: 0.9, tiltDeg: 0 },
  motorizedScreen: { elevationM: 1, tiltDeg: 0 },
  tripodScreen: { elevationM: 0.9, tiltDeg: 0 },
  ledTotem: { elevationM: 0.08, tiltDeg: 0 },
  tvCart: { elevationM: 1.05, tiltDeg: 0 },
  inflatableScreen: { elevationM: 1.3, tiltDeg: 0 },
};

/** Format d’image par défaut de chaque écran. */
export const screenKindDefaultRatio: Partial<Record<ScreenKind, ScreenRatio>> = {
  cinemaScreen: '21:9',
  ledTotem: '9:16',
};

/** Largeur / hauteur de l’image pour un format donné (« 9:16 » d’un grand écran = format plat 1.85). */
export function screenRatioAspect(ratio: ScreenRatio | string | undefined, fallback = 16 / 9): number {
  switch (ratio) {
    case '16:9': return 16 / 9;
    case '21:9': return 21 / 9;
    case '32:9': return 32 / 9;
    case '9:16': return 9 / 16;
    case '1.43:1': return 1.43;
    default: return fallback;
  }
}

/** Grands écrans que regarde toute une salle (vue du public, repère de la scène). */
export function isAudienceScreenKind(kind: ScreenKind | undefined): boolean {
  return (
    !kind ||
    kind === 'stageLedWall' ||
    kind === 'cinemaScreen' ||
    kind === 'ledCurvedWall' ||
    kind === 'videoWall' ||
    kind === 'motorizedScreen' ||
    kind === 'inflatableScreen'
  );
}

/** Écrans posés sur une table ou une régie (hauteur prise sur le plateau). */
export function isTabletopScreenKind(kind: ScreenKind | undefined): boolean {
  return Boolean(kind && screenKindDefaults[kind]?.tabletop);
}

/** Écrans fixés au mur ou posés sur un meuble : ils ne bloquent pas le passage. */
export function isNonBlockingScreenKind(kind: ScreenKind | undefined): boolean {
  return kind === 'wallTv' || isTabletopScreenKind(kind);
}

export type RoomFixtureKind =
  | 'stage'
  | 'podium'
  | 'aisle'
  | 'corridor'
  | 'entrance'
  | 'door'
  | 'chandelier'
  | 'pillar'
  | 'perimeter'
  | 'column'
  | 'flower'
  | 'carpet'
  | 'buffet'
  | 'stairs'
  | 'balcony'
  | 'arch'
  | 'partition'
  | 'decal'
  | 'pedestal'
  | 'stringLight'
  | 'fountain'
  | 'gazebo'
  | 'djBooth'
  | 'speaker'
  | 'screen'
  | 'instrument'
  | 'bar'
  | 'orderCounter'
  | 'pickupCounter'
  | 'pizzaOven'
  | 'kitchenLine'
  | 'displayCase'
  | 'stylingStation'
  | 'washBasin'
  | 'condimentStation'
  | 'loungeSofa'
  | 'car'
  | 'parasol'
  | 'landscape'
  | 'homeFurniture'
  | 'customElement';
export type FloorDecalKind = 'rose' | 'butterfly' | 'custom' | 'path';
export type PedestalStyle = 'squareWhite' | 'columnGold';
export type { CenterpieceStyle, CouvertStyle } from './roomTableware.ts';
import { SPEAKER_STYLE_SPECS, type SpeakerStyle } from './roomMusic.ts';
import type { CenterpieceStyle, CouvertStyle } from './roomTableware.ts';
export { centerpieceStyleLabels, couvertStyleLabels } from './roomTableware.ts';
export type StageRoofStyle = 'none' | 'gabled';
export type StageRig = 'none' | 'truss' | 'concert' | 'wedding';
export const stageRigLabels: Record<StageRig, string> = {
  none: 'Aucun',
  truss: 'Portique truss + lumières',
  concert: 'Concert (truss, sono, écran LED)',
  wedding: 'Mariage (drapé et rideau lumineux)',
};

export type RoomOutlineShape =
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'lShape'
  | 'rShape'
  | 'tShape'
  | 'uShape'
  | 'hexagon'
  | 'octagon'
  | 'pentagon'
  | 'triangle'
  | 'diamond'
  | 'trapezoid'
  | 'stadium'
  | 'cross'
  /** Contour libre (`points`) : bâtiment de plusieurs salles. */
  | 'custom';
export type { ColumnShape, ColumnMaterial, ColumnCapital, ColumnBase } from './roomColumnStyles.ts';
import type { ColumnShape, ColumnMaterial, ColumnCapital, ColumnBase } from './roomColumnStyles.ts';
export type FlowerType = 'rose' | 'tulipe' | 'orchidee' | 'tournesol' | 'lavande' | 'boquet' | 'personnalise';

/** Type de zone au sol (piste, VIP, moquette…). */
export type ZoneKind = 'dance' | 'vip' | 'buffet' | 'carpet' | 'custom' | 'plot' | 'stand' | 'sport';
/**
 * Emplacement (zoneKind « plot ») : surface délimitée sans murs ni revêtement posé,
 * pour découper un espace ouvert (stands, lots, coins). Seule la bordure change.
 */
export type PlotBorderStyle = 'paint' | 'rope' | 'none';
export const plotBorderLabels: Record<PlotBorderStyle, string> = {
  paint: 'Marquage au sol',
  rope: 'Piquets et cordon',
  none: 'Teinte seule',
};
/** Matériau de surface pour zones / moquettes. */
export type SofaStyle = 'upholstered' | 'metalFrame';

export const sofaStyleLabels: Record<SofaStyle, string> = {
  upholstered: 'Rembourré',
  metalFrame: 'Cadre métallique',
};

export type PartitionStyle = 'curved' | 'straight';

export const partitionStyleLabels: Record<PartitionStyle, string> = {
  curved: 'Arrondie et fleurie',
  straight: 'Droite',
};

export type ZoneMaterial = 'wood' | 'carpet' | 'vinyl' | 'led' | 'marble' | 'concrete' | 'parquet' | 'epoxy' | 'grass' | 'gravel' | 'brick' | 'tile';

/** Styles de texture murale pour le rendu WebGL. */
export type WallTextureStyle =
  | 'plaster'
  | 'brick'
  | 'wood'
  | 'concrete'
  | 'wallpaper'
  | 'stone'
  | 'limewash'
  | 'tadelakt'
  | 'boardConcrete'
  | 'paintedBrick'
  | 'fluted'
  | 'travertine'
  | 'slate'
  | 'metalCorrugated'
  | 'metroTile'
  | 'woodPanel';
/** Styles de porte configurables. */
export type DoorStyle =
  | 'single'
  | 'double'
  | 'sliding'
  | 'arch'
  | 'glass'
  | 'panel'
  | 'pivot'
  | 'folding'
  | 'fireExit'
  | 'frenchDoor'
  | 'barnDoor'
  | 'grandPortal'
  | 'velvetCurtain'
  | 'atelier'
  | 'cassette';

export const doorStyleLabels: Record<DoorStyle, string> = {
  single: 'Simple battante',
  double: 'Double battante',
  frenchDoor: 'Porte française (croisillons)',
  sliding: 'Coulissante moderne',
  barnDoor: 'Porte de grange bois rustique',
  grandPortal: 'Grand portail royal doré',
  velvetCurtain: 'Sas rideaux velours VIP',
  arch: 'Arche florale / cintrée',
  glass: 'Vitrée contemporaine',
  panel: 'Moulurée classique',
  pivot: 'Pivotante XXL',
  folding: 'Baie accordéon',
  fireExit: 'Issue de secours (sécurisée)',
  atelier: 'Verrière d’atelier (acier)',
  cassette: 'Porte à cassettes moulurées',
};

export const doorStyleHints: Record<DoorStyle, string> = {
  single: 'Battant standard avec poignée laiton',
  double: 'Double battant symétrique',
  frenchDoor: 'Verre et petits carreaux chic',
  sliding: 'Discrète, gain de place',
  barnDoor: 'Style champêtre Pinterest sur rail noir',
  grandPortal: 'Finition dorée & colonnes d’honneur',
  velvetCurtain: 'Drapé théâtral rouge ou ivoire',
  arch: 'Cintrée avec composition florale',
  glass: 'Transparence et cadre fin',
  panel: 'Boiserie traditionnelle',
  pivot: 'Design minimaliste de prestige',
  folding: 'Ouverture panoramique',
  fireExit: 'Signalétique réglementaire rétroéclairée',
  atelier: 'Profils acier noir et petits carreaux vitrés, esprit loft',
  cassette: 'Six panneaux moulurés laqués, esprit haussmannien',
};

/** Styles d’allées centrales et tapis d’honneur (inspiré Pinterest & Galas). */
export type AisleStyle =
  | 'royalRed'
  | 'whiteMirror'
  | 'botanicalRunner'
  | 'rusticWood'
  | 'damaskGold'
  | 'ledRunway'
  | 'blackVelvet'
  | 'sequinGold'
  | 'marbleInlay'
  | 'fairyLight'
  | 'herringbone'
  | 'silkIvory';

export const aisleStyleLabels: Record<AisleStyle, string> = {
  royalRed: 'Tapis rouge royal (ganse or)',
  whiteMirror: 'Allée miroir blanc laqué',
  botanicalRunner: 'Allée lin poudré & pétales',
  rusticWood: 'Plancher chêne vintage',
  damaskGold: 'Brocart jacquard or & ivoire',
  ledRunway: 'Catwalk lumineux LED',
  blackVelvet: 'Velours noir haute couture',
  sequinGold: 'Paillettes or cinéma',
  marbleInlay: 'Marbre incrusté & filet or',
  fairyLight: 'Guirlande fairy lights',
  herringbone: 'Chevron chêne cérémonie',
  silkIvory: 'Soie ivoire nacrée',
};

export const aisleStyleHints: Record<AisleStyle, string> = {
  royalRed: 'Velours pourpre avec liseré doré',
  whiteMirror: 'Reflets laqués prestige immaculé',
  botanicalRunner: 'Romantique avec pétales et lanternes',
  rusticWood: 'Lames de parquet chevron chaleureux',
  damaskGold: 'Motifs baroques grand siècle',
  ledRunway: 'Podium moderne avec bande néon',
  blackVelvet: 'Gala contemporain contrasté',
  sequinGold: 'Tapis scintillant première / gala',
  marbleInlay: 'Dallage blanc veiné, liseré laiton',
  fairyLight: 'Bordure de micro-LED chaudes',
  herringbone: 'Lames en V, allure manoir',
  silkIvory: 'Reflet satiné mariage jour',
};

/** Styles de lustres et suspensions décoratives. */
export type ChandelierFixtureStyle =
  | 'crystalCascade'
  | 'brassRings'
  | 'bohoPampas'
  | 'botanicalHalo'
  | 'fairyCanopy'
  | 'candleCandelabra'
  | 'modernMinimal'
  | 'lantern'
  | 'industrialDome';

export const chandelierFixtureStyleLabels: Record<ChandelierFixtureStyle, string> = {
  crystalCascade: 'Cascade de cristal royal',
  brassRings: 'Halos géométriques laiton brossé',
  bohoPampas: 'Suspension rotin & herbe de pampa',
  botanicalHalo: 'Couronne végétale suspendue',
  fairyCanopy: 'Ciel étoilé micro-LED',
  candleCandelabra: 'Candélabre grand siècle (bougies)',
  modernMinimal: 'Cylindre épuré architectural',
  lantern: 'Lanterne suspendue fer forgé',
  industrialDome: 'Trio de dômes industriels',
};

export const chandelierFixtureStyleHints: Record<ChandelierFixtureStyle, string> = {
  crystalCascade: 'Pampilles scintillantes et reflets dorés',
  brassRings: 'Anneaux d’or imbriqués tendance',
  bohoPampas: 'Esprit bohème chic naturel',
  botanicalHalo: 'Orchidées, roses et feuillages suspendus',
  fairyCanopy: 'Nappe féérique lumineuse',
  candleCandelabra: 'Ambiance château et lueurs chaudes',
  modernMinimal: 'Lumière ciblée contemporaine',
  lantern: 'Élégance classique intemporelle',
  industrialDome: 'Émail noir et ampoules à filament',
};

/** Styles de disposition pour amphithéâtre / gradins. */
export type AmphitheaterStyle =
  | 'modernFan'
  | 'romanSemiCircle'
  | 'tieredSteps'
  | 'horseshoeU'
  | 'cinemaStadium';

export const amphitheaterStyleLabels: Record<AmphitheaterStyle, string> = {
  modernFan: 'Éventail royal (Arc étagé)',
  romanSemiCircle: 'Théâtre antique (Demi-cercle 180°)',
  tieredSteps: 'Gradins droits étagés',
  horseshoeU: 'Fer à cheval (U-shape immersif)',
  cinemaStadium: 'Salle de cinéma (gradins stadium + grand écran)',
};
/** Styles de fenêtre configurables. */
export type WindowStyle = 'rectangular' | 'arched' | 'bay' | 'french';
/** Matériau d’ouverture (porte / fenêtre). */
export type OpeningMaterial =
  | 'wood'
  | 'glass'
  | 'metal'
  | 'painted'
  | 'oak'
  | 'walnut'
  | 'lacquer'
  | 'brass'
  | 'blackSteel';

export interface RoomWallOpening {
  id: string;
  kind: 'door' | 'window';
  /** Position le long du mur (0 = début, 1 = fin). */
  t: number;
  widthM: number;
  heightM: number;
  /** Hauteur du bas de l’ouverture (0 = sol pour portes). */
  sillM?: number;
  style: DoorStyle | WindowStyle;
  /** Bois, vitre, métal, peint. */
  material?: OpeningMaterial;
  color?: string;
  /** Couleur du dormant / huisserie. */
  frameColor?: string;
  /** Paillasson devant la porte. */
  hasMat?: boolean;
  matColor?: string;
  /** Porte : finition des poignées et paumelles. */
  hardwareFinish?: import('@/lib/roomHomeFurniture').HomeMetalFinish;
  /** Simple passage : la porte ou la fenêtre est dans le mur d’à côté (deux salles dos à dos). */
  bare?: boolean;
  /** Rideaux (fenêtres). */
  hasCurtains?: boolean;
  curtainColor?: string;
}

export interface RoomWallSegment {
  id: string;
  /** Coordonnées en % du canvas (0–100). */
  start: { x: number; y: number };
  end: { x: number; y: number };
  heightM: number;
  thicknessM: number;
  texture: WallTextureStyle;
  color?: string;
  openings?: RoomWallOpening[];
  /** Images et graffitis posés sur la face intérieure. */
  art?: RoomWallArt[];
  /** Bandes peintes côté salle : soubassement, filets, frise. */
  bands?: import('./roomWallPaint.ts').RoomWallBand[];
  /** Menuiserie décorative côté salle (plinthe et corniche par défaut). */
  trim?: import('./roomWallTrim.ts').WallTrimStyle;
  /** Teinte des moulures (blanc cassé par défaut). */
  trimColor?: string;
  /** Étage (maison multi-niveaux). */
  storyId?: string;
  /**
   * Face côté salle (+1 à gauche, −1 à droite du mur parcouru du début vers la fin). Absente : la face
   * qui regarde le centre du plan, vrai pour une salle seule mais pas entre deux salles d’un bâtiment.
   */
  inner?: 1 | -1;
}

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
  canvasWidthM?: number;
  canvasHeightM?: number;
  arrangePreset?: TableArrangePreset;
  totalSeats?: number;
}

export interface SavedRoomTemplate {
  id: string;
  name: string;
  description: string;
  roomType: RoomType;
  snapshot: RoomLayoutBlueprint;
}

/** Une salle d’un bâtiment : elle garde son sol et sa hauteur de plafond, même mitoyenne d’une autre. */
export interface RoomBuildingSpace {
  /** Sol propre à la salle ; absent = le sol général du plan. */
  floorType?: import('@/lib/roomThemeUtils').FloorType;
  floorColor?: string;
  ceilingM?: number;
  /** Cour ou terrasse : pas de plafond. */
  openSky?: boolean;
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
    /** Contour libre (`shape: 'custom'`) : sommets en % de la boîte du contour. */
    points?: Array<{ x: number; y: number }>;
  };
  /** Murs procéduraux (éditeur 2.5D / WebGL). `[]` = sans murs ; `undefined` = générés depuis le contour. */
  walls?: RoomWallSegment[];
  canvas: { widthM: number; heightM: number };
  fixtures: Array<{
    id: string;
    kind: RoomFixtureKind;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation?: number;
    label?: string;
    /** Canapé : salon rembourré (par défaut) ou structure en tube d’acier apparent. */
    sofaStyle?: SofaStyle;
    /** Cloison : muret arrondi fleuri (par défaut) ou panneau droit, à la hauteur `heightM`. */
    partitionStyle?: PartitionStyle;
    /** Canapé : tissu du dossier s’il diffère de l’assise (`color`). */
    backColor?: string;
    columnShape?: ColumnShape;
    /** Colonne : matière du fût (pierre, marbre, bois, métal…). Absente = pierre d’origine non teintée. */
    columnMaterial?: ColumnMaterial;
    /** Colonne : style du chapiteau (haut). */
    columnCapital?: ColumnCapital;
    /** Colonne : style de la base. */
    columnBase?: ColumnBase;
    /** Colonne : hauteur en mètres (2,6 m par défaut). */
    columnHeightM?: number;
    /** Colonne : monte jusqu’au plafond (suit la hauteur des murs). */
    columnToCeiling?: boolean;
    /** Colonne : teinte des moulures de base et de chapiteau (dorure…). */
    columnTrimColor?: string;
    color?: string;
    imageUrl?: string;
    imageCrop?: ImageCropRect;
    /** Guirlande : style d’ampoules, tracé et accroche. */
    stringLightStyle?: import('./roomStringLights.ts').StringLightStyle;
    stringLightLayout?: import('./roomStringLights.ts').StringLightLayout;
    stringLightMount?: import('./roomStringLights.ts').StringLightMount;
    flowerType?: FlowerType;
    flowerColor?: string;
    /** Matériau / texture pour moquette, scène, podium, buffet… */
    material?: ZoneMaterial;
    /** Podium / scène / escalier : hauteur réelle en mètres. */
    heightM?: number;
    /** Empreinte de la scène : rectangle ou demi-lune. */
    stageShape?: StageShape;
    /** Variante de podium (orateur, couple, passerelle…). */
    podiumStyle?: PodiumStyle;
    /** Instrument de concert (piano, batterie, micro…). */
    instrumentStyle?: InstrumentStyle;
    /** Instrument : teinte du corps (laque, fûts, bois, cuivre). */
    instrumentFinish?: string;
    /** Type de bar (cocktail, vin, champagne…). */
    barStyle?: BarStyle;
    /** Enceinte : sur pied, baffle au sol ou colonne (voir roomMusic). */
    speakerStyle?: import('./roomMusic.ts').SpeakerStyle;
    /** Bar : habillage choisi (sinon celui du type de bar, voir roomBarDesign). */
    barFront?: import('@/lib/roomBarDesign').BarFront;
    barTop?: import('@/lib/roomBarDesign').BarTop;
    barBack?: import('@/lib/roomBarDesign').BarBack;
    barStool?: import('@/lib/roomBarDesign').BarStool;
    barMetal?: import('@/lib/roomBarDesign').BarMetal;
    /** Aménagement extérieur (arbre, haie, piscine, brasero…). */
    landscapeStyle?: import('@/lib/roomOutdoorUtils').LandscapeStyle;
    /** Mobilier résidentiel (lit, dressing, mur TV, îlot, baignoire…). */
    homeStyle?: import('@/lib/roomHomeFurniture').HomeFurnitureStyle;
    /** Espace vert (`landscapeStyle: 'garden'`) : gazon, bordure, fleurs, arbustes, arbres, chemin. */
    garden?: Partial<import('@/lib/roomGardenLayout').GardenOptions>;
    /** Salle de bain : finition de la robinetterie (chrome, laiton, noir). */
    homeMetalFinish?: import('@/lib/roomHomeFurniture').HomeMetalFinish;
    /** Piscine : forme du bassin (rectangulaire, haricot, ovale, en L…). */
    poolShape?: import('@/lib/roomOutdoorUtils').PoolShape;
    /** Piscine : type de bassin, eau, revêtement, margelles, accès, projecteurs, décor flottant. */
    pool?: Partial<import('@/lib/roomPoolDesign').PoolOptions>;
    /** Élément créé à partir d’une image ou d’une vidéo (découpe 3D, panneau, bloc, écran…). */
    customElement?: import('@/lib/roomCustomElements').CustomElementDefinition;
    /** Podium / escalier : nombre de marches. */
    steps?: number;
    /** Buffet : afficher assiettes / couverts. */
    hasCouverts?: boolean;
    /** Buffet : style d’implantation. */
    buffetStyle?: 'straight' | 'corner' | 'island';
    /** Escalier : orientation (0 = haut du plan). */
    stairDirection?: 0 | 90 | 180 | 270;
    /** Escalier : style (droit / ouvert / compact). */
    stairStyle?: import('@/lib/roomStairsUtils').StairStyle;
    /** Escalier : étage de destination (liaison verticale). */
    connectsToStoryId?: string;
    /** Balcon : façade d’attache. */
    balconySide?: 'north' | 'south' | 'east' | 'west';
    /** Style de porte / ouverture d’accès. */
    doorStyle?: DoorStyle;
    /** Sens d’ouverture porte (gauche, droite, double, coulissant, cintre). */
    doorSwing?: 'left' | 'right' | 'double' | 'sliding' | 'arch';
    /** Paillasson d’accueil pour porte / entrée. */
    hasMat?: boolean;
    matColor?: string;
    /** Essence / finition du vantail (portes fixture). */
    openingMaterial?: OpeningMaterial;
    frameColor?: string;
    /** Porte : finition des poignées et paumelles. */
    hardwareFinish?: import('@/lib/roomHomeFurniture').HomeMetalFinish;
    couvertStyle?: CouvertStyle;
    /** Style d’allée centrale / tapis d’honneur (Pinterest). */
    aisleStyle?: AisleStyle;
    /** Bordure dorée / satinée sur l’allée. */
    hasGoldBorder?: boolean;
    /** Lanternes / bougies disposées sur les bords de l’allée. */
    hasSideLanterns?: boolean;
    /** Pétales de roses éparpillés sur l’allée. */
    hasPetals?: boolean;
    /** Allée : couleur du tapis choisie (sinon celle du thème). */
    aisleColor?: string;
    /** Allée : couleur de la ganse (sinon dorée). */
    aisleBorderColor?: string;
    /** Allée : couleur des pétales. */
    petalColor?: string;
    /** Allée : quantité de pétales (0–1). */
    petalDensity?: number;
    /** Allée : écart entre deux lanternes (m). */
    lanternSpacingM?: number;
    /** Allée ou couloir : taille du motif de la photo importée (m). */
    surfaceImageTileM?: number;
    /** Couloir : murs latéraux (oui par défaut). */
    corridorWalls?: boolean;
    corridorWallHeightM?: number;
    corridorWallColor?: string;
    /** Couloir : plinthes au pied des murs (oui par défaut). */
    corridorPlinths?: boolean;
    /** Couloir : appliques murales. */
    corridorSconces?: boolean;
    corridorSconceSpacingM?: number;
    /** Motif de décalcomanie au sol (roses, papillons, image). */
    decalKind?: FloorDecalKind;
    /** Piédestal floral : colonne blanche ou or. */
    pedestalStyle?: PedestalStyle;
    /** Toit de scène (amphithéâtre jardin). */
    stageRoof?: StageRoofStyle;
    /** Habillage de scène : portique truss lumière, concert, mariage. */
    stageRig?: StageRig;
    /** Escalier d’accès en façade (oui par défaut dès 30 cm de haut). */
    stageStairs?: boolean;
    /** Style de lustre / suspension au plafond. */
    chandelierStyle?: ChandelierFixtureStyle;
    /** Rayon de diffusion de la lumière (en % ou mètres). */
    lightRadius?: number;
    /** Chaleur et teinte lumineuse du lustre. */
    lightWarmth?: 'warm' | 'candle' | 'neutral' | 'gold' | 'rose' | 'night';
    /** Intensité lumineuse (0–100). */
    lightIntensity?: number;
    /** Groupe de sélection / alignement. */
    groupId?: string;
    /** Étage du bâtiment (maison multi-niveaux). */
    storyId?: string;
    /** Écran / multimédia : variante et type d'appareil. */
    screenKind?: ScreenKind;
    /** Écran : format / ratio d'affichage. */
    screenRatio?: ScreenRatio;
    /** Écran : hauteur d'accrochage ou élévation du meuble en mètres (défaut selon type). */
    screenElevationM?: number;
    /** Écran : inclinaison verticale de l'écran en degrés (-30° à +30° pour TV murale ou laptop). */
    screenTiltDeg?: number;
    /** Écran : allumé / éteint / veilleuse d'ambiance. */
    screenPowered?: boolean;
    /** Écran : couleur du châssis ou pied (noir, alu, blanc, or). */
    screenFrameColor?: string;
    /** Écran : type d'affichage / contenu simulé (conférence, logo, vidéo, dashboard). */
    screenContent?: ScreenContent;
  }>;
  furniture: Array<
    | {
        id: string;
        kind: 'table';
        name: string;
        shape: TableShape;
        capacity: number;
        chairType: ChairType;
        chairStyle?: ChairStyle;
        seatMaterial?: SeatMaterial;
        /** Couleur d’assise / tissu choisie (sinon celle du matériau). */
        chairSeatColor?: string;
        /** Couleur de structure (pieds, dossier) choisie. */
        chairFrameColor?: string;
        chairImageUrl?: string;
        tableColor?: string;
        tableSurface?: TableSurfaceStyle;
        tableImageUrl?: string;
        /** Nappe / couverts sur la table. */
        hasCouverts?: boolean;
        /** Service d’assiettes (porcelaine, or, rotin, marbre…). */
        couvertStyle?: CouvertStyle;
        /** Centre de table (vase or + bouquet). */
        hasCenterpiece?: boolean;
        /** Style du centre : bouquet haut, runner verdure, ou grappe de bougies. */
        centerpieceStyle?: CenterpieceStyle;
        /** Grand parasol d'ombrage de terrasse (restaurant / extérieur). */
        hasParasol?: boolean;
        parasolColor?: string;
        /** Dimensions personnalisées métriques manuelles (longueur / diamètre en mètres). */
        customWidthM?: number;
        /** Élargissement / profondeur personnalisée de table en mètres. */
        customDepthM?: number;
        /** Rayon personnalisé pour tables rondes/ovales/cocktail en mètres. */
        customRadiusM?: number;
        /** Rayon d'arrondi des angles (coins) en mètres pour tables rectangulaires / carrées. */
        cornerRadiusM?: number;
        /** Piètement : pied central, 4 pieds, tréteaux, épingles, croisillon (sinon celui de la forme). */
        tableBase?: TableBaseStyle;
        /** Teinte du piètement. */
        tableBaseColor?: string;
        x: number;
        y: number;
        locked?: boolean;
        rotation?: number;
        attachedChairs?: boolean;
        /** Sièges autour de la table retirés (après détachement unitaire). */
        hiddenSeatIndices?: number[];
        /**
         * Chaises tout autour (défaut) ou d’un seul côté, face à la salle
         * (table d’honneur, mariés, jury). Rectangulaire, ovale ou carrée.
         */
        seatingSide?: TableSeatingSide;
        /** Sièges réservés ou adaptés PMR (accès personne à mobilité réduite / fauteuil). */
        pmrSeatIndices?: number[];
        /** Table identifiée avec accès direct et prioritaire PMR. */
        hasPmrAccess?: boolean;
        groupId?: string;
        storyId?: string;
      }
    | {
        id: string;
        kind: 'chair';
        chairType: ChairType;
        chairStyle?: ChairStyle;
        seatMaterial?: SeatMaterial;
        chairSeatColor?: string;
        chairFrameColor?: string;
        chairImageUrl?: string;
        label?: string;
        x: number;
        y: number;
        rotation?: number;
        locked?: boolean;
        groupId?: string;
        storyId?: string;
      }
    | {
        id: string;
        kind: 'row';
        label: string;
        seatCount: number;
        chairType: ChairType;
        chairStyle?: ChairStyle;
        seatMaterial?: SeatMaterial;
        chairSeatColor?: string;
        chairFrameColor?: string;
        chairImageUrl?: string;
        tier: number;
        x: number;
        y: number;
        curve?: number;
        rotation?: number;
        /** Sièges réservés PMR (ex: en bout de rangée). */
        pmrSeatIndices?: number[];
        /** Division avec allée centrale de passage. */
        aisleSplit?: boolean;
        /** Largeur de l’allée centrale en % de la rangée (5–30%). */
        aisleWidthPct?: number;
        /** Nom / lettre de la rangée (ex: "Rang A"). */
        rowName?: string;
        /** Disposition des chaises en quinconce. */
        staggered?: boolean;
        /** Afficher les numéros de sièges sur le plan (1, 2, 3...). */
        showSeatNumbers?: boolean;
        /** Style d’amphithéâtre / gradin associé. */
        amphitheaterStyle?: AmphitheaterStyle;
        /** Élévation du gradin (m) — amphithéâtre en pente. */
        elevationM?: number;
        /** Largeur (m) des allées latérales en escalier de part et d’autre du rang (salle de cinéma). */
        sideAisleM?: number;
        /** Point de visée en % (scène) pour orienter les sièges. */
        focusX?: number;
        focusY?: number;
        /** Rangée posée sur une tribune du plan (zone « stand ») : pas de gradin individuel à dessiner. */
        onStand?: boolean;
        /** Places d’un banc continu : hauteur de l’assise (m). Le banc est dessiné avec le gradin. */
        benchM?: number;
        groupId?: string;
        storyId?: string;
      }
    | {
        id: string;
        kind: 'zone';
        label: string;
        zoneKind?: ZoneKind;
        material?: ZoneMaterial;
        color?: string;
        /** Piste de danse : rendu (classique, dalles LED, ciel étoilé, laqué). */
        danceStyle?: import('./roomDanceFloor.ts').DanceFloorStyle;
        /** Motif des dalles LED animées. */
        danceLedPattern?: import('./roomDanceFloor.ts').DanceLedPattern;
        /** Initiales au centre de la piste (mariage). */
        danceMonogram?: string;
        /** Boule à facettes suspendue au-dessus de la piste. */
        danceMirrorBall?: boolean;
        /** Emplacement : façon de délimiter la surface (marquage, cordon, teinte). */
        plotBorder?: PlotBorderStyle;
        /** Tribune ou gradin (zoneKind « stand ») : marches, escaliers, balcon, places. */
        stand?: import('./roomStands.ts').StandSpec;
        /** Salle d’un bâtiment assemblé espace par espace : son sol et son plafond, sans rien poser dessus. */
        space?: RoomBuildingSpace;
        /** Terrain de sport (zoneKind « sport ») : dimensions et tracés officiels. */
        sportField?: import('./roomSportField.ts').SportFieldKind;
        /**
         * Zone tarifaire de billetterie (VIP, Carré d’Or…) : voile coloré au sol et étiquette
         * « nom · prix » lisible en 3D comme en 2D. Absente pour les zones de décor.
         */
        pricing?: {
          name: string;
          priceFc: number;
          /** Zone faite de rangées (cinéma, gradins) : les fauteuils prennent la couleur, pas de voile au sol. */
          rows?: boolean;
          /** Hauteur du gradin le plus haut de la zone, pour poser l’étiquette au-dessus. */
          elevationM?: number;
        };
        x: number;
        y: number;
        w: number;
        h: number;
        rotation?: number;
        groupId?: string;
        storyId?: string;
      }
  >;
  metadata: {
    tableCount?: number;
    rowCount?: number;
    totalSeats: number;
    defaultTableColor?: string;
    defaultTableSurface?: TableSurfaceStyle;
    roomThemeId?: string;
    floorType?: import('@/lib/roomThemeUtils').FloorType;
    floorImageUrl?: string;
    /**
     * Affichage de l’image de sol / plan :
     * - cover = plan importé (image entière, sans tuilage)
     * - tile = texture répétée
     */
    floorImageFit?: 'cover' | 'tile';
    /** Image de sol en mosaïque : taille réelle d’une répétition (m, défaut 3,5). */
    floorImageTileM?: number;
    /** Teinte / couleur dominante du sol (architecture). */
    floorColor?: string;
    /** Afficher le toit / plafond en 3D. */
    showRoof?: boolean; 
    /** Cour ou terrasse close : des murs, mais ni toit ni plafond au-dessus. */
    openSky?: boolean;
    /** Afficher les murs en 3D / 2D (masquer sans les supprimer). Défaut : visibles. */
    showWalls?: boolean;
    /** Opacité du toit (0–1). */
    roofOpacity?: number;
    /** Couleur du plafond / underside. */
    roofColor?: string;
    /** Toit plat ou faîte de tente drapée. */
    roofStyle?: RoofStyle;
    /**
     * Tente reconnue à l’import IA dans une salle d’un autre type : parois en toile et
     * éclairage de tente tant que le toit reste une tente (voir `isTentVenue`).
     */
    tentVenue?: boolean;
    /** Style de lustre / suspension. */
    chandelierType?: import('@/lib/roomCeilingUtils').ChandelierType;
    /** Nombre de lustres (1–5, plafonné par la qualité de rendu). */
    chandelierCount?: number;
    /** Couleur de peinture globale des murs (override léger). */
    wallPaintColor?: string;
    customThemes?: import('@/lib/roomThemeUtils').CustomRoomTheme[];
    customTemplates?: SavedRoomTemplate[];
    /** Ambiances personnalisées sauvegardées par l’utilisateur. */
    customAmbiences?: SavedRoomAmbience[];
    /** Dernières ambiances appliquées sur ce plan. */
    ambienceHistory?: AmbienceHistoryEntry[];
    depthView?: boolean;
    /** 0 = vue à plat, 100 = perspective 2,5D maximale. */
    depthAmount?: number;
    /** Qualité de rendu WebGL (draft / standard / showcase). */
    renderQuality?: import('@/lib/roomRenderQuality').RenderQuality;
    /** Ambiance lumineuse scénique. */
    lightingPreset?: import('@/lib/roomRenderQuality').LightingPreset;
    /** Lustres / suspensions. */
    showChandeliers?: boolean;
    /** Uplights le long des murs. */
    showUplights?: boolean;
    /** Jeux de lumière LED (uplights colorés, bandeau en corniche, animations). */
    ledShow?: Partial<import('./roomLedShow.ts').LedShowSettings>;
    /** Rideaux décoratifs. */
    showCurtains?: boolean;
    /** Teinte des rideaux muraux (ivoire, bordeaux…). */
    curtainColor?: string;
    /** Plantes d’angle. */
    showDecorPlants?: boolean;
    /** Terrain et décor autour du plan en 3D (jardin, plage, forêt…). */
    outdoorSurroundings?: import('@/lib/roomOutdoorUtils').OutdoorSurroundings;
    /** Réglages libres de l’environnement : terrain, décor, soleil, ciel, brouillard. */
    environment?: import('@/lib/roomOutdoorUtils').EnvironmentSettings;
    /** Mode présentation (orbit auto, labels masqués). */
    presentationMode?: boolean;
    /** Ouvrir la 3D en vue maquette (murs coupés à mi-hauteur). */
    dollhouseView?: boolean;
    /** Invités personnalisés (photo de la personne sur son avatar), à une place précise. */
    guestPortraits?: import('@/lib/roomGuestSimulation').GuestPortrait[];
    /** Thème de la soirée : habille les invités simulés (soirée blanche, gala, couleurs de la fête…). */
    guestDressCode?: import('@/lib/roomGuestSimulation').GuestDressCodeSetting;
    /** Invités simulés affichés dans l’éditeur (remplissage, danse) ; absent = masqués. Jamais montrés aux visiteurs. */
    guestSimulation?: import('@/lib/roomGuestSimulation').GuestSimulationSettings;
    /** Découverte du plan : perspective d’arrivée de la caméra (survol, vue de dessus, depuis l’entrée…). */
    introView?: import('@/lib/roomIntroView').RoomIntroView;
    /** Modèle de structure multi-étages appliqué. */
    buildingPresetId?: import('@/lib/roomBuildingUtils').BuildingStoryPresetId;
    /** Étages du bâtiment (RDC, 1er…). */
    stories?: import('@/lib/roomBuildingUtils').RoomStory[];
    /** Étage actuellement édité. */
    activeStoryId?: string;
    /** Fondation sous le RDC. */
    foundation?: import('@/lib/roomBuildingUtils').RoomFoundation;
    /** Afficher tous les étages empilés (vue coupe). */
    stackView?: boolean;
    /** Liaisons verticales explicites (escalier / ascenseur). */
    verticalLinks?: import('@/lib/roomBuildingUtils').VerticalLink[];
    /** Salle ou plan déclaré accessible PMR (personnes à mobilité réduite). */
    hasPmrAccess?: boolean;
    /** Nombre total de places adaptées PMR. */
    totalPmrSeats?: number;
    /** Afficher les repères d’allées PMR et places accessibles. */
    showPmrClearanceOverlay?: boolean;
    /** Dresser toutes les tables de banquet/réception (vaisselle d’apparat, assiettes, verres, serviettes). */
    dressAllTables?: boolean;
    /** Afficher les lignes de visibilité (sightlines) des tables vers la scène ou l'écran géant. */
    showSightlines?: boolean;
    /** Afficher la carte de conformité des allées de circulation & sécurité incendie/PMR. */
    showCirculationHeatmap?: boolean;
    /** Journal des actions d’édition, persisté avec le plan. */
    layoutActions?: import('@/lib/layoutActionLog').LayoutActionEntry[];
  };
}

export function isBlueprintRoofVisible(metadata?: RoomLayoutBlueprint['metadata'] | null): boolean {
  return metadata?.showRoof === true;
}

export function isBlueprintWallsVisible(metadata?: RoomLayoutBlueprint['metadata'] | null): boolean {
  return metadata?.showWalls !== false;
}

export function applyPlanSceneVisibility<T extends { metadata?: RoomLayoutBlueprint['metadata'] }>(
  blueprint: T,
  visibility: { showWalls: boolean; showRoof: boolean },
): T {
  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      showWalls: visibility.showWalls,
      showRoof: visibility.showRoof,
    },
  };
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function makeLayoutId(prefix: string) {
  return uid(prefix);
}

export function refreshBlueprintMetadata(blueprint: RoomLayoutBlueprint): RoomLayoutBlueprint {
  const tableCount = blueprint.furniture.filter((f) => f.kind === 'table').length;
  const rowCount = blueprint.furniture.filter((f) => f.kind === 'row').length;
  const totalSeats = calculateBlueprintCapacity(blueprint);

  let totalPmrSeats = 0;
  for (const f of blueprint.furniture) {
    if (f.kind === 'table') {
      if (f.chairType === 'WHEELCHAIR') {
        const hidden = f.hiddenSeatIndices?.length ?? 0;
        totalPmrSeats += Math.max(0, f.capacity - hidden);
      } else if (f.pmrSeatIndices && f.pmrSeatIndices.length > 0) {
        totalPmrSeats += f.pmrSeatIndices.length;
      }
    } else if (f.kind === 'chair' && f.chairType === 'WHEELCHAIR') {
      totalPmrSeats += 1;
    } else if (f.kind === 'row') {
      if (f.chairType === 'WHEELCHAIR') {
        totalPmrSeats += f.seatCount;
      } else if (f.pmrSeatIndices && f.pmrSeatIndices.length > 0) {
        totalPmrSeats += f.pmrSeatIndices.length;
      }
    }
  }

  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      tableCount: tableCount || undefined,
      rowCount: rowCount || undefined,
      totalSeats,
      totalPmrSeats: totalPmrSeats || undefined,
      hasPmrAccess: blueprint.metadata.hasPmrAccess ?? (totalPmrSeats > 0 ? true : undefined),
    },
  };
}

/** Salle rendue comme une tente : type « Tente », ou tente vue par l’IA sous un toit de tente. */
export function isTentVenue(blueprint: Pick<RoomLayoutBlueprint, 'roomType' | 'metadata'>): boolean {
  if (blueprint.roomType === 'TENT') return true;
  const roof = blueprint.metadata?.roofStyle;
  return blueprint.metadata?.tentVenue === true && (roof === 'tentSwag' || roof === 'pagoda' || roof === 'clearTent');
}

export function createBlueprintTable(
  index: number,
  defaults: { shape?: TableShape; capacity?: number; chairType?: ChairType } = {},
): Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }> {
  return {
    id: makeLayoutId('table'),
    kind: 'table',
    name: `Table ${index}`,
    shape: defaults.shape ?? 'round',
    capacity: defaults.capacity ?? 8,
    chairType: defaults.chairType ?? 'BANQUET',
    x: 30 + Math.random() * 40,
    y: 30 + Math.random() * 40,
  };
}

export function createBlueprintRow(
  index: number,
  defaults: {
    seatCount?: number;
    chairType?: ChairType;
    tier?: number;
    x?: number;
    y?: number;
    label?: string;
    groupId?: string;
    curve?: number;
  } = {},
): Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }> {
  return {
    id: makeLayoutId('row'),
    kind: 'row',
    label: defaults.label ?? `Rangée ${index}`,
    seatCount: defaults.seatCount ?? 10,
    chairType: defaults.chairType ?? 'THEATER',
    tier: defaults.tier ?? 0,
    x: defaults.x ?? 50,
    y: defaults.y ?? 18 + index * 10,
    ...(defaults.groupId ? { groupId: defaults.groupId } : {}),
    ...(defaults.curve != null ? { curve: defaults.curve } : {}),
  };
}

/** Crée plusieurs allées espacées simplement (nombre défini par l’utilisateur). */
export function createAislesBatch(
  count: number,
  existingAisleCount = 0,
): RoomLayoutBlueprint['fixtures'] {
  const n = Math.max(1, Math.min(12, Math.round(count)));
  const fixtures: RoomLayoutBlueprint['fixtures'] = [];
  for (let i = 0; i < n; i += 1) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const x = 18 + t * 64;
    fixtures.push({
      ...createBlueprintFixture('aisle'),
      id: makeLayoutId('aisle'),
      x: Math.max(8, Math.min(88, x - 2)),
      y: 16,
      w: n > 4 ? 3 : 4,
      h: 68,
      label: n === 1 ? 'Allée centrale' : `Allée ${existingAisleCount + i + 1}`,
    });
  }
  return fixtures;
}

/**
 * Crée des groupes de rangées de chaises.
 * Ex. 3 groupes × 4 rangées × 12 sièges.
 */
export function createChairRowGroups(opts: {
  groupCount: number;
  rowsPerGroup: number;
  seatsPerRow: number;
  startRowIndex?: number;
  chairType?: ChairType;
}): Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }>[] {
  const groups = Math.max(1, Math.min(8, Math.round(opts.groupCount)));
  const rowsPer = Math.max(1, Math.min(20, Math.round(opts.rowsPerGroup)));
  const seats = Math.max(2, Math.min(40, Math.round(opts.seatsPerRow)));
  const start = opts.startRowIndex ?? 1;
  const rows: Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }>[] = [];
  let rowIdx = start;
  for (let g = 0; g < groups; g += 1) {
    const groupId = makeLayoutId('grp');
    const xBase = groups === 1 ? 50 : 18 + (g / Math.max(1, groups - 1)) * 64;
    for (let r = 0; r < rowsPer; r += 1) {
      rows.push(
        createBlueprintRow(rowIdx, {
          seatCount: seats,
          chairType: opts.chairType ?? 'THEATER',
          tier: r,
          x: xBase,
          y: 20 + r * 9.5,
          label: groups > 1 ? `Groupe ${g + 1} · R${r + 1}` : `Rangée ${rowIdx}`,
          groupId,
        }),
      );
      rowIdx += 1;
    }
  }
  return rows;
}

export function createBlueprintZone(
  label: string,
  index = 1,
  opts: { zoneKind?: ZoneKind; material?: ZoneMaterial; color?: string; w?: number; h?: number } = {},
): Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'zone' }> {
  const zoneKind =
    opts.zoneKind ??
    (label.toLowerCase().includes('piste')
      ? 'dance'
      : label.toLowerCase().includes('vip')
        ? 'vip'
        : label.toLowerCase().includes('buffet')
          ? 'buffet'
          : label.toLowerCase().includes('moquette') || label.toLowerCase().includes('tapis')
            ? 'carpet'
            : label.toLowerCase().includes('emplacement')
              ? 'plot'
              : 'custom');
  // Emplacement : pas de revêtement, le sol de la salle (ou le terrain) reste visible.
  const material =
    opts.material ??
    (zoneKind === 'plot' || zoneKind === 'stand' || zoneKind === 'sport' ? undefined : zoneKind === 'dance' ? 'vinyl' : zoneKind === 'carpet' ? 'carpet' : zoneKind === 'vip' ? 'marble' : 'wood');
  return {
    id: makeLayoutId('zone'),
    kind: 'zone',
    label,
    zoneKind,
    material,
    color: opts.color,
    ...(zoneKind === 'plot' ? { plotBorder: 'paint' as const } : {}),
    x: 18 + (index % 3) * 10,
    y: 28 + (index % 2) * 8,
    w: opts.w ?? (zoneKind === 'dance' ? 32 : zoneKind === 'carpet' ? 28 : 26),
    h: opts.h ?? (zoneKind === 'dance' ? 24 : zoneKind === 'carpet' ? 20 : 16),
  };
}

function pointInLayoutRect(
  xPct: number,
  yPct: number,
  rect: { x: number; y: number; w: number; h: number },
): boolean {
  return xPct >= rect.x && xPct <= rect.x + rect.w && yPct >= rect.y && yPct <= rect.y + rect.h;
}

export type FurnitureSurfaceHit = {
  id: string;
  kind: 'podium' | 'stage' | 'carpet' | 'dance' | 'vip' | 'buffet' | 'zone' | 'balcony' | 'table';
  label: string;
  /** Hauteur du dessus de surface (m), pour poser le mobilier dessus. */
  elevationM: number;
};

export interface ResolveFurnitureSurfaceOptions {
  /**
   * Si true, une table peut être considérée comme surface de pose (réservé aux petits équipements posés sur table : PC portables, moniteurs).
   * Par défaut false, pour que les tables, chaises et autres mobiliers de sol ne se posent JAMAIS sur une table.
   */
  allowTable?: boolean;
  /**
   * Identifiant de l'élément à ignorer (ex: pour qu'une table ou un équipement ne se détecte jamais elle-même).
   */
  ignoreId?: string;
}

/**
 * Surface sous un point (moquette, piste, podium, scène, ou table pour petits équipements).
 * Priorité : table (si autorisée) > podium / scène > autres surfaces (balcon, piste, moquette).
 */
export function resolveFurnitureSurfaceAt(
  blueprint: RoomLayoutBlueprint,
  xPct: number,
  yPct: number,
  options?: ResolveFurnitureSurfaceOptions,
): FurnitureSurfaceHit | null {
  const allowTable = options?.allowTable === true;
  const ignoreId = options?.ignoreId;

  let best: FurnitureSurfaceHit | null = null;

  const consider = (hit: FurnitureSurfaceHit) => {
    if (!best) {
      best = hit;
      return;
    }
    const bestIsTop = best.kind === 'table';
    const hitIsTop = hit.kind === 'table';
    if (hitIsTop) {
      best = hit;
      return;
    }
    if (bestIsTop) return;

    const bestIsRaised = best.kind === 'podium' || best.kind === 'stage' || best.kind === 'balcony';
    const hitIsRaised = hit.kind === 'podium' || hit.kind === 'stage' || hit.kind === 'balcony';
    if (hitIsRaised && (!bestIsRaised || hit.elevationM >= best.elevationM)) {
      best = hit;
      return;
    }
    if (!bestIsRaised && hit.elevationM >= best.elevationM) {
      best = hit;
    }
  };

  // 1. Détection des tables comme supports d'équipements UNIQUEMENT si allowTable === true
  if (allowTable) {
    for (const item of blueprint.furniture) {
      if (item.kind === 'table' && item.id !== ignoreId) {
        const radiusPct = item.customRadiusM ? item.customRadiusM * 5 : 7;
        const w = item.customWidthM ? item.customWidthM * 5 : 12;
        const h = item.customDepthM ? item.customDepthM * 5 : 10;
        const inTable = item.shape === 'round' || item.shape === 'cocktail'
          ? Math.hypot(xPct - item.x, yPct - item.y) <= radiusPct
          : Math.abs(xPct - item.x) <= w / 2 && Math.abs(yPct - item.y) <= h / 2;
        if (inTable) {
          // Si la table repose elle-même sur une estrade / un podium
          const baseUnderTable = resolveFurnitureSurfaceAt(blueprint, item.x, item.y, {
            allowTable: false,
            ignoreId: item.id,
          });
          const baseElev = baseUnderTable?.elevationM ?? 0;
          const tableHeight = item.shape === 'highTop' ? 1.05 : item.shape === 'cocktail' ? 0.55 : 0.74;
          consider({
            id: item.id,
            kind: 'table',
            label: item.name ?? 'Table',
            elevationM: baseElev + tableHeight,
          });
        }
      }
    }
  }

  for (const f of blueprint.fixtures) {
    if (f.id === ignoreId) continue;
    if (!pointInLayoutRect(xPct, yPct, f)) continue;
    if (f.kind === 'podium' || f.kind === 'stage') {
      consider({
        id: f.id,
        kind: f.kind,
        label: f.label ?? (f.kind === 'podium' ? 'Podium' : 'Scène'),
        elevationM: f.heightM ?? (f.kind === 'podium' ? 0.6 : 0.45),
      });
    } else if (f.kind === 'balcony') {
      consider({
        id: f.id,
        kind: 'balcony',
        label: f.label ?? 'Balcon',
        elevationM: f.heightM ?? 0.12,
      });
    } else if (f.kind === 'carpet') {
      consider({
        id: f.id,
        kind: 'carpet',
        label: f.label ?? 'Moquette',
        elevationM: 0.06,
      });
    }
  }

  for (const item of blueprint.furniture) {
    if (item.kind !== 'zone' || item.id === ignoreId) continue;
    // Salle d’un bâtiment ou emplacement : le mobilier reste posé sur le sol.
    if (item.space || item.zoneKind === 'plot' || item.zoneKind === 'stand' || item.zoneKind === 'sport') continue;
    if (!pointInLayoutRect(xPct, yPct, { x: item.x, y: item.y, w: item.w, h: item.h })) continue;
    const kind =
      item.zoneKind === 'dance' ? 'dance' :
      item.zoneKind === 'carpet' ? 'carpet' :
      item.zoneKind === 'vip' ? 'vip' :
      item.zoneKind === 'buffet' ? 'buffet' :
      'zone';
    const elevationM =
      kind === 'dance' ? 0.07 :
      kind === 'carpet' ? 0.06 :
      kind === 'vip' ? 0.05 :
      0.04;
    consider({
      id: item.id,
      kind,
      label: item.label,
      elevationM,
    });
  }

  return best;
}

export function createBlueprintChair(
  index = 1,
  defaults: {
    chairType?: ChairType;
    chairStyle?: ChairStyle;
    seatMaterial?: SeatMaterial;
    chairSeatColor?: string;
    chairFrameColor?: string;
    x?: number;
    y?: number;
    rotation?: number;
  } = {},
): Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'chair' }> {
  const chairType = defaults.chairType ?? 'ARMCHAIR';
  return {
    id: makeLayoutId('chair'),
    kind: 'chair',
    chairType,
    chairStyle: defaults.chairStyle ?? (chairType === 'ARMCHAIR' ? 'lounge' : 'classic'),
    seatMaterial: defaults.seatMaterial ?? (chairType === 'ARMCHAIR' ? 'velvet' : 'fabric'),
    ...(defaults.chairSeatColor ? { chairSeatColor: defaults.chairSeatColor } : {}),
    ...(defaults.chairFrameColor ? { chairFrameColor: defaults.chairFrameColor } : {}),
    label: chairType === 'ARMCHAIR' ? `Fauteuil ${index}` : `Chaise ${index}`,
    x: defaults.x ?? 40 + Math.random() * 20,
    y: defaults.y ?? 40 + Math.random() * 20,
    rotation: defaults.rotation ?? 0,
  };
}

type BlueprintTableItem = Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }>;

/** Nombre de chaises réellement dessinées autour d’une table (aligné sur la vue 3D). */
export const MAX_ATTACHED_TABLE_CHAIRS = 40;

/** Plateau d’une table posée (largeur × profondeur, m), avant sa rotation. */
export function tablePlateFor(table: BlueprintTableItem): [number, number] {
  return tablePlateSizeMeters(table.shape, table.capacity, {
    customWidthM: table.customWidthM,
    customDepthM: table.customDepthM,
    customRadiusM: table.customRadiusM,
  }, table.seatingSide);
}

/**
 * Position (en % du canevas) et orientation d’un siège de table, identiques à la vue 3D :
 * une chaise détachée reste exactement là où elle était dessinée.
 */
export function tableSeatCanvasPose(
  table: BlueprintTableItem,
  seatIndex: number,
  canvas: RoomLayoutBlueprint['canvas'],
): { x: number; y: number; rotation: number } {
  const size = tablePlateFor(table);
  const seat = getTableSeatPlacement3D(table.shape, table.capacity, seatIndex, size, table.seatingSide);
  const theta = ((table.rotation ?? 0) * Math.PI) / 180;
  const wx = seat.x * Math.cos(theta) + seat.z * Math.sin(theta);
  const wz = -seat.x * Math.sin(theta) + seat.z * Math.cos(theta);
  const widthM = Math.max(1, canvas.widthM);
  const heightM = Math.max(1, canvas.heightM);
  return {
    x: Math.max(2, Math.min(98, table.x + (wx / widthM) * 100)),
    y: Math.max(2, Math.min(98, table.y + (wz / heightM) * 100)),
    rotation: Math.round(((seat.rotationY * 180) / Math.PI + (table.rotation ?? 0)) * 10) / 10,
  };
}

/** Détache une seule chaise attachée : elle devient un siège libre, le reste reste autour de la table. */
export function detachOneTableChair(
  blueprint: RoomLayoutBlueprint,
  tableId: string,
  seatIndex: number,
): RoomLayoutBlueprint {
  const table = blueprint.furniture.find((f) => f.kind === 'table' && f.id === tableId);
  if (!table || table.kind !== 'table') return blueprint;
  const capacity = Math.min(table.capacity, MAX_ATTACHED_TABLE_CHAIRS);
  if (seatIndex < 0 || seatIndex >= capacity) return blueprint;
  const hidden = new Set(table.hiddenSeatIndices ?? []);
  if (hidden.has(seatIndex)) return blueprint;
  hidden.add(seatIndex);
  const pose = tableSeatCanvasPose(table, seatIndex, blueprint.canvas);
  const chair = createBlueprintChair(seatIndex + 1, {
    chairType: table.chairType,
    chairStyle: table.chairStyle,
    seatMaterial: table.seatMaterial,
    chairSeatColor: table.chairSeatColor,
    chairFrameColor: table.chairFrameColor,
    ...pose,
  });
  const remaining = capacity - hidden.size;
  return {
    ...blueprint,
    furniture: [
      ...blueprint.furniture.map((f) =>
        f.id === tableId && f.kind === 'table'
          ? {
              ...f,
              hiddenSeatIndices: [...hidden],
              attachedChairs: remaining > 0 ? f.attachedChairs : false,
            }
          : f,
      ),
      chair,
    ],
  };
}

/** Détache les chaises d’une table en éléments déplaçables indépendamment. */
export function detachTableChairs(
  blueprint: RoomLayoutBlueprint,
  tableId: string,
): RoomLayoutBlueprint {
  const table = blueprint.furniture.find((f) => f.kind === 'table' && f.id === tableId);
  if (!table || table.kind !== 'table') return blueprint;
  const capacity = Math.min(table.capacity, MAX_ATTACHED_TABLE_CHAIRS);
  const hidden = new Set(table.hiddenSeatIndices ?? []);
  const chairs = Array.from({ length: capacity })
    .map((_, i) => i)
    .filter((i) => !hidden.has(i))
    .map((i) => createBlueprintChair(i + 1, {
      chairType: table.chairType,
      chairStyle: table.chairStyle,
      seatMaterial: table.seatMaterial,
      chairSeatColor: table.chairSeatColor,
      chairFrameColor: table.chairFrameColor,
      // Même position et orientation que la chaise attachée (face au plateau).
      ...tableSeatCanvasPose(table, i, blueprint.canvas),
    }));
  return {
    ...blueprint,
    furniture: [
      ...blueprint.furniture.map((f) =>
        f.id === tableId && f.kind === 'table' ? { ...f, attachedChairs: false } : f,
      ),
      ...chairs,
    ],
  };
}

/**
 * Taille réelle (m) des éléments « objets » : largeur (axe X du plan) × profondeur (axe Y).
 * Les éléments liés à la pièce (scène, allée, moquette, couloir, périmètre, guirlandes, balcon)
 * restent proportionnels au plan ; tout le reste garde sa taille réelle quelle que soit la salle.
 */
export const FIXTURE_REAL_SIZE_M: Partial<Record<RoomFixtureKind, { w: number; d: number }>> = {
  podium: { w: 2.8, d: 1.6 },
  door: { w: 1.8, d: 0.8 },
  chandelier: { w: 1.2, d: 1.2 },
  entrance: { w: 3.2, d: 1 },
  pillar: { w: 0.6, d: 0.6 },
  column: { w: 0.5, d: 0.5 },
  flower: { w: 0.6, d: 0.6 },
  buffet: { w: 4.8, d: 1.1 },
  stairs: { w: 1.4, d: 3.8 },
  arch: { w: 3, d: 1.2 },
  partition: { w: 4, d: 1.4 },
  decal: { w: 2.4, d: 2.4 },
  pedestal: { w: 0.6, d: 0.6 },
  fountain: { w: 3, d: 3 },
  gazebo: { w: 4.5, d: 4.5 },
  djBooth: { w: 2.2, d: 0.9 },
  speaker: { w: 0.7, d: 0.7 },
  screen: { w: 4.8, d: 0.6 },
  instrument: { w: 1.55, d: 2 },
  bar: { w: 4.8, d: 2.2 },
  orderCounter: { w: 3.6, d: 0.9 },
  pickupCounter: { w: 2.4, d: 0.8 },
  pizzaOven: { w: 1.8, d: 1.8 },
  kitchenLine: { w: 4.2, d: 1.1 },
  displayCase: { w: 2.4, d: 0.9 },
  stylingStation: { w: 1.6, d: 1.6 },
  washBasin: { w: 1.2, d: 1.6 },
  condimentStation: { w: 1.4, d: 0.7 },
  loungeSofa: { w: 2.6, d: 0.95 },
  car: { w: 1.9, d: 4.6 },
  parasol: { w: 2.8, d: 2.8 },
  homeFurniture: { w: HOME_FURNITURE_META.bed.widthM, d: HOME_FURNITURE_META.bed.depthM },
};

/** Convertit une empreinte en mètres en % du plan (bornée pour rester sélectionnable). */
export function metricFootprintPct(
  wM: number,
  dM: number,
  canvas: { widthM: number; heightM: number } | undefined,
): { w: number; h: number } {
  const widthM = Math.max(1, canvas?.widthM ?? 20);
  const heightM = Math.max(1, canvas?.heightM ?? 16);
  const clamp = (v: number) => Math.round(Math.max(1, Math.min(95, v)) * 10) / 10;
  return { w: clamp((wM / widthM) * 100), h: clamp((dM / heightM) * 100) };
}

/**
 * Empreinte réaliste d’un élément (et de sa variante) pour la salle donnée.
 * `null` = élément proportionnel à la pièce (on garde les % par défaut).
 */
export function realFixtureFootprintPct(
  kind: RoomFixtureKind,
  canvas: { widthM: number; heightM: number } | undefined,
  variant?: { podiumStyle?: PodiumStyle; instrumentStyle?: InstrumentStyle; barStyle?: BarStyle; screenKind?: ScreenKind; speakerStyle?: SpeakerStyle },
): { w: number; h: number } | null {
  let size = FIXTURE_REAL_SIZE_M[kind];
  if (kind === 'podium' && variant?.podiumStyle) size = podiumStyleSizeM[variant.podiumStyle];
  if (kind === 'instrument' && variant?.instrumentStyle) size = instrumentStyleSizeM[variant.instrumentStyle];
  if (kind === 'bar' && variant?.barStyle) size = barStyleSizeM[variant.barStyle];
  if (kind === 'screen' && variant?.screenKind) size = screenKindSizeM[variant.screenKind];
  if (kind === 'speaker' && variant?.speakerStyle) size = SPEAKER_STYLE_SPECS[variant.speakerStyle];
  if (!size) return null;
  return metricFootprintPct(size.w, size.d, canvas);
}

export function createBlueprintFixture(
  kind: RoomLayoutBlueprint['fixtures'][number]['kind'],
  /** Plan cible : si fourni, les objets gardent leur taille réelle (m) au lieu d’un % de la salle. */
  canvas?: { widthM: number; heightM: number },
): RoomLayoutBlueprint['fixtures'][number] {
  const defaults: Record<string, { x: number; y: number; w: number; h: number; label: string }> = {
    stage: { x: 25, y: 4, w: 50, h: 8, label: 'Scène' },
    podium: { x: 40, y: 6, w: podiumStylePresets.speaker.w, h: podiumStylePresets.speaker.h, label: 'Podium orateur' },
    aisle: { x: 46, y: 14, w: 8, h: 72, label: 'Allée d’honneur' },
    door: { x: 45, y: 1, w: 10, h: 5, label: 'Porte' },
    chandelier: { x: 50, y: 45, w: 8, h: 8, label: 'Lustre' },
    corridor: { x: 42, y: 18, w: 14, h: 64, label: 'Couloir' },
    entrance: { x: 42, y: 1, w: 16, h: 6, label: 'Entrée d’accueil' },
    pillar: { x: 48, y: 48, w: 4, h: 4, label: 'Poteau' },
    column: { x: 30, y: 40, w: 3, h: 3, label: 'Colonne' },
    perimeter: { x: 8, y: 10, w: 84, h: 80, label: 'Périmètre' },
    flower: { x: 10, y: 85, w: 4, h: 4, label: 'Fleurs' },
    carpet: { x: 30, y: 55, w: 40, h: 28, label: 'Moquette' },
    buffet: { x: 12, y: 70, w: 36, h: 10, label: 'Buffet' },
    stairs: { x: 70, y: 35, w: 12, h: 28, label: 'Escalier' },
    balcony: { x: 30, y: 90, w: 40, h: 8, label: 'Balcon' },
    arch: { x: 36, y: 4, w: 28, h: 14, label: 'Arche florale' },
    partition: { x: 28, y: 40, w: 36, h: 16, label: 'Cloison basse' },
    decal: { x: 38, y: 38, w: 16, h: 16, label: 'Motif au sol' },
    pedestal: { x: 20, y: 78, w: 5, h: 5, label: 'Piédestal floral' },
    stringLight: { x: 18, y: 18, w: 64, h: 64, label: 'Guirlandes Edison' },
    fountain: { x: 42, y: 40, w: 16, h: 16, label: 'Fontaine' },
    gazebo: { x: 36, y: 36, w: 28, h: 28, label: 'Gloriette' },
    djBooth: { x: 36, y: 4, w: 28, h: 10, label: 'Régie DJ' },
    speaker: { x: 30, y: 8, w: 4, h: 4, label: 'Enceinte' },
    screen: { x: 38, y: 4, w: 24, h: 6, label: 'Écran' },
    instrument: { x: 44, y: 10, w: 8, h: 6, label: 'Piano à queue' },
    bar: { x: 8, y: 68, w: 28, h: 10, label: 'Bar cocktail' },
    orderCounter: { x: 35, y: 15, w: 22, h: 8, label: 'Comptoir de commande' },
    pickupCounter: { x: 60, y: 15, w: 16, h: 8, label: 'Comptoir de retrait' },
    pizzaOven: { x: 45, y: 8, w: 14, h: 14, label: 'Four à pizza au feu de bois' },
    kitchenLine: { x: 10, y: 6, w: 32, h: 12, label: 'Ligne de cuisson & Inox' },
    displayCase: { x: 35, y: 25, w: 18, h: 6, label: 'Vitrine réfrigérée / Pâtisserie' },
    stylingStation: { x: 20, y: 30, w: 10, h: 10, label: 'Poste coiffure & Miroir' },
    washBasin: { x: 50, y: 10, w: 8, h: 12, label: 'Bac à shampoing' },
    condimentStation: { x: 12, y: 45, w: 10, h: 6, label: 'Station condiments & eau' },
    loungeSofa: { x: 70, y: 60, w: 20, h: 10, label: 'Canapé Lounge' },
    car: { x: 45, y: 75, w: 14, h: 24, label: 'Emplacement véhicule' },
    parasol: { x: 50, y: 50, w: 12, h: 12, label: 'Parasol terrasse' },
    landscape: { x: 44, y: 44, w: 12, h: 12, label: LANDSCAPE_STYLE_META.oak.label },
    homeFurniture: { x: 42, y: 40, w: 10, h: 14, label: HOME_FURNITURE_META.bed.label },
  };
  const base = defaults[kind] ?? { x: 40, y: 40, w: 20, h: 10, label: kind };
  const real = canvas ? realFixtureFootprintPct(kind, canvas) : null;
  // Même centre que l’emplacement par défaut, empreinte à l’échelle réelle.
  const d = real
    ? {
        ...base,
        w: real.w,
        h: real.h,
        x: Math.max(0, Math.min(100 - real.w, base.x + base.w / 2 - real.w / 2)),
        y: Math.max(0, Math.min(100 - real.h, base.y + base.h / 2 - real.h / 2)),
      }
    : base;
  return {
    id: makeLayoutId('fixture'),
    kind,
    ...d,
    columnShape: kind === 'pillar' || kind === 'column' ? 'round' as ColumnShape : undefined,
    color:
      kind === 'pillar' || kind === 'column' ? '#78716c' :
      kind === 'carpet' ? '#1e3a5f' :
      kind === 'aisle' ? '#991b1b' :
      kind === 'buffet' ? '#8b6914' :
      kind === 'stairs' ? '#a8a29e' :
      kind === 'balcony' ? '#d6d3d1' :
      kind === 'chandelier' ? '#f59e0b' :
      kind === 'arch' ? '#f4e8e4' :
      kind === 'partition' ? '#c4a4a4' :
      kind === 'decal' ? '#dcaeae' :
      kind === 'pedestal' ? '#f8fafc' :
      kind === 'stringLight' ? '#fbbf24' :
      kind === 'fountain' ? '#94a3b8' :
      kind === 'gazebo' ? '#f8fafc' :
      kind === 'djBooth' ? '#1c1917' :
      kind === 'speaker' ? '#18181b' :
      kind === 'screen' ? '#0f172a' :
      kind === 'instrument' ? '#1c1917' :
      kind === 'bar' ? '#4a3728' :
      kind === 'orderCounter' ? '#292524' :
      kind === 'pickupCounter' ? '#1e3a5f' :
      kind === 'pizzaOven' ? '#d97706' :
      kind === 'kitchenLine' ? '#64748b' :
      kind === 'displayCase' ? '#0284c7' :
      kind === 'stylingStation' ? '#475569' :
      kind === 'washBasin' ? '#334155' :
      kind === 'condimentStation' ? '#78716c' :
      kind === 'loungeSofa' ? '#334155' :
      kind === 'car' ? '#0f766e' :
      kind === 'parasol' ? '#f59e0b' :
      kind === 'landscape' ? LANDSCAPE_STYLE_META.oak.color :
      kind === 'homeFurniture' ? HOME_FURNITURE_META.bed.color :
      undefined,
    flowerType: kind === 'arch' || kind === 'pedestal' ? 'rose' as FlowerType : kind === 'flower' ? 'boquet' as FlowerType : undefined,
    flowerColor: kind === 'arch' || kind === 'pedestal' ? '#f4e8e4' : kind === 'flower' ? '#e11d48' : undefined,
    material:
      kind === 'carpet' ? 'carpet' :
      kind === 'aisle' ? 'carpet' :
      kind === 'stage' || kind === 'podium' ? 'wood' :
      kind === 'buffet' || kind === 'bar' || kind === 'orderCounter' || kind === 'pickupCounter' || kind === 'condimentStation' ? 'wood' :
      kind === 'kitchenLine' || kind === 'washBasin' ? 'epoxy' :
      kind === 'displayCase' || kind === 'stylingStation' ? 'marble' :
      kind === 'pizzaOven' || kind === 'car' ? 'concrete' :
      kind === 'loungeSofa' ? 'carpet' :
      kind === 'parasol' ? 'vinyl' :
      kind === 'stairs' ? 'wood' :
      kind === 'balcony' ? 'concrete' :
      undefined,
    heightM:
      kind === 'podium' ? 0.6 :
      kind === 'stage' ? 0.45 :
      kind === 'stairs' ? 1.2 :
      kind === 'balcony' ? 0.12 :
      kind === 'chandelier' ? 3.5 :
      kind === 'arch' ? 2.4 :
      kind === 'partition' ? 0.92 :
      kind === 'pedestal' ? 1.15 :
      kind === 'decal' ? 0.02 :
      kind === 'stringLight' ? 3.4 :
      kind === 'fountain' ? 1.6 :
      kind === 'gazebo' ? 3.2 :
      kind === 'djBooth' ? 1.1 :
      kind === 'speaker' ? 1.9 :
      kind === 'screen' ? 2.4 :
      kind === 'instrument' ? 0.95 :
      kind === 'bar' ? 1.15 :
      kind === 'orderCounter' || kind === 'pickupCounter' ? 1.15 :
      kind === 'pizzaOven' ? 1.8 :
      kind === 'kitchenLine' ? 0.92 :
      kind === 'displayCase' ? 1.25 :
      kind === 'stylingStation' ? 1.8 :
      kind === 'washBasin' ? 0.95 :
      kind === 'condimentStation' ? 1.0 :
      kind === 'loungeSofa' ? 0.8 :
      kind === 'car' ? 1.5 :
      kind === 'parasol' ? 2.6 :
      kind === 'landscape' ? LANDSCAPE_STYLE_META.oak.heightM :
      kind === 'homeFurniture' ? HOME_FURNITURE_META.bed.heightM :
      undefined,
    landscapeStyle: kind === 'landscape' ? 'oak' : undefined,
    homeStyle: kind === 'homeFurniture' ? 'bed' : undefined,
    steps: kind === 'podium' ? 2 : kind === 'stairs' ? 6 : undefined,
    hasCouverts: kind === 'buffet' ? true : undefined,
    buffetStyle: kind === 'buffet' ? 'straight' : undefined,
    stairDirection: kind === 'stairs' ? 0 : undefined,
    stairStyle: kind === 'stairs' ? 'straight' : undefined,
    balconySide: kind === 'balcony' ? 'south' : undefined,
    doorStyle: kind === 'door' || kind === 'entrance' ? (kind === 'entrance' ? 'grandPortal' : 'frenchDoor') : undefined,
    doorSwing: kind === 'door' || kind === 'entrance' ? 'double' : undefined,
    hasMat: kind === 'door' || kind === 'entrance' ? true : undefined,
    matColor: kind === 'door' || kind === 'entrance' ? '#78350f' : undefined,
    aisleStyle: kind === 'aisle' ? 'royalRed' : undefined,
    hasGoldBorder: kind === 'aisle' ? true : undefined,
    hasSideLanterns: kind === 'aisle' ? true : undefined,
    hasPetals: kind === 'aisle' ? true : undefined,
    chandelierStyle: kind === 'chandelier' ? 'crystalCascade' : kind === 'stringLight' ? 'fairyCanopy' : undefined,
    lightRadius: kind === 'chandelier' ? 25 : undefined,
    lightWarmth: kind === 'chandelier' ? 'gold' : undefined,
    lightIntensity: kind === 'chandelier' ? 85 : undefined,
    stageShape: kind === 'stage' ? 'rect' : undefined,
    podiumStyle: kind === 'podium' ? 'speaker' : undefined,
    instrumentStyle: kind === 'instrument' ? 'piano' : undefined,
    barStyle: kind === 'bar' ? 'cocktail' : undefined,
    speakerStyle: kind === 'speaker' ? 'column' : undefined,
    decalKind: kind === 'decal' ? 'rose' : undefined,
    pedestalStyle: kind === 'pedestal' ? 'squareWhite' : undefined,
    screenKind: kind === 'screen' ? 'stageLedWall' : undefined,
    screenRatio: kind === 'screen' ? '16:9' : undefined,
    screenPowered: kind === 'screen' ? true : undefined,
    screenElevationM: kind === 'screen' ? 0 : undefined,
    screenTiltDeg: kind === 'screen' ? 0 : undefined,
    screenContent: kind === 'screen' ? 'presentation' : undefined,
  };
}

/** Marge de circulation entre deux empreintes au sol (en % du plan). */
export const LAYOUT_CLEARANCE_PCT = 3.5;

const LAYOUT_SOFT_SURFACE_KINDS = new Set<RoomFixtureKind>([
  'aisle',
  'carpet',
  'corridor',
  'perimeter',
  'decal',
  'stringLight',
  'chandelier',
]);
const LAYOUT_RAISED_KINDS = new Set<string>(['podium', 'stage', 'balcony']);
const LAYOUT_STACKABLE_KINDS = new Set<string>(['instrument', 'bar', 'table', 'chair', 'row']);

type LayoutBox = { x: number; y: number; w: number; h: number };

function sameLayoutStory(a?: string, b?: string) {
  return !a || !b || a === b;
}

function layoutBoxesOverlap(a: LayoutBox, b: LayoutBox, gap: number) {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

export function estimateTableFootprint(
  shape: TableShape | undefined,
  capacity: number,
  customDims?: {
    customWidthM?: number;
    customDepthM?: number;
    customRadiusM?: number;
  },
  seatingSide?: TableSeatingSide,
): { w: number; h: number } {
  const oneSide = seatingSide === 'oneSide' && (shape === 'rectangular' || shape === 'oval' || shape === 'square');
  if (customDims) {
    if (typeof customDims.customRadiusM === 'number' && customDims.customRadiusM > 0) {
      const span = Math.max(4, Math.min(30, customDims.customRadiusM * 2 * 6.5));
      return { w: span, h: span };
    }
    const w = typeof customDims.customWidthM === 'number' && customDims.customWidthM > 0
      ? Math.max(4, Math.min(35, customDims.customWidthM * 5.8))
      : undefined;
    const h = typeof customDims.customDepthM === 'number' && customDims.customDepthM > 0
      ? Math.max(4, Math.min(30, customDims.customDepthM * 5.8))
      : undefined;
    if (w !== undefined || h !== undefined) {
      const def = shape === 'square' ? { w: 8, h: 8 } : { w: 10, h: 7 };
      return { w: w ?? def.w, h: h ?? def.h };
    }
  }
  if (shape === 'cocktail' || shape === 'highTop') return { w: 5, h: 5 };
  const n = Math.max(1, Math.round(capacity) || 1);
  // Chaises d’un seul côté : table longue et peu profonde (≈ 60 cm par convive).
  if (oneSide) return { w: Math.max(8, Math.min(60, 4 + n * 1.7)), h: 5.5 };
  if (shape === 'arc') return { w: 16, h: 7 };
  if (shape === 'rectangular') {
    // Longueur proportionnelle aux convives par côté (identique aux anciennes tailles pour 8, 10 et 14).
    return { w: Math.max(8, Math.min(40, 4 + Math.ceil(n / 2) * 1.7)), h: 7 };
  }
  const span = Math.max(6, Math.min(16, 5 + n * 0.55));
  return { w: span, h: span };
}

function furnitureLayoutBox(item: RoomLayoutBlueprint['furniture'][number]): LayoutBox | null {
  if (item.kind === 'zone') {
    // Piste, tapis et emplacements se meublent : ils ne gênent pas la pose.
    if (item.zoneKind === 'dance' || item.zoneKind === 'carpet' || item.zoneKind === 'plot' || item.zoneKind === 'sport' || item.zoneKind === 'stand') return null;
    return { x: item.x, y: item.y, w: item.w, h: item.h };
  }
  if (item.kind === 'table') {
    const size = estimateTableFootprint(item.shape, item.capacity, {
      customWidthM: item.customWidthM,
      customDepthM: item.customDepthM,
      customRadiusM: item.customRadiusM,
    }, item.seatingSide);
    return { x: item.x - size.w / 2, y: item.y - size.h / 2, w: size.w, h: size.h };
  }
  if (item.kind === 'row') {
    const w = Math.min(40, Math.max(8, item.seatCount * 2.2));
    return { x: item.x - w / 2, y: item.y - 2.5, w, h: 5 };
  }
  if (item.kind === 'chair') {
    return { x: item.x - 1.5, y: item.y - 1.5, w: 3, h: 3 };
  }
  return null;
}

function collectOccupiedLayoutBoxes(
  blueprint: RoomLayoutBlueprint,
  incomingKind: string,
  storyId?: string,
): LayoutBox[] {
  const boxes: LayoutBox[] = [];
  for (const fixture of blueprint.fixtures) {
    if (!sameLayoutStory(fixture.storyId, storyId)) continue;
    if (LAYOUT_SOFT_SURFACE_KINDS.has(fixture.kind)) continue;
    if (LAYOUT_RAISED_KINDS.has(fixture.kind) && LAYOUT_STACKABLE_KINDS.has(incomingKind)) continue;
    boxes.push({ x: fixture.x, y: fixture.y, w: fixture.w, h: fixture.h });
  }
  for (const item of blueprint.furniture) {
    if (!sameLayoutStory(item.storyId, storyId)) continue;
    const box = furnitureLayoutBox(item);
    if (box) boxes.push(box);
  }
  // Murs et cloisons réelles comme obstacles physiques infranchissables
  const walls = resolveBlueprintWalls(blueprint);
  for (const wall of walls) {
    if (!sameLayoutStory(wall.storyId, storyId)) continue;
    if (!wall.start || !wall.end) continue;
    const minX = Math.min(wall.start.x, wall.end.x);
    const maxX = Math.max(wall.start.x, wall.end.x);
    const minY = Math.min(wall.start.y, wall.end.y);
    const maxY = Math.max(wall.start.y, wall.end.y);
    const pad = 1.2;
    boxes.push({
      x: minX - pad,
      y: minY - pad,
      w: Math.max(2.4, (maxX - minX) + pad * 2),
      h: Math.max(2.4, (maxY - minY) + pad * 2),
    });
  }
  return boxes;
}

export function findClearLayoutSlot(
  blueprint: RoomLayoutBlueprint,
  opts: {
    w: number;
    h: number;
    preferred: { x: number; y: number };
    storyId?: string;
    kind: string;
    gapPct?: number;
  },
): { x: number; y: number } {
  const gap = opts.gapPct ?? LAYOUT_CLEARANCE_PCT;
  const w = Math.max(2, Math.min(96, opts.w));
  const h = Math.max(2, Math.min(96, opts.h));
  const occupied = collectOccupiedLayoutBoxes(blueprint, opts.kind, opts.storyId);
  const outline = blueprint.roomOutline || { x: 4, y: 4, w: 92, h: 92 };
  const minBoundaryX = (outline.x ?? 4) + 1;
  const minBoundaryY = (outline.y ?? 4) + 1;
  const maxBoundaryX = Math.max(minBoundaryX, minBoundaryX + (outline.w ?? 92) - w - 2);
  const maxBoundaryY = Math.max(minBoundaryY, minBoundaryY + (outline.h ?? 92) - h - 2);

  const clampSlot = (x: number, y: number) => ({
    x: Math.max(minBoundaryX, Math.min(maxBoundaryX, x)),
    y: Math.max(minBoundaryY, Math.min(maxBoundaryY, y)),
  });
  const isFree = (x: number, y: number) => {
    const box = { x, y, w, h };
    return occupied.every((other) => !layoutBoxesOverlap(box, other, gap));
  };

  const first = clampSlot(opts.preferred.x, opts.preferred.y);
  if (isFree(first.x, first.y)) return first;

  const step = Math.max(3.5, Math.min(w, h, 8) * 0.65);
  for (let ring = 1; ring <= 14; ring += 1) {
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const next = clampSlot(opts.preferred.x + dx * step, opts.preferred.y + dy * step);
        if (isFree(next.x, next.y)) return next;
      }
    }
  }
  return first;
}

export function placeFixtureWithClearance(
  blueprint: RoomLayoutBlueprint,
  fixture: RoomLayoutBlueprint['fixtures'][number],
): RoomLayoutBlueprint['fixtures'][number] {
  const slot = findClearLayoutSlot(blueprint, {
    w: fixture.w,
    h: fixture.h,
    preferred: { x: fixture.x, y: fixture.y },
    storyId: fixture.storyId,
    kind: fixture.kind,
  });
  return { ...fixture, x: Math.round(slot.x * 10) / 10, y: Math.round(slot.y * 10) / 10 };
}

export function placeCenteredItemWithClearance<T extends { x: number; y: number; storyId?: string }>(
  blueprint: RoomLayoutBlueprint,
  item: T,
  size: { w: number; h: number },
  kind: string,
): T {
  const slot = findClearLayoutSlot(blueprint, {
    w: size.w,
    h: size.h,
    preferred: { x: item.x - size.w / 2, y: item.y - size.h / 2 },
    storyId: item.storyId,
    kind,
  });
  return {
    ...item,
    x: Math.round((slot.x + size.w / 2) * 10) / 10,
    y: Math.round((slot.y + size.h / 2) * 10) / 10,
  };
}

/** Place des tables en arc autour d’un centre (cercle / demi-cercle). */
export function composeArcRing(opts: {
  centerX?: number;
  centerY?: number;
  radiusPct?: number;
  segmentCount?: number;
  capacity?: number;
  startIndex?: number;
  sweepDeg?: number;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  tableColor?: string;
}): Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }>[] {
  const count = Math.max(2, Math.min(12, Math.round(opts.segmentCount ?? 6)));
  const radius = opts.radiusPct ?? 26;
  const cx = opts.centerX ?? 50;
  const cy = opts.centerY ?? 52;
  const sweep = opts.sweepDeg ?? 360;
  const start = opts.startIndex ?? 1;
  const tables: Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }>[] = [];
  const groupId = makeLayoutId('arc-ring');
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / count;
    const deg = (t * sweep) - (sweep === 360 ? 0 : sweep / 2);
    const rad = (deg * Math.PI) / 180;
    tables.push({
      ...createBlueprintTable(start + i, { shape: 'arc', capacity: opts.capacity ?? 8, chairType: 'BANQUET' }),
      x: Math.round((cx + Math.sin(rad) * radius) * 10) / 10,
      y: Math.round((cy - Math.cos(rad) * radius) * 10) / 10,
      rotation: Math.round(deg),
      chairStyle: opts.chairStyle ?? 'ovalBack',
      seatMaterial: opts.seatMaterial ?? 'velvet',
      tableSurface: 'linen',
      tableColor: opts.tableColor ?? '#e8d4c8',
      hasCouverts: true,
      groupId,
    });
  }
  return tables;
}

/**
 * Génère des rangées d’amphithéâtre / gradins étagés de haute précision (style Pinterest).
 */
export function generateAmphitheaterRows(options: {
  style?: AmphitheaterStyle;
  tierCount?: number;
  seatsPerRow?: number;
  chairType?: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  centerX?: number;
  startY?: number;
  focusX?: number;
  focusY?: number;
  radiusStart?: number;
  radiusStep?: number;
  aisleSplit?: boolean;
  groupId?: string;
  /** Profondeur du canevas en mètres (conversion des rayons % → m pour la courbure). */
  depthM?: number;
}): Array<Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }>> {
  const {
    style = 'modernFan',
    tierCount = 4,
    seatsPerRow = 12,
    chairType = 'THEATER',
    chairStyle = 'napoleon',
    seatMaterial = 'velvet',
    centerX = 50,
    focusX = centerX,
    focusY = 12,
    aisleSplit = true,
    groupId = makeLayoutId('amphi'),
  } = options;

  const cinema = style === 'cinemaStadium';
  const concentricity =
    style === 'romanSemiCircle' ? 1 :
    style === 'horseshoeU' ? 0.85 :
    style === 'modernFan' ? 0.72 :
    // Cinéma : rangs à peine cintrés, tous tournés vers le centre de l’écran.
    cinema ? 0.3 :
    0;
  const depthM = options.depthM ?? 18;
  // Cinéma « stadium » : marche de 1,15 m (siège + passage), contremarche de 45 cm,
  // premier rang à ~5,5 m de l’écran ; les autres gradins gardent leur pas historique.
  const radiusStart = options.radiusStart ?? (cinema ? (5.5 / depthM) * 100 : style === 'romanSemiCircle' ? 20 : 23);
  const radiusStep = options.radiusStep ?? (cinema ? (1.15 / depthM) * 100 : style === 'tieredSteps' ? 9 : 8.2);
  const risePerTierM = cinema ? 0.45 : style === 'tieredSteps' ? 0.32 : 0.26;

  const rows: Array<Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }>> = [];

  const pushRow = (opts: {
    letter: string;
    suffix?: string;
    seats: number;
    x: number;
    y: number;
    rotation: number;
    curve: number;
    tier: number;
    elevationM: number;
  }) => {
    rows.push({
      id: makeLayoutId('row'),
      kind: 'row',
      label: opts.suffix ? `Rang ${opts.letter} · ${opts.suffix}` : `Rangée ${opts.letter}`,
      rowName: `Rang ${opts.letter}${opts.suffix ? ` ${opts.suffix}` : ''}`,
      seatCount: opts.seats,
      chairType,
      chairStyle,
      seatMaterial,
      tier: opts.tier,
      x: opts.x,
      y: opts.y,
      curve: opts.curve,
      rotation: opts.rotation,
      aisleSplit: cinema ? false : style === 'horseshoeU' ? opts.suffix === 'fond' : aisleSplit,
      // Cinéma : circulation par deux escaliers latéraux, comme dans les multiplexes.
      ...(cinema ? { sideAisleM: aisleSplit ? 1.1 : 0.9 } : {}),
      aisleWidthPct: 14,
      elevationM: opts.elevationM,
      focusX,
      focusY,
      showSeatNumbers: true,
      amphitheaterStyle: style,
      groupId,
    });
  };

  for (let t = 0; t < tierCount; t += 1) {
    const letter = String.fromCharCode(65 + t);
    const radius = radiusStart + t * radiusStep;
    // Cinéma : le premier rang reste presque au niveau du sol, puis chaque rang monte d’une contremarche pleine.
    const elevationM = cinema
      ? Number((0.15 + t * risePerTierM).toFixed(2))
      : Number(((t + 1) * risePerTierM).toFixed(2));
    const seats = seatsGrownForTier(style, seatsPerRow, t);
    // Rangées concentriques au foyer : la courbure dépend du rayon réel en mètres.
    const curve = concentricity > 0
      ? Math.max(8, concentricRowCurvePercent((radius / 100) * depthM, 0.55, concentricity))
      : 0;
    // Au-delà du fond de la salle, on n’empile pas plusieurs rangées au même endroit.
    if (focusY + radius > 94) break;
    const y = focusY + radius;

    if (style === 'horseshoeU') {
      const wingSeats = Math.max(4, Math.round(seats * 0.45));
      const wingAngle = 46;
      const rad = (wingAngle * Math.PI) / 180;
      const wingY = Math.min(90, focusY + Math.cos(rad) * radius * 0.78);
      const wingX = Math.sin(rad) * radius * 0.9;
      pushRow({
        letter,
        suffix: 'fond',
        seats: Math.max(4, seats - 4),
        x: centerX,
        y,
        rotation: 0,
        curve,
        tier: t + 1,
        elevationM,
      });
      pushRow({
        letter,
        suffix: 'ouest',
        seats: wingSeats,
        x: Math.max(8, centerX - wingX),
        y: wingY,
        rotation: wingAngle,
        curve: Math.round(curve * 0.55),
        tier: t + 1,
        elevationM,
      });
      pushRow({
        letter,
        suffix: 'est',
        seats: wingSeats,
        x: Math.min(92, centerX + wingX),
        y: wingY,
        rotation: -wingAngle,
        curve: Math.round(curve * 0.55),
        tier: t + 1,
        elevationM,
      });
      continue;
    }

    pushRow({
      letter,
      seats,
      x: centerX,
      y,
      rotation: 0,
      curve,
      tier: t + 1,
      elevationM,
    });
  }

  return rows;
}

export const chairStyleLabels: Record<ChairStyle, string> = {
  classic: 'Classique',
  lounge: 'Lounge',
  club: 'Club',
  bergere: 'Bergère',
  modern: 'Moderne',
  chiavari: 'Chiavari',
  napoleon: 'Napoléon III',
  crossback: 'Cross-back',
  tolix: 'Tolix (métal)',
  ghost: 'Ghost (transparent)',
  panton: 'Panton',
  louis: 'Louis XVI',
  ovalBack: 'Dossier ovale (rose)',
  wishbone: 'Wishbone (Y)',
  tiffany: 'Tiffany or',
  phoenix: 'Phoenix prestige',
  windsor: 'Windsor (barreaux)',
  bistro: 'Bistrot cannée',
  scandi: 'Coque scandinave',
  cinema: 'Fauteuil cinéma (haut dossier)',
  throne: 'Trône royal (mariés)',
  peacock: 'Fauteuil paon en rotin',
  egg: 'Fauteuil œuf (cocon)',
  tulip: 'Chaise tulipe (pied central)',
  ladderBack: 'Paillée champêtre (échelle)',
  slatted: 'Fauteuil de jardin à lattes',
  woven: 'Fauteuil de terrasse tressé',
  barrel: 'Fauteuil tonneau',
  shell: 'Fauteuil coquillage (cannelé)',
  acapulco: 'Acapulco (cordage tressé)',
  parsons: 'Parsons tapissée',
};

export const seatMaterialLabels: Record<SeatMaterial, string> = {
  velvet: 'Velours',
  leather: 'Cuir',
  linen: 'Lin',
  fabric: 'Tissu',
  wood: 'Bois',
  plastic: 'Plastique',
  boucle: 'Bouclé',
  suede: 'Suède',
  mesh: 'Mesh / résille',
  rattan: 'Rotin',
};

export const SEAT_MATERIAL_COLORS: Record<SeatMaterial, { seat: string; frame: string }> = {
  velvet: { seat: '#4c1d95', frame: '#c9a227' },
  leather: { seat: '#7c2d12', frame: '#292524' },
  linen: { seat: '#e7e5e4', frame: '#a8a29e' },
  fabric: { seat: '#1e3a5f', frame: '#78716c' },
  wood: { seat: '#8f623c', frame: '#6f4a2c' },
  plastic: { seat: '#64748b', frame: '#94a3b8' },
  boucle: { seat: '#d6d3d1', frame: '#78716c' },
  suede: { seat: '#a16207', frame: '#44403c' },
  mesh: { seat: '#334155', frame: '#1e293b' },
  rattan: { seat: '#c9a368', frame: '#8f623c' },
};

export const zoneKindLabels: Record<ZoneKind, string> = {
  dance: 'Piste de danse',
  vip: 'Espace VIP',
  buffet: 'Buffet',
  carpet: 'Moquette / tapis',
  custom: 'Zone libre',
  plot: 'Emplacement (sans murs)',
  stand: 'Tribune / gradins',
  sport: 'Terrain de sport',
};

export const zoneMaterialLabels: Record<ZoneMaterial, string> = {
  wood: 'Bois',
  carpet: 'Moquette',
  vinyl: 'Vinyle danse',
  led: 'Piste LED',
  marble: 'Marbre',
  concrete: 'Béton',
  tile: 'Carrelage',
    parquet: 'Parquet',
    epoxy: 'Résine',
    grass: 'Gazon',
    gravel: 'Gravier',
    brick: 'Brique',
  };

export function defaultRoomOutline(shape: RoomOutlineShape = 'rectangle'): NonNullable<RoomLayoutBlueprint['roomOutline']> {
  return {
    shape,
    x: 5,
    y: 5,
    w: 90,
    h: 90,
    fill: 'rgba(248, 250, 252, 0.9)',
    stroke: '#94a3b8',
    strokeWidth: 2,
  };
}

/**
 * Sommets du contour en % du canvas (ordre horaire), selon la forme.
 * Utilisé pour murs WebGL et sol découpé.
 */
export function outlinePolygonPoints(
  outline: NonNullable<RoomLayoutBlueprint['roomOutline']>,
): Array<{ x: number; y: number }> {
  const { x, y, w, h, shape } = outline;
  const map = (px: number, py: number) => ({
    x: x + (px / 100) * w,
    y: y + (py / 100) * h,
  });

  switch (shape) {
    case 'square':
      return [map(20, 8), map(80, 8), map(80, 92), map(20, 92)];
    case 'circle': {
      const pts: Array<{ x: number; y: number }> = [];
      const n = 24;
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        pts.push(map(50 + Math.cos(a) * 45, 50 + Math.sin(a) * 42));
      }
      return pts;
    }
    case 'ellipse': {
      const pts: Array<{ x: number; y: number }> = [];
      const n = 28;
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        pts.push(map(50 + Math.cos(a) * 48, 50 + Math.sin(a) * 30));
      }
      return pts;
    }
    case 'stadium': {
      const pts: Array<{ x: number; y: number }> = [];
      const n = 20;
      // Capsule horizontale : deux bords droits reliés par deux demi-cercles.
      const rx = 24;
      for (let i = 0; i <= n; i += 1) {
        const a = -Math.PI / 2 + (i / n) * Math.PI;
        pts.push(map(100 - rx + Math.cos(a) * rx, 50 + Math.sin(a) * 50));
      }
      for (let i = 0; i <= n; i += 1) {
        const a = Math.PI / 2 + (i / n) * Math.PI;
        pts.push(map(rx + Math.cos(a) * rx, 50 + Math.sin(a) * 50));
      }
      return pts;
    }
    case 'hexagon':
      return [map(25, 0), map(75, 0), map(100, 50), map(75, 100), map(25, 100), map(0, 50)];
    case 'octagon':
      return [
        map(30, 0), map(70, 0), map(100, 30), map(100, 70),
        map(70, 100), map(30, 100), map(0, 70), map(0, 30),
      ];
    case 'pentagon':
      return [map(50, 0), map(100, 38), map(82, 100), map(18, 100), map(0, 38)];
    case 'triangle':
      return [map(50, 0), map(100, 100), map(0, 100)];
    case 'diamond':
      return [map(50, 0), map(100, 50), map(50, 100), map(0, 50)];
    case 'trapezoid':
      return [map(18, 0), map(82, 0), map(100, 100), map(0, 100)];
    case 'lShape':
      return [map(0, 0), map(65, 0), map(65, 35), map(100, 35), map(100, 100), map(0, 100)];
    case 'rShape':
      return [map(35, 0), map(100, 0), map(100, 100), map(0, 100), map(0, 35), map(35, 35)];
    case 'tShape':
      return [
        map(0, 0), map(100, 0), map(100, 38), map(68, 38),
        map(68, 100), map(32, 100), map(32, 38), map(0, 38),
      ];
    case 'uShape':
      return [
        map(0, 0), map(32, 0), map(32, 62), map(68, 62),
        map(68, 0), map(100, 0), map(100, 100), map(0, 100),
      ];
    case 'cross':
      return [
        map(35, 0), map(65, 0), map(65, 35), map(100, 35),
        map(100, 65), map(65, 65), map(65, 100), map(35, 100),
        map(35, 65), map(0, 65), map(0, 35), map(35, 35),
      ];
    case 'custom':
      if ((outline.points?.length ?? 0) >= 3) return outline.points!.map((p) => map(p.x, p.y));
      return [map(0, 0), map(100, 0), map(100, 100), map(0, 100)];
    case 'rectangle':
    default:
      return [map(0, 0), map(100, 0), map(100, 100), map(0, 100)];
  }
}

export const wallTextureLabels: Record<WallTextureStyle, string> = {
  plaster: 'Crépi / plâtre',
  brick: 'Brique',
  wood: 'Bois',
  concrete: 'Béton',
  wallpaper: 'Papier peint',
  stone: 'Pierre',
  limewash: 'Chaux / enduit minéral',
  tadelakt: 'Tadelakt (plâtre poli)',
  boardConcrete: 'Béton coulé (planches)',
  paintedBrick: 'Brique peinte',
  fluted: 'Panneaux cannelés',
  travertine: 'Travertin',
  slate: 'Ardoise',
  metalCorrugated: 'Tôle ondulée',
  metroTile: 'Carrelage métro',
  woodPanel: 'Lambris bois',
};

export const windowStyleLabels: Record<WindowStyle, string> = {
  rectangular: 'Rectangulaire',
  arched: 'En arche',
  bay: 'Baie vitrée',
  french: 'Française (croisillons)',
};

export const openingMaterialLabels: Record<OpeningMaterial, string> = {
  wood: 'Bois',
  glass: 'Vitre / verre',
  metal: 'Métal',
  painted: 'Peint',
  oak: 'Chêne',
  walnut: 'Noyer',
  lacquer: 'Laqué',
  brass: 'Laiton',
  blackSteel: 'Acier noir',
};

export const WALL_TEXTURE_COLORS: Record<WallTextureStyle, string> = {
  plaster: '#e8e4df',
  brick: '#b4533c',
  wood: '#8b6914',
  concrete: '#9ca3af',
  wallpaper: '#c4b5a0',
  stone: '#78716c',
  limewash: '#f5f0e8',
  tadelakt: '#e7e0d4',
  boardConcrete: '#a8a29e',
  paintedBrick: '#f1f5f9',
  fluted: '#e2e8f0',
  travertine: '#d6d3d1',
  slate: '#44403c',
  metalCorrugated: '#64748b',
  metroTile: '#f8fafc',
  woodPanel: '#c4a06a',
};

/** Aperçu couleur pour matériaux de porte / fenêtre. */
export const OPENING_MATERIAL_COLORS: Record<OpeningMaterial, string> = {
  wood: '#6b4423',
  glass: '#93c5fd',
  metal: '#64748b',
  painted: '#f1f5f9',
  oak: '#c4a06a',
  walnut: '#5c4030',
  lacquer: '#f8fafc',
  brass: '#c9a227',
  blackSteel: '#1e293b',
};

/** Presets muraux pour salles d’événement. */
export const WALL_STYLE_PRESETS: Array<{
  id: string;
  label: string;
  texture: WallTextureStyle;
  color?: string;
}> = [
  { id: 'reception', label: 'Réception classique', texture: 'limewash' },
  { id: 'mariage', label: 'Mariage élégant', texture: 'fluted', color: '#faf7f2' },
  { id: 'loft', label: 'Loft industriel', texture: 'metalCorrugated' },
  { id: 'seminaire', label: 'Séminaire', texture: 'plaster' },
  { id: 'gala', label: 'Gala / banquet', texture: 'tadelakt', color: '#f5f0e8' },
  { id: 'terrasse', label: 'Terrasse couverte', texture: 'boardConcrete' },
  { id: 'hotel', label: 'Hôtel premium', texture: 'travertine' },
  { id: 'bistro', label: 'Bistro / metro', texture: 'metroTile' },
];

export const tableSurfaceLabels: Record<TableSurfaceStyle, string> = {
  wood: 'Bois clair',
  linen: 'Nappe lin',
  walnut: 'Noyer',
  marble: 'Marbre',
  darkWood: 'Bois foncé',
  whiteLacquer: 'Laqué blanc',
  glass: 'Verre',
};

/** Ambiance complète : murs + sol + mobilier par défaut. */
export type RoomAmbiencePreset = {
  id: string;
  label: string;
  description: string;
  wallTexture: WallTextureStyle;
  wallColor?: string;
  wallPaintColor?: string;
  floorType: import('@/lib/roomThemeUtils').FloorType;
  floorColor?: string;
  roomThemeId?: import('@/lib/roomThemeUtils').BuiltInRoomThemeId;
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  tableSurface?: TableSurfaceStyle;
  defaultTableColor?: string;
  lightingPreset?: import('@/lib/roomRenderQuality').LightingPreset;
  showChandeliers?: boolean;
  chandelierType?: import('@/lib/roomCeilingUtils').ChandelierType;
  showRoof?: boolean;
  roofStyle?: RoofStyle;
  roofColor?: string;
  roofOpacity?: number;
};

export type SavedRoomAmbience = {
  id: string;
  name: string;
  preset: RoomAmbiencePreset;
};

export type SharedRoomAmbience = SavedRoomAmbience & {
  scope?: 'user' | 'org';
  authorName?: string;
  description?: string;
};

export type AmbienceHistoryEntry = {
  id: string;
  label: string;
  appliedAt: string;
  presetId?: string;
  preset?: RoomAmbiencePreset;
};

export const ROOM_AMBIENCE_PRESETS: RoomAmbiencePreset[] = [
  {
    id: 'mariage-chiavari',
    label: 'Mariage Chiavari',
    description: 'Murs cannelés, parquet, chaises dorées et nappes lin.',
    wallTexture: 'fluted',
    wallColor: '#faf7f2',
    wallPaintColor: '#faf7f2',
    floorType: 'parquet',
    floorColor: '#f5f0e8',
    roomThemeId: 'wedding',
    chairType: 'BANQUET',
    chairStyle: 'chiavari',
    seatMaterial: 'linen',
    tableSurface: 'linen',
    defaultTableColor: '#faf7f2',
    lightingPreset: 'day',
    showChandeliers: true,
    showRoof: true,
    roofStyle: 'tentSwag',
    roofColor: '#f5f0e8',
    roofOpacity: 0.78,
  },
  {
    id: 'gala-velours',
    label: 'Gala velours',
    description: 'Tadelakt, marbre, fauteuils club et plateau marbre.',
    wallTexture: 'tadelakt',
    wallPaintColor: '#f5f0e8',
    floorType: 'marbreCalacatta',
    roomThemeId: 'gala',
    chairType: 'ARMCHAIR',
    chairStyle: 'club',
    seatMaterial: 'velvet',
    tableSurface: 'marble',
    defaultTableColor: '#f8fafc',
    lightingPreset: 'night',
    showChandeliers: true,
    chandelierType: 'crystal',
  },
  {
    id: 'seminaire-mesh',
    label: 'Séminaire pro',
    description: 'Plâtre neutre, moquette, sièges mesh conférence.',
    wallTexture: 'plaster',
    floorType: 'moquette',
    floorColor: '#1e3a5f',
    roomThemeId: 'modern',
    chairType: 'MESH',
    seatMaterial: 'mesh',
    tableSurface: 'whiteLacquer',
    defaultTableColor: '#ffffff',
    lightingPreset: 'conference',
    showChandeliers: false,
  },
  {
    id: 'loft-industriel',
    label: 'Loft industriel',
    description: 'Tôle ondulée, béton, tabourets Tolix.',
    wallTexture: 'metalCorrugated',
    floorType: 'beton',
    roomThemeId: 'loft',
    chairType: 'BARSTOOL',
    chairStyle: 'tolix',
    seatMaterial: 'leather',
    tableSurface: 'darkWood',
    defaultTableColor: '#44403c',
    lightingPreset: 'dusk',
    showChandeliers: false,
  },
  {
    id: 'cocktail-ghost',
    label: 'Cocktail design',
    description: 'Chaux minérale, résine, chaises Ghost et verre.',
    wallTexture: 'limewash',
    floorType: 'epoxy',
    floorColor: '#e7e5e4',
    roomThemeId: 'soiree',
    chairType: 'GHOST',
    chairStyle: 'ghost',
    seatMaterial: 'plastic',
    tableSurface: 'glass',
    defaultTableColor: '#f8fafc',
    lightingPreset: 'night',
    showChandeliers: true,
    chandelierType: 'modern',
  },
  {
    id: 'rustique-crossback',
    label: 'Rustique champêtre',
    description: 'Brique, bois rustique, cross-back et plateau bois.',
    wallTexture: 'brick',
    floorType: 'boisRustique',
    roomThemeId: 'rustique',
    chairType: 'CROSSBACK',
    chairStyle: 'crossback',
    seatMaterial: 'linen',
    tableSurface: 'wood',
    defaultTableColor: '#e8d5a3',
    lightingPreset: 'banquet',
    showChandeliers: true,
    chandelierType: 'lantern',
  },
  {
    id: 'hotel-travertin',
    label: 'Hôtel premium',
    description: 'Travertin, parquet chevron, banquet classique.',
    wallTexture: 'travertine',
    floorType: 'chevronGreige',
    roomThemeId: 'champagne',
    chairType: 'BANQUET',
    chairStyle: 'napoleon',
    seatMaterial: 'velvet',
    tableSurface: 'walnut',
    defaultTableColor: '#d6c4a0',
    lightingPreset: 'day',
    showChandeliers: true,
    chandelierType: 'classic',
  },
  {
    id: 'bistro-metro',
    label: 'Bistro parisien',
    description: 'Carrelage métro, damier, chaises bistrot.',
    wallTexture: 'metroTile',
    floorType: 'damier',
    roomThemeId: 'classic',
    chairType: 'BANQUET',
    chairStyle: 'classic',
    seatMaterial: 'leather',
    tableSurface: 'darkWood',
    defaultTableColor: '#292524',
    lightingPreset: 'dusk',
    showChandeliers: true,
    chandelierType: 'industrial',
  },
];

export type AmbienceApplyScope = {
  walls: boolean;
  floor: boolean;
  theme: boolean;
  furniture: boolean;
  lighting: boolean;
};

export const DEFAULT_AMBIENCE_SCOPE: AmbienceApplyScope = {
  walls: true,
  floor: true,
  theme: true,
  furniture: true,
  lighting: true,
};

export function applyRoomAmbiencePreset(
  blueprint: RoomLayoutBlueprint,
  preset: RoomAmbiencePreset,
  scope: AmbienceApplyScope = DEFAULT_AMBIENCE_SCOPE,
): RoomLayoutBlueprint {
  const metadata = { ...blueprint.metadata };

  if (scope.floor) {
    metadata.floorType = preset.floorType;
    metadata.floorColor = preset.floorColor;
    metadata.floorImageUrl = undefined;
    metadata.floorImageFit = undefined;
  }
  if (scope.theme) {
    metadata.roomThemeId = preset.roomThemeId ?? blueprint.metadata.roomThemeId;
  }
  if (scope.walls) {
    metadata.wallPaintColor = preset.wallPaintColor ?? preset.wallColor;
  }
  if (scope.furniture) {
    metadata.defaultTableColor = preset.defaultTableColor;
    metadata.defaultTableSurface = preset.tableSurface;
  }
  if (scope.lighting) {
    metadata.lightingPreset = preset.lightingPreset ?? blueprint.metadata.lightingPreset;
    metadata.showChandeliers = preset.showChandeliers ?? blueprint.metadata.showChandeliers;
    metadata.chandelierType = preset.chandelierType ?? blueprint.metadata.chandelierType;
    metadata.showRoof = preset.showRoof ?? blueprint.metadata.showRoof;
    metadata.roofStyle = preset.roofStyle ?? blueprint.metadata.roofStyle;
    metadata.roofColor = preset.roofColor ?? blueprint.metadata.roofColor;
    metadata.roofOpacity = preset.roofOpacity ?? blueprint.metadata.roofOpacity;
  }

  // Murs générés depuis le contour (`walls` vide) : on les matérialise, sinon la matière de l’ambiance serait perdue.
  const walls = scope.walls
    ? resolveBlueprintWalls(blueprint).map((w) => ({
        ...w,
        texture: preset.wallTexture,
        color: preset.wallColor,
      }))
    : blueprint.walls;

  const furniture = scope.furniture
    ? blueprint.furniture.map((item) => {
        if (item.kind === 'table') {
          return {
            ...item,
            chairType: preset.chairType,
            chairStyle: preset.chairStyle,
            seatMaterial: preset.seatMaterial,
            tableSurface: preset.tableSurface,
            tableColor: preset.defaultTableColor ?? item.tableColor,
          };
        }
        if (item.kind === 'row' || item.kind === 'chair') {
          return {
            ...item,
            chairType: preset.chairType,
            chairStyle: preset.chairStyle,
            seatMaterial: preset.seatMaterial,
          };
        }
        return item;
      })
    : blueprint.furniture;

  const next: RoomLayoutBlueprint = {
    ...blueprint,
    metadata,
    walls,
    furniture,
  };
  return refreshBlueprintMetadata(next);
}

export function recordAmbienceHistory(
  blueprint: RoomLayoutBlueprint,
  preset: RoomAmbiencePreset,
): RoomLayoutBlueprint {
  const entry: AmbienceHistoryEntry = {
    id: `hist-${Date.now().toString(36)}`,
    label: preset.label,
    appliedAt: new Date().toISOString(),
    presetId: preset.id,
    preset: { ...preset },
  };
  const history = blueprint.metadata.ambienceHistory ?? [];
  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      ambienceHistory: [entry, ...history.filter((h) => h.presetId !== preset.id)].slice(0, 10),
    },
  };
}

export function captureRoomAmbienceFromBlueprint(
  blueprint: RoomLayoutBlueprint,
  id: string,
  label: string,
  description?: string,
): RoomAmbiencePreset {
  const wall = resolveBlueprintWalls(blueprint)[0];
  const table = blueprint.furniture.find((f) => f.kind === 'table');
  return {
    id,
    label,
    description: description?.trim() || `Ambiance « ${label} »`,
    wallTexture: wall?.texture ?? 'plaster',
    wallColor: wall?.color,
    wallPaintColor: blueprint.metadata.wallPaintColor,
    floorType: blueprint.metadata.floorType ?? 'parquet',
    floorColor: blueprint.metadata.floorColor,
    roomThemeId: blueprint.metadata.roomThemeId as import('@/lib/roomThemeUtils').BuiltInRoomThemeId | undefined,
    chairType: table && table.kind === 'table' ? table.chairType : 'BANQUET',
    chairStyle: table && table.kind === 'table' ? table.chairStyle : undefined,
    seatMaterial: table && table.kind === 'table' ? table.seatMaterial : undefined,
    tableSurface: table && table.kind === 'table'
      ? table.tableSurface ?? blueprint.metadata.defaultTableSurface
      : blueprint.metadata.defaultTableSurface,
    defaultTableColor: table && table.kind === 'table'
      ? table.tableColor ?? blueprint.metadata.defaultTableColor
      : blueprint.metadata.defaultTableColor,
    lightingPreset: blueprint.metadata.lightingPreset,
    showChandeliers: blueprint.metadata.showChandeliers,
    chandelierType: blueprint.metadata.chandelierType,
  };
}

export function saveCustomAmbienceToBlueprint(
  blueprint: RoomLayoutBlueprint,
  name: string,
): RoomLayoutBlueprint {
  const trimmed = name.trim();
  if (!trimmed) return blueprint;
  const id = `amb-${Date.now().toString(36)}`;
  const preset = captureRoomAmbienceFromBlueprint(blueprint, id, trimmed);
  const existing = blueprint.metadata.customAmbiences ?? [];
  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      customAmbiences: [{ id, name: trimmed, preset }, ...existing].slice(0, 12),
    },
  };
}

export function deleteCustomAmbienceFromBlueprint(
  blueprint: RoomLayoutBlueprint,
  ambienceId: string,
): RoomLayoutBlueprint {
  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      customAmbiences: (blueprint.metadata.customAmbiences ?? []).filter((a) => a.id !== ambienceId),
    },
  };
}

export const AMBIENCE_EXPORT_VERSION = 1;

export type AmbienceExportPayload = {
  version: number;
  exportedAt: string;
  ambiences: SavedRoomAmbience[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeAmbiencePreset(raw: unknown): RoomAmbiencePreset | null {
  if (!isRecord(raw)) return null;
  const wallTexture = raw.wallTexture;
  const floorType = raw.floorType;
  const chairType = raw.chairType;
  if (typeof wallTexture !== 'string' || !(wallTexture in wallTextureLabels)) return null;
  if (typeof floorType !== 'string') return null;
  if (typeof chairType !== 'string' || !(chairType in chairTypeLabels)) return null;

  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `amb-${Date.now().toString(36)}`;
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : 'Ambiance importée';
  const description = typeof raw.description === 'string' ? raw.description : label;

  const preset: RoomAmbiencePreset = {
    id,
    label,
    description,
    wallTexture: wallTexture as WallTextureStyle,
    floorType: floorType as import('@/lib/roomThemeUtils').FloorType,
    chairType: chairType as ChairType,
  };

  if (typeof raw.wallColor === 'string') preset.wallColor = raw.wallColor;
  if (typeof raw.wallPaintColor === 'string') preset.wallPaintColor = raw.wallPaintColor;
  if (typeof raw.floorColor === 'string') preset.floorColor = raw.floorColor;
  if (typeof raw.roomThemeId === 'string') preset.roomThemeId = raw.roomThemeId as import('@/lib/roomThemeUtils').BuiltInRoomThemeId;
  if (typeof raw.chairStyle === 'string' && raw.chairStyle in chairStyleLabels) preset.chairStyle = raw.chairStyle as ChairStyle;
  if (typeof raw.seatMaterial === 'string' && raw.seatMaterial in seatMaterialLabels) preset.seatMaterial = raw.seatMaterial as SeatMaterial;
  if (typeof raw.tableSurface === 'string' && raw.tableSurface in tableSurfaceLabels) preset.tableSurface = raw.tableSurface as TableSurfaceStyle;
  if (typeof raw.defaultTableColor === 'string') preset.defaultTableColor = raw.defaultTableColor;
  if (typeof raw.lightingPreset === 'string') preset.lightingPreset = raw.lightingPreset as import('@/lib/roomRenderQuality').LightingPreset;
  if (typeof raw.showChandeliers === 'boolean') preset.showChandeliers = raw.showChandeliers;
  if (typeof raw.chandelierType === 'string') preset.chandelierType = raw.chandelierType as import('@/lib/roomCeilingUtils').ChandelierType;

  return preset;
}

function sanitizeSavedAmbience(raw: unknown): SavedRoomAmbience | null {
  if (!isRecord(raw)) return null;
  const preset = sanitizeAmbiencePreset(raw.preset ?? raw);
  if (!preset) return null;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : preset.label;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : preset.id;
  return {
    id,
    name,
    preset: { ...preset, id, label: name },
  };
}

export function exportAmbiencesPayload(ambiences: SavedRoomAmbience[]): string {
  const payload: AmbienceExportPayload = {
    version: AMBIENCE_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    ambiences,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAmbienceImport(raw: string): SavedRoomAmbience[] {
  const data = JSON.parse(raw) as unknown;
  if (Array.isArray(data)) {
    return data.map(sanitizeSavedAmbience).filter((item): item is SavedRoomAmbience => item !== null);
  }
  if (isRecord(data) && Array.isArray(data.ambiences)) {
    return data.ambiences
      .map(sanitizeSavedAmbience)
      .filter((item): item is SavedRoomAmbience => item !== null);
  }
  const single = sanitizeSavedAmbience(data);
  return single ? [single] : [];
}

export function importCustomAmbiencesToBlueprint(
  blueprint: RoomLayoutBlueprint,
  items: SavedRoomAmbience[],
  mode: 'merge' | 'replace' = 'merge',
): RoomLayoutBlueprint {
  const sanitized = items.slice(0, 24);
  if (mode === 'replace') {
    return {
      ...blueprint,
      metadata: { ...blueprint.metadata, customAmbiences: sanitized.slice(0, 12) },
    };
  }
  const merged = new Map((blueprint.metadata.customAmbiences ?? []).map((item) => [item.id, item]));
  for (const item of sanitized) merged.set(item.id, item);
  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      customAmbiences: Array.from(merged.values()).slice(0, 12),
    },
  };
}

const AMBIENCE_COMPARE_KEYS: (keyof RoomAmbiencePreset)[] = [
  'wallTexture',
  'wallColor',
  'wallPaintColor',
  'floorType',
  'floorColor',
  'roomThemeId',
  'chairType',
  'chairStyle',
  'seatMaterial',
  'tableSurface',
  'defaultTableColor',
  'lightingPreset',
  'showChandeliers',
  'chandelierType',
];

export function roomAmbienceMatchesBlueprint(
  blueprint: RoomLayoutBlueprint,
  preset: RoomAmbiencePreset,
): boolean {
  const snap = captureRoomAmbienceFromBlueprint(blueprint, preset.id, preset.label);
  return AMBIENCE_COMPARE_KEYS.every((key) => {
    const current = snap[key];
    const expected = preset[key];
    if (current === undefined && expected === undefined) return true;
    return current === expected;
  });
}

export function resolveZonePreviewBackground(
  zone: { material?: ZoneMaterial; color?: string },
  fallback = 'rgba(49,46,129,0.45)',
): string {
  if (zone.color) return zone.color;
  if (zone.material) {
    const tones: Record<ZoneMaterial, string> = {
      wood: 'rgba(139,105,20,0.55)',
      carpet: 'rgba(30,58,95,0.6)',
      vinyl: 'rgba(231,229,228,0.75)',
      led: 'rgba(251,191,36,0.65)',
      marble: 'rgba(231,229,228,0.7)',
      concrete: 'rgba(156,163,175,0.65)',
      parquet: 'rgba(196,160,106,0.6)',
      epoxy: 'rgba(203,213,225,0.7)',
      grass: 'rgba(77,124,63,0.6)',
      gravel: 'rgba(120,113,108,0.65)',
      brick: 'rgba(180,83,9,0.6)',
      tile: 'rgba(214,207,192,0.75)',
    };
    return tones[zone.material];
  }
  return fallback;
}

export function createWallOpening(
  kind: 'door' | 'window',
  partial: Partial<RoomWallOpening> = {},
): RoomWallOpening {
  if (kind === 'door') {
    const style = (partial.style as DoorStyle) ?? 'single';
    return {
      id: makeLayoutId('door'),
      kind: 'door',
      t: partial.t ?? 0.5,
      widthM: partial.widthM ?? (
        style === 'double' || style === 'frenchDoor' ? 1.6
          : style === 'folding' ? 2.4
            : style === 'sliding' ? 1.2
              : style === 'fireExit' ? 1.1
                : 0.9
      ),
      heightM: partial.heightM ?? (style === 'arch' ? 2.4 : style === 'fireExit' ? 2.2 : 2.1),
      sillM: partial.sillM ?? 0,
      style,
      material: partial.material ?? (
        style === 'glass' ? 'glass'
          : style === 'fireExit' ? 'blackSteel'
            : 'wood'
      ),
      color: partial.color ?? '#6b4423',
      frameColor: partial.frameColor ?? '#3f2a1a',
      hasMat: partial.hasMat ?? true,
      matColor: partial.matColor ?? '#1e3a5f',
    };
  }
  const style = (partial.style as WindowStyle) ?? 'rectangular';
  return {
    id: makeLayoutId('window'),
    kind: 'window',
    t: partial.t ?? 0.5,
    widthM: partial.widthM ?? (style === 'bay' ? 1.8 : style === 'french' ? 1.4 : 1.2),
    heightM: partial.heightM ?? (style === 'arched' ? 1.5 : 1.2),
    sillM: partial.sillM ?? 0.9,
    style,
    material: partial.material ?? (style === 'bay' || style === 'french' ? 'glass' : 'glass'),
    color: partial.color ?? '#93c5fd',
    frameColor: partial.frameColor ?? '#f8fafc',
  };
}

export function createWallSegment(partial: Partial<RoomWallSegment> = {}): RoomWallSegment {
  return {
    id: makeLayoutId('wall'),
    start: partial.start ?? { x: 10, y: 10 },
    end: partial.end ?? { x: 90, y: 10 },
    heightM: partial.heightM ?? 3,
    thicknessM: partial.thicknessM ?? 0.2,
    texture: partial.texture ?? 'plaster',
    color: partial.color,
    openings: partial.openings ?? [],
  };
}

/** Génère les murs le long du polygone de la forme de salle. */
export function wallsFromRoomOutline(
  outline: NonNullable<RoomLayoutBlueprint['roomOutline']>,
  opts: { heightM?: number; thicknessM?: number; texture?: WallTextureStyle; withEntrance?: boolean } = {},
): RoomWallSegment[] {
  const heightM = opts.heightM ?? 3;
  const thicknessM = opts.thicknessM ?? 0.2;
  const texture = opts.texture ?? 'plaster';
  const points = outlinePolygonPoints(outline);
  if (points.length < 3) {
    const { x, y, w, h } = outline;
    const fallback = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    return fallback.map((start, i) =>
      createWallSegment({
        start,
        end: fallback[(i + 1) % 4],
        heightM,
        thicknessM,
        texture,
        openings: i === 2 && opts.withEntrance !== false
          ? [createWallOpening('door', { t: 0.5, style: 'double' })]
          : [],
      }),
    );
  }

  // Mur d’entrée = segment le plus proche du bas (y max) au centre
  let entranceIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const midY = (a.y + b.y) / 2;
    const midX = (a.x + b.x) / 2;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const score = midY * 2 - Math.abs(midX - 50) * 0.3 + len * 0.05;
    if (score > bestScore) {
      bestScore = score;
      entranceIdx = i;
    }
  }

  const walls: RoomWallSegment[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const start = points[i];
    const end = points[(i + 1) % points.length];
    const openings: RoomWallOpening[] = [];
    if (opts.withEntrance !== false && i === entranceIdx) {
      openings.push(createWallOpening('door', { t: 0.5, style: 'double' }));
    } else if (points.length <= 8 && i !== entranceIdx) {
      openings.push(createWallOpening('window', { t: 0.35 }));
      openings.push(createWallOpening('window', { t: 0.65 }));
    } else if (i % 3 === 0 && i !== entranceIdx) {
      openings.push(createWallOpening('window', { t: 0.5 }));
    }
    walls.push(createWallSegment({ start, end, heightM, thicknessM, texture, openings }));
  }
  return walls;
}

export function resolveBlueprintWalls(blueprint: RoomLayoutBlueprint): RoomWallSegment[] {
  if (Array.isArray(blueprint.walls) && blueprint.walls.length > 0) return blueprint.walls;
  const outline = blueprint.roomOutline ?? defaultRoomOutline('rectangle');
  const heightM = tieredWallHeightM(blueprint);
  const walls = wallsFromRoomOutline(outline, { withEntrance: true, ...(heightM ? { heightM } : null) });
  return withoutWindowsBehindStage(walls, blueprint);
}

/** Pas de fenêtre posée d'office derrière une grande scène : ses montants traversaient le rideau de fond. */
function withoutWindowsBehindStage(walls: RoomWallSegment[], blueprint: RoomLayoutBlueprint): RoomWallSegment[] {
  const { widthM = 20, heightM: depthM = 16 } = blueprint.canvas ?? {};
  const stages = (blueprint.fixtures ?? []).filter((f) => f.kind === 'stage' && (f.w / 100) * widthM > 3);
  if (!stages.length) return walls;
  const hidden = (wall: RoomWallSegment, t: number) => {
    const x = ((wall.start.x + (wall.end.x - wall.start.x) * t) / 100) * widthM;
    const z = ((wall.start.y + (wall.end.y - wall.start.y) * t) / 100) * depthM;
    return stages.some((s) => {
      const outX = Math.max((s.x / 100) * widthM - x, x - ((s.x + s.w) / 100) * widthM, 0);
      const outZ = Math.max((s.y / 100) * depthM - z, z - ((s.y + s.h) / 100) * depthM, 0);
      return Math.hypot(outX, outZ) < 1.2;
    });
  };
  return walls.map((wall) => ({ ...wall, openings: (wall.openings ?? []).filter((o) => o.kind !== 'window' || !hidden(wall, o.t)) }));
}

/** Gradins : sans murs dessinés, le plafond laisse 2,8 m au-dessus du dernier rang (3 m par défaut sinon). */
function tieredWallHeightM(blueprint: RoomLayoutBlueprint): number | null {
  const top = (blueprint.furniture ?? []).reduce((max, f) => (f.kind === 'row' ? Math.max(max, f.elevationM ?? 0) : max), 0);
  return top > 0.45 ? Math.max(3, Math.ceil((top + 2.8) * 2) / 2) : null;
}

export function wallLengthPct(wall: RoomWallSegment): number {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  return Math.hypot(dx, dy);
}

export function wallLengthMeters(wall: RoomWallSegment, canvas: { widthM: number; heightM: number }): number {
  // Longueur réelle, identique à celle du mur dessiné en 3D (chaque axe à sa propre échelle).
  const dx = ((wall.end.x - wall.start.x) / 100) * canvas.widthM;
  const dy = ((wall.end.y - wall.start.y) / 100) * canvas.heightM;
  return Math.hypot(dx, dy);
}

export function ensureBlueprintDefaults(blueprint: RoomLayoutBlueprint): RoomLayoutBlueprint {
  if (!blueprint) {
    return {
      version: 1,
      roomType: 'BANQUET',
      roomOutline: defaultRoomOutline('rectangle'),
      canvas: { widthM: 20, heightM: 16 },
      fixtures: [],
      furniture: [],
      walls: [],
      metadata: {
        totalSeats: 0,
        tableCount: 0,
        defaultTableColor: '#ffffff',
        stories: [{ id: 'story-rdc', label: 'RDC', elevationM: 0 }],
        activeStoryId: 'story-rdc',
        foundation: { kind: 'none', heightM: 0 },
      },
    };
  }
  const metadata = blueprint.metadata ?? ({} as RoomLayoutBlueprint['metadata']);
  const outline = blueprint.roomOutline ?? defaultRoomOutline('rectangle');
  const canvas = blueprint.canvas ?? { widthM: 20, heightM: 16 };
  const safeCanvas = {
    widthM: Number.isFinite(canvas.widthM) && canvas.widthM > 0 ? canvas.widthM : 20,
    heightM: Number.isFinite(canvas.heightM) && canvas.heightM > 0 ? canvas.heightM : 16,
  };
  const stories =
    Array.isArray(metadata.stories) && metadata.stories.length > 0
      ? metadata.stories
      : [{ id: 'story-rdc', label: 'RDC', elevationM: 0 }];
  const activeStoryId =
    metadata.activeStoryId && stories.some((s) => s.id === metadata.activeStoryId)
      ? metadata.activeStoryId
      : stories[0]!.id;
  return {
    ...blueprint,
    canvas: safeCanvas,
    roomOutline: outline,
    fixtures: Array.isArray(blueprint.fixtures) ? releaseImportedGroups(blueprint.fixtures) : [],
    furniture: Array.isArray(blueprint.furniture) ? releaseImportedGroups(blueprint.furniture) : [],
    walls: Array.isArray(blueprint.walls)
      ? blueprint.walls
      : resolveBlueprintWalls({ ...blueprint, roomOutline: outline, walls: [] }),
    metadata: {
      ...metadata,
      totalSeats: metadata.totalSeats ?? 0,
      defaultTableColor: metadata.defaultTableColor ?? '#ffffff',
      stories,
      activeStoryId,
      foundation: metadata.foundation ?? { kind: 'none', heightM: 0 },
    },
  };
}

export interface RoomLayoutTemplate {
  id: string;
  name: string;
  description: string;
  roomType: RoomType;
  outlineShape: RoomOutlineShape;
  build: (params?: LayoutParams) => RoomLayoutBlueprint;
}

function composeTemplate(
  templateId: string,
  roomType: RoomType,
  outline: RoomOutlineShape,
  params: LayoutParams,
  arrange?: TableArrangePreset,
): RoomLayoutBlueprint {
  let next = ensureBlueprintDefaults({
    ...generateRoomBlueprint(roomType, params),
    templateId,
    roomOutline: defaultRoomOutline(outline),
  });
  if (arrange) next = autoArrangeTables(next, arrange);
  return next;
}

function emptyRoomTemplate(
  templateId: string,
  outline: RoomOutlineShape,
  params?: LayoutParams,
): RoomLayoutBlueprint {
  const seatsPer = Math.max(2, params?.seatsPerTable ?? 8);
  const fromTotal = params?.totalSeats ? Math.ceil(params.totalSeats / seatsPer) : 0;
  const tableCount = params?.tableCount ?? fromTotal;
  if (tableCount && tableCount > 0) {
    return composeTemplate(
      templateId,
      'BANQUET',
      outline,
      { tableShape: 'round', seatsPerTable: seatsPer, ...params, tableCount },
      params?.arrangePreset ?? 'grid',
    );
  }
  return ensureBlueprintDefaults({
    version: 1,
    roomType: 'SIMPLE',
    templateId,
    canvas: { widthM: params?.canvasWidthM ?? 20, heightM: params?.canvasHeightM ?? 15 },
    roomOutline: defaultRoomOutline(outline),
    fixtures: [],
    furniture: [],
    metadata: { totalSeats: 0 },
  });
}

// ───────────────── habillage des modèles (murs, sols, abords, végétation) ─────────────────

type BlueprintFixture = RoomLayoutBlueprint['fixtures'][number];

/**
 * Élément paysager placé par son centre, en % du contour par défaut de la salle
 * (0 = bord intérieur du mur, 100 = mur opposé).
 */
type LandscapeSpot = {
  style: LandscapeStyle;
  x: number;
  y: number;
  /** Empreinte en % du plan ; par défaut, taille réelle du style ramenée au plan. */
  w?: number;
  h?: number;
  heightM?: number;
};

type TemplateDressing = {
  /** Texture et teinte appliquées à tous les murs. */
  walls?: { texture: WallTextureStyle; color?: string };
  /** Réception à ciel ouvert : murs et toit masqués. */
  openAir?: boolean;
  metadata?: Partial<RoomLayoutBlueprint['metadata']>;
  landscape?: LandscapeSpot[];
  fixtures?: BlueprintFixture[];
};

function landscapeFixture(
  canvas: RoomLayoutBlueprint['canvas'],
  spot: LandscapeSpot,
): BlueprintFixture {
  const meta = LANDSCAPE_STYLE_META[spot.style];
  const size = landscapeFootprintPct(spot.style, canvas?.widthM ?? 20, canvas?.heightM ?? 16);
  const w = spot.w ?? size.w;
  const h = spot.h ?? size.h;
  const outline = defaultRoomOutline();
  const cx = outline.x + (outline.w * spot.x) / 100;
  const cy = outline.y + (outline.h * spot.y) / 100;
  return {
    ...createBlueprintFixture('landscape'),
    id: makeLayoutId('landscape'),
    x: Math.max(0, Math.min(100 - w, cx - w / 2)),
    y: Math.max(0, Math.min(100 - h, cy - h / 2)),
    w,
    h,
    label: meta.label,
    color: meta.color,
    heightM: spot.heightM ?? meta.heightM,
    landscapeStyle: spot.style,
  };
}

/** `count` éléments alignés entre deux points (bords inclus). */
function landscapeRow(
  style: LandscapeStyle,
  from: [number, number],
  to: [number, number],
  count: number,
  extra: Partial<LandscapeSpot> = {},
): LandscapeSpot[] {
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0.5 : i / (count - 1);
    return {
      style,
      x: from[0] + (to[0] - from[0]) * t,
      y: from[1] + (to[1] - from[1]) * t,
      ...extra,
    };
  });
}

/** Haie horizontale (h = false) ou verticale, longueur en % du plan. */
function hedgeSpot(
  canvas: RoomLayoutBlueprint['canvas'],
  x: number,
  y: number,
  lengthPct: number,
  vertical = false,
): LandscapeSpot {
  const depth = landscapeFootprintPct('hedge', canvas?.widthM ?? 20, canvas?.heightM ?? 16);
  return vertical
    ? { style: 'hedge', x, y, w: depth.h * ((canvas?.heightM ?? 16) / (canvas?.widthM ?? 20)), h: lengthPct }
    : { style: 'hedge', x, y, w: lengthPct, h: depth.h };
}

function dressBlueprint(
  blueprint: RoomLayoutBlueprint,
  dressing: TemplateDressing,
): RoomLayoutBlueprint {
  const walls = dressing.walls
    ? resolveBlueprintWalls(blueprint).map((wall) => ({
      ...wall,
      texture: dressing.walls!.texture,
      color: dressing.walls!.color ?? wall.color,
    }))
    : blueprint.walls;
  const fixtures = [
    ...blueprint.fixtures,
    ...(dressing.fixtures ?? []),
    ...(dressing.landscape ?? []).map((spot) => landscapeFixture(blueprint.canvas, spot)),
  ];
  return refreshBlueprintMetadata({
    ...blueprint,
    walls,
    fixtures,
    metadata: {
      ...blueprint.metadata,
      ...(dressing.openAir ? { showWalls: false, showRoof: false, showChandeliers: false } : {}),
      // Une nouvelle matière de sol ne garde pas l’ancienne teinte, qui assombrirait la texture.
      ...(dressing.metadata?.floorType ? { floorColor: undefined } : {}),
      ...dressing.metadata,
    },
  });
}

/** Coins du plan, en retrait de `inset` %. */
function cornerSpots(style: LandscapeStyle, inset = 4, extra: Partial<LandscapeSpot> = {}): LandscapeSpot[] {
  return [
    { style, x: inset, y: inset, ...extra },
    { style, x: 100 - inset, y: inset, ...extra },
    { style, x: inset, y: 100 - inset, ...extra },
    { style, x: 100 - inset, y: 100 - inset, ...extra },
  ];
}

/**
 * Habillage appliqué aux modèles existants : textures réalistes de murs et de sols,
 * abords extérieurs et végétation pour les réceptions en plein air.
 */
const TEMPLATE_DRESSINGS: Record<string, (bp: RoomLayoutBlueprint) => TemplateDressing> = {
  'banquet-honor': () => ({
    walls: { texture: 'fluted', color: '#f3ede3' },
    metadata: { floorType: 'parquetVersailles', lightingPreset: 'banquet', showChandeliers: true, chandelierType: 'crystal', wallPaintColor: '#f3ede3' },
    landscape: cornerSpots('planter', 3),
  }),
  'banquet-classic': () => ({
    walls: { texture: 'limewash', color: '#efe7da' },
    metadata: { floorType: 'chevron', lightingPreset: 'banquet', showChandeliers: true, chandelierType: 'classic', wallPaintColor: '#efe7da' },
  }),
  'banquet-ushape': () => ({
    walls: { texture: 'stone', color: '#e7dfd0' },
    metadata: { floorType: 'tometteProvencale', lightingPreset: 'banquet', showChandeliers: true, chandelierType: 'lantern' },
    landscape: cornerSpots('planter', 3),
  }),
  cocktail: () => ({
    walls: { texture: 'brick' },
    metadata: { floorType: 'betonCire', lightingPreset: 'dusk', showChandeliers: true, chandelierType: 'industrial' },
    landscape: cornerSpots('planter', 3),
  }),
  'banquet-oval': () => ({
    walls: { texture: 'fluted', color: '#f3ede3' },
    metadata: { floorType: 'marbre', lightingPreset: 'banquet', showChandeliers: true, chandelierType: 'crystal', wallPaintColor: '#f3ede3' },
  }),
  'banquet-circle': () => ({
    walls: { texture: 'limewash', color: '#f4ecea' },
    metadata: { floorType: 'parquetVersailles', lightingPreset: 'banquet', showChandeliers: true, chandelierType: 'crystal', wallPaintColor: '#f4ecea' },
    landscape: cornerSpots('planter', 3),
  }),
  'conference-ushape': () => ({
    walls: { texture: 'woodPanel' },
    metadata: { floorType: 'moquette', lightingPreset: 'conference', showChandeliers: true, chandelierType: 'recessed' },
    landscape: cornerSpots('planter', 3),
  }),
  'amphitheater-small': () => ({
    walls: { texture: 'woodPanel' },
    metadata: { floorType: 'moquette', lightingPreset: 'conference' },
  }),
  'amphitheater-slope': () => ({
    walls: { texture: 'fluted', color: '#2b3440' },
    metadata: { floorType: 'moquette', lightingPreset: 'conference', wallPaintColor: '#2b3440' },
  }),
  'chairs-cinema': () => ({
    walls: { texture: 'fluted', color: '#2a2230' },
    metadata: { floorType: 'moquette', lightingPreset: 'banquet', wallPaintColor: '#2a2230' },
  }),
  'chairs-grid': () => ({
    walls: { texture: 'limewash', color: '#f1ece4' },
    metadata: { floorType: 'chevronGreige', lightingPreset: 'day', wallPaintColor: '#f1ece4' },
    landscape: cornerSpots('planter', 3),
  }),
  'conference-standard': () => ({
    walls: { texture: 'woodPanel' },
    metadata: { floorType: 'moquette', lightingPreset: 'conference' },
  }),
  boardroom: () => ({
    walls: { texture: 'woodPanel' },
    metadata: { floorType: 'moquette', lightingPreset: 'conference', showChandeliers: true, chandelierType: 'modern' },
    landscape: cornerSpots('planter', 3),
  }),
  'chairs-theater': () => ({
    walls: { texture: 'fluted', color: '#3f1d1d' },
    metadata: { floorType: 'moquetteRouge', lightingPreset: 'banquet', wallPaintColor: '#3f1d1d' },
  }),
  classroom: () => ({
    walls: { texture: 'boardConcrete' },
    metadata: { floorType: 'terrazzo', lightingPreset: 'conference' },
    landscape: cornerSpots('planter', 3),
  }),
  'grand-hall-classical': () => ({
    walls: { texture: 'travertine' },
  }),
  'chairs-ceremony': (bp) => ({
    openAir: true,
    metadata: { floorType: 'pelouseRayee', lightingPreset: 'day', outdoorSurroundings: 'garden' },
    landscape: [
      ...landscapeRow('cypress', [3, 12], [3, 88], 5),
      ...landscapeRow('cypress', [97, 12], [97, 88], 5),
      hedgeSpot(bp.canvas, 30, 97, 36),
      hedgeSpot(bp.canvas, 70, 97, 36),
      { style: 'shrub', x: 12, y: 5 },
      { style: 'shrub', x: 88, y: 5 },
    ],
  }),
  'tent-garden': () => ({
    metadata: {
      floorType: 'pelouse',
      outdoorSurroundings: 'park',
      showRoof: true,
      roofStyle: 'tentSwag',
      roofColor: '#f7f5f0',
      roofOpacity: 0.78,
      lightingPreset: 'tent',
    },
    landscape: [
      { style: 'olive', x: 5, y: 5 },
      { style: 'olive', x: 95, y: 5 },
      { style: 'shrub', x: 5, y: 95 },
      { style: 'shrub', x: 95, y: 95 },
    ],
  }),
  'garden-dusk-reception': (bp) => ({
    openAir: true,
    metadata: { floorType: 'pelouseRayee', lightingPreset: 'dusk', outdoorSurroundings: 'garden' },
    landscape: [
      hedgeSpot(bp.canvas, 2, 50, 70, true),
      hedgeSpot(bp.canvas, 98, 50, 70, true),
      ...cornerSpots('cypress', 3),
      ...landscapeRow('torch', [22, 97], [78, 97], 4),
      { style: 'firePit', x: 88, y: 84 },
    ],
  }),
  'night-banquet-edison': () => ({
    openAir: true,
    metadata: { floorType: 'gravierFonce', lightingPreset: 'night', outdoorSurroundings: 'countryside' },
    landscape: [
      ...landscapeRow('torch', [3, 10], [3, 90], 5),
      ...landscapeRow('torch', [97, 10], [97, 90], 5),
      { style: 'olive', x: 6, y: 6 },
      { style: 'olive', x: 94, y: 94 },
    ],
  }),
  'courtyard-gala': () => ({
    walls: { texture: 'stone' },
    metadata: { showRoof: false, outdoorSurroundings: 'courtyard' },
    landscape: [
      ...cornerSpots('olive', 5),
      ...landscapeRow('planter', [20, 3], [80, 3], 2),
    ],
  }),
  'fountain-gala': (bp) => ({
    openAir: true,
    metadata: { floorType: 'dallesIrregulieres', outdoorSurroundings: 'garden' },
    landscape: [
      hedgeSpot(bp.canvas, 50, 98, 36),
      ...landscapeRow('cypress', [36, 94], [64, 94], 2),
    ],
  }),
  'stone-amphitheater-backyard': () => ({
    // Gradins de pierre à ciel ouvert : seule la scène garde son toit à pignon.
    metadata: { showWalls: false, showRoof: false, outdoorSurroundings: 'park' },
    landscape: [
      { style: 'oak', x: 6, y: 90 },
      { style: 'boulder', x: 92, y: 88 },
      { style: 'shrub', x: 10, y: 10 },
    ],
  }),
  'restaurant-terrasse': () => ({
    metadata: { outdoorSurroundings: 'courtyard' },
  }),
  'restaurant-patio-guinguette': () => ({
    metadata: { outdoorSurroundings: 'garden' },
  }),
};

// ───────────────── mise en place des modèles (tables, chaises, bars, piscines) ─────────────────

type TemplateTable = Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }>;
type TemplateSeatStyle = {
  chairType?: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  chairSeatColor?: string;
  chairFrameColor?: string;
};

type TemplateBarSpot = {
  style: BarStyle;
  /** Centre du bar, en % du plan (ramené à l’intérieur des murs). */
  x: number;
  y: number;
  /** 0 : tabourets vers le bas du plan ; 180 : vers le haut (par défaut sous la mi-hauteur). */
  rotation?: 0 | 180;
  /** Longueur du comptoir en mètres (4,8 m par défaut). */
  lengthM?: number;
};

/**
 * Mise en place d’un modèle : le linge, les services d’assiettes, les centres
 * de table et les chaises du nouveau catalogue, appliqués aux tables d’invités
 * (une table verrouillée, comme la table d’honneur, garde son propre style).
 */
type TemplateTableSetting = {
  table?: Partial<Pick<TemplateTable, 'tableSurface' | 'tableColor' | 'hasCouverts' | 'couvertStyle' | 'seatingSide'>> & TemplateSeatStyle;
  /** Centres de table posés en alternance d’une table à l’autre ; [] les retire. */
  centerpieces?: CenterpieceStyle[];
  /** Rangées de sièges (conférence, théâtre, cinéma). */
  rows?: TemplateSeatStyle;
  /** Chaises isolées. */
  chairs?: TemplateSeatStyle;
  /**
   * Répartit les tables d’invités sur toute la surface utile (en % du plan),
   * en quinconce si `stagger`, au lieu d’un bloc serré au milieu de la salle.
   */
  spread?: { cols: number; x: [number, number]; y: [number, number]; stagger?: boolean };
  /** Positions exactes des tables d’invités (en % du plan), dans l’ordre. */
  layout?: Array<[number, number]>;
  /** Bars à cocktails, à gin, tiki… ajoutés au modèle. */
  bars?: TemplateBarSpot[];
  /** Style appliqué aux bars déjà présents dans le modèle. */
  barStyle?: BarStyle;
  /** Réglages des piscines du modèle (type, eau, margelles, décor flottant). */
  pool?: Partial<import('./roomPoolDesign.ts').PoolOptions>;
  /** Piste de danse, centrée sur (x, y), dimensions en mètres. */
  danceFloor?: {
    x: number;
    y: number;
    wM: number;
    hM: number;
    style?: import('./roomDanceFloor.ts').DanceFloorStyle;
    mirrorBall?: boolean;
    material?: ZoneMaterial;
  };
  /** Écrans de présentation (mur LED par défaut), centrés sur (x, y), contre le mur du fond. */
  screens?: Array<{ x: number; y: number; kind?: ScreenKind }>;
  /** Compositions florales de part et d’autre de l’entrée (accueil des invités). */
  welcomeFlowers?: boolean;
};

function templateBarFixture(canvas: RoomLayoutBlueprint['canvas'], spot: TemplateBarSpot): BlueprintFixture {
  const w = ((spot.lengthM ?? 4.8) / (canvas?.widthM ?? 20)) * 100;
  const h = (2.2 / (canvas?.heightM ?? 16)) * 100;
  // Le comptoir et son arrière-bar restent à l’intérieur des murs.
  const o = defaultRoomOutline();
  const clamp = (v: number, size: number, from: number, span: number) =>
    Math.max(from + 0.6, Math.min(from + span - size - 0.6, v - size / 2));
  return {
    ...createBlueprintFixture('bar'),
    id: makeLayoutId('bar'),
    x: clamp(spot.x, w, o.x, o.w),
    y: clamp(spot.y, h, o.y, o.h),
    w,
    h,
    // Contre le mur du bas, le bar se retourne : arrière-bar au mur, tabourets côté salle.
    rotation: spot.rotation ?? (spot.y > 50 ? 180 : 0),
    label: barStyleLabels[spot.style],
    barStyle: spot.style,
  };
}

/** Grille régulière (ou en quinconce) qui occupe toute la zone donnée. */
function spreadTablePositions(
  count: number,
  spread: NonNullable<TemplateTableSetting['spread']>,
): Array<{ x: number; y: number }> {
  const cols = Math.max(1, Math.min(count, spread.cols));
  const rows = Math.ceil(count / cols);
  const [x0, x1] = spread.x;
  const [y0, y1] = spread.y;
  const pitchX = cols > 1 ? (x1 - x0) / (cols - 1 + (spread.stagger ? 0.5 : 0)) : 0;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = row === rows - 1 ? count - row * cols : cols;
    // Dernière rangée incomplète : centrée plutôt que collée à gauche.
    const offset = inRow < cols ? ((cols - inRow) * pitchX) / 2 : 0;
    const shift = spread.stagger && row % 2 === 1 ? pitchX / 2 : 0;
    return {
      x: cols === 1 ? (x0 + x1) / 2 : x0 + col * pitchX + offset + shift,
      y: rows === 1 ? (y0 + y1) / 2 : y0 + ((y1 - y0) * row) / (rows - 1),
    };
  });
}

export function applyTemplateTableSetting(
  blueprint: RoomLayoutBlueprint,
  setting: TemplateTableSetting,
): RoomLayoutBlueprint {
  const guests = blueprint.furniture.filter((item): item is TemplateTable => item.kind === 'table' && !item.locked);
  const spots = setting.layout
    ? setting.layout.map(([x, y]) => ({ x, y }))
    : setting.spread ? spreadTablePositions(guests.length, setting.spread) : [];
  let guestIndex = 0;
  const furniture = blueprint.furniture.map((item) => {
    if (item.kind === 'row' && setting.rows) return { ...item, ...setting.rows };
    if (item.kind === 'chair' && setting.chairs) return { ...item, ...setting.chairs };
    if (item.kind !== 'table' || item.locked) return item;
    const i = guestIndex++;
    const next: TemplateTable = { ...item, ...setting.table };
    if (setting.centerpieces) {
      next.hasCenterpiece = setting.centerpieces.length > 0;
      next.centerpieceStyle = setting.centerpieces.length > 0
        ? setting.centerpieces[i % setting.centerpieces.length]
        : undefined;
    }
    if (spots[i]) {
      next.x = Math.round(spots[i].x * 10) / 10;
      next.y = Math.round(spots[i].y * 10) / 10;
    }
    return next;
  });
  const fixtures = [
    ...blueprint.fixtures.map((fixture) => {
      if (fixture.kind === 'bar' && setting.barStyle) {
        return { ...fixture, barStyle: setting.barStyle, label: barStyleLabels[setting.barStyle] };
      }
      if (fixture.kind === 'landscape' && fixture.landscapeStyle === 'pool' && setting.pool) {
        return { ...fixture, pool: { ...fixture.pool, ...setting.pool } };
      }
      return fixture;
    }),
    ...(setting.bars ?? []).map((spot) => templateBarFixture(blueprint.canvas, spot)),
    ...(setting.screens ?? []).map((spot) => {
      const kind = spot.kind ?? 'stageLedWall';
      const size = realFixtureFootprintPct('screen', blueprint.canvas, { screenKind: kind }) ?? { w: 20, h: 4 };
      return {
        ...createBlueprintFixture('screen', blueprint.canvas),
        id: makeLayoutId('screen'),
        x: spot.x - size.w / 2,
        y: spot.y - size.h / 2,
        w: size.w,
        h: size.h,
        screenKind: kind,
        screenContent: 'presentation' as const,
        label: 'Écran de présentation',
      };
    }),
    ...(setting.welcomeFlowers
      ? [42, 58].map((x) => {
        const w = (0.6 / blueprint.canvas.widthM) * 100;
        const h = (0.6 / blueprint.canvas.heightM) * 100;
        return {
          ...createBlueprintFixture('pedestal'),
          id: makeLayoutId('pedestal'),
          x: (x < 50 ? x - 2 : x + 2) - w / 2,
          y: 95 - 1.2 - h,
          w,
          h,
          label: 'Composition florale d’accueil',
        };
      })
      : []),
  ];
  const dance = setting.danceFloor;
  const danceZone = dance
    ? (() => {
      const w = (dance.wM / blueprint.canvas.widthM) * 100;
      const h = (dance.hM / blueprint.canvas.heightM) * 100;
      return {
        ...createBlueprintZone('Piste de danse', 1, { zoneKind: 'dance', material: dance.material ?? 'parquet', w, h }),
        x: dance.x - w / 2,
        y: dance.y - h / 2,
        ...(dance.style ? { danceStyle: dance.style } : {}),
        ...(dance.mirrorBall ? { danceMirrorBall: true } : {}),
      };
    })()
    : null;
  return refreshBlueprintMetadata({
    ...blueprint,
    furniture: danceZone ? [danceZone, ...furniture] : furniture,
    fixtures,
  });
}

const CHIAVARI_GOLD: TemplateSeatStyle = { chairType: 'BANQUET', chairStyle: 'chiavari', seatMaterial: 'velvet', chairSeatColor: '#f5efe3', chairFrameColor: '#c9a227' };
const IVORY_LINEN = { tableSurface: 'linen' as const, tableColor: '#faf7f2', hasCouverts: true };

/**
 * Mise en place de chaque modèle. Les modèles déjà soignés ne reçoivent que ce qui
 * leur manquait (service d’assiettes, centres de table variés).
 */
const TEMPLATE_TABLE_SETTINGS: Record<string, TemplateTableSetting> = {
  'banquet-classic': {
    table: { ...IVORY_LINEN, couvertStyle: 'silver', chairType: 'BANQUET', chairStyle: 'chiavari', seatMaterial: 'velvet', chairSeatColor: '#f5f5f4', chairFrameColor: '#c0c6cf' },
    centerpieces: ['floral', 'candelabra'],
    spread: { cols: 4, x: [20, 80], y: [44, 68] },
    bars: [{ style: 'champagne', x: 78, y: 95 }],
    // Comme dans une vraie salle : la piste de danse devant la scène, les tables autour.
    danceFloor: { x: 50, y: 26, wM: 6, hM: 3.6, style: 'whiteGloss', mirrorBall: true },
    welcomeFlowers: true,
  },
  'banquet-oval': {
    table: { ...IVORY_LINEN, couvertStyle: 'gold', ...CHIAVARI_GOLD },
    centerpieces: ['candelabra', 'floral'],
    danceFloor: { x: 50, y: 50, wM: 5.4, hM: 3.6, style: 'blackGloss', mirrorBall: true },
  },
  'banquet-ushape': {
    table: { tableSurface: 'wood', tableColor: '#8b5a2b', hasCouverts: true, couvertStyle: 'rustic', chairType: 'CROSSBACK', chairStyle: 'ladderBack', seatMaterial: 'rattan' },
    centerpieces: ['lanterns', 'greeneryRunner'],
  },
  'banquet-circle': {
    table: { tableSurface: 'linen', tableColor: '#f6e9e6', hasCouverts: true, couvertStyle: 'blush', chairType: 'BANQUET', chairStyle: 'ghost', seatMaterial: 'plastic' },
    centerpieces: ['rosePomander', 'floatingCandles'],
    danceFloor: { x: 50, y: 52, wM: 6, hM: 3.6, style: 'whiteGloss', mirrorBall: true },
    welcomeFlowers: true,
  },
  'banquet-honor': {
    table: { ...IVORY_LINEN, couvertStyle: 'gold', ...CHIAVARI_GOLD },
    centerpieces: ['floral', 'candelabra'],
    // Piste au pied de la table d’honneur, les invités en éventail autour.
    danceFloor: { x: 50, y: 34, wM: 5.8, hM: 2.6, style: 'classic', material: 'parquet' },
    layout: [[20, 34], [80, 34], [20, 56], [50, 58], [80, 56], [32, 80], [68, 80]],
    welcomeFlowers: true,
  },
  'wedding-aisle-banquet': { centerpieces: ['floral', 'candelabra'] },
  'wedding-organic-gala': { table: { hasCouverts: true, couvertStyle: 'beaded' } },
  'grand-hall-classical': { table: { couvertStyle: 'gold' }, spread: { cols: 3, x: [27, 73], y: [17, 85] } },
  'garden-dusk-reception': { table: { couvertStyle: 'scalloped' }, centerpieces: ['lanterns', 'candleCluster'] },
  'night-banquet-edison': { table: { couvertStyle: 'black' } },
  'courtyard-gala': {
    table: { couvertStyle: 'silver' },
    centerpieces: ['candleCluster', 'mirrorVotives'],
    // Tables en couronne autour de la piste, comme dans une cour d’hôtel particulier.
    layout: [[28, 24], [43, 24], [57, 24], [72, 24], [21, 47], [79, 47], [28, 71], [43, 71], [57, 71], [72, 71]],
  },
  'fountain-gala': { table: { tableSurface: 'linen', hasCouverts: true, couvertStyle: 'silver' } },
  'beach-wedding': { table: { couvertStyle: 'rattan', chairStyle: 'acapulco', chairSeatColor: '#f5efe3' }, centerpieces: ['tropical', 'lanterns'] },
  'vineyard-long-table': { table: { couvertStyle: 'rustic' } },
  'tent-garden': {
    table: { tableSurface: 'linen', tableColor: '#f7f5f0', hasCouverts: true, couvertStyle: 'scalloped', chairType: 'CROSSBACK', chairStyle: 'crossback', seatMaterial: 'wood', chairSeatColor: '#e8dcc6', chairFrameColor: '#8b5a2b' },
    centerpieces: ['pampas', 'greeneryRunner'],
    bars: [{ style: 'cart', x: 50, y: 85, lengthM: 2.4 }],
  },
  cocktail: {
    table: { tableSurface: 'darkWood', hasCouverts: false, chairType: 'BANQUET', chairStyle: 'tolix', seatMaterial: 'wood', chairFrameColor: '#1c1917' },
    centerpieces: ['candleCluster', 'succulents'],
    spread: { cols: 4, x: [18, 82], y: [26, 70], stagger: true },
    bars: [{ style: 'gin', x: 22, y: 95 }],
  },
  classroom: { screens: [{ x: 22, y: 7 }, { x: 78, y: 7 }], table: { tableSurface: 'whiteLacquer', chairType: 'BANQUET', chairStyle: 'scandi', seatMaterial: 'plastic', chairSeatColor: '#334155', chairFrameColor: '#d6d3d1' } },
  boardroom: { table: { tableSurface: 'walnut', chairType: 'ARMCHAIR', chairStyle: 'modern', seatMaterial: 'leather', chairSeatColor: '#1c1917' } },
  'conference-ushape': {
    screens: [{ x: 50, y: 7 }],
    table: { tableSurface: 'linen', tableColor: '#f1f5f9', chairType: 'BANQUET', chairStyle: 'modern', seatMaterial: 'mesh', chairSeatColor: '#1f2937' },
  },
  'conference-standard': { screens: [{ x: 22, y: 6.5, kind: 'wallTv' }, { x: 78, y: 6.5, kind: 'wallTv' }], rows: { chairStyle: 'modern', seatMaterial: 'mesh', chairSeatColor: '#1f2937' } },
  'amphitheater-small': { rows: { chairStyle: 'cinema', seatMaterial: 'fabric', chairSeatColor: '#1e3a5f' } },
  'amphitheater-slope': { rows: { chairStyle: 'cinema', seatMaterial: 'fabric', chairSeatColor: '#334155' } },
  'chairs-theater': { rows: { chairType: 'THEATER', chairStyle: 'cinema', seatMaterial: 'velvet', chairSeatColor: '#7f1d1d' } },
  'chairs-cinema': { rows: { chairType: 'THEATER', chairStyle: 'cinema', seatMaterial: 'velvet', chairSeatColor: '#7f1d1d' } },
  'chairs-grid': { chairs: CHIAVARI_GOLD },
  'restaurant-bistrot': { table: { hasCouverts: true, couvertStyle: 'bistro', chairType: 'BANQUET', chairStyle: 'bistro', seatMaterial: 'rattan' }, barStyle: 'wine' },
  'restaurant-terrasse': { table: { hasCouverts: true, couvertStyle: 'bistro', chairType: 'BANQUET', chairStyle: 'bistro', seatMaterial: 'rattan' } },
  'restaurant-patio-guinguette': { table: { hasCouverts: true, couvertStyle: 'scalloped', chairType: 'BANQUET', chairStyle: 'tolix', chairFrameColor: '#2f6f5e' }, centerpieces: ['lanterns'], barStyle: 'beer' },
  'pizzeria-artisanale-four': { table: { hasCouverts: true, couvertStyle: 'bistro' }, barStyle: 'wine' },
  'coffee-shop-roastery': { table: { chairType: 'BANQUET', chairStyle: 'scandi', seatMaterial: 'wood' } },
  'cafe-lounge': { table: { chairType: 'BANQUET', chairStyle: 'wishbone', seatMaterial: 'rattan' } },
  'container-cafe-rooftop': { table: { chairType: 'BANQUET', chairStyle: 'acapulco', chairSeatColor: '#f59e0b' } },
  'bar-lounge-circulaire': { table: { chairType: 'ARMCHAIR', chairStyle: 'barrel', seatMaterial: 'velvet', chairSeatColor: '#1e3a5f' }, barStyle: 'gin' },
  'pool-party': {
    table: { tableSurface: 'whiteLacquer' },
    centerpieces: ['tropical'],
    barStyle: 'tiki',
    pool: { type: 'classic', liner: 'mosaicWhite', coping: 'travertine', access: 'roman', lights: true, floating: 'floats' },
  },
};

function dressTemplate(templateId: string, blueprint: RoomLayoutBlueprint): RoomLayoutBlueprint {
  const dressing = TEMPLATE_DRESSINGS[templateId];
  const dressed = dressing ? dressBlueprint(blueprint, dressing(blueprint)) : blueprint;
  const setting = TEMPLATE_TABLE_SETTINGS[templateId];
  return setting ? applyTemplateTableSetting(dressed, setting) : dressed;
}

/** Réglages d’une salle de cinéma en gradins « stadium ». */
type CinemaRoomSpec = {
  templateId: string;
  canvas: { widthM: number; heightM: number };
  rowCount: number;
  seatsPerRow: number;
  wallHeightM: number;
  wallColor: string;
  wallTexture: WallTextureStyle;
  floorColor: string;
  chairType?: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial: SeatMaterial;
  seatColor?: string;
  /** Largeur maximale de la toile (m) ; réduite si la salle est plus étroite ou trop basse. */
  screenWidthM: number;
  screenRatio: ScreenRatio;
  screenElevationM: number;
  curtainColor: string;
  /** Distance de la toile au premier rang et pas entre rangs (m). */
  firstRowM?: number;
  rowPitchM?: number;
  screenLabel?: string;
  lightingPreset?: RoomLayoutBlueprint['metadata']['lightingPreset'];
  roofStyle?: RoofStyle;
};

/** Rapport largeur / hauteur d’image d’une toile de cinéma (le « 21:9 » est un scope 2.39). */
const CINEMA_RATIO: Record<ScreenRatio, number> = { '16:9': 16 / 9, '21:9': 2.39, '32:9': 32 / 9, '9:16': 1.85, '1.43:1': 1.43 };

/**
 * Salle de cinéma en gradins : marches de 45 cm pour que chaque rang voie au-dessus du
 * précédent, deux escaliers latéraux, toile presque mur à mur, murs sombres sans fenêtre,
 * entrée latérale vers l’arrière et sortie de secours près de l’écran, comme en multiplexe.
 */
function buildCinemaRoom(spec: CinemaRoomSpec): RoomLayoutBlueprint {
  const { canvas } = spec;
  const outline = defaultRoomOutline('rectangle');
  const screenY = outline.y + 0.4;
  const rows = generateAmphitheaterRows({
    style: 'cinemaStadium',
    tierCount: Math.max(2, Math.min(16, spec.rowCount)),
    seatsPerRow: Math.max(4, Math.min(34, spec.seatsPerRow)),
    chairType: spec.chairType ?? 'THEATER',
    chairStyle: spec.chairStyle ?? 'cinema',
    seatMaterial: spec.seatMaterial,
    focusY: screenY + 1,
    depthM: canvas.heightM,
    ...(spec.firstRowM ? { radiusStart: (spec.firstRowM / canvas.heightM) * 100 } : {}),
    ...(spec.rowPitchM ? { radiusStep: (spec.rowPitchM / canvas.heightM) * 100 } : {}),
  }).map((row) => (spec.seatColor ? { ...row, chairSeatColor: spec.seatColor } : row));
  const walls = wallsFromRoomOutline(outline, { heightM: spec.wallHeightM, texture: spec.wallTexture, withEntrance: false }).map((wall, i) => ({
    ...wall,
    color: spec.wallColor,
    // Pas de fenêtres dans une salle obscure : une entrée et une sortie de secours près de l’écran.
    openings:
      i === 3 ? [createWallOpening('door', { t: 0.86, style: 'double' })]
        : i === 1 ? [createWallOpening('door', { t: 0.14, style: 'fireExit' })]
          : [],
  }));
  const innerWidthM = canvas.widthM * (outline.w / 100);
  const ratio = CINEMA_RATIO[spec.screenRatio] ?? 2.39;
  // La toile garde 1,6 m de dégagement sur les côtés et 1,2 m sous le plafond.
  const screenWidthM = Math.min(
    spec.screenWidthM,
    innerWidthM - 1.6,
    (spec.wallHeightM - spec.screenElevationM - 1.2) * ratio,
  );
  const screenWPct = (screenWidthM / canvas.widthM) * 100;
  return refreshBlueprintMetadata({
    version: 1,
    templateId: spec.templateId,
    roomType: 'AMPHITHEATER',
    canvas,
    roomOutline: outline,
    walls,
    furniture: rows,
    fixtures: [
      {
        ...createBlueprintFixture('screen'),
        id: makeLayoutId('screen'),
        x: 50 - screenWPct / 2,
        y: screenY,
        w: screenWPct,
        h: (0.6 / canvas.heightM) * 100,
        screenKind: 'cinemaScreen',
        screenRatio: spec.screenRatio,
        screenElevationM: spec.screenElevationM,
        color: spec.curtainColor,
        label: spec.screenLabel ?? 'Grand écran',
      },
    ],
    metadata: {
      totalSeats: rows.reduce((sum, row) => sum + row.seatCount, 0),
      floorType: 'moquette',
      floorColor: spec.floorColor,
      wallPaintColor: spec.wallColor,
      // Lumières de salle allumées (entracte) : la salle reste lisible en 3D.
      lightingPreset: spec.lightingPreset ?? 'banquet',
      showRoof: Boolean(spec.roofStyle),
      ...(spec.roofStyle ? { roofStyle: spec.roofStyle } : {}),
      showChandeliers: false,
    },
  });
}

/**
 * Salle de cinéma « stadium » (≈ 15 × 19 m utiles, 220 places) : gradins de 45 cm,
 * deux escaliers latéraux, écran scope 2.39:1 presque mur à mur, murs acoustiques
 * sombres et cabine de projection au fond, comme dans un multiplexe.
 */
function buildCinemaHallTemplate(rowCount = 11, seatsPerRow = 20): RoomLayoutBlueprint {
  return buildCinemaRoom({
    templateId: 'cinema-hall',
    canvas: { widthM: 17, heightM: 21 },
    rowCount,
    seatsPerRow,
    wallHeightM: 8,
    wallColor: '#3d3542',
    wallTexture: 'fluted',
    floorColor: '#4a4150',
    seatMaterial: 'leather',
    screenWidthM: 14,
    screenRatio: '21:9',
    screenElevationM: 1.2,
    curtainColor: '#5b0f1a',
  });
}

/**
 * Salle grand format (≈ 23 × 25 m utiles, plus de 300 places) : toile 1.43:1 qui monte
 * presque au plafond, murs noirs, fauteuils bleu nuit et gradins profonds.
 */
function buildCinemaImaxTemplate(rowCount = 13, seatsPerRow = 26): RoomLayoutBlueprint {
  return buildCinemaRoom({
    templateId: 'cinema-imax',
    canvas: { widthM: 26, heightM: 28 },
    rowCount,
    seatsPerRow,
    wallHeightM: 15,
    wallColor: '#1c1d24',
    wallTexture: 'fluted',
    floorColor: '#272a36',
    seatMaterial: 'velvet',
    seatColor: '#1e3a8a',
    screenWidthM: 19,
    screenRatio: '1.43:1',
    screenElevationM: 1,
    curtainColor: '#0f0f14',
    firstRowM: 7,
    rowPitchM: 1.2,
    screenLabel: 'Écran grand format',
  });
}

/**
 * Salle premium (≈ 13 × 13 m utiles, ~70 places) : rangs espacés de 1,5 m pour allonger
 * les jambes, cuir caramel, boiseries noyer et rideaux bronze.
 */
function buildCinemaPremiumTemplate(rowCount = 6, seatsPerRow = 12): RoomLayoutBlueprint {
  return buildCinemaRoom({
    templateId: 'cinema-premium',
    canvas: { widthM: 15, heightM: 15 },
    rowCount,
    seatsPerRow,
    wallHeightM: 6,
    wallColor: '#4a3426',
    wallTexture: 'woodPanel',
    floorColor: '#2b2420',
    seatMaterial: 'leather',
    seatColor: '#9a5b2e',
    screenWidthM: 9.5,
    screenRatio: '21:9',
    screenElevationM: 1.1,
    curtainColor: '#6b4f1d',
    firstRowM: 4.4,
    rowPitchM: 1.5,
    screenLabel: 'Écran premium',
    roofStyle: 'coffered',
  });
}

/**
 * Salle de projection privée (≈ 8 × 8 m utiles, une vingtaine de places) : trois rangs de
 * fauteuils club en velours, murs tendus sombres, toile 16:9 et rideaux bleu nuit.
 */
function buildCinemaPrivateTemplate(rowCount = 3, seatsPerRow = 7): RoomLayoutBlueprint {
  return buildCinemaRoom({
    templateId: 'cinema-private',
    canvas: { widthM: 9, heightM: 9 },
    rowCount,
    seatsPerRow,
    wallHeightM: 4.2,
    wallColor: '#262b36',
    wallTexture: 'woodPanel',
    floorColor: '#1f2433',
    chairType: 'ARMCHAIR',
    chairStyle: 'club',
    seatMaterial: 'velvet',
    seatColor: '#1e3a5f',
    screenWidthM: 5.2,
    screenRatio: '16:9',
    screenElevationM: 0.7,
    curtainColor: '#0f1f3d',
    firstRowM: 3.4,
    rowPitchM: 1.45,
    screenLabel: 'Écran de projection',
    lightingPreset: 'banquet',
    roofStyle: 'coffered',
  });
}

/**
 * Cinéma en plein air (≈ 22 × 23 m de pelouse) : écran gonflable au fond, rangs de chaises
 * pliantes légèrement cintrés face à l’écran, allée centrale, guirlandes, torches et
 * chariot à pop-corn près de l’entrée. Ciel de crépuscule.
 */
function buildCinemaOutdoorTemplate(rowCount = 8, seatsPerRow = 14): RoomLayoutBlueprint {
  const canvas = { widthM: 24, heightM: 26 };
  const outline = defaultRoomOutline('rectangle');
  const screenSize = realFixtureFootprintPct('screen', canvas, { screenKind: 'inflatableScreen' }) ?? { w: 37, h: 12 };
  const screenY = outline.y + 2;
  const focusY = screenY + screenSize.h / 2;
  const rows = Math.max(3, Math.min(12, rowCount));
  const seats = Math.max(6, Math.min(24, seatsPerRow));
  const firstY = focusY + (7.5 / canvas.heightM) * 100;
  const pitch = (1.25 / canvas.heightM) * 100;
  const groupId = makeLayoutId('openair');
  const furniture: RoomLayoutBlueprint['furniture'] = Array.from({ length: rows }, (_, i) => ({
    id: makeLayoutId('row'),
    kind: 'row' as const,
    label: `Rangée ${String.fromCharCode(65 + i)}`,
    rowName: `Rang ${String.fromCharCode(65 + i)}`,
    seatCount: seats,
    chairType: 'FOLDING' as const,
    seatMaterial: 'wood' as const,
    tier: 0,
    x: 50,
    y: Math.min(86, firstY + i * pitch),
    curve: 0.05 + (i / Math.max(1, rows - 1)) * 0.06,
    rotation: 0,
    aisleSplit: true,
    aisleWidthPct: 12,
    elevationM: 0,
    focusX: 50,
    focusY,
    showSeatNumbers: true,
    groupId,
  }));
  const fixtures: BlueprintFixture[] = [
    {
      ...createBlueprintFixture('screen', canvas),
      id: makeLayoutId('screen'),
      x: 50 - screenSize.w / 2,
      y: screenY,
      w: screenSize.w,
      h: screenSize.h,
      screenKind: 'inflatableScreen',
      screenRatio: '16:9',
      screenElevationM: screenKindDefaults.inflatableScreen.elevationM,
      label: 'Écran gonflable',
    },
    { ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight'), x: 10, y: 30, w: 80, h: 58 },
    {
      ...createBlueprintFixture('bar'),
      id: makeLayoutId('bar'),
      x: 74,
      y: 89,
      w: (barStyleSizeM.cart.w / canvas.widthM) * 100,
      h: (barStyleSizeM.cart.d / canvas.heightM) * 100,
      rotation: 180,
      label: 'Chariot à pop-corn',
      barStyle: 'cart',
    },
  ];
  const base = refreshBlueprintMetadata({
    version: 1,
    templateId: 'cinema-outdoor',
    roomType: 'CONFERENCE',
    canvas,
    roomOutline: outline,
    furniture,
    fixtures,
    metadata: { totalSeats: rows * seats },
  });
  return dressBlueprint(base, {
    openAir: true,
    metadata: { floorType: 'pelouseRayee', lightingPreset: 'dusk', outdoorSurroundings: 'park' },
    landscape: [
      ...landscapeRow('torch', [4, 30], [4, 92], 5),
      ...landscapeRow('torch', [96, 30], [96, 92], 5),
      ...cornerSpots('olive', 4).slice(0, 2),
      { style: 'shrub', x: 10, y: 96 },
      { style: 'shrub', x: 90, y: 4 },
    ],
  });
}

/**
 * Appartement témoin (≈ 18 × 8 m utiles) dans l’esprit d’une visite immobilière
 * en maquette : façade nord entièrement vitrée, cloisons intérieures, bois clair.
 * De gauche à droite : chambre + dressing, salle de bain, séjour, salle à manger,
 * cuisine ouverte. S’ouvre en vue maquette.
 */
function buildShowFlatTemplate(): RoomLayoutBlueprint {
  const canvas = { widthM: 20, heightM: 9 };
  const pctX = (m: number) => (m / canvas.widthM) * 100;
  const pctY = (m: number) => (m / canvas.heightM) * 100;
  const WALL = '#f6f2ea';
  const OAK = '#d8b98c';

  const home = (
    style: import('@/lib/roomHomeFurniture').HomeFurnitureStyle,
    cx: number,
    cy: number,
    rotation = 0,
    label?: string,
  ): BlueprintFixture => {
    const meta = HOME_FURNITURE_META[style];
    const w = pctX(meta.widthM);
    const h = pctY(meta.depthM);
    return {
      ...createBlueprintFixture('homeFurniture'),
      id: makeLayoutId('home'),
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
      rotation,
      label: label ?? meta.label,
      color: meta.color,
      heightM: meta.heightM,
      homeStyle: style,
    };
  };

  const glass = (t: number, widthM = 2.3) => createWallOpening('window', {
    t,
    widthM,
    heightM: 2.45,
    sillM: 0.12,
    style: 'rectangular',
    frameColor: '#e7e0d3',
  });
  const innerDoor = (t: number) => createWallOpening('door', {
    t,
    style: 'sliding',
    widthM: 0.9,
    material: 'oak',
    color: OAK,
    frameColor: '#c9a273',
    hasMat: false,
  });
  const wall = (
    start: { x: number; y: number },
    end: { x: number; y: number },
    openings: RoomWallOpening[] = [],
    thicknessM = 0.2,
  ) => createWallSegment({ start, end, heightM: 2.8, thicknessM, texture: 'plaster', color: WALL, openings });

  const walls: RoomWallSegment[] = [
    // façade vitrée (haut du plan)
    wall({ x: 5, y: 5 }, { x: 95, y: 5 }, [0.08, 0.22, 0.36, 0.5, 0.64, 0.78, 0.92].map((t) => glass(t))),
    wall({ x: 95, y: 5 }, { x: 95, y: 95 }, [glass(0.3, 1.8)]),
    // façade palier : porte d’entrée côté cuisine
    wall({ x: 95, y: 95 }, { x: 5, y: 95 }, [createWallOpening('door', { t: 0.3, style: 'panel', material: 'oak', color: OAK, frameColor: '#c9a273', hasMat: true, matColor: '#a98b63' })]),
    wall({ x: 5, y: 95 }, { x: 5, y: 5 }, [glass(0.75, 1.6)]),
    // cloisons intérieures
    wall({ x: 28, y: 5 }, { x: 28, y: 95 }, [innerDoor(0.48), innerDoor(0.86)], 0.12), // chambre | séjour & sdb
    wall({ x: 5, y: 64 }, { x: 22, y: 64 }, [], 0.12), // chambre | dressing (passage ouvert côté cloison)
    wall({ x: 28, y: 64 }, { x: 46, y: 64 }, [innerDoor(0.75)], 0.12), // séjour | salle de bain
    wall({ x: 46, y: 64 }, { x: 46, y: 95 }, [], 0.12),
  ];

  const room = (label: string, x0: number, y0: number, x1: number, y1: number, material: ZoneMaterial, color: string) => ({
    ...createBlueprintZone(label, 1, { zoneKind: 'custom', material, color }),
    x: x0,
    y: y0,
    w: x1 - x0,
    h: y1 - y0,
  });

  const furniture: RoomLayoutBlueprint['furniture'] = [
    room('Chambre parentale', 5, 5, 28, 64, 'parquet', '#e2c9a2'),
    room('Dressing', 5, 64, 28, 95, 'parquet', '#e2c9a2'),
    room('Salle de bain', 28, 64, 46, 95, 'concrete', '#ddd3c4'),
    room('Entrée', 46, 64, 58, 95, 'parquet', '#e2c9a2'),
    room('Séjour', 28, 5, 58, 64, 'parquet', '#e2c9a2'),
    room('Cuisine ouverte', 58, 5, 95, 95, 'parquet', '#e2c9a2'),
    {
      ...createBlueprintTable(1, { shape: 'rectangular', capacity: 6, chairType: 'CROSSBACK' }),
      name: 'Table à manger',
      x: 64,
      y: 40,
      tableSurface: 'wood',
      tableColor: OAK,
      hasCenterpiece: true,
      centerpieceStyle: 'greeneryRunner',
    },
  ];

  const bedCx = 5 + 0.5 + pctX(HOME_FURNITURE_META.bed.depthM) / 2;
  const fixtures: BlueprintFixture[] = [
    // chambre : lit tête contre le mur ouest, chevets, bureau face à la baie
    { ...home('rug', bedCx + pctX(0.35), 32, 90, 'Tapis de chambre'), color: '#cdb99b' },
    home('bed', bedCx, 32, 90),
    home('nightstand', 5 + 0.6 + pctX(0.21), 32 - pctY(1.25), 90),
    home('nightstand', 5 + 0.6 + pctX(0.21), 32 + pctY(1.25), 90),
    home('armchair', 22, 16, 225),
    home('desk', 20, 10, 180),
    // dressing ouvert le long de la cloison et du mur ouest
    home('wardrobe', 28 - 0.6 - pctX(0.31), 79, 270, 'Dressing'),
    home('wardrobe', 5 + 0.6 + pctX(0.31), 79, 90, 'Dressing'),
    // salle de bain : baignoire encastrée au fond, WC contre la cloison, vasque laiton et sèche-serviettes
    { ...home('bathtubBuiltIn', 35.5, 95 - 0.8 - pctY(0.375), 0), homeMetalFinish: 'brass' },
    { ...home('toilet', 28 + 0.4 + pctX(0.33), 72, 90), homeMetalFinish: 'brass' },
    { ...home('vanity', 46 - 0.5 - pctX(0.25), 76, 270), homeMetalFinish: 'brass' },
    { ...home('towelRail', 37, 64 + 0.5 + pctY(0.08), 180), homeMetalFinish: 'brass' },
    // séjour : mur TV contre la salle de bain, canapé face à l’écran
    { ...home('rug', 43, 38, 0), color: '#b9a383' },
    home('tvUnit', 43, 64 - 0.6 - pctY(0.22), 180),
    {
      ...createBlueprintFixture('loungeSofa'),
      id: makeLayoutId('loungeSofa'),
      x: 43 - pctX(2.6) / 2,
      y: 22 - pctY(0.95) / 2,
      w: pctX(2.6),
      h: pctY(0.95),
      label: 'Canapé',
      color: '#e8dcc6',
    },
    home('coffeeTable', 43, 38, 0),
    home('armchair', 34, 40, 90),
    home('armchair', 52, 40, 270),
    // cuisine ouverte : linéaire contre le mur est, îlot avec tabourets
    home('kitchenRun', 95 - 0.6 - pctX(0.33), 52, 270),
    home('kitchenIsland', 80, 50, 270),
    {
      ...createBlueprintFixture('flower'),
      id: makeLayoutId('flower'),
      x: 55,
      y: 10,
      w: pctX(0.7),
      h: pctY(0.7),
      label: 'Olivier en pot',
      flowerType: 'boquet',
      flowerColor: '#7d8c62',
    },
    // plantes en bac (coordonnées relatives au contour 5–95 %) : chambre, entrée et cuisine
    landscapeFixture(canvas, { style: 'planter', x: 22, y: 59, w: pctX(0.9), h: pctY(0.4) }),
    landscapeFixture(canvas, { style: 'planter', x: 52, y: 96, w: pctX(1.2), h: pctY(0.4) }),
    landscapeFixture(canvas, { style: 'planter', x: 95, y: 3, w: pctX(1.2), h: pctY(0.4) }),
  ];

  return refreshBlueprintMetadata({
    version: 1,
    roomType: 'CUSTOM',
    templateId: 'appartement-temoin-maquette',
    canvas,
    roomOutline: defaultRoomOutline('rectangle'),
    walls,
    furniture,
    fixtures,
    metadata: {
      totalSeats: 0,
      floorType: 'boisBlond',
      wallPaintColor: WALL,
      lightingPreset: 'day',
      showRoof: false,
      dollhouseView: true,
      // Jardin autour de la maquette plutôt qu’un fond uni ; pas d’uplights scéniques dans un logement.
      outdoorSurroundings: 'garden',
      showUplights: false,
    },
  });
}


// ───────────────── normes de sécurité et d’accessibilité des modèles ─────────────────

/** Les murs suivent-ils exactement le contour (aucune cloison intérieure) ? */
function wallsFollowOutline(blueprint: RoomLayoutBlueprint, walls: RoomWallSegment[]): boolean {
  const pts = outlinePolygonPoints(blueprint.roomOutline ?? defaultRoomOutline('rectangle'));
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6;
  return walls.length > 0 && walls.every((w) => pts.some((p) => near(p, w.start)) && pts.some((p) => near(p, w.end)));
}

/** Point du mur à la position `t`, en mètres. */
function wallPointM(wall: RoomWallSegment, t: number, canvas: RoomLayoutBlueprint['canvas']) {
  return {
    x: ((wall.start.x + (wall.end.x - wall.start.x) * t) / 100) * canvas.widthM,
    y: ((wall.start.y + (wall.end.y - wall.start.y) * t) / 100) * canvas.heightM,
  };
}

/** Ne sont pas des obstacles au sol : éclairages suspendus, guirlandes, périmètre de tente. */
const OVERHEAD_FIXTURE_KINDS = new Set(['stringLight', 'chandelier', 'perimeter', 'decal', 'carpet']);

/** Le palier devant une porte (1,40 m) est-il libre de tout mobilier ? */
function doorLandingIsFree(blueprint: RoomLayoutBlueprint, door: { x: number; y: number }): boolean {
  const { widthM, heightM } = blueprint.canvas;
  const clear = 1.4;
  for (const item of blueprint.furniture) {
    if (item.kind === 'zone') continue;
    const cx = (item.x / 100) * widthM;
    const cy = (item.y / 100) * heightM;
    const r = item.kind === 'table'
      ? estimateTableSizeMeters(item.shape, item.capacity, item.rotation ?? 0).effectiveRadiusM
      : item.kind === 'row'
        ? estimateRowSizeMeters(item.seatCount, item.rotation ?? 0).radiusM
        : 0.35;
    if (Math.hypot(cx - door.x, cy - door.y) < r + clear) return false;
  }
  for (const fx of blueprint.fixtures) {
    if (OVERHEAD_FIXTURE_KINDS.has(fx.kind)) continue;
    const x0 = (fx.x / 100) * widthM;
    const y0 = (fx.y / 100) * heightM;
    const x1 = ((fx.x + fx.w) / 100) * widthM;
    const y1 = ((fx.y + fx.h) / 100) * heightM;
    const dx = Math.max(x0 - door.x, 0, door.x - x1);
    const dy = Math.max(y0 - door.y, 0, door.y - y1);
    if (Math.hypot(dx, dy) < clear) return false;
  }
  return true;
}

/**
 * Ajoute les issues de secours qui manquent (porte « Sortie de secours » avec son bloc
 * vert lumineux), sur les murs les plus éloignés de l’entrée, là où le palier est libre.
 */
function addMissingEmergencyExits(blueprint: RoomLayoutBlueprint): RoomLayoutBlueprint {
  if (blueprint.metadata?.showWalls === false) return blueprint;
  const seats = blueprint.metadata?.totalSeats ?? 0;
  const need = requiredExits(seats);
  let walls = resolveBlueprintWalls(blueprint).map((w) => ({ ...w, openings: [...(w.openings ?? [])] }));
  if (!wallsFollowOutline(blueprint, walls)) return blueprint;
  const canvas = blueprint.canvas;
  const doorsOf = () => walls.flatMap((w) => (w.openings ?? [])
    .filter((o) => o.kind === 'door' && exitUnits(o.widthM ?? 0.9) > 0)
    .map((o) => ({ wall: w, o, p: wallPointM(w, o.t, canvas) })));
  const unitsOf = () => doorsOf().reduce((sum, d) => sum + exitUnits(d.o.widthM ?? 0.9), 0);
  const missing = () => doorsOf().length < need.exits || unitsOf() < need.units;
  if (!missing()) return blueprint;
  let guard = 0;
  while (missing() && guard++ < 4) {
    const doors = doorsOf();
    const lengthOf = (w: RoomWallSegment) => wallLengthMeters(w, canvas);
    // Candidats : positions le long des murs, la plus éloignée des issues existantes d’abord.
    const candidates = walls.flatMap((wall) => [0.5, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88, 0.08, 0.92].map((t) => {
      const p = wallPointM(wall, t, canvas);
      const far = doors.length ? Math.min(...doors.map((d) => Math.hypot(d.p.x - p.x, d.p.y - p.y))) : 99;
      return { wall, t, p, far };
    }))
      .filter(({ wall, t }) => {
        const len = lengthOf(wall);
        // La porte (1,10 m) et son huisserie tiennent dans le mur.
        if (Math.min(t, 1 - t) * len < 0.8) return false;
        return (wall.openings ?? []).every((o) => Math.abs(o.t - t) * len > ((o.widthM ?? 1) + 1.1) / 2 + 0.4);
      })
      .sort((a, b) => b.far - a.far);
    const pick = candidates.find((c) => c.far > 5 && doorLandingIsFree(blueprint, c.p));
    if (!pick) break;
    const exit = createWallOpening('door', { t: pick.t, style: 'fireExit', color: '#3f4a52', frameColor: '#2b3237', hasMat: false });
    walls = walls.map((w) => (w.id === pick.wall.id ? { ...w, openings: [...(w.openings ?? []), exit] } : w));
  }
  return { ...blueprint, walls };
}

/**
 * Rangées : au-delà de 16 sièges d’affilée, une allée centrale coupe la rangée ;
 * places pour fauteuil roulant en bout des derniers rangs (2 jusqu’à 50 places, +1 par 50).
 */
function applyRowSeatingNorms(blueprint: RoomLayoutBlueprint): RoomLayoutBlueprint {
  const rows = blueprint.furniture.filter((f): f is Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }> => f.kind === 'row');
  if (rows.length === 0) return blueprint;
  const rowSeats = rows.reduce((sum, r) => sum + r.seatCount, 0);
  let pmrLeft = Math.max(0, requiredPmrPlaces(rowSeats) - rows.reduce((sum, r) => sum + (r.pmrSeatIndices?.length ?? 0), 0));
  // Les derniers rangs (les plus loin de la scène) sont de plain-pied côté entrée.
  const backFirst = [...rows].sort((a, b) => (b.tier ?? 0) - (a.tier ?? 0) || b.y - a.y);
  const pmrById = new Map<string, number[]>();
  for (const row of backFirst) {
    if (pmrLeft <= 0) break;
    if (row.seatCount < 4) continue;
    const ends = [0, row.seatCount - 1].filter((i) => !(row.pmrSeatIndices ?? []).includes(i)).slice(0, pmrLeft);
    pmrById.set(row.id, [...(row.pmrSeatIndices ?? []), ...ends]);
    pmrLeft -= ends.length;
  }
  return {
    ...blueprint,
    furniture: blueprint.furniture.map((item) => {
      if (item.kind !== 'row') return item;
      const split = item.seatCount > MAX_SEATS_BETWEEN_AISLES && !item.aisleSplit;
      const pmr = pmrById.get(item.id);
      if (!split && !pmr) return item;
      return {
        ...item,
        ...(split ? { aisleSplit: true, aisleWidthPct: item.aisleWidthPct ?? 10 } : {}),
        ...(pmr ? { pmrSeatIndices: pmr } : {}),
      };
    }),
  };
}

function applyTemplateSafetyNorms(blueprint: RoomLayoutBlueprint): RoomLayoutBlueprint {
  return addMissingEmergencyExits(refreshBlueprintMetadata(applyRowSeatingNorms(blueprint)));
}

export const ROOM_LAYOUT_TEMPLATES: RoomLayoutTemplate[] = [
  {
    id: 'banquet-classic',
    name: 'Banquet classique',
    description: 'Tables rondes en grille + scène',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => composeTemplate('banquet-classic', 'BANQUET', 'rectangle', { tableCount: 8, tableShape: 'round', ...p }, 'grid'),
  },
  {
    id: 'banquet-oval',
    name: 'Banquet ovale',
    description: 'Salle ronde, tables en cercle',
    roomType: 'BANQUET',
    outlineShape: 'circle',
    build: (p) => composeTemplate('banquet-oval', 'BANQUET', 'circle', { tableCount: 12, tableShape: 'round', ...p }, 'circle'),
  },
  {
    id: 'banquet-ushape',
    name: 'Banquet en U',
    description: 'Tables rectangulaires ouvertes vers la scène',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => composeTemplate('banquet-ushape', 'BANQUET', 'rectangle', { tableCount: 10, tableShape: 'rectangular', seatsPerTable: 6, ...p }, 'ushape'),
  },
  {
    id: 'banquet-circle',
    name: 'Banquet en cercle',
    description: 'Tables autour d’un espace central',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => composeTemplate('banquet-circle', 'BANQUET', 'rectangle', { tableCount: 10, tableShape: 'round', ...p }, 'circle'),
  },
  {
    id: 'banquet-honor',
    name: 'Table d’honneur',
    description: 'Table d’honneur verrouillée + invités en banquet',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const guestCount = Math.max(2, (p?.tableCount ?? 10) - 1);
      const next = composeTemplate(
        'banquet-honor',
        'BANQUET',
        'rectangle',
        { tableShape: 'round', seatsPerTable: 8, chairType: 'BANQUET', ...p, tableCount: guestCount },
        'banquet',
      );
      const honor: Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }> = {
        id: makeLayoutId('table'),
        kind: 'table',
        name: 'Table d’honneur',
        shape: 'rectangular',
        // Les convives d’honneur sont tous du même côté, face à la salle.
        seatingSide: 'oneSide',
        capacity: Math.max(4, Math.min(14, p?.seatsPerTable ?? 10)),
        chairType: p?.chairType ?? 'ARMCHAIR',
        tableSurface: 'linen',
        tableColor: '#faf7f2',
        hasCouverts: true,
        couvertStyle: 'gold',
        hasCenterpiece: true,
        centerpieceStyle: 'greeneryRunner',
        x: 50,
        y: 19,
        locked: true,
      };
      // Les tables d’invités qui mordraient sur la table d’honneur (ou ses chaises) sont retirées.
      const honorW = (tablePlateSizeMeters('rectangular', honor.capacity, undefined, 'oneSide')[0] / next.canvas.widthM) * 50 + 6;
      const honorH = 9;
      const guests = next.furniture.filter((item) => {
        if (item.kind !== 'table') return true;
        const fp = estimateTableFootprint(item.shape, item.capacity);
        return Math.abs(item.x - honor.x) > honorW + fp.w / 2 || Math.abs(item.y - honor.y) > honorH / 2 + fp.h / 2;
      });
      return refreshBlueprintMetadata({ ...next, furniture: [honor, ...guests] });
    },
  },
  {
    id: 'wedding-aisle-banquet',
    name: 'Mariage — allée & banquet',
    description: 'Deux rangées de tables, allée blanche, arche florale, nappes et Chiavari or',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'wedding-aisle-banquet',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 10, tableShape: 'round', seatsPerTable: p?.seatsPerTable ?? 8, chairType: 'BANQUET', ...p },
        'banquet',
      );
      const furniture = next.furniture.map((item) =>
        item.kind === 'table'
          ? {
            ...item,
            chairStyle: 'chiavari' as const,
            seatMaterial: 'linen' as const,
            tableSurface: 'linen' as const,
            tableColor: '#faf7f2',
            hasCenterpiece: true,
            hasCouverts: true,
            couvertStyle: 'gold' as const,
          }
          : item,
      );
      return refreshBlueprintMetadata({
        ...next,
        furniture,
        fixtures: [
          {
            id: makeLayoutId('aisle'),
            kind: 'aisle',
            x: 46,
            y: 16,
            w: 8,
            h: 72,
            label: 'Allée d’honneur',
            aisleStyle: 'whiteMirror',
            color: '#f8fafc',
            hasGoldBorder: false,
            hasSideLanterns: false,
            hasPetals: false,
          },
          {
            id: makeLayoutId('stage'),
            kind: 'stage',
            x: 34,
            y: 3,
            w: 32,
            h: 12,
            label: 'Plateau',
            heightM: 0.32,
            stageShape: 'semiCircle',
            color: '#f8fafc',
            material: 'marble',
          },
          {
            id: makeLayoutId('arch'),
            kind: 'arch',
            x: 36,
            y: 2,
            w: 28,
            h: 12,
            label: 'Arche florale',
            color: '#f4e8e4',
            flowerType: 'rose',
          },
          {
            id: makeLayoutId('chandelier'),
            kind: 'chandelier',
            x: 46,
            y: 32,
            w: 8,
            h: 8,
            label: 'Lustre',
            chandelierStyle: 'crystalCascade',
            lightWarmth: 'gold',
            heightM: 3.5,
          },
          {
            id: makeLayoutId('chandelier'),
            kind: 'chandelier',
            x: 46,
            y: 58,
            w: 8,
            h: 8,
            label: 'Lustre',
            chandelierStyle: 'fairyCanopy',
            lightWarmth: 'gold',
            heightM: 3.4,
          },
        ],
        metadata: {
          ...next.metadata,
          floorType: 'parquet',
          floorColor: '#f5f0e8',
          defaultTableSurface: 'linen',
          defaultTableColor: '#faf7f2',
          showRoof: true,
          roofStyle: 'tentSwag',
          roofColor: '#f5f0e8',
          roofOpacity: 0.78,
          showChandeliers: false,
          showCurtains: true,
          curtainColor: '#faf7f2',
          lightingPreset: 'banquet',
        },
      });
    },
  },
  {
    id: 'wedding-organic-gala',
    name: 'Mariage — gala organique',
    description: 'Anneau d’arcs, nappes blush, motifs au sol et cloisons roses',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'wedding-organic-gala',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 6, tableShape: 'round', seatsPerTable: p?.seatsPerTable ?? 8, chairType: 'BANQUET', ...p },
        'circle',
      );
      const blush = '#e8d4c8';
      const ring = composeArcRing({
        centerX: 50,
        centerY: 54,
        radiusPct: 20,
        segmentCount: 6,
        capacity: p?.seatsPerTable ?? 8,
        tableColor: blush,
      });
      const centerTable = {
        ...createBlueprintTable(ring.length + 1, { shape: 'round', capacity: 10, chairType: 'BANQUET' }),
        x: 50,
        y: 54,
        chairStyle: 'ovalBack' as const,
        seatMaterial: 'velvet' as const,
        tableSurface: 'linen' as const,
        tableColor: blush,
        hasCenterpiece: true,
        hasCouverts: true,
      };
      const satellites = next.furniture
        .filter((item): item is Extract<typeof item, { kind: 'table' }> => item.kind === 'table')
        .slice(0, 3)
        .map((item, index) => ({
          ...item,
          x: 18 + index * 32,
          y: 78,
          chairStyle: 'ovalBack' as const,
          seatMaterial: 'velvet' as const,
          tableSurface: 'linen' as const,
          tableColor: blush,
          hasCenterpiece: true,
          hasCouverts: true,
        }));
      return refreshBlueprintMetadata({
        ...next,
        furniture: [...ring, centerTable, ...satellites],
        fixtures: [
          {
            id: makeLayoutId('partition'),
            kind: 'partition',
            x: 12,
            y: 30,
            w: 24,
            h: 14,
            label: 'Cloison gauche',
            color: '#c4a4a4',
          },
          {
            id: makeLayoutId('partition'),
            kind: 'partition',
            x: 64,
            y: 30,
            w: 24,
            h: 14,
            label: 'Cloison droite',
            color: '#c4a4a4',
          },
          {
            id: makeLayoutId('stage'),
            kind: 'stage',
            x: 28,
            y: 3,
            w: 44,
            h: 12,
            label: 'Scène',
            heightM: 0.4,
            color: '#f8fafc',
            material: 'marble',
          },
          {
            id: makeLayoutId('buffet'),
            kind: 'buffet',
            x: 6,
            y: 4,
            w: 18,
            h: 8,
            label: 'Bar',
            color: '#f8fafc',
            material: 'marble',
          },
          {
            id: makeLayoutId('buffet'),
            kind: 'buffet',
            x: 76,
            y: 4,
            w: 18,
            h: 8,
            label: 'Bar',
            color: '#f8fafc',
            material: 'marble',
          },
          {
            id: makeLayoutId('decal'),
            kind: 'decal',
            x: 28,
            y: 40,
            w: 14,
            h: 14,
            label: 'Roses',
            decalKind: 'rose',
            color: '#dcaeae',
          },
          {
            id: makeLayoutId('decal'),
            kind: 'decal',
            x: 58,
            y: 62,
            w: 12,
            h: 12,
            label: 'Papillons',
            decalKind: 'butterfly',
            color: '#c4a06a',
          },
        ],
        metadata: {
          ...next.metadata,
          floorType: 'epoxy',
          floorColor: '#f3eee6',
          defaultTableSurface: 'linen',
          defaultTableColor: blush,
        },
      });
    },
  },
  {
    id: 'classroom',
    name: 'Salle de classe',
    description: 'Tables rectangulaires en rangées, allée centrale',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'classroom',
        'BANQUET',
        'rectangle',
        { tableCount: 12, tableShape: 'rectangular', seatsPerTable: 6, chairType: 'FOLDING', ...p },
        'grid',
      );
      return refreshBlueprintMetadata({
        ...next,
        fixtures: [
          ...next.fixtures.filter((f) => f.kind !== 'stage'),
          {
            id: makeLayoutId('aisle'),
            kind: 'aisle',
            x: 48,
            y: 16,
            w: 4,
            h: 74,
            label: 'Allée centrale',
          },
          {
            id: makeLayoutId('podium'),
            kind: 'podium',
            x: 38,
            y: 4,
            w: 24,
            h: 10,
            label: 'Tableau / pupitre',
          },
        ],
      });
    },
  },
  {
    id: 'cocktail',
    name: 'Cocktail debout',
    description: 'Mange-debout, tabourets, disposition libre',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => composeTemplate(
      'cocktail',
      'BANQUET',
      'rectangle',
      { tableCount: 16, tableShape: 'round', seatsPerTable: 4, chairType: 'STOOL', ...p },
      'grid',
    ),
  },
  {
    id: 'boardroom',
    name: 'Salle de conseil',
    description: 'Une grande table centrale et fauteuils',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'boardroom',
        'BANQUET',
        'rectangle',
        { tableShape: 'rectangular', seatsPerTable: 16, chairType: 'ARMCHAIR', ...p, tableCount: 1 },
      );
      const table = next.furniture.find((f) => f.kind === 'table');
      const furniture = table && table.kind === 'table'
        ? [{ ...table, name: 'Table de conseil', x: 50, y: 52, locked: false }]
        : next.furniture;
      return refreshBlueprintMetadata({
        ...next,
        roomType: 'CONFERENCE',
        // Salle de conseil à l’échelle d’une vraie salle de réunion, pas d’un hall de banquet.
        canvas: { widthM: 12, heightM: 9 },
        furniture,
        fixtures: [
          { ...createBlueprintFixture('screen'), id: makeLayoutId('screen'), x: 35, y: 6, w: 30, h: 4 },
          {
            id: makeLayoutId('entrance'),
            kind: 'entrance',
            x: 44,
            y: 88,
            w: 12,
            h: 8,
            label: 'Entrée',
          },
        ],
      });
    },
  },
  {
    id: 'conference-standard',
    name: 'Conférence standard',
    description: 'Rangées face au podium + allée',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => composeTemplate('conference-standard', 'CONFERENCE', 'rectangle', {
      rowCount: p?.rowCount ?? p?.tableCount ?? 6,
      seatsPerRow: p?.seatsPerRow ?? p?.seatsPerTable ?? 10,
      ...p,
    }),
  },
  {
    id: 'conference-ushape',
    name: 'Conférence en U',
    description: 'Tables rectangulaires ouvertes vers le podium',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'conference-ushape',
        'BANQUET',
        'rectangle',
        { tableCount: 9, tableShape: 'rectangular', seatsPerTable: 6, chairType: 'ARMCHAIR', ...p },
        'ushape',
      );
      return refreshBlueprintMetadata({
        ...next,
        roomType: 'CONFERENCE',
        fixtures: [
          {
            id: makeLayoutId('podium'),
            kind: 'podium',
            x: 40,
            y: 5,
            w: 20,
            h: 10,
            label: 'Podium',
          },
        ],
      });
    },
  },
  {
    id: 'amphitheater-small',
    name: 'Amphithéâtre compact',
    description: 'Gradins en pente autour de la scène',
    roomType: 'AMPHITHEATER',
    outlineShape: 'hexagon',
    build: (p) => composeTemplate('amphitheater-small', 'AMPHITHEATER', 'hexagon', {
      tierCount: p?.tierCount ?? 3,
      rowsPerTier: p?.rowsPerTier ?? 2,
      seatsPerRow: p?.seatsPerRow ?? p?.seatsPerTable ?? 12,
      ...p,
    }),
  },
  {
    id: 'amphitheater-slope',
    name: 'Amphithéâtre en pente',
    description: 'Gradins courbes surélevés face à la scène, allée centrale',
    roomType: 'AMPHITHEATER',
    outlineShape: 'trapezoid',
    build: (p) => composeTemplate('amphitheater-slope', 'AMPHITHEATER', 'trapezoid', {
      tierCount: p?.tierCount ?? 5,
      rowsPerTier: p?.rowsPerTier ?? 2,
      seatsPerRow: p?.seatsPerRow ?? p?.seatsPerTable ?? 14,
      chairType: p?.chairType ?? 'THEATER',
      ...p,
    }),
  },
  {
    id: 'chairs-theater',
    name: 'Théâtre — chaises seules',
    description: 'Rangées de sièges face au podium, sans tables',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => {
      const bp = generateChairOnlyBlueprint(
        { rowCount: p?.rowCount ?? p?.tableCount ?? 7, seatsPerRow: p?.seatsPerRow ?? p?.seatsPerTable ?? 12, ...p },
        p?.chairType ?? 'THEATER',
        'theater',
      );
      return refreshBlueprintMetadata({
        ...bp,
        templateId: 'chairs-theater',
        roomOutline: defaultRoomOutline('rectangle'),
      });
    },
  },
  {
    id: 'chairs-cinema',
    name: 'Cinéma — gradins chaises',
    description: 'Sièges seuls en pente face à l’écran',
    roomType: 'AMPHITHEATER',
    outlineShape: 'rectangle',
    build: (p) => {
      const bp = generateChairOnlyBlueprint(
        { rowCount: p?.rowCount ?? 10, seatsPerRow: p?.seatsPerRow ?? 14, ...p },
        p?.chairType ?? 'THEATER',
        'cinema',
      );
      // Une vraie toile de cinéma à la place de la scène, et des murs sans fenêtre.
      const outline = defaultRoomOutline('rectangle');
      const wallHeightM = 6.5;
      // Toile scope 2.39:1 presque mur à mur, sans dépasser 1,2 m sous le plafond.
      const screenWidthM = Math.min(13, bp.canvas.widthM * (outline.w / 100) - 3, (wallHeightM - 1.1 - 1.2) * 2.39);
      const screenWPct = (screenWidthM / bp.canvas.widthM) * 100;
      const walls = wallsFromRoomOutline(outline, { heightM: wallHeightM, texture: 'fluted', withEntrance: false }).map((wall, i) => ({
        ...wall,
        color: '#2a2230',
        openings:
          i === 2 ? [createWallOpening('door', { t: 0.5, style: 'double' })]
            : i === 1 ? [createWallOpening('door', { t: 0.12, style: 'fireExit' })]
              : [],
      }));
      return refreshBlueprintMetadata({
        ...bp,
        templateId: 'chairs-cinema',
        roomOutline: outline,
        walls,
        fixtures: [
          ...bp.fixtures.filter((f) => f.kind !== 'stage'),
          {
            ...createBlueprintFixture('screen'),
            id: makeLayoutId('screen'),
            x: 50 - screenWPct / 2,
            y: outline.y + 0.4,
            w: screenWPct,
            h: (0.6 / bp.canvas.heightM) * 100,
            screenKind: 'cinemaScreen',
            screenRatio: '21:9',
            screenElevationM: 1.1,
            color: '#5b0f1a',
            label: 'Grand écran',
          },
        ],
      });
    },
  },
  {
    id: 'chairs-ceremony',
    name: 'Cérémonie — chaises',
    description: 'Pelouse, grille 4×8, allée blanche, autel et piédestaux',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => {
      const bp = generateChairOnlyBlueprint(
        { rowCount: p?.rowCount ?? 8, seatsPerRow: p?.seatsPerRow ?? 8, ...p },
        p?.chairType ?? 'FOLDING',
        'ceremony',
      );
      return refreshBlueprintMetadata({
        ...bp,
        templateId: 'chairs-ceremony',
        roomOutline: defaultRoomOutline('rectangle'),
      });
    },
  },
  {
    id: 'chairs-grid',
    name: 'Grille de chaises',
    description: 'Plan uniquement de chaises individuelles face au pupitre',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => {
      const bp = generateChairOnlyBlueprint(
        { rowCount: p?.rowCount ?? 6, seatsPerRow: p?.seatsPerRow ?? 8, ...p },
        p?.chairType ?? 'FOLDING',
        'grid',
      );
      return refreshBlueprintMetadata({
        ...bp,
        templateId: 'chairs-grid',
        roomOutline: defaultRoomOutline('rectangle'),
      });
    },
  },
  {
    id: 'tent-garden',
    name: 'Tente de réception',
    description: 'Tente octogonale avec tables',
    roomType: 'TENT',
    outlineShape: 'octagon',
    build: (p) => composeTemplate('tent-garden', 'TENT', 'octagon', { tableCount: 6, tableShape: 'round', ...p }, 'grid'),
  },
  {
    id: 'grand-hall-classical',
    name: 'Grand hall — colonnades',
    description: 'Colonnes cannelées, tables mixtes, chaises sombres et bougies',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'grand-hall-classical',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 10, tableShape: 'round', seatsPerTable: p?.seatsPerTable ?? 8, chairType: 'FOLDING', ...p },
        'banquet',
      );
      const furniture = next.furniture.map((item, index) =>
        item.kind === 'table'
          ? {
            ...item,
            shape: index % 3 === 0 ? 'rectangular' as const : 'round' as const,
            capacity: index % 3 === 0 ? 12 : 8,
            chairType: 'FOLDING' as const,
            seatMaterial: 'wood' as const,
            tableSurface: 'linen' as const,
            tableColor: '#faf7f2',
            hasCenterpiece: true,
            centerpieceStyle: (index % 3 === 0 ? 'greeneryRunner' : 'candleCluster') as CenterpieceStyle,
            hasCouverts: true,
          }
          : item,
      );
      return refreshBlueprintMetadata({
        ...next,
        furniture,
        fixtures: [
          { ...createBlueprintFixture('column'), id: makeLayoutId('column'), x: 12, y: 18, columnShape: 'fluted', color: '#d6d3d1' },
          { ...createBlueprintFixture('column'), id: makeLayoutId('column'), x: 12, y: 42, columnShape: 'fluted', color: '#d6d3d1' },
          { ...createBlueprintFixture('column'), id: makeLayoutId('column'), x: 12, y: 66, columnShape: 'fluted', color: '#d6d3d1' },
          { ...createBlueprintFixture('column'), id: makeLayoutId('column'), x: 85, y: 18, columnShape: 'fluted', color: '#d6d3d1' },
          { ...createBlueprintFixture('column'), id: makeLayoutId('column'), x: 85, y: 42, columnShape: 'fluted', color: '#d6d3d1' },
          { ...createBlueprintFixture('column'), id: makeLayoutId('column'), x: 85, y: 66, columnShape: 'fluted', color: '#d6d3d1' },
          { ...createBlueprintFixture('chandelier'), id: makeLayoutId('chandelier'), x: 46, y: 32, chandelierStyle: 'candleCandelabra', lightWarmth: 'candle' },
          { ...createBlueprintFixture('chandelier'), id: makeLayoutId('chandelier'), x: 46, y: 58, chandelierStyle: 'candleCandelabra', lightWarmth: 'candle' },
        ],
        metadata: {
          ...next.metadata,
          floorType: 'pierre',
          floorColor: '#d6d3d1',
          lightingPreset: 'banquet',
          wallPaintColor: '#f5f0e8',
        },
      });
    },
  },
  {
    id: 'garden-dusk-reception',
    name: 'Jardin — crépuscule',
    description: 'Pelouse, piste bois, guirlandes et chaises pliantes crème',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'garden-dusk-reception',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 8, tableShape: 'round', seatsPerTable: 8, chairType: 'FOLDING', ...p },
        'circle',
      );
      const furniture = [
        ...next.furniture.map((item) =>
          item.kind === 'table'
            ? {
              ...item,
              chairType: 'FOLDING' as const,
              seatMaterial: 'wood' as const,
              tableSurface: 'linen' as const,
              tableColor: '#faf7f2',
              hasCenterpiece: true,
              centerpieceStyle: 'candleCluster' as const,
              hasCouverts: true,
            }
            : item,
        ),
        {
          ...createBlueprintZone('Piste', 1, { zoneKind: 'dance', material: 'wood', w: 28, h: 22 }),
          x: 36,
          y: 38,
        },
        {
          ...createBlueprintZone('Terrasse brique', 2, { zoneKind: 'custom', material: 'brick', w: 22, h: 16, color: '#b45309' }),
          x: 6,
          y: 72,
        },
        {
          ...createBlueprintZone('Allée gravier', 3, { zoneKind: 'custom', material: 'gravel', w: 70, h: 8, color: '#a8a29e' }),
          x: 15,
          y: 18,
        },
      ];
      return refreshBlueprintMetadata({
        ...next,
        furniture,
        fixtures: [
          { ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight') },
          { ...createBlueprintFixture('stage'), id: makeLayoutId('stage'), x: 8, y: 28, w: 18, h: 16, stageShape: 'semiCircle', material: 'concrete', color: '#a8a29e', heightM: 0.28 },
        ],
        metadata: {
          ...next.metadata,
          floorType: 'herbe',
          floorColor: '#4d7c3f',
          lightingPreset: 'dusk',
        },
      });
    },
  },
  {
    id: 'night-banquet-edison',
    name: 'Banquet de nuit — Edison',
    description: 'Tables longues, runner verdure, Napoleon blanc et ciel nuit',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'night-banquet-edison',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 4, tableShape: 'rectangular', seatsPerTable: 14, chairType: 'BANQUET', ...p },
        'longBanquet',
      );
      const furniture = next.furniture.map((item, index) =>
        item.kind === 'table'
          ? {
            ...item,
            shape: index === 0 ? 'oval' as const : 'rectangular' as const,
            capacity: index === 0 ? 10 : 14,
            chairStyle: 'napoleon' as const,
            seatMaterial: 'linen' as const,
            tableSurface: 'linen' as const,
            tableColor: '#faf7f2',
            hasCenterpiece: true,
            centerpieceStyle: 'greeneryRunner' as const,
            hasCouverts: true,
          }
          : item,
      );
      return refreshBlueprintMetadata({
        ...next,
        furniture,
        fixtures: [{ ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight'), x: 12, y: 12, w: 76, h: 76 }],
        metadata: {
          ...next.metadata,
          floorType: 'gravierFonce',
          floorColor: '#3f3f46',
          lightingPreset: 'night',
        },
      });
    },
  },
  {
    id: 'courtyard-gala',
    name: 'Cour — gala pierre',
    description: 'Dalles, piste marbre, cross-back et régie DJ',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'courtyard-gala',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 10, tableShape: 'round', seatsPerTable: 8, chairType: 'CROSSBACK', ...p },
        'grid',
      );
      const furniture = [
        ...next.furniture.map((item) =>
          item.kind === 'table'
            ? {
              ...item,
              chairType: 'CROSSBACK' as const,
              chairStyle: 'crossback' as const,
              seatMaterial: 'linen' as const,
              tableSurface: 'linen' as const,
              tableColor: '#faf7f2',
              hasCenterpiece: true,
              centerpieceStyle: 'candleCluster' as const,
              hasCouverts: true,
            }
            : item,
        ),
        {
          ...createBlueprintZone('Piste', 1, { zoneKind: 'dance', material: 'marble', w: 26, h: 22 }),
          x: 37,
          y: 36,
        },
      ];
      return refreshBlueprintMetadata({
        ...next,
        furniture,
        fixtures: [
          { ...createBlueprintFixture('djBooth'), id: makeLayoutId('djBooth'), x: 36, y: 4 },
          { ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight') },
          { ...createBlueprintFixture('pedestal'), id: makeLayoutId('pedestal'), x: 20, y: 86, w: 8, h: 8, label: 'Vases' },
          { ...createBlueprintFixture('pedestal'), id: makeLayoutId('pedestal'), x: 72, y: 86, w: 8, h: 8, label: 'Vases' },
        ],
        metadata: {
          ...next.metadata,
          floorType: 'pierreModulaire',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'fountain-gala',
    name: 'Gala — fontaine & gloriettes',
    description: 'Fontaine centrale, tables en arc, gloriettes et motifs au sol',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'fountain-gala',
        'BANQUET',
        'rectangle',
        { tableCount: 4, tableShape: 'arc', seatsPerTable: p?.seatsPerTable ?? 8, chairType: 'BANQUET', ...p },
        'circle',
      );
      const ring = composeArcRing({ centerX: 50, centerY: 52, radiusPct: 18, segmentCount: 4, tableColor: '#e8d4c8' });
      const satellites = next.furniture
        .filter((item): item is Extract<typeof item, { kind: 'table' }> => item.kind === 'table')
        .slice(0, 4)
        .map((item, index) => ({
          ...item,
          x: 18 + (index % 2) * 56,
          y: 22 + Math.floor(index / 2) * 50,
          chairStyle: 'louis' as const,
          seatMaterial: 'linen' as const,
          tableColor: '#e8d4c8',
          hasCenterpiece: true,
        }));
      return refreshBlueprintMetadata({
        ...next,
        furniture: [...ring, ...satellites],
        fixtures: [
          { ...createBlueprintFixture('fountain'), id: makeLayoutId('fountain') },
          { ...createBlueprintFixture('gazebo'), id: makeLayoutId('gazebo'), x: 8, y: 8, w: 22, h: 22 },
          { ...createBlueprintFixture('gazebo'), id: makeLayoutId('gazebo'), x: 70, y: 8, w: 22, h: 22 },
          { ...createBlueprintFixture('gazebo'), id: makeLayoutId('gazebo'), x: 8, y: 68, w: 22, h: 22 },
          { ...createBlueprintFixture('gazebo'), id: makeLayoutId('gazebo'), x: 70, y: 68, w: 22, h: 22 },
          { ...createBlueprintFixture('decal'), id: makeLayoutId('decal'), x: 42, y: 18, w: 16, h: 28, decalKind: 'path', color: '#f8fafc' },
          { ...createBlueprintFixture('stage'), id: makeLayoutId('stage'), x: 30, y: 2, w: 40, h: 10, color: '#1c1917' },
          { ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight') },
        ],
        metadata: {
          ...next.metadata,
          floorType: 'pierre',
          lightingPreset: 'dusk',
        },
      });
    },
  },
  {
    id: 'stone-amphitheater-backyard',
    name: 'Amphi jardin — pierre',
    description: 'Gradins, lounge orange, scène à pignon et écran',
    roomType: 'AMPHITHEATER',
    outlineShape: 'trapezoid',
    build: (p) => {
      const rows = generateAmphitheaterRows({
        style: 'romanSemiCircle',
        tierCount: p?.rowCount ?? 5,
        seatsPerRow: p?.seatsPerRow ?? 8,
        chairType: 'ARMCHAIR',
        chairStyle: 'lounge',
        seatMaterial: 'suede',
      });
      return refreshBlueprintMetadata({
        version: 1,
        templateId: 'stone-amphitheater-backyard',
        roomType: 'AMPHITHEATER',
        canvas: { widthM: 22, heightM: 18 },
        roomOutline: defaultRoomOutline('trapezoid'),
        furniture: rows,
        fixtures: [
          { ...createBlueprintFixture('stage'), id: makeLayoutId('stage'), x: 32, y: 4, w: 36, h: 14, material: 'concrete', color: '#a8a29e', stageRoof: 'gabled', heightM: 0.4 },
          { ...createBlueprintFixture('screen'), id: makeLayoutId('screen'), x: 38, y: 3, w: 24, h: 5 },
        ],
        metadata: {
          totalSeats: rows.reduce((sum, row) => sum + row.seatCount, 0),
          floorType: 'dallesIrregulieres',
          lightingPreset: 'day',
          roofStyle: 'gabled',
          showRoof: true,
        },
      });
    },
  },
  {
    id: 'circular-auditorium',
    name: 'Auditorium circulaire',
    description: 'Bancs concentriques, sol rond et plafond à caissons',
    roomType: 'AMPHITHEATER',
    outlineShape: 'circle',
    build: (p) => {
      const rows = generateAmphitheaterRows({
        style: 'romanSemiCircle',
        // 5 gradins : le 6ᵉ, trop large, heurtait le mur circulaire et était repoussé vers la scène.
        tierCount: p?.rowCount ?? 5,
        seatsPerRow: p?.seatsPerRow ?? 10,
        chairType: 'THEATER',
        chairStyle: 'modern',
        seatMaterial: 'wood',
        aisleSplit: true,
        centerX: 50,
        focusX: 50,
        // Scène ronde dans la moitié nord, gradins en demi-cercle concentrique au sud.
        focusY: 30,
        radiusStart: 17,
        radiusStep: 6.4,
        depthM: 24,
      });
      return refreshBlueprintMetadata({
        version: 1,
        templateId: 'circular-auditorium',
        roomType: 'AMPHITHEATER',
        canvas: { widthM: 24, heightM: 24 },
        roomOutline: defaultRoomOutline('circle'),
        furniture: [
          ...rows,
          { ...createBlueprintZone('Scène ronde', 1, { zoneKind: 'custom', material: 'concrete', w: 22, h: 22 }), x: 39, y: 19 },
        ],
        fixtures: [{ ...createBlueprintFixture('stage'), id: makeLayoutId('stage'), x: 40, y: 22, w: 20, h: 16, material: 'concrete', color: '#cbd5e1', heightM: 0.12 }],
        metadata: {
          totalSeats: rows.reduce((sum, row) => sum + row.seatCount, 0),
          floorType: 'beton',
          lightingPreset: 'conference',
          roofStyle: 'coffered',
          showRoof: true,
          chandelierType: 'recessed',
          showChandeliers: true,
        },
      });
    },
  },
  {
    id: 'modern-auditorium',
    name: 'Auditorium moderne',
    description: 'Gradins, sièges navy, scène bois courbe et pupitre',
    roomType: 'AMPHITHEATER',
    outlineShape: 'stadium',
    build: (p) => {
      const rows = generateAmphitheaterRows({
        style: 'tieredSteps',
        tierCount: p?.rowCount ?? 7,
        seatsPerRow: p?.seatsPerRow ?? 14,
        chairType: 'THEATER',
        seatMaterial: 'velvet',
      });
      return refreshBlueprintMetadata({
        version: 1,
        templateId: 'modern-auditorium',
        roomType: 'AMPHITHEATER',
        canvas: { widthM: 26, heightM: 18 },
        roomOutline: defaultRoomOutline('stadium'),
        furniture: rows,
        fixtures: [
          { ...createBlueprintFixture('stage'), id: makeLayoutId('stage'), x: 22, y: 4, w: 56, h: 12, stageShape: 'semiCircle', material: 'wood', color: '#d6c4b0', heightM: 0.32 },
          { ...createBlueprintFixture('podium'), id: makeLayoutId('podium'), x: 40, y: 8, color: '#1c1917' },
        ],
        metadata: {
          totalSeats: rows.reduce((sum, row) => sum + row.seatCount, 0),
          floorType: 'moquette',
          // Teinte légère : la texture velours assombrit déjà la couleur.
          floorColor: '#a3adbd',
          lightingPreset: 'conference',
          roofStyle: 'coffered',
          showRoof: true,
        },
      });
    },
  },
  {
    id: 'cinema-hall',
    name: 'Salle de cinéma',
    description: 'Gradins stadium, fauteuils haut dossier et grand écran mural',
    roomType: 'AMPHITHEATER',
    outlineShape: 'rectangle',
    build: (p) => buildCinemaHallTemplate(p?.rowCount, p?.seatsPerRow),
  },
  {
    id: 'cinema-imax',
    name: 'Cinéma grand format (IMAX)',
    description: 'Toile 1.43:1 du sol au plafond, murs noirs et plus de 300 fauteuils bleu nuit',
    roomType: 'AMPHITHEATER',
    outlineShape: 'rectangle',
    build: (p) => buildCinemaImaxTemplate(p?.rowCount, p?.seatsPerRow),
  },
  {
    id: 'cinema-premium',
    name: 'Cinéma premium (VIP)',
    description: 'Rangs très espacés, cuir caramel, boiseries noyer et plafond à caissons',
    roomType: 'AMPHITHEATER',
    outlineShape: 'rectangle',
    build: (p) => buildCinemaPremiumTemplate(p?.rowCount, p?.seatsPerRow),
  },
  {
    id: 'cinema-private',
    name: 'Salle de projection privée',
    description: 'Trois rangs de fauteuils club en velours face à une toile 16:9',
    roomType: 'AMPHITHEATER',
    outlineShape: 'rectangle',
    build: (p) => buildCinemaPrivateTemplate(p?.rowCount, p?.seatsPerRow),
  },
  {
    id: 'cinema-outdoor',
    name: 'Cinéma en plein air',
    description: 'Écran gonflable, chaises pliantes sur pelouse, guirlandes et pop-corn',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => buildCinemaOutdoorTemplate(p?.rowCount, p?.seatsPerRow),
  },
  {
    id: 'empty-rectangle',
    name: 'Salle rectangle vide',
    description: 'Contour vide à meubler librement',
    roomType: 'SIMPLE',
    outlineShape: 'rectangle',
    build: (p) => emptyRoomTemplate('empty-rectangle', 'rectangle', p),
  },
  {
    id: 'empty-lshape',
    name: 'Salle en L',
    description: 'Contour en L personnalisable',
    roomType: 'SIMPLE',
    outlineShape: 'lShape',
    build: (p) => emptyRoomTemplate('empty-lshape', 'lShape', p),
  },
  {
    id: 'empty-ushape',
    name: 'Salle en U',
    description: 'Contour en U, idéal cérémonie',
    roomType: 'SIMPLE',
    outlineShape: 'uShape',
    build: (p) => emptyRoomTemplate('empty-ushape', 'uShape', p),
  },
  {
    id: 'empty-tshape',
    name: 'Salle en T',
    description: 'Contour en T avec avancée',
    roomType: 'SIMPLE',
    outlineShape: 'tShape',
    build: (p) => emptyRoomTemplate('empty-tshape', 'tShape', p),
  },
  {
    id: 'empty-stadium',
    name: 'Salle capsule',
    description: 'Contour arrondi type stade',
    roomType: 'SIMPLE',
    outlineShape: 'stadium',
    build: (p) => emptyRoomTemplate('empty-stadium', 'stadium', p),
  },
  {
    id: 'empty-trapezoid',
    name: 'Salle trapèze',
    description: 'Contour trapèze, vue scène élargie',
    roomType: 'SIMPLE',
    outlineShape: 'trapezoid',
    build: (p) => emptyRoomTemplate('empty-trapezoid', 'trapezoid', p),
  },
  {
    id: 'restaurant-bistrot',
    name: 'Restaurant & Bistrot — Banquettes & Bar',
    description: 'Comptoir bar avec tabourets, banquettes murales, tables carrées 4 places, tables 2 places et zone cuisine',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      for (let i = 0; i < 4; i++) {
        furniture.push({
          ...createBlueprintRow(i + 1, { seatCount: 4, chairType: 'BANQUET', x: 88, y: 25 + i * 16, label: `Banquette ${i + 1}` }),
        });
      }
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const idx = r * 3 + c + 1;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
            name: `Table ${idx}`,
            x: 42 + c * 16,
            y: 35 + r * 26,
            tableSurface: 'wood',
            tableColor: '#8b5cf6',
          });
        }
      }
      for (let c = 0; c < 4; c++) {
        furniture.push({
          ...createBlueprintTable(7 + c, { shape: 'square', capacity: 2, chairType: 'BANQUET' }),
          name: `Duo ${c + 1}`,
          x: 25 + c * 18,
          y: 88,
          tableSurface: 'wood',
        });
      }
      for (let s = 0; s < 5; s++) {
        furniture.push(
          createBlueprintChair(s + 1, {
            chairType: 'STOOL',
            x: 28,
            y: 28 + s * 10,
          }),
        );
      }
      furniture.push({
        ...createBlueprintZone('Cuisine & Préparation', 1, { zoneKind: 'custom', material: 'epoxy', color: '#64748b', w: 32, h: 18 }),
        x: 4,
        y: 4,
      });
      furniture.push({
        ...createBlueprintZone('Sanitaires', 2, { zoneKind: 'custom', material: 'epoxy', color: '#94a3b8', w: 18, h: 14 }),
        x: 78,
        y: 4,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 22, heightM: 16 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 20,
            y: 24,
            w: 6,
            h: 52,
            label: 'Comptoir Bar',
            material: 'wood',
            color: '#334155',
          },
          {
            ...createBlueprintFixture('podium'),
            id: makeLayoutId('podium'),
            x: 8,
            y: 84,
            w: 8,
            h: 6,
            label: 'Accueil / Caisse',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 4,
            y: 90,
            w: 8,
            h: 8,
            label: 'Entrée',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'parquet',
          lightingPreset: 'banquet',
          defaultTableSurface: 'wood',
        },
      });
    },
  },
  {
    id: 'fast-casual-communal',
    name: 'Fast-Casual — Tables Communales & Flux',
    description: 'Comptoir commande & retrait, grandes tables d’hôtes rectangulaires, banquettes et station condiments',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      furniture.push({
        ...createBlueprintTable(1, { shape: 'rectangular', capacity: 10, chairType: 'BANQUET' }),
        name: 'Grande Table 1',
        x: 50,
        y: 42,
        tableSurface: 'wood',
      });
      furniture.push({
        ...createBlueprintTable(2, { shape: 'rectangular', capacity: 10, chairType: 'BANQUET' }),
        name: 'Grande Table 2',
        x: 50,
        y: 56,
        tableSurface: 'wood',
      });
      for (let c = 0; c < 4; c++) {
        furniture.push({
          ...createBlueprintTable(3 + c, { shape: 'square', capacity: 2, chairType: 'BANQUET' }),
          name: `Duo ${c + 1}`,
          x: 42 + (c % 2) * 16,
          y: 72 + Math.floor(c / 2) * 12,
          tableSurface: 'wood',
        });
      }
      for (let b = 0; b < 3; b++) {
        furniture.push({
          ...createBlueprintRow(b + 1, { seatCount: 4, chairType: 'BANQUET', x: 88, y: 32 + b * 22, label: `Banquette ${b + 1}` }),
        });
        furniture.push({
          ...createBlueprintTable(7 + b, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
          name: `Table Banquette ${b + 1}`,
          x: 82,
          y: 32 + b * 22,
          tableSurface: 'wood',
        });
      }
      furniture.push({
        ...createBlueprintZone('Cuisine & Préparation', 1, { zoneKind: 'custom', material: 'epoxy', color: '#475569', w: 60, h: 18 }),
        x: 10,
        y: 2,
      });
      furniture.push({
        ...createBlueprintZone('Toilettes & Sanitaires', 2, { zoneKind: 'custom', material: 'epoxy', color: '#64748b', w: 24, h: 18 }),
        x: 72,
        y: 2,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 20, heightM: 24 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 20,
            y: 22,
            w: 52,
            h: 7,
            label: 'Comptoir Commande & Retrait',
            color: '#1e293b',
          },
          {
            ...createBlueprintFixture('buffet'),
            id: makeLayoutId('buffet'),
            x: 6,
            y: 46,
            w: 8,
            h: 18,
            label: 'Station Condiments & Couverts',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 42,
            y: 92,
            w: 16,
            h: 6,
            label: 'Entrée Principale',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'beton',
          lightingPreset: 'day',
          defaultTableSurface: 'wood',
        },
      });
    },
  },
  {
    id: 'cafe-lounge',
    name: 'Café & Coffee Shop — Salon & Barista',
    description: 'Comptoir barista avec tabourets, salon lounge avec canapé et tables bistrot',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      furniture.push({
        ...createBlueprintRow(1, { seatCount: 4, chairType: 'ARMCHAIR', x: 74, y: 32, label: 'Canapé Lounge' }),
      });
      furniture.push(createBlueprintChair(1, { chairType: 'ARMCHAIR', x: 62, y: 40 }));
      furniture.push(createBlueprintChair(2, { chairType: 'ARMCHAIR', x: 86, y: 40 }));
      furniture.push({
        ...createBlueprintTable(1, { shape: 'cocktail', capacity: 2, chairType: 'ARMCHAIR' }),
        name: 'Table Basse Lounge',
        x: 74,
        y: 40,
        tableSurface: 'wood',
      });
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const idx = r * 2 + c + 2;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
            name: `Table ${idx - 1}`,
            x: 44 + c * 22,
            y: 58 + r * 18,
            tableSurface: 'wood',
          });
        }
      }
      for (let s = 0; s < 4; s++) {
        furniture.push(createBlueprintChair(s + 3, { chairType: 'STOOL', x: 26, y: 32 + s * 9 }));
      }
      furniture.push({
        ...createBlueprintZone('Sanitaires', 1, { zoneKind: 'custom', material: 'epoxy', color: '#94a3b8', w: 18, h: 14 }),
        x: 78,
        y: 4,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 18, heightM: 16 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 18,
            y: 28,
            w: 6,
            h: 38,
            label: 'Comptoir Barista & Espresso',
            color: '#451a03',
          },
          {
            ...createBlueprintFixture('buffet'),
            id: makeLayoutId('buffet'),
            x: 16,
            y: 14,
            w: 24,
            h: 8,
            label: 'Vitrine Pâtisserie & Caisse',
            color: '#78350f',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 20,
            y: 90,
            w: 14,
            h: 6,
            label: 'Entrée vitrée',
          },
          {
            ...createBlueprintFixture('flower'),
            id: makeLayoutId('flower'),
            x: 88,
            y: 84,
            w: 8,
            h: 8,
            label: 'Plantes d’intérieur',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'bois',
          lightingPreset: 'day',
          defaultTableSurface: 'wood',
        },
      });
    },
  },
  {
    id: 'restaurant-terrasse',
    name: 'Restaurant avec Terrasse & Parasols',
    description: 'Salle intérieure avec bar et baie vitrée donnant sur terrasse extérieure avec tables parasols',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      for (let i = 0; i < 4; i++) {
        furniture.push({
          ...createBlueprintTable(i + 1, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
          name: `Table Salle ${i + 1}`,
          x: 44 + (i % 2) * 20,
          y: 24 + Math.floor(i / 2) * 16,
          tableSurface: 'wood',
        });
      }
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const idx = r * 3 + c + 5;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'round', capacity: 4, chairType: 'FOLDING' }),
            name: `Terrasse ${r * 3 + c + 1}`,
            x: 20 + c * 30,
            y: 68 + r * 18,
            tableSurface: 'wood',
          });
        }
      }
      for (let s = 0; s < 4; s++) {
        furniture.push(createBlueprintChair(s + 1, { chairType: 'STOOL', x: 28, y: 18 + s * 8 }));
      }
      furniture.push({
        ...createBlueprintZone('Terrasse Extérieure', 1, { zoneKind: 'custom', material: 'concrete', color: '#78716c', w: 92, h: 36 }),
        x: 4,
        y: 60,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 22, heightM: 18 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 20,
            y: 16,
            w: 6,
            h: 34,
            label: 'Comptoir Bar',
            color: '#1e293b',
          },
          {
            ...createBlueprintFixture('stage'),
            id: makeLayoutId('stage'),
            x: 74,
            y: 14,
            w: 18,
            h: 12,
            label: 'Petite Scène Live',
          },
          {
            ...createBlueprintFixture('partition'),
            id: makeLayoutId('partition'),
            x: 4,
            y: 56,
            w: 92,
            h: 2,
            label: 'Baie vitrée coulissante',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'carrelage',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'salon-coiffure-beaute',
    name: 'Salon de Coiffure & Espace Beauté',
    description: 'Postes de coiffage circulaires avec fauteuils, espace bacs de lavage, accueil caisse et salon d’attente',
    roomType: 'CUSTOM',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      for (let c = 0; c < 2; c++) {
        for (let r = 0; r < 4; r++) {
          const idx = c * 4 + r + 1;
          const x = c === 0 ? 18 : 82;
          const y = 35 + r * 13;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'round', capacity: 2, chairType: 'ARMCHAIR' }),
            name: `Poste ${idx}`,
            x,
            y,
            tableSurface: 'glass',
          });
        }
      }
      furniture.push({
        ...createBlueprintRow(1, { seatCount: 4, chairType: 'ARMCHAIR', x: 26, y: 88, label: 'Espace Attente' }),
      });
      furniture.push({
        ...createBlueprintZone('Cabines Massages & Soins', 1, { zoneKind: 'custom', material: 'wood', color: '#d97706', w: 88, h: 16 }),
        x: 6,
        y: 4,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'CUSTOM',
        canvas: { widthM: 18, heightM: 24 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('podium'),
            id: makeLayoutId('podium'),
            x: 42,
            y: 84,
            w: 16,
            h: 6,
            label: 'Accueil & Caisse',
          },
          {
            ...createBlueprintFixture('buffet'),
            id: makeLayoutId('buffet'),
            x: 32,
            y: 28,
            w: 36,
            h: 8,
            label: 'Bacs Shampoing & Rangement',
            color: '#334155',
          },
          {
            ...createBlueprintFixture('partition'),
            id: makeLayoutId('partition'),
            x: 49,
            y: 42,
            w: 2,
            h: 30,
            label: 'Cloison centrale présentoir',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 68,
            y: 92,
            w: 14,
            h: 6,
            label: 'Entrée Salon',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'epoxy',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'fast-casual-flow',
    name: 'Fast-Casual — Circuit Commande & Retrait (Flow)',
    description: 'Parcours client fluide inspiré des fast-casuals : comptoir commande POS, retrait, grandes tables d’hôtes, banquettes, station condiments et cuisine inox',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      for (let i = 0; i < 2; i++) {
        furniture.push({
          ...createBlueprintTable(i + 1, { shape: 'rectangular', capacity: 8, chairType: 'BANQUET' }),
          name: `Table d'hôtes ${i + 1}`,
          x: 58,
          y: 42 + i * 13,
          tableSurface: 'wood',
          tableColor: '#78350f',
        });
      }
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const idx = 3 + r * 2 + c;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
            name: `Table ${idx}`,
            x: 52 + c * 15,
            y: 70 + r * 13,
            tableSurface: 'wood',
          });
        }
      }
      for (let i = 0; i < 3; i++) {
        furniture.push({
          ...createBlueprintRow(i + 1, { seatCount: 4, chairType: 'BANQUET', x: 88, y: 32 + i * 18, label: `Banquette ${i + 1}` }),
        });
        furniture.push({
          ...createBlueprintTable(7 + i, { shape: 'square', capacity: 2, chairType: 'BANQUET' }),
          name: `Duo B${i + 1}`,
          x: 82,
          y: 32 + i * 18,
          tableSurface: 'wood',
        });
      }
      furniture.push({
        ...createBlueprintZone('Cuisine Professionnelle', 1, { zoneKind: 'custom', material: 'epoxy', color: '#64748b', w: 46, h: 20 }),
        x: 32,
        y: 4,
      });
      furniture.push({
        ...createBlueprintZone('Stockage & Réception', 2, { zoneKind: 'custom', material: 'concrete', color: '#475569', w: 18, h: 9 }),
        x: 78,
        y: 4,
      });
      furniture.push({
        ...createBlueprintZone('Sanitaires Clients', 3, { zoneKind: 'custom', material: 'epoxy', color: '#94a3b8', w: 18, h: 11 }),
        x: 78,
        y: 13,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 20, heightM: 26 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('orderCounter'),
            id: makeLayoutId('orderCounter'),
            x: 34,
            y: 25,
            w: 22,
            h: 5,
            label: '1. Commande & Caisse (POS)',
          },
          {
            ...createBlueprintFixture('pickupCounter'),
            id: makeLayoutId('pickupCounter'),
            x: 58,
            y: 25,
            w: 18,
            h: 5,
            label: '2. Retrait des commandes',
          },
          {
            ...createBlueprintFixture('kitchenLine'),
            id: makeLayoutId('kitchenLine'),
            x: 35,
            y: 7,
            w: 40,
            h: 8,
            label: 'Ligne de cuisson & Inox',
          },
          {
            ...createBlueprintFixture('condimentStation'),
            id: makeLayoutId('condimentStation'),
            x: 34,
            y: 46,
            w: 10,
            h: 12,
            label: 'Condiments & Couverts',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 38,
            y: 93,
            w: 12,
            h: 5,
            label: 'Entrée (Flow 1)',
          },
          {
            ...createBlueprintFixture('door'),
            id: makeLayoutId('door'),
            x: 78,
            y: 93,
            w: 10,
            h: 5,
            label: 'Sortie (Flow 5)',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'epoxy',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'pizzeria-artisanale-four',
    name: 'Pizzeria Artisanale — Four à Bois & Comptoir S',
    description: 'Aménagement authentique avec four à pizza en pierre 6\', comptoir ondulé avec tabourets, banquettes cabines et tables de salle',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // Cabines / Booths le long du mur gauche (numérotées 1 à 8)
      for (let i = 0; i < 6; i++) {
        furniture.push({
          ...createBlueprintRow(i + 1, { seatCount: 4, chairType: 'BANQUET', x: 12, y: 22 + i * 11, label: `Cabine ${i + 1}` }),
        });
        furniture.push({
          ...createBlueprintTable(i + 1, { shape: 'rectangular', capacity: 4, chairType: 'BANQUET' }),
          name: `Box ${i + 1}`,
          x: 20,
          y: 22 + i * 11,
          tableSurface: 'wood',
          tableColor: '#b45309',
        });
      }
      // Tabourets le long du comptoir
      for (let s = 0; s < 6; s++) {
        furniture.push(
          createBlueprintChair(s + 1, {
            chairType: 'BARSTOOL',
            x: 42 + (s % 2) * 4,
            y: 45 + s * 6,
          }),
        );
      }
      // Tables centrales 4 places orientées en losange
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const idx = 7 + r * 3 + c;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
            name: `Table ${idx}`,
            x: 44 + c * 15,
            y: 72 + r * 14,
            rotation: 45,
            tableSurface: 'wood',
          });
        }
      }
      // Grande table ronde d'angle
      furniture.push({
        ...createBlueprintTable(13, { shape: 'round', capacity: 6, chairType: 'BANQUET' }),
        name: 'Table Ronde Famille',
        x: 88,
        y: 84,
        tableSurface: 'walnut',
      });
      // Zones cuisine, chambre froide, sanitaires
      furniture.push({
        ...createBlueprintZone('Laboratoire Pâte & Four', 1, { zoneKind: 'custom', material: 'epoxy', color: '#78716c', w: 46, h: 24 }),
        x: 40,
        y: 4,
      });
      furniture.push({
        ...createBlueprintZone('Chambre Froide & Stockage', 2, { zoneKind: 'custom', material: 'concrete', color: '#64748b', w: 26, h: 14 }),
        x: 54,
        y: 8,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 22, heightM: 28 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('pizzaOven'),
            id: makeLayoutId('pizzaOven'),
            x: 48,
            y: 20,
            w: 15,
            h: 15,
            label: 'Four à Pizza Feu de Bois 6\'',
          },
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 48,
            y: 44,
            w: 8,
            h: 22,
            label: 'Comptoir Barista & Pizza Bar',
            material: 'wood',
            color: '#78350f',
          },
          {
            ...createBlueprintFixture('kitchenLine'),
            id: makeLayoutId('kitchenLine'),
            x: 74,
            y: 24,
            w: 12,
            h: 20,
            label: 'Ligne Préparation Pâtes & Froid',
          },
          {
            ...createBlueprintFixture('podium'),
            id: makeLayoutId('podium'),
            x: 24,
            y: 60,
            w: 8,
            h: 5,
            label: 'Desk Hôtesse',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 12,
            y: 62,
            w: 8,
            h: 6,
            label: 'Entrée Principale',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'parquet',
          lightingPreset: 'banquet',
        },
      });
    },
  },
  {
    id: 'container-cafe-rooftop',
    name: 'Container Café — Bar Rez-de-Chaussée & Rooftop',
    description: 'Architecture modulaire conteneur maritime : guichet commande, tabourets hauts, escalier d’accès et terrasse rooftop panoramique',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // Tabourets rez-de-chaussée devant le comptoir container
      for (let s = 0; s < 6; s++) {
        furniture.push(
          createBlueprintChair(s + 1, {
            chairType: 'BARSTOOL',
            x: 35 + s * 8,
            y: 78,
          }),
        );
      }
      // Tabourets côté droit (guichet à emporter)
      for (let s = 0; s < 3; s++) {
        furniture.push(
          createBlueprintChair(7 + s, {
            chairType: 'BARSTOOL',
            x: 88,
            y: 60 + s * 8,
          }),
        );
      }
      // Tables rooftop terrasse supérieure avec parasols
      for (let i = 0; i < 4; i++) {
        furniture.push({
          ...createBlueprintTable(i + 1, { shape: 'round', capacity: 4, chairType: 'CROSSBACK' }),
          name: `Rooftop ${i + 1}`,
          x: 34 + i * 16,
          y: 24,
          tableSurface: 'wood',
          hasParasol: true,
        });
      }
      // Zone terrasse bois supérieure
      furniture.push({
        ...createBlueprintZone('Deck Rooftop Bois', 1, { zoneKind: 'vip', material: 'parquet', color: '#b45309', w: 68, h: 26 }),
        x: 28,
        y: 12,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 20, heightM: 16 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('orderCounter'),
            id: makeLayoutId('orderCounter'),
            x: 30,
            y: 52,
            w: 48,
            h: 18,
            label: 'Container Café — Comptoir Principal',
          },
          {
            ...createBlueprintFixture('stairs'),
            id: makeLayoutId('stairs'),
            x: 10,
            y: 18,
            w: 12,
            h: 48,
            label: 'Escalier Accès Rooftop',
            stairDirection: 0,
          },
          {
            ...createBlueprintFixture('balcony'),
            id: makeLayoutId('balcony'),
            x: 28,
            y: 10,
            w: 68,
            h: 3,
            label: 'Garde-corps Sécurité Rooftop',
          },
          {
            ...createBlueprintFixture('flower'),
            id: makeLayoutId('flower'),
            x: 28,
            y: 14,
            label: 'Jardinière Végétale',
          },
          {
            ...createBlueprintFixture('flower'),
            id: makeLayoutId('flower'),
            x: 92,
            y: 14,
            label: 'Jardinière Végétale',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'beton',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'bar-lounge-circulaire',
    name: 'Bar Lounge & Nightclub — Îlot Circulaire 360° & Pods VIP',
    description: 'Grand bar central rond à 360°, pods banquettes courbes semi-circulaires, salons VIP lounge et ambiance feutrée',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // 12 Tabourets concentriques autour du grand bar circulaire
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        furniture.push(
          createBlueprintChair(i + 1, {
            chairType: 'BARSTOOL',
            x: 62 + Math.cos(ang) * 16,
            y: 35 + Math.sin(ang) * 16,
          }),
        );
      }
      // 4 Pods circulaires VIP (tables rondes avec banquettes arc)
      const podCoords = [
        { x: 22, y: 22, name: 'Pod VIP 1' },
        { x: 22, y: 62, name: 'Pod VIP 2' },
        { x: 42, y: 78, name: 'Pod VIP 3' },
        { x: 86, y: 72, name: 'Pod VIP 4' },
      ];
      podCoords.forEach((pod, idx) => {
        furniture.push({
          ...createBlueprintTable(idx + 1, { shape: 'round', capacity: 6, chairType: 'ARMCHAIR' }),
          name: pod.name,
          x: pod.x,
          y: pod.y,
          tableSurface: 'marble',
          hasCenterpiece: true,
        });
      });
      // Salons Lounge VIP avec canapés
      furniture.push({
        ...createBlueprintZone('Salon Privé Prestige', 1, { zoneKind: 'vip', material: 'marble', color: '#1e1b4b', w: 32, h: 22 }),
        x: 64,
        y: 72,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 26, heightM: 18 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 54,
            y: 27,
            w: 16,
            h: 16,
            label: 'Bar Circulaire 360°',
            barStyle: 'cocktail',
            material: 'wood',
            color: '#18181b',
          },
          {
            ...createBlueprintFixture('loungeSofa'),
            id: makeLayoutId('loungeSofa'),
            x: 68,
            y: 76,
            w: 18,
            h: 8,
            label: 'Canapé Lounge Velours',
          },
          {
            ...createBlueprintFixture('djBooth'),
            id: makeLayoutId('djBooth'),
            x: 88,
            y: 18,
            w: 10,
            h: 8,
            label: 'Régie DJ & Sound',
          },
          {
            ...createBlueprintFixture('chandelier'),
            id: makeLayoutId('chandelier'),
            x: 62,
            y: 35,
            w: 10,
            h: 10,
            label: 'Lustre Central Spectaculaire',
            chandelierStyle: 'brassRings',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 48,
            y: 4,
            w: 12,
            h: 5,
            label: 'Entrée Club & Vestiaire',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'marbre',
          lightingPreset: 'night',
        },
      });
    },
  },
  {
    id: 'grand-salon-beaute-spa',
    name: 'Salon de Coiffure & Spa — 16 Stylistes & Soins Privés',
    description: 'Disposition professionnelle complète : 16 postes coiffeuses avec miroirs, 5 bacs de lavage, tables de préparation, cabines de soins et accueil',
    roomType: 'CUSTOM',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // 6 Postes centraux double face
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          const idx = r * 2 + c + 1;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'round', capacity: 2, chairType: 'ARMCHAIR' }),
            name: `Poste Central ${idx}`,
            x: 42 + c * 16,
            y: 44 + r * 14,
            tableSurface: 'glass',
          });
        }
      }
      // 2 Tables rondes de coloration / chemical area
      furniture.push({
        ...createBlueprintTable(7, { shape: 'round', capacity: 4, chairType: 'BANQUET' }),
        name: 'Table Coloration Gauche',
        x: 16,
        y: 32,
        tableSurface: 'whiteLacquer',
      });
      furniture.push({
        ...createBlueprintTable(8, { shape: 'round', capacity: 4, chairType: 'BANQUET' }),
        name: 'Table Coloration Droite',
        x: 84,
        y: 32,
        tableSurface: 'whiteLacquer',
      });
      // Fauteuils d'attente à l'entrée
      for (let s = 0; s < 6; s++) {
        furniture.push(
          createBlueprintChair(s + 1, {
            chairType: 'ARMCHAIR',
            x: 35 + s * 6,
            y: 92,
          }),
        );
      }
      // Zones cabines privées (massage, soins du visage, épilation)
      furniture.push({
        ...createBlueprintZone('Cabine Massages & Spa', 1, { zoneKind: 'vip', material: 'parquet', color: '#0f766e', w: 24, h: 16 }),
        x: 30,
        y: 4,
      });
      furniture.push({
        ...createBlueprintZone('Cabines Soins & Esthétique', 2, { zoneKind: 'vip', material: 'parquet', color: '#0f766e', w: 24, h: 16 }),
        x: 56,
        y: 4,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'CUSTOM',
        canvas: { widthM: 20, heightM: 26 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('stylingStation'),
            id: makeLayoutId('stylingStation'),
            x: 6,
            y: 44,
            w: 8,
            h: 36,
            label: 'Postes Coiffure Mur Gauche (5)',
          },
          {
            ...createBlueprintFixture('stylingStation'),
            id: makeLayoutId('stylingStation'),
            x: 86,
            y: 44,
            w: 8,
            h: 36,
            label: 'Postes Coiffure Mur Droit (5)',
          },
          {
            ...createBlueprintFixture('washBasin'),
            id: makeLayoutId('washBasin'),
            x: 32,
            y: 24,
            w: 36,
            h: 8,
            label: 'Espace Shampooing & Bacs de Lavage (5)',
          },
          {
            ...createBlueprintFixture('orderCounter'),
            id: makeLayoutId('orderCounter'),
            x: 40,
            y: 82,
            w: 20,
            h: 6,
            label: 'Desk Accueil & Caisse Beauté',
          },
          {
            ...createBlueprintFixture('displayCase'),
            id: makeLayoutId('displayCase'),
            x: 32,
            y: 74,
            w: 36,
            h: 4,
            label: 'Meuble Présentoir Produits & Soins',
          },
          {
            ...createBlueprintFixture('entrance'),
            id: makeLayoutId('entrance'),
            x: 74,
            y: 94,
            w: 12,
            h: 5,
            label: 'Porte d’Entrée Vitrée',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'marbreCalacatta',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'restaurant-patio-guinguette',
    name: 'Brasserie & Terrasse Patio — Pergola & Guirlandes',
    description: 'Ambiance chaleureuse avec grande terrasse extérieure abritée sous pergola acier, guirlandes Edison, bar traversant et tables parasols',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // 6 Tables sous la pergola avec chaises bistrot
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const idx = r * 3 + c + 1;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'square', capacity: 4, chairType: 'CROSSBACK' }),
            name: `Patio ${idx}`,
            x: 38 + c * 18,
            y: 48 + r * 18,
            tableSurface: 'wood',
            tableColor: '#78350f',
          });
        }
      }
      // 4 Tables terrasse dégagée avec parasols
      for (let i = 0; i < 4; i++) {
        furniture.push({
          ...createBlueprintTable(7 + i, { shape: 'round', capacity: 4, chairType: 'CROSSBACK' }),
          name: `Terrasse ${i + 1}`,
          x: 20 + i * 20,
          y: 88,
          tableSurface: 'wood',
          hasParasol: true,
        });
      }
      // Zone terrasse patio en béton ciré
      furniture.push({
        ...createBlueprintZone('Patio Couvert Pergola', 1, { zoneKind: 'custom', material: 'concrete', color: '#57534e', w: 64, h: 44 }),
        x: 30,
        y: 40,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 24, heightM: 20 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('stringLight'),
            id: makeLayoutId('stringLight'),
            x: 30,
            y: 40,
            w: 64,
            h: 44,
            label: 'Guirlandes Festives Edison',
          },
          {
            ...createBlueprintFixture('bar'),
            id: makeLayoutId('bar'),
            x: 8,
            y: 16,
            w: 24,
            h: 12,
            label: 'Bar Cocktail & Guichet Traversant',
            material: 'wood',
          },
          {
            ...createBlueprintFixture('kitchenLine'),
            id: makeLayoutId('kitchenLine'),
            x: 36,
            y: 8,
            w: 38,
            h: 10,
            label: 'Cuisine & Fourneaux',
          },
          {
            ...createBlueprintFixture('stage'),
            id: makeLayoutId('stage'),
            x: 80,
            y: 12,
            w: 16,
            h: 10,
            label: 'Scène Musique Live',
          },
          {
            ...createBlueprintFixture('column'),
            id: makeLayoutId('column'),
            x: 30,
            y: 40,
            w: 3,
            h: 3,
            columnShape: 'square',
            label: 'Poteau Pergola A',
          },
          {
            ...createBlueprintFixture('column'),
            id: makeLayoutId('column'),
            x: 94,
            y: 40,
            w: 3,
            h: 3,
            columnShape: 'square',
            label: 'Poteau Pergola B',
          },
          {
            ...createBlueprintFixture('column'),
            id: makeLayoutId('column'),
            x: 30,
            y: 84,
            w: 3,
            h: 3,
            columnShape: 'square',
            label: 'Poteau Pergola C',
          },
          {
            ...createBlueprintFixture('column'),
            id: makeLayoutId('column'),
            x: 94,
            y: 84,
            w: 3,
            h: 3,
            columnShape: 'square',
            label: 'Poteau Pergola D',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'gravier',
          lightingPreset: 'dusk',
        },
      });
    },
  },
  {
    id: 'coffee-shop-roastery',
    name: 'Boutique Coffee Shop & Lounge — Vitrines & Verrière',
    description: 'Café moderne raffiné avec grand comptoir espresso, vitrines pâtisseries, coin canapé lounge cosy et verrière avec tables de terrasse',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // Tabourets de comptoir
      for (let s = 0; s < 4; s++) {
        furniture.push(
          createBlueprintChair(s + 1, {
            chairType: 'BARSTOOL',
            x: 28 + s * 8,
            y: 38,
          }),
        );
      }
      // Tables bistrot intérieures 4 places
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const idx = r * 2 + c + 1;
          furniture.push({
            ...createBlueprintTable(idx, { shape: 'square', capacity: 4, chairType: 'BANQUET' }),
            name: `Bistrot ${idx}`,
            x: 48 + c * 24,
            y: 50 + r * 15,
            tableSurface: 'wood',
            tableColor: '#78350f',
          });
        }
      }
      // Tables terrasse extérieure avant
      for (let c = 0; c < 2; c++) {
        furniture.push({
          ...createBlueprintTable(5 + c, { shape: 'square', capacity: 4, chairType: 'CROSSBACK' }),
          name: `Terrasse ${c + 1}`,
          x: 46 + c * 22,
          y: 88,
          tableSurface: 'wood',
        });
      }
      // Zone canapé lounge cosy
      furniture.push({
        ...createBlueprintZone('Coin Lounge & Canapé', 1, { zoneKind: 'carpet', material: 'carpet', color: '#44403c', w: 26, h: 22 }),
        x: 68,
        y: 12,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'BANQUET',
        canvas: { widthM: 18, heightM: 22 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('orderCounter'),
            id: makeLayoutId('orderCounter'),
            x: 18,
            y: 18,
            w: 42,
            h: 16,
            label: 'Order Counter & Barista Station',
          },
          {
            ...createBlueprintFixture('displayCase'),
            id: makeLayoutId('displayCase'),
            x: 18,
            y: 10,
            w: 22,
            h: 6,
            label: 'Vitrine Pâtisserie & Desserts',
          },
          {
            ...createBlueprintFixture('loungeSofa'),
            id: makeLayoutId('loungeSofa'),
            x: 70,
            y: 16,
            w: 20,
            h: 8,
            label: 'Canapé Cosy 3 Places',
          },
          {
            ...createBlueprintFixture('flower'),
            id: makeLayoutId('flower'),
            x: 12,
            y: 44,
            label: 'Plante Verte Ficus',
          },
          {
            ...createBlueprintFixture('flower'),
            id: makeLayoutId('flower'),
            x: 86,
            y: 44,
            label: 'Plante Verte Ficus',
          },
          {
            ...createBlueprintFixture('door'),
            id: makeLayoutId('door'),
            x: 20,
            y: 72,
            w: 14,
            h: 5,
            label: 'Grande Baie Vitrée Verrière',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'beton',
          lightingPreset: 'banquet',
        },
      });
    },
  },
  {
    id: 'appartement-temoin-maquette',
    name: 'Appartement témoin — Maquette bois & baies vitrées',
    description: 'Appartement de standing vu en maquette : chambre avec dressing, séjour mur TV, salle à manger, cuisine ouverte avec îlot, salle de bain, grande façade vitrée et bois clair',
    roomType: 'CUSTOM',
    outlineShape: 'rectangle',
    build: () => buildShowFlatTemplate(),
  },
  {
    id: 'loft-organique-residentiel',
    name: 'Loft Contemporain — Courbes Organiques & Patio',
    description: 'Design architectural organique inspiré des appartements modernes : grand canapé courbe, table à manger ronde 8 places, porche voiture et patio',
    roomType: 'CUSTOM',
    outlineShape: 'rectangle',
    build: () => {
      const furniture: RoomLayoutBlueprint['furniture'] = [];
      // Grande table à manger ronde 8 places
      furniture.push({
        ...createBlueprintTable(1, { shape: 'round', capacity: 8, chairType: 'ARMCHAIR' }),
        name: 'Table de Réception 8 Convives',
        x: 52,
        y: 45,
        tableSurface: 'marble',
        hasCenterpiece: true,
      });
      // Table patio extérieur 4 places
      furniture.push({
        ...createBlueprintTable(2, { shape: 'square', capacity: 4, chairType: 'CROSSBACK' }),
        name: 'Table Patio Jardin',
        x: 82,
        y: 42,
        tableSurface: 'wood',
      });
      // Zones pièces de vie
      furniture.push({
        ...createBlueprintZone('Salon de Réception', 1, { zoneKind: 'carpet', material: 'carpet', color: '#1e293b', w: 26, h: 26 }),
        x: 70,
        y: 68,
      });
      furniture.push({
        ...createBlueprintZone('Cuisine Ouverte & Îlot', 2, { zoneKind: 'custom', material: 'marble', color: '#334155', w: 34, h: 22 }),
        x: 36,
        y: 8,
      });
      furniture.push({
        ...createBlueprintZone('Suite Parentale & Dressing', 3, { zoneKind: 'vip', material: 'parquet', color: '#0f172a', w: 28, h: 28 }),
        x: 8,
        y: 58,
      });

      return refreshBlueprintMetadata({
        version: 1,
        roomType: 'CUSTOM',
        canvas: { widthM: 24, heightM: 24 },
        roomOutline: defaultRoomOutline('rectangle'),
        furniture,
        fixtures: [
          {
            ...createBlueprintFixture('loungeSofa'),
            id: makeLayoutId('loungeSofa'),
            x: 72,
            y: 72,
            w: 22,
            h: 12,
            label: 'Canapé d’Angle Design',
          },
          {
            ...createBlueprintFixture('car'),
            id: makeLayoutId('car'),
            x: 48,
            y: 70,
            w: 14,
            h: 24,
            label: 'Porche & Stationnement',
          },
          {
            ...createBlueprintFixture('kitchenLine'),
            id: makeLayoutId('kitchenLine'),
            x: 38,
            y: 12,
            w: 28,
            h: 8,
            label: 'Îlot Central Marbre',
          },
          {
            ...createBlueprintFixture('chandelier'),
            id: makeLayoutId('chandelier'),
            x: 52,
            y: 45,
            w: 8,
            h: 8,
            label: 'Suspension Design',
            chandelierStyle: 'brassRings',
          },
          {
            ...createBlueprintFixture('flower'),
            id: makeLayoutId('flower'),
            x: 12,
            y: 90,
            label: 'Jardin Végétalisé Privatif',
          },
        ],
        metadata: {
          totalSeats: 0,
          floorType: 'marbreCalacatta',
          lightingPreset: 'day',
        },
      });
    },
  },
  {
    id: 'beach-wedding',
    name: 'Plage — mariage au coucher du soleil',
    description: 'Sable, palmiers, torches, piste en bois et arche face à la mer',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'beach-wedding',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 8, tableShape: 'round', seatsPerTable: 8, chairType: 'CROSSBACK', ...p },
        'circle',
      );
      const furniture = [
        ...next.furniture.map((item) =>
          item.kind === 'table'
            ? {
              ...item,
              chairType: 'CROSSBACK' as const,
              chairStyle: 'crossback' as const,
              seatMaterial: 'linen' as const,
              tableSurface: 'linen' as const,
              tableColor: '#fbf7ef',
              hasCenterpiece: true,
              centerpieceStyle: 'candleCluster' as const,
              hasCouverts: true,
            }
            : item,
        ),
        {
          ...createBlueprintZone('Piste en bois', 1, { zoneKind: 'dance', material: 'wood', w: 24, h: 20 }),
          x: 38,
          y: 40,
        },
      ];
      return dressBlueprint(
        refreshBlueprintMetadata({ ...next, furniture, fixtures: next.fixtures.filter((f) => f.kind !== 'stage') }),
        {
          openAir: true,
          metadata: { floorType: 'sable', lightingPreset: 'dusk', outdoorSurroundings: 'beach' },
          fixtures: [
            { ...createBlueprintFixture('arch'), id: makeLayoutId('arch'), x: 38, y: 2, w: 24, h: 10 },
            { ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight') },
          ],
          landscape: [
            ...cornerSpots('palm', 6),
            ...landscapeRow('torch', [3, 25], [3, 75], 3),
            ...landscapeRow('torch', [97, 25], [97, 75], 3),
          ],
        },
      );
    },
  },
  {
    id: 'pool-party',
    name: 'Pool party — terrasse en ipé',
    description: 'Piscine, palmiers, bar extérieur et tables hautes sur deck en bois',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'pool-party',
        'BANQUET',
        'rectangle',
        { tableCount: 6, tableShape: 'round', seatsPerTable: p?.seatsPerTable ?? 4, chairType: 'STOOL', ...p },
        'grid',
      );
      const tables = next.furniture.filter((item) => item.kind === 'table');
      const furniture = [
        ...tables.map((item, index) => ({
          ...item,
          x: 18 + (index % 3) * 32,
          y: 60 + Math.floor(index / 3) * 18,
          tableColor: '#f5f5f4',
        })),
        ...next.furniture.filter((item) => item.kind !== 'table'),
      ];
      return dressBlueprint(
        refreshBlueprintMetadata({
          ...next,
          canvas: { widthM: 24, heightM: 20 },
          furniture,
          fixtures: next.fixtures.filter((f) => f.kind !== 'stage'),
        }),
        {
          openAir: true,
          metadata: { floorType: 'terrasseIpe', lightingPreset: 'day', outdoorSurroundings: 'park' },
          fixtures: [
            { ...createBlueprintFixture('bar'), id: makeLayoutId('bar'), x: 36, y: 89, w: 28, h: 8 },
          ],
          landscape: [
            { style: 'pool', x: 50, y: 25 },
            { style: 'palm', x: 9, y: 12 },
            { style: 'palm', x: 91, y: 12 },
            { style: 'palm', x: 9, y: 90 },
            { style: 'planter', x: 91, y: 92 },
            { style: 'shrub', x: 9, y: 44 },
            { style: 'shrub', x: 91, y: 44 },
          ],
        },
      );
    },
  },
  {
    id: 'vineyard-long-table',
    name: 'Vignes — grandes tablées',
    description: 'Tables longues sur terre battue, guirlandes, oliviers et clôture bois',
    roomType: 'BANQUET',
    outlineShape: 'rectangle',
    build: (p) => {
      const next = composeTemplate(
        'vineyard-long-table',
        'BANQUET',
        'rectangle',
        { tableCount: p?.tableCount ?? 4, tableShape: 'rectangular', seatsPerTable: 14, chairType: 'CROSSBACK', ...p },
        'longBanquet',
      );
      const furniture = next.furniture.map((item) =>
        item.kind === 'table'
          ? {
            ...item,
            chairType: 'CROSSBACK' as const,
            chairStyle: 'crossback' as const,
            seatMaterial: 'wood' as const,
            tableSurface: 'wood' as const,
            hasCenterpiece: true,
            centerpieceStyle: 'greeneryRunner' as const,
            hasCouverts: true,
          }
          : item,
      );
      return dressBlueprint(
        refreshBlueprintMetadata({ ...next, furniture, fixtures: next.fixtures.filter((f) => f.kind !== 'stage') }),
        {
          openAir: true,
          metadata: { floorType: 'terreBattue', lightingPreset: 'dusk', outdoorSurroundings: 'countryside' },
          fixtures: [
            { ...createBlueprintFixture('stringLight'), id: makeLayoutId('stringLight'), x: 8, y: 8, w: 84, h: 84 },
          ],
          landscape: [
            ...cornerSpots('olive', 7),
            ...landscapeRow('fence', [25, 98], [75, 98], 2),
          ],
        },
      );
    },
  },
  {
    id: 'forest-ceremony',
    name: 'Clairière — cérémonie en forêt',
    description: 'Rangées de chaises dans une prairie, rochers, torches et brasero',
    roomType: 'CONFERENCE',
    outlineShape: 'rectangle',
    build: (p) => {
      const bp = generateChairOnlyBlueprint(
        { rowCount: p?.rowCount ?? 7, seatsPerRow: p?.seatsPerRow ?? 8, ...p },
        p?.chairType ?? 'FOLDING',
        'ceremony',
      );
      return dressBlueprint(
        refreshBlueprintMetadata({ ...bp, templateId: 'forest-ceremony', roomOutline: defaultRoomOutline('rectangle') }),
        {
          openAir: true,
          metadata: { floorType: 'prairie', lightingPreset: 'day', outdoorSurroundings: 'forest' },
          landscape: [
            ...landscapeRow('torch', [4, 20], [4, 90], 4),
            ...landscapeRow('torch', [96, 20], [96, 90], 4),
            { style: 'boulder', x: 8, y: 6 },
            { style: 'boulder', x: 92, y: 6 },
            { style: 'firePit', x: 90, y: 94 },
            { style: 'shrub', x: 10, y: 95 },
          ],
        },
      );
    },
  },
];

export interface ApplyTemplateOptions {
  keepStyle?: boolean;
}

function mergeTemplateStyle(
  built: RoomLayoutBlueprint,
  previous: RoomLayoutBlueprint,
  keepStyle: boolean,
): RoomLayoutBlueprint {
  const library = {
    customThemes: previous.metadata.customThemes,
    customTemplates: previous.metadata.customTemplates,
  };
  if (!keepStyle) {
    return refreshBlueprintMetadata({
      ...built,
      metadata: { ...built.metadata, ...library },
    });
  }
  return refreshBlueprintMetadata({
    ...built,
    canvas: previous.canvas ?? built.canvas,
    roomOutline: built.roomOutline
      ? {
          ...built.roomOutline,
          fill: previous.roomOutline?.fill ?? built.roomOutline.fill,
          stroke: previous.roomOutline?.stroke ?? built.roomOutline.stroke,
          strokeWidth: previous.roomOutline?.strokeWidth ?? built.roomOutline.strokeWidth,
        }
      : previous.roomOutline,
    metadata: {
      ...built.metadata,
      ...library,
      roomThemeId: previous.metadata.roomThemeId,
      floorType: previous.metadata.floorType,
      floorImageUrl: previous.metadata.floorImageUrl,
      floorImageFit: previous.metadata.floorImageFit,
      floorImageTileM: previous.metadata.floorImageTileM,
      depthView: previous.metadata.depthView,
      depthAmount: previous.metadata.depthAmount,
      defaultTableColor: previous.metadata.defaultTableColor,
    },
  });
}

export function sanitizeBlueprintLayout(
  blueprint: RoomLayoutBlueprint,
  options?: Parameters<typeof enforceRealLayoutClearances>[1],
): RoomLayoutBlueprint {
  const cleaned = enforceRealLayoutClearances(blueprint, options);
  return refreshBlueprintMetadata(cleaned as RoomLayoutBlueprint);
}

export function applyRoomTemplate(
  templateId: string,
  params?: LayoutParams,
  previous?: RoomLayoutBlueprint,
  options?: ApplyTemplateOptions,
): RoomLayoutBlueprint | null {
  const tpl = ROOM_LAYOUT_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return null;
  const resolved = layoutParamsFromCapacity(tpl, params ?? {});
  let built = refreshBlueprintMetadata(dressTemplate(tpl.id, tpl.build(resolved)));
  if (resolved.totalSeats) {
    built = fitBlueprintToSeatCount(built, resolved.totalSeats);
  }
  built = sanitizeBlueprintLayout(applyTemplateSafetyNorms(built));
  if (!previous) return built;
  return mergeTemplateStyle(built, previous, options?.keepStyle !== false);
}

export function createSavedRoomTemplate(
  blueprint: RoomLayoutBlueprint,
  name: string,
  description = '',
): SavedRoomTemplate {
  const snapshot = JSON.parse(JSON.stringify({
    ...blueprint,
    metadata: { ...blueprint.metadata, customTemplates: [] },
  })) as RoomLayoutBlueprint;
  return {
    id: `saved_${Math.random().toString(36).slice(2, 10)}`,
    name: name.trim() || 'Mon modèle',
    description: description.trim(),
    roomType: blueprint.roomType,
    snapshot,
  };
}

export function saveCustomTemplateToBlueprint(
  blueprint: RoomLayoutBlueprint,
  template: SavedRoomTemplate,
): RoomLayoutBlueprint {
  const existing = blueprint.metadata.customTemplates ?? [];
  const idx = existing.findIndex((t) => t.id === template.id);
  const customTemplates = idx >= 0
    ? existing.map((t, i) => (i === idx ? template : t))
    : [...existing, template];
  return {
    ...blueprint,
    metadata: { ...blueprint.metadata, customTemplates },
  };
}

export function deleteCustomTemplateFromBlueprint(
  blueprint: RoomLayoutBlueprint,
  templateId: string,
): RoomLayoutBlueprint {
  return {
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      customTemplates: (blueprint.metadata.customTemplates ?? []).filter((t) => t.id !== templateId),
    },
  };
}

export function applySavedRoomTemplate(
  current: RoomLayoutBlueprint,
  templateId: string,
  options?: ApplyTemplateOptions,
): RoomLayoutBlueprint | null {
  const saved = current.metadata.customTemplates?.find((t) => t.id === templateId);
  if (!saved) return null;
  const built = JSON.parse(JSON.stringify(saved.snapshot)) as RoomLayoutBlueprint;
  built.templateId = saved.id;
  return mergeTemplateStyle(refreshBlueprintMetadata(built), current, options?.keepStyle !== false);
}

export function applyTableStyleToAll(
  blueprint: RoomLayoutBlueprint,
  sourceId: string,
  fields: TableStyleField[] = ['shape', 'chairType', 'tableColor'],
): RoomLayoutBlueprint {
  const source = blueprint.furniture.find((item) => item.id === sourceId && item.kind === 'table');
  if (!source || source.kind !== 'table') return blueprint;
  const furniture = blueprint.furniture.map((item) => {
    if (item.kind !== 'table' || item.id === sourceId) return item;
    return {
      ...item,
      shape: fields.includes('shape') ? source.shape : item.shape,
      chairType: fields.includes('chairType') ? source.chairType : item.chairType,
      chairStyle: fields.includes('chairStyle') ? source.chairStyle : item.chairStyle,
      seatMaterial: fields.includes('seatMaterial') ? source.seatMaterial : item.seatMaterial,
      chairSeatColor: fields.includes('chairStyle') || fields.includes('seatMaterial') ? source.chairSeatColor : item.chairSeatColor,
      chairFrameColor: fields.includes('chairStyle') || fields.includes('seatMaterial') ? source.chairFrameColor : item.chairFrameColor,
      tableColor: fields.includes('tableColor') ? source.tableColor : item.tableColor,
      tableSurface: fields.includes('tableSurface') ? source.tableSurface : item.tableSurface,
      capacity: fields.includes('capacity') ? source.capacity : item.capacity,
      hasCouverts: fields.includes('hasCouverts') ? source.hasCouverts : item.hasCouverts,
      couvertStyle: fields.includes('couvertStyle') ? source.couvertStyle : item.couvertStyle,
      hasCenterpiece: fields.includes('hasCenterpiece') ? source.hasCenterpiece : item.hasCenterpiece,
      centerpieceStyle: fields.includes('centerpieceStyle') ? source.centerpieceStyle : item.centerpieceStyle,
      customWidthM: fields.includes('dimensions') ? source.customWidthM : item.customWidthM,
      customDepthM: fields.includes('dimensions') ? source.customDepthM : item.customDepthM,
      customRadiusM: fields.includes('dimensions') ? source.customRadiusM : item.customRadiusM,
      cornerRadiusM: fields.includes('dimensions') ? source.cornerRadiusM : item.cornerRadiusM,
      tableBase: fields.includes('tableColor') ? source.tableBase : item.tableBase,
      tableBaseColor: fields.includes('tableColor') ? source.tableBaseColor : item.tableBaseColor,
      hasPmrAccess: fields.includes('pmr') ? source.hasPmrAccess : item.hasPmrAccess,
      pmrSeatIndices: fields.includes('pmr') ? (source.pmrSeatIndices ? [...source.pmrSeatIndices] : undefined) : item.pmrSeatIndices,
    };
  });
  return refreshBlueprintMetadata({ ...blueprint, furniture });
}

function fixtureStyleFamily(kind: RoomLayoutBlueprint['fixtures'][number]['kind']) {
  if (kind === 'door' || kind === 'entrance') return 'door';
  if (kind === 'aisle' || kind === 'carpet') return 'aisle';
  if (kind === 'pillar' || kind === 'column') return 'column';
  if (kind === 'stage' || kind === 'podium') return 'stage';
  return kind;
}

const FIXTURE_STYLE_FAMILY_LABELS: Record<string, string> = {
  door: 'portes & entrées',
  aisle: 'allées & tapis',
  chandelier: 'lustres',
  column: 'colonnes',
  stage: 'scènes & podiums',
  flower: 'compositions florales',
  buffet: 'buffets',
  instrument: 'instruments',
  bar: 'bars',
};

export function fixtureStyleFamilyLabel(kind: RoomLayoutBlueprint['fixtures'][number]['kind']) {
  return FIXTURE_STYLE_FAMILY_LABELS[fixtureStyleFamily(kind)] ?? 'éléments du même type';
}

/** Recopie le style d’un fixture d’environnement vers les autres du même type. */
export function applyFixtureStyleToSameKind(
  blueprint: RoomLayoutBlueprint,
  sourceId: string,
): RoomLayoutBlueprint {
  const source = blueprint.fixtures.find((item) => item.id === sourceId);
  if (!source) return blueprint;
  const family = fixtureStyleFamily(source.kind);
  const fixtures = blueprint.fixtures.map((item) => {
    if (item.id === sourceId || fixtureStyleFamily(item.kind) !== family) return item;
    if (family === 'door') {
      return {
        ...item,
        doorStyle: source.doorStyle,
        doorSwing: source.doorSwing,
        color: source.color,
        openingMaterial: source.openingMaterial,
        frameColor: source.frameColor,
        hasMat: source.hasMat,
        matColor: source.matColor,
        hardwareFinish: source.hardwareFinish,
      };
    }
    if (family === 'aisle') {
      return {
        ...item,
        aisleStyle: source.aisleStyle,
        color: source.color,
        material: source.material,
        hasGoldBorder: source.hasGoldBorder,
        hasSideLanterns: source.hasSideLanterns,
        hasPetals: source.hasPetals,
        aisleColor: source.aisleColor,
        aisleBorderColor: source.aisleBorderColor,
        petalColor: source.petalColor,
        petalDensity: source.petalDensity,
        lanternSpacingM: source.lanternSpacingM,
        imageUrl: source.imageUrl,
        imageCrop: source.imageCrop,
        surfaceImageTileM: source.surfaceImageTileM,
      };
    }
    if (family === 'chandelier') {
      return {
        ...item,
        chandelierStyle: source.chandelierStyle,
        color: source.color,
        lightWarmth: source.lightWarmth,
        lightIntensity: source.lightIntensity,
        lightRadius: source.lightRadius,
      };
    }
    if (family === 'column') {
      return {
        ...item,
        columnShape: source.columnShape,
        columnMaterial: source.columnMaterial,
        columnCapital: source.columnCapital,
        columnBase: source.columnBase,
        columnHeightM: source.columnHeightM,
        columnToCeiling: source.columnToCeiling,
        columnTrimColor: source.columnTrimColor,
        color: source.color,
        material: source.material,
      };
    }
    if (family === 'stage') {
      return {
        ...item,
        color: source.color,
        material: source.material,
        heightM: source.heightM,
        steps: source.steps,
        podiumStyle: source.podiumStyle,
        stageShape: source.stageShape,
      };
    }
    if (family === 'instrument') {
      return {
        ...item,
        instrumentStyle: source.instrumentStyle,
        instrumentFinish: source.instrumentFinish,
        color: source.color,
      };
    }
    if (family === 'bar') {
      return {
        ...item,
        barStyle: source.barStyle,
        barFront: source.barFront,
        barTop: source.barTop,
        barBack: source.barBack,
        barStool: source.barStool,
        barMetal: source.barMetal,
        color: source.color,
        material: source.material,
      };
    }
    if (family === 'flower') {
      return {
        ...item,
        flowerType: source.flowerType,
        flowerColor: source.flowerColor,
      };
    }
    if (family === 'buffet') {
      return {
        ...item,
        hasCouverts: source.hasCouverts,
        buffetStyle: source.buffetStyle,
        couvertStyle: source.couvertStyle,
        color: source.color,
        material: source.material,
      };
    }
    return {
      ...item,
      color: source.color,
      material: source.material,
      ...(item.kind === 'loungeSofa' ? { sofaStyle: source.sofaStyle, backColor: source.backColor } : {}),
    };
  });
  return refreshBlueprintMetadata({ ...blueprint, fixtures });
}

export const roomOutlineLabels: Record<RoomOutlineShape, string> = {
  rectangle: 'Rectangle',
  square: 'Carré',
  circle: 'Circulaire',
  ellipse: 'Ovale allongé',
  lShape: 'Forme en L',
  rShape: 'L inversé',
  tShape: 'Forme en T',
  uShape: 'Forme en U',
  hexagon: 'Hexagone',
  octagon: 'Octogone',
  pentagon: 'Pentagone',
  triangle: 'Triangle',
  diamond: 'Losange',
  trapezoid: 'Trapèze',
  stadium: 'Capsule / stade',
  cross: 'Croix',
  custom: 'Contour du bâtiment',
};

/** Formes proposées dans l’éditeur : le contour d’un bâtiment vient de ses salles, on ne le choisit pas. */
export const ROOM_OUTLINE_CHOICES = (Object.keys(roomOutlineLabels) as RoomOutlineShape[]).filter((shape) => shape !== 'custom');

export function getRoomOutlineClipPath(shape: RoomOutlineShape, points?: Array<{ x: number; y: number }>): string | undefined {
  switch (shape) {
    case 'custom':
      return points && points.length >= 3 ? `polygon(${points.map((p) => `${p.x}% ${p.y}%`).join(', ')})` : undefined;
    case 'circle':
      return 'ellipse(45% 42% at 50% 50%)';
    case 'ellipse':
      return 'ellipse(48% 30% at 50% 50%)';
    case 'hexagon':
      return 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)';
    case 'octagon':
      return 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)';
    case 'pentagon':
      return 'polygon(50% 0%, 100% 38%, 82% 100%, 18% 100%, 0% 38%)';
    case 'triangle':
      return 'polygon(50% 0%, 100% 100%, 0% 100%)';
    case 'diamond':
      return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
    case 'trapezoid':
      return 'polygon(18% 0%, 82% 0%, 100% 100%, 0% 100%)';
    case 'stadium':
      return 'inset(6% 4% round 50%)';
    case 'lShape':
      return 'polygon(0% 0%, 65% 0%, 65% 35%, 100% 35%, 100% 100%, 0% 100%)';
    case 'rShape':
      return 'polygon(35% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 35%, 35% 35%)';
    case 'tShape':
      return 'polygon(0% 0%, 100% 0%, 100% 38%, 68% 38%, 68% 100%, 32% 100%, 32% 38%, 0% 38%)';
    case 'uShape':
      return 'polygon(0% 0%, 32% 0%, 32% 62%, 68% 62%, 68% 0%, 100% 0%, 100% 100%, 0% 100%)';
    case 'cross':
      return 'polygon(35% 0%, 65% 0%, 65% 35%, 100% 35%, 100% 65%, 65% 65%, 65% 100%, 35% 100%, 35% 65%, 0% 65%, 0% 35%, 35% 35%)';
    case 'square':
      return 'inset(8% 20% 8% 20%)';
    default:
      return undefined;
  }
}

export function layoutParamsFromCapacity(
  template: Pick<RoomLayoutTemplate, 'id' | 'roomType'>,
  params: LayoutParams,
): LayoutParams {
  const total = params.totalSeats;
  if (!total || total < 2) return params;

  const seatsPerTable = Math.max(2, Math.min(24, params.seatsPerTable ?? 8));

  if (template.id === 'boardroom') {
    return { ...params, tableCount: 1, seatsPerTable: Math.max(8, Math.min(48, total)) };
  }
  if (template.id === 'conference-standard') {
    const seatsPerRow = Math.max(2, Math.min(40, params.seatsPerRow ?? params.seatsPerTable ?? 10));
    return { ...params, seatsPerRow, rowCount: Math.max(1, Math.ceil(total / seatsPerRow)) };
  }
  if (template.id === 'amphitheater-small') {
    const seatsPerRow = Math.max(2, Math.min(40, params.seatsPerRow ?? params.seatsPerTable ?? 12));
    const rows = Math.max(1, Math.ceil(total / seatsPerRow));
    const tierCount = Math.min(6, Math.max(2, params.tierCount ?? Math.ceil(Math.sqrt(rows))));
    const rowsPerTier = Math.max(1, params.rowsPerTier ?? Math.ceil(rows / tierCount));
    return { ...params, seatsPerRow, tierCount, rowsPerTier };
  }

  return {
    ...params,
    tableCount: Math.max(1, Math.ceil(total / seatsPerTable)),
    seatsPerTable,
  };
}

export function fitBlueprintToSeatCount(
  blueprint: RoomLayoutBlueprint,
  target: number,
): RoomLayoutBlueprint {
  const goal = Math.max(2, Math.round(target));
  const seating = blueprint.furniture.filter((item) => item.kind === 'table' || item.kind === 'row');
  if (seating.length === 0) return blueprint;

  let remaining = goal;
  const furniture = blueprint.furniture.map((item) => {
    if (item.kind === 'table') {
      if (remaining <= 0) return { ...item, capacity: 0 };
      const capacity = Math.min(item.capacity, remaining);
      remaining -= capacity;
      return { ...item, capacity };
    }
    if (item.kind === 'row') {
      if (remaining <= 0) return { ...item, seatCount: 0 };
      const seatCount = Math.min(item.seatCount, remaining);
      remaining -= seatCount;
      return { ...item, seatCount };
    }
    return item;
  }).filter((item) => {
    if (item.kind === 'table') return item.capacity >= 2;
    if (item.kind === 'row') return item.seatCount >= 2;
    return true;
  });

  if (remaining > 0) {
    for (let i = furniture.length - 1; i >= 0 && remaining > 0; i -= 1) {
      const item = furniture[i];
      if (item.kind === 'table') {
        furniture[i] = { ...item, capacity: item.capacity + remaining };
        remaining = 0;
      } else if (item.kind === 'row') {
        furniture[i] = { ...item, seatCount: item.seatCount + remaining };
        remaining = 0;
      }
    }
  }

  return sanitizeBlueprintLayout({ ...blueprint, furniture });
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
    return sum + standSeats(item);
  }, loungeSeats(blueprint));
}

export function generateRoomBlueprint(roomType: RoomType, params: LayoutParams = {}): RoomLayoutBlueprint {
  const resolved: LayoutParams = { ...params };
  if (resolved.totalSeats && resolved.totalSeats >= 2) {
    const seatsPerTable = Math.max(2, resolved.seatsPerTable ?? 8);
    if (roomType === 'BANQUET' || roomType === 'TENT') {
      resolved.tableCount = Math.max(1, resolved.tableCount ?? Math.ceil(resolved.totalSeats / seatsPerTable));
      resolved.seatsPerTable = seatsPerTable;
    } else if (roomType === 'CONFERENCE') {
      const seatsPerRow = Math.max(2, resolved.seatsPerRow ?? seatsPerTable);
      resolved.seatsPerRow = seatsPerRow;
      resolved.rowCount = Math.max(1, resolved.rowCount ?? Math.ceil(resolved.totalSeats / seatsPerRow));
    } else if (roomType === 'AMPHITHEATER') {
      const seatsPerRow = Math.max(2, resolved.seatsPerRow ?? 12);
      const rows = Math.max(1, Math.ceil(resolved.totalSeats / seatsPerRow));
      resolved.seatsPerRow = seatsPerRow;
      resolved.tierCount = Math.min(6, Math.max(2, resolved.tierCount ?? Math.ceil(Math.sqrt(rows))));
      resolved.rowsPerTier = Math.max(1, resolved.rowsPerTier ?? Math.ceil(rows / resolved.tierCount));
    }
  }

  const chairType: ChairType = resolved.chairType || (roomType === 'CONFERENCE' || roomType === 'AMPHITHEATER' ? 'THEATER' : 'BANQUET');

  let blueprint: RoomLayoutBlueprint;
  switch (roomType) {
    case 'BANQUET':
      blueprint = generateBanquetBlueprint(resolved, chairType);
      break;
    case 'CONFERENCE':
      blueprint = generateConferenceBlueprint(resolved, chairType);
      break;
    case 'AMPHITHEATER':
      blueprint = generateAmphitheaterBlueprint(resolved, chairType);
      break;
    case 'TENT':
      blueprint = generateTentBlueprint(resolved, chairType);
      break;
    case 'CUSTOM':
    case 'SIMPLE':
    default:
      blueprint = generateSimpleBlueprint(roomType);
      break;
  }

  const widthM = resolved.canvasWidthM ?? resolved.tentWidthM ?? blueprint.canvas.widthM;
  const heightM = resolved.canvasHeightM ?? resolved.tentLengthM ?? blueprint.canvas.heightM;
  let next = { ...blueprint, canvas: { widthM, heightM } };
  if (resolved.arrangePreset) {
    next = autoArrangeTables(ensureBlueprintDefaults(next), resolved.arrangePreset);
  }
  if (resolved.totalSeats) {
    next = fitBlueprintToSeatCount(ensureBlueprintDefaults(next), resolved.totalSeats);
  }
  return next;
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
    locked: false,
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
      curve: 0.04,
      focusX: 50,
      focusY: 8,
      rotation: 0,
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
  const tierCount = Math.max(1, params.tierCount ?? 4);
  const rowsPerTier = Math.max(1, params.rowsPerTier ?? 2);
  const baseSeats = Math.max(6, params.seatsPerRow ?? 12);
  const furniture: RoomLayoutBlueprint['furniture'] = [];
  // Pente continue : chaque rangée monte d’une marche (≈ 30 cm), comme un vrai gradin.
  const risePerRowM = 0.3;
  const depthM = params.canvasHeightM ?? 18;
  const stageFocus = { x: 50, y: 10 };
  let rowIndex = 0;
  let totalSeats = 0;

  // Scène en bas de la pente (haut du plan) ; gradins qui remontent vers le fond
  for (let tier = 0; tier < tierCount; tier++) {
    for (let r = 0; r < rowsPerTier; r++) {
      const rowDepth = tier * rowsPerTier + r;
      // Pas de rangée réel (≈ 1,1 m dos à dos) : on n’étire plus quelques rangées sur toute la salle.
      const rowPitchPct = Math.min(58 / Math.max(1, tierCount * rowsPerTier - 1), (1.1 / depthM) * 100);
      const y = 28 + rowDepth * rowPitchPct;
      const seats = baseSeats + tier * 2;
      // Rangées concentriques à la scène : plus on s’éloigne, plus l’arc s’ouvre.
      const curve = concentricRowCurvePercent(((y - stageFocus.y) / 100) * depthM, 0.55, 0.8);
      const elevationM = Number((rowDepth * risePerRowM).toFixed(2));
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
        aisleWidthPct: 14,
        elevationM,
        focusX: stageFocus.x,
        focusY: stageFocus.y,
        rotation: 0,
        amphitheaterStyle: 'modernFan',
        showSeatNumbers: true,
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
        h: 10,
        label: 'Scène',
        heightM: 0.55,
        material: 'wood',
      },
      {
        id: uid('aisle'),
        kind: 'aisle',
        x: 47,
        y: 16,
        w: 6,
        h: 72,
        label: 'Allée centrale',
      },
    ],
    furniture,
    metadata: { rowCount: rowIndex, totalSeats },
  };
}

/** Plan uniquement composé de chaises / rangées (sans tables). */
function generateChairOnlyBlueprint(
  params: LayoutParams,
  chairType: ChairType,
  mode: 'theater' | 'ceremony' | 'grid' | 'cinema',
): RoomLayoutBlueprint {
  const furniture: RoomLayoutBlueprint['furniture'] = [];
  const fixtures: RoomLayoutBlueprint['fixtures'] = [];

  if (mode === 'grid') {
    const cols = Math.max(4, Math.min(12, params.seatsPerRow ?? 8));
    const rows = Math.max(3, Math.min(14, params.rowCount ?? 6));
    const startX = 18;
    const startY = 20;
    const endX = 82;
    const endY = 82;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = cols === 1 ? 50 : startX + (c / (cols - 1)) * (endX - startX);
        const y = rows === 1 ? 50 : startY + (r / (rows - 1)) * (endY - startY);
        furniture.push({
          id: uid('chair'),
          kind: 'chair',
          chairType,
          label: `Siège ${r * cols + c + 1}`,
          x,
          y,
          rotation: 0,
        });
      }
    }
    fixtures.push({
      id: uid('podium'),
      kind: 'podium',
      x: 40,
      y: 4,
      w: 20,
      h: 8,
      label: 'Pupitre',
      heightM: 0.45,
      steps: 1,
    });
    return {
      version: 1,
      roomType: 'CONFERENCE',
      canvas: { widthM: 16, heightM: 12 },
      fixtures,
      furniture,
      metadata: { totalSeats: rows * cols, rowCount: rows },
    };
  }

  if (mode === 'ceremony') {
    const rowCount = Math.max(4, params.rowCount ?? 8);
    const seatsPerSide = Math.max(4, Math.floor((params.seatsPerRow ?? 8) / 2));
    for (let i = 0; i < rowCount; i++) {
      const y = 28 + (i / Math.max(1, rowCount - 1)) * 55;
      furniture.push({
        id: uid('row'),
        kind: 'row',
        label: `Gauche ${i + 1}`,
        seatCount: seatsPerSide,
        chairType,
        chairStyle: chairType === 'FOLDING' ? undefined : 'classic',
        seatMaterial: 'plastic',
        tier: 0,
        x: 32,
        y,
        curve: 0,
        focusX: 50,
        focusY: 12,
        rotation: 0,
      });
      furniture.push({
        id: uid('row'),
        kind: 'row',
        label: `Droite ${i + 1}`,
        seatCount: seatsPerSide,
        chairType,
        chairStyle: chairType === 'FOLDING' ? undefined : 'classic',
        seatMaterial: 'plastic',
        tier: 0,
        x: 68,
        y,
        curve: 0,
        focusX: 50,
        focusY: 12,
        rotation: 0,
      });
    }
    fixtures.push(
      {
        id: uid('aisle'),
        kind: 'aisle',
        x: 47,
        y: 18,
        w: 6,
        h: 70,
        label: 'Allée centrale',
        aisleStyle: 'whiteMirror',
        color: '#f8fafc',
        hasGoldBorder: false,
        hasSideLanterns: true,
        hasPetals: true,
      },
      {
        id: uid('stage'),
        kind: 'stage',
        x: 36,
        y: 2,
        w: 28,
        h: 14,
        label: 'Autel',
        heightM: 0.28,
        stageShape: 'semiCircle',
        color: '#f8fafc',
        material: 'marble',
      },
      {
        id: uid('arch'),
        kind: 'arch',
        x: 38,
        y: 1,
        w: 24,
        h: 10,
        label: 'Arche florale',
        color: '#f4e8e4',
        flowerType: 'rose',
      },
      {
        id: uid('pedestal'),
        kind: 'pedestal',
        x: 22,
        y: 8,
        w: 5,
        h: 5,
        label: 'Piédestal autel G',
        pedestalStyle: 'squareWhite',
        flowerType: 'rose',
        flowerColor: '#f4e8e4',
        color: '#f8fafc',
        heightM: 1.15,
      },
      {
        id: uid('pedestal'),
        kind: 'pedestal',
        x: 73,
        y: 8,
        w: 5,
        h: 5,
        label: 'Piédestal autel D',
        pedestalStyle: 'squareWhite',
        flowerType: 'rose',
        flowerColor: '#f4e8e4',
        color: '#f8fafc',
        heightM: 1.15,
      },
      {
        id: uid('pedestal'),
        kind: 'pedestal',
        x: 38,
        y: 88,
        w: 5,
        h: 5,
        label: 'Entrée gauche',
        pedestalStyle: 'squareWhite',
        flowerType: 'rose',
        flowerColor: '#f4e8e4',
        color: '#f8fafc',
        heightM: 1.15,
      },
      {
        id: uid('pedestal'),
        kind: 'pedestal',
        x: 57,
        y: 88,
        w: 5,
        h: 5,
        label: 'Entrée droite',
        pedestalStyle: 'squareWhite',
        flowerType: 'rose',
        flowerColor: '#f4e8e4',
        color: '#f8fafc',
        heightM: 1.15,
      },
    );
    furniture.push(
      {
        id: uid('table'),
        kind: 'table',
        name: 'Autel',
        shape: 'square',
        capacity: 2,
        chairType: 'BANQUET',
        chairStyle: 'louis',
        seatMaterial: 'linen',
        tableSurface: 'linen',
        tableColor: '#faf7f2',
        attachedChairs: false,
        x: 50,
        y: 10,
      },
      {
        id: uid('chair'),
        kind: 'chair',
        chairType: 'ARMCHAIR',
        chairStyle: 'louis',
        seatMaterial: 'linen',
        label: 'Siège d’honneur',
        x: 56,
        y: 10,
        rotation: 0,
      },
      {
        id: uid('chair'),
        kind: 'chair',
        chairType: 'ARMCHAIR',
        chairStyle: 'louis',
        seatMaterial: 'linen',
        label: 'Siège d’honneur',
        x: 62,
        y: 10,
        rotation: 0,
      },
    );
    return {
      version: 1,
      roomType: 'CONFERENCE',
      canvas: { widthM: 18, heightM: 14 },
      fixtures,
      furniture,
      metadata: {
        rowCount: rowCount * 2,
        totalSeats: rowCount * 2 * seatsPerSide,
        floorType: 'herbe',
        floorColor: '#4d7c3f',
      },
    };
  }

  // theater / cinema — rangées continues face à la scène
  const rowCount = Math.max(4, params.rowCount ?? (mode === 'cinema' ? 10 : 7));
  const seatsPerRow = Math.max(6, params.seatsPerRow ?? (mode === 'cinema' ? 14 : 12));
  const startY = mode === 'cinema' ? 24 : 26;
  const endY = 88;
  for (let i = 0; i < rowCount; i++) {
    const progress = rowCount === 1 ? 0 : i / (rowCount - 1);
    const y = startY + progress * (endY - startY);
    const elevationM = mode === 'cinema' ? progress * 1.4 : 0;
    furniture.push({
      id: uid('row'),
      kind: 'row',
      label: `Rangée ${i + 1}`,
      seatCount: seatsPerRow + (mode === 'cinema' ? Math.floor(i / 2) : 0),
      chairType,
      tier: mode === 'cinema' ? Math.floor(progress * 4) : 0,
      x: 50,
      y,
      curve: mode === 'cinema' ? 0.06 + progress * 0.1 : 0.04,
      elevationM,
      focusX: 50,
      focusY: 8,
      rotation: 0,
    });
  }
  fixtures.push(
    {
      id: uid(mode === 'cinema' ? 'stage' : 'podium'),
      kind: mode === 'cinema' ? 'stage' : 'podium',
      x: mode === 'cinema' ? 22 : 38,
      y: 3,
      w: mode === 'cinema' ? 56 : 24,
      h: mode === 'cinema' ? 12 : 10,
      label: mode === 'cinema' ? 'Écran / scène' : 'Podium',
      heightM: mode === 'cinema' ? 0.5 : 0.55,
      steps: mode === 'cinema' ? 1 : 2,
    },
    {
      id: uid('aisle'),
      kind: 'aisle',
      x: 48,
      y: 18,
      w: 4,
      h: 72,
      label: 'Allée',
    },
  );
  const totalSeats = furniture.reduce((s, f) => s + (f.kind === 'row' ? f.seatCount : 0), 0);
  return {
    version: 1,
    roomType: mode === 'cinema' ? 'AMPHITHEATER' : 'CONFERENCE',
    canvas: { widthM: mode === 'cinema' ? 22 : 18, heightM: mode === 'cinema' ? 16 : 12 },
    fixtures,
    furniture,
    metadata: { rowCount, totalSeats },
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
        locked: false,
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

  const totalSeats = tableCount > 0 ? tableCount * (params.seatsPerTable ?? 8) : 0;

  return {
    version: 1,
    roomType: 'TENT',
    canvas: { widthM: widthM, heightM: lengthM },
    fixtures,
    furniture,
    // Une tente se lit par sa toile : faîtage et parois PVC (murs en toile côté 3D).
    metadata: { tableCount: tableCount || undefined, totalSeats, showRoof: true, roofStyle: 'tentSwag', roofColor: '#f7f5f0', roofOpacity: 0.78 },
  };
}

export function blueprintToTablePlan(blueprint: RoomLayoutBlueprint | null | undefined) {
  if (!blueprint?.furniture?.length) {
    return {
      tables: [],
      fixtures: blueprint?.fixtures ?? [],
      roomOutline: blueprint?.roomOutline,
      roomThemeId: blueprint?.metadata?.roomThemeId,
      sourceRoomType: blueprint?.roomType ?? null,
    };
  }

  const tables = blueprint.furniture
    .filter((item): item is Extract<typeof item, { kind: 'table' | 'row' | 'chair' }> =>
      item.kind === 'table' || item.kind === 'row' || item.kind === 'chair',
    )
    .map((item) => {
      if (item.kind === 'chair') {
        const isPmr = item.chairType === 'WHEELCHAIR';
        const seats: Record<number, string | null> = { 0: null };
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
          seats,
          locked: item.locked ?? false,
          chairMeta: { standalone: true, rotation: item.rotation ?? 0, isPmr },
          pmrSeatIndices: isPmr ? [0] : undefined,
        };
      }

      if (item.kind === 'table') {
        const seats: Record<number, string | null> = {};
        for (let i = 0; i < item.capacity; i++) seats[i] = null;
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
          seats,
          locked: item.locked ?? false,
          hiddenSeatIndices: item.hiddenSeatIndices,
          pmrSeatIndices: item.pmrSeatIndices,
          ...(item.seatingSide === 'oneSide' ? { seatingSide: 'oneSide' as const } : {}),
          ...(item.rotation ? { rotation: item.rotation } : {}),
        };
      }

      const seats: Record<number, string | null> = {};
      for (let i = 0; i < item.seatCount; i++) seats[i] = null;
      return {
        id: item.id,
        sourceFurnitureId: item.id,
        name: item.label,
        shape: 'arc' as TableShape,
        capacity: item.seatCount,
        chairType: item.chairType,
        x: item.x,
        y: item.y,
        seats,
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
          seatCodes: Array.from({ length: item.seatCount }, (_, i) =>
            rowSeatCode(item.rowName || item.label, i),
          ),
        },
      };
    });

  return {
    tables,
    fixtures: blueprint.fixtures,
    defaultTableColor: blueprint.metadata.defaultTableColor,
    roomThemeId: blueprint.metadata.roomThemeId,
    floorType: blueprint.metadata.floorType,
    floorImageUrl: blueprint.metadata.floorImageUrl,
    floorImageFit: blueprint.metadata.floorImageFit,
    floorColor: blueprint.metadata.floorColor,
    depthAmount: blueprint.metadata.depthAmount ?? (blueprint.metadata.depthView ? 55 : 0),
    depthView: Boolean(blueprint.metadata.depthView || (blueprint.metadata.depthAmount ?? 0) > 0),
    roomOutline: blueprint.roomOutline,
    sourceRoomType: blueprint.roomType,
    sourceRoomBlueprintVersion: 1,
    importedAt: new Date().toISOString(),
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

/**
 * Importe le blueprint salle en conservant les assignations existantes
 * (même sourceFurnitureId / id) et les tables ajoutées manuellement.
 */
export function mergeBlueprintIntoTablePlan(
  existing: TablePlanLike | null | undefined,
  blueprint: RoomLayoutBlueprint | null | undefined,
// eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  const fresh = blueprintToTablePlan(blueprint) as any;
  const oldTables = Array.isArray(existing?.tables) ? existing!.tables! : [];
  const bySource = new Map<string, (typeof oldTables)[number]>();
  for (const t of oldTables) {
    bySource.set(String(t.sourceFurnitureId || t.id), t);
  }

  const mergedTables = (fresh.tables || []).map((t: any) => {
    const prev = bySource.get(String(t.sourceFurnitureId || t.id));
    if (!prev?.seats) return t;
    const seats: Record<number, string | null> = {};
    for (let i = 0; i < t.capacity; i++) seats[i] = null;
    for (const [k, v] of Object.entries(prev.seats)) {
      const idx = Number(k);
      if (!Number.isFinite(idx) || idx < 0 || idx >= t.capacity) continue;
      if (v) seats[idx] = v as string;
    }
    return { ...t, id: prev.id, seats };
  });

  const freshKeys = new Set(mergedTables.map((t: any) => String(t.sourceFurnitureId || t.id)));
  const manualExtras = oldTables.filter((t) => {
    if (t.sourceFurnitureId) return false;
    return !freshKeys.has(String(t.id));
  });

  return {
    ...fresh,
    tables: [...mergedTables, ...manualExtras],
    mergeMode: 'preserve-seats',
    importedAt: new Date().toISOString(),
  };
}

export const roomTypeLabels: Record<RoomType, string> = {
  SIMPLE: 'Salle simple',
  BANQUET: 'Banquet',
  CONFERENCE: 'Conférence',
  AMPHITHEATER: 'Amphithéâtre',
  TENT: 'Tente',
  CUSTOM: 'Personnalisé',
};

export const roomTypeDescriptions: Record<RoomType, string> = {
  SIMPLE: 'Espace polyvalent sans disposition prédéfinie.',
  BANQUET: 'Tables rondes ou rectangulaires pour réceptions et galas.',
  CONFERENCE: 'Rangées face à un podium pour séminaires.',
  AMPHITHEATER: 'Gradins en arc de cercle autour d\'une scène.',
  TENT: 'Tente avec périmètre et option tables intérieures.',
  CUSTOM: 'Configuration importée ou éditée manuellement.',
};

export const chairTypeLabels: Record<ChairType, string> = {
  BANQUET: 'Chaise banquet',
  FOLDING: 'Chaise pliante',
  THEATER: 'Siège théâtre',
  STOOL: 'Tabouret',
  ARMCHAIR: 'Fauteuil',
  WHEELCHAIR: 'Place PMR',
  CROSSBACK: 'Cross-back (mariage)',
  GHOST: 'Chaise Ghost',
  MESH: 'Siège mesh conférence',
  BARSTOOL: 'Tabouret de bar',
  POUF: 'Pouf / ottoman',
};

export const tableShapeLabels: Record<TableShape, string> = {
  round: 'Ronde',
  rectangular: 'Rectangulaire',
  square: 'Carrée',
  oval: 'Ovale',
  cocktail: 'Cocktail (basse)',
  highTop: 'Mange-debout',
  arc: 'Courbe (arc)',
};

export const stageShapeLabels: Record<StageShape, string> = {
  rect: 'Rectangle',
  semiCircle: 'Demi-lune',
};

export const podiumStyleLabels: Record<PodiumStyle, string> = {
  speaker: 'Orateur / MC',
  lectern: 'Pupitre',
  couple: 'Couple (mariage)',
  circular: 'Circulaire',
  runway: 'Passerelle / catwalk',
  bandRiser: 'Estrade groupe',
  honor: 'Table d’honneur',
  steps: 'Gradin court',
};

export const podiumStyleHints: Record<PodiumStyle, string> = {
  speaker: 'Estrade + pupitre pour discours',
  lectern: 'Pupitre compact, conférence',
  couple: 'Plateforme ronde pour les mariés',
  circular: 'Podium rond 360°',
  runway: 'Passerelle longue, défilé',
  bandRiser: 'Plateaux étagés pour le groupe',
  honor: 'Estrade basse table d’honneur',
  steps: 'Quelques marches face public',
};

export const podiumStylePresets: Record<PodiumStyle, { w: number; h: number; heightM: number; steps: number }> = {
  speaker: { w: 14, h: 10, heightM: 0.55, steps: 2 },
  lectern: { w: 8, h: 6, heightM: 0.32, steps: 1 },
  couple: { w: 16, h: 14, heightM: 0.5, steps: 2 },
  circular: { w: 16, h: 16, heightM: 0.5, steps: 2 },
  runway: { w: 12, h: 42, heightM: 0.38, steps: 2 },
  bandRiser: { w: 34, h: 14, heightM: 0.72, steps: 3 },
  honor: { w: 26, h: 10, heightM: 0.42, steps: 2 },
  steps: { w: 22, h: 12, heightM: 0.85, steps: 4 },
};

export const instrumentStyleLabels: Record<InstrumentStyle, string> = {
  piano: 'Piano à queue',
  upright: 'Piano droit',
  keyboard: 'Clavier / synthé',
  drums: 'Batterie',
  guitar: 'Guitare',
  bass: 'Basse',
  doubleBass: 'Contrebasse',
  cello: 'Violoncelle',
  harp: 'Harpe',
  micStand: 'Pied de micro',
  sax: 'Saxophone',
  trumpet: 'Trompette',
  violin: 'Violon',
  conga: 'Congas',
  cajon: 'Cajón',
  mixer: 'Table de mixage',
  amp: 'Ampli',
  speaker: 'Enceinte de scène',
};

export const instrumentStyleHints: Record<InstrumentStyle, string> = {
  piano: 'Queue, couvercle relevé, pédalier',
  upright: 'Piano vertical, pupitre et pedales',
  keyboard: 'Clavier 61 touches sur pied X',
  drums: 'Grosse caisse, toms, cymbales, siège',
  guitar: 'Guitare sur stand, table cintrée',
  bass: 'Basse électrique 4 cordes',
  doubleBass: 'Contrebasse sur pique',
  cello: 'Violoncelle + pique',
  harp: 'Harpe de concert, cordes dorées',
  micStand: 'Pied perche + grille',
  sax: 'Saxophone alto sur support',
  trumpet: 'Trompette + sourdine',
  violin: 'Violon + archet',
  conga: 'Paire de congas',
  cajon: 'Caisse péruvienne',
  mixer: 'Console DJ / FOH',
  amp: 'Combo ampli avec grille',
  speaker: 'Retour / enceinte PA',
};

export const instrumentStylePresets: Record<InstrumentStyle, { w: number; h: number; label: string }> = {
  piano: { w: 12, h: 7, label: 'Piano à queue' },
  upright: { w: 8, h: 5, label: 'Piano droit' },
  keyboard: { w: 8, h: 4, label: 'Clavier' },
  drums: { w: 10, h: 9, label: 'Batterie' },
  guitar: { w: 4, h: 6, label: 'Guitare' },
  bass: { w: 4, h: 7, label: 'Basse' },
  doubleBass: { w: 5, h: 6, label: 'Contrebasse' },
  cello: { w: 4, h: 5, label: 'Violoncelle' },
  harp: { w: 6, h: 5, label: 'Harpe' },
  micStand: { w: 3, h: 3, label: 'Micro' },
  sax: { w: 3, h: 4, label: 'Saxophone' },
  trumpet: { w: 3, h: 3, label: 'Trompette' },
  violin: { w: 3, h: 4, label: 'Violon' },
  conga: { w: 6, h: 5, label: 'Congas' },
  cajon: { w: 3, h: 3, label: 'Cajón' },
  mixer: { w: 8, h: 5, label: 'Table de mixage' },
  amp: { w: 4, h: 4, label: 'Ampli' },
  speaker: { w: 4, h: 4, label: 'Enceinte' },
};

export const barStyleLabels: Record<BarStyle, string> = {
  cocktail: 'Bar cocktail',
  wine: 'Bar à vins',
  champagne: 'Bar champagne',
  beer: 'Bar bières',
  coffee: 'Coffee bar',
  whiskey: 'Bar whisky',
  island: 'Îlot bar central',
  lShaped: 'Bar en L',
  juice: 'Bar à jus',
  mocktail: 'Bar mocktails',
  tapas: 'Bar tapas',
  tea: 'Salon de thé',
  tiki: 'Bar tiki (rhum)',
  gin: 'Bar à gin botanique',
  dessert: 'Candy bar & desserts',
  iceCream: 'Bar à glaces',
  neonClub: 'Bar club néon',
  oyster: 'Bar à huîtres',
  cart: 'Bar mobile (chariot)',
};

export const barStyleHints: Record<BarStyle, string> = {
  cocktail: 'Shakers, verres à cocktail, bouteilles colorées',
  wine: 'Bouteilles couchées + verres à pied',
  champagne: 'Seau à glace et flûtes',
  beer: 'Tireuses et chopes',
  coffee: 'Machine espresso et tasses',
  whiskey: 'Carafes, tumblers, étagère ambrée',
  island: 'Comptoir 360°, siège tout autour',
  lShaped: 'Retour d’angle, plus de linéaire',
  juice: 'Carafes, blender, fruits',
  mocktail: 'Sirop, agrumes, sans alcool',
  tapas: 'Planches et petites assiettes',
  tea: 'Urne, théière, tasses porcelaine',
  tiki: 'Bambou, toit de paille, ananas et rhums',
  gin: 'Ballons de gin, agrumes et plantes aromatiques',
  dessert: 'Bocaux de bonbons, macarons et pièce montée',
  iceCream: 'Vitrine de bacs à glace, cornets et coupes',
  neonClub: 'Façade LED, néons et bouteilles premium',
  oyster: 'Banc de glace pilée, huîtres et citrons',
  cart: 'Chariot à roues et auvent rayé, à déplacer partout',
};

export const barStylePresets: Record<BarStyle, { w: number; h: number; label: string; color: string }> = {
  cocktail: { w: 28, h: 10, label: 'Bar cocktail', color: '#4a3728' },
  wine: { w: 26, h: 10, label: 'Bar à vins', color: '#8a5a34' },
  champagne: { w: 24, h: 10, label: 'Bar champagne', color: '#ece3d0' },
  beer: { w: 26, h: 10, label: 'Bar bières', color: '#5b4030' },
  coffee: { w: 22, h: 9, label: 'Coffee bar', color: '#2f5d4e' },
  whiskey: { w: 24, h: 10, label: 'Bar whisky', color: '#5a2418' },
  island: { w: 18, h: 16, label: 'Îlot bar', color: '#3d2b1f' },
  lShaped: { w: 32, h: 16, label: 'Bar en L', color: '#4a3728' },
  juice: { w: 22, h: 9, label: 'Bar à jus', color: '#f4ede4' },
  mocktail: { w: 24, h: 10, label: 'Bar mocktails', color: '#f6a5c9' },
  tapas: { w: 26, h: 10, label: 'Bar tapas', color: '#f3dccb' },
  tea: { w: 22, h: 9, label: 'Salon de thé', color: '#8b6a47' },
  tiki: { w: 26, h: 10, label: 'Bar tiki', color: '#a8844f' },
  gin: { w: 24, h: 10, label: 'Bar à gin', color: '#2f5d4e' },
  dessert: { w: 24, h: 10, label: 'Candy bar', color: '#f9c6d6' },
  iceCream: { w: 22, h: 9, label: 'Bar à glaces', color: '#bfe3ef' },
  neonClub: { w: 28, h: 10, label: 'Bar club néon', color: '#111827' },
  oyster: { w: 24, h: 10, label: 'Bar à huîtres', color: '#e8e4dc' },
  cart: { w: 12, h: 7, label: 'Bar mobile', color: '#f4ede4' },
};

/** Tailles réelles (m) des podiums : largeur × profondeur. */
export const podiumStyleSizeM: Record<PodiumStyle, { w: number; d: number }> = {
  speaker: { w: 2.8, d: 1.6 },
  lectern: { w: 1.6, d: 1 },
  couple: { w: 2.8, d: 2.8 },
  circular: { w: 3, d: 3 },
  runway: { w: 2.2, d: 8 },
  bandRiser: { w: 6, d: 2.6 },
  honor: { w: 6, d: 1.8 },
  steps: { w: 4, d: 2 },
};

/** Tailles réelles (m) des instruments (le rendu 3D garde les proportions de chaque modèle). */
export const instrumentStyleSizeM: Record<InstrumentStyle, { w: number; d: number }> = {
  piano: { w: 1.55, d: 2 },
  upright: { w: 1.5, d: 0.75 },
  keyboard: { w: 1.3, d: 0.6 },
  drums: { w: 2, d: 1.6 },
  guitar: { w: 0.6, d: 0.6 },
  bass: { w: 0.6, d: 0.6 },
  doubleBass: { w: 0.8, d: 0.8 },
  cello: { w: 0.7, d: 0.7 },
  harp: { w: 1, d: 1.1 },
  micStand: { w: 0.6, d: 0.6 },
  sax: { w: 0.5, d: 0.5 },
  trumpet: { w: 0.5, d: 0.5 },
  violin: { w: 0.5, d: 0.5 },
  conga: { w: 1, d: 0.7 },
  cajon: { w: 0.5, d: 0.5 },
  mixer: { w: 1.4, d: 0.8 },
  amp: { w: 0.7, d: 0.5 },
  speaker: { w: 0.6, d: 0.6 },
};

/** Tailles réelles (m) des bars : comptoir + arrière-bar. */
export const barStyleSizeM: Record<BarStyle, { w: number; d: number }> = {
  // Comptoir ≈ 0,65 m + allée barman ≈ 0,9 m + arrière-bar ≈ 0,5 m (tabourets hors emprise).
  cocktail: { w: 4.8, d: 2.2 },
  wine: { w: 4.4, d: 2.2 },
  champagne: { w: 4.2, d: 2.2 },
  beer: { w: 4.6, d: 2.2 },
  coffee: { w: 3.8, d: 2 },
  whiskey: { w: 4.2, d: 2.2 },
  island: { w: 3.6, d: 3 },
  lShaped: { w: 5.2, d: 3 },
  juice: { w: 3.6, d: 2 },
  mocktail: { w: 4, d: 2.1 },
  tapas: { w: 4.4, d: 2.1 },
  tea: { w: 3.6, d: 2 },
  tiki: { w: 4.4, d: 2.2 },
  gin: { w: 4.2, d: 2.2 },
  dessert: { w: 4, d: 2.1 },
  iceCream: { w: 3.6, d: 2 },
  neonClub: { w: 5, d: 2.2 },
  oyster: { w: 4, d: 2.1 },
  cart: { w: 1.8, d: 1.2 },
};

/** Tailles réelles (m) des écrans et appareils. */
export const screenKindSizeM: Record<ScreenKind, { w: number; d: number }> = {
  stageLedWall: { w: 4.8, d: 0.6 },
  wallTv: { w: 1.6, d: 0.3 },
  tableMonitor: { w: 0.8, d: 0.4 },
  laptop: { w: 0.4, d: 0.35 },
  desktopPc: { w: 0.6, d: 0.4 },
  cinemaScreen: { w: 10, d: 0.6 },
  ledCurvedWall: { w: 8, d: 1.6 },
  videoWall: { w: 3.7, d: 0.8 },
  motorizedScreen: { w: 3.2, d: 0.3 },
  tripodScreen: { w: 2.2, d: 0.9 },
  ledTotem: { w: 0.7, d: 0.45 },
  tvCart: { w: 1.5, d: 0.75 },
  inflatableScreen: { w: 9, d: 3 },
};

/** Conserve un libellé perso ; n’écrase que s’il vaut encore le défaut précédent. */
export function nextOwnedLabel(
  current: string | undefined,
  previousDefault: string,
  nextDefault: string,
): string {
  const value = (current ?? '').trim();
  if (!value || value === previousDefault) return nextDefault;
  return value;
}

export const roofStyleLabels: Record<RoofStyle, string> = {
  flat: 'Plafond plat',
  tentSwag: 'Tente de réception (toile & voilage)',
  pagoda: 'Tente pagode (pointes)',
  gabled: 'Toit à pignon (Jardin)',
  coffered: 'Plafond à caissons',
  glassCanopy: 'Verrière zénithale (Atelier)',
  dome: 'Coupole & Dôme d’Opéra',
  pergola: 'Pergola bioclimatique ajourée',
  mansard: 'Combles mansardés (Pans coupés)',
  skylight: 'Puits de lumière contemporain',
  fabricStretch: 'Velum tendu architectural',
  clearTent: 'Tente cristal transparente',
  barrel: 'Voûte en berceau (Hangar)',
  sawtooth: 'Sheds industriels (Dents de scie)',
};

export const flowerTypeLabels: Record<FlowerType, string> = {
  rose: 'Roses',
  tulipe: 'Tulipes',
  orchidee: 'Orchidées',
  tournesol: 'Tournesols',
  lavande: 'Lavande',
  boquet: 'Bouquet mixte',
  personnalise: 'Personnalisé (image)',
};

export function resolveTableColor(tableColor?: string, defaultColor?: string): string | undefined {
  return tableColor ?? defaultColor;
}

export function getChairVisualClass(chairType: ChairType): string {
  const base = 'em-chair-top';
  switch (chairType) {
    case 'THEATER':
      return `${base} em-chair-top--theater`;
    case 'FOLDING':
      return `${base} em-chair-top--folding`;
    case 'STOOL':
      return `${base} em-chair-top--stool`;
    case 'ARMCHAIR':
      return `${base} em-chair-top--armchair`;
    case 'WHEELCHAIR':
      return `${base} em-chair-top--pmr`;
    case 'CROSSBACK':
      return `${base} em-chair-top--crossback`;
    case 'GHOST':
      return `${base} em-chair-top--ghost`;
    case 'MESH':
      return `${base} em-chair-top--mesh`;
    case 'BARSTOOL':
      return `${base} em-chair-top--barstool`;
    case 'POUF':
      return `${base} em-chair-top--pouf`;
    default:
      return `${base} em-chair-top--banquet`;
  }
}

export function getFixtureClass(kind: string): string {
  switch (kind) {
    case 'stage':
      return 'bg-amber-100 border-amber-300 text-amber-800';
    case 'podium':
      return 'bg-orange-100 border-orange-300 text-orange-800';
    case 'buffet':
      return 'bg-amber-50 border-amber-300 text-amber-900';
    case 'stairs':
      return 'bg-stone-100 border-stone-400 text-stone-700';
    case 'balcony':
      return 'bg-sky-50 border-sky-300 text-sky-800';
    case 'door':
      return 'bg-amber-50 border-amber-600/60 text-amber-900';
    case 'entrance':
      return 'bg-emerald-50 border-emerald-500 text-emerald-800';
    case 'aisle':
      return 'bg-red-50 border-amber-500/50 text-red-900';
    case 'chandelier':
      return 'bg-amber-50/50 border-amber-400 text-amber-800 shadow-md';
    case 'corridor':
      return 'bg-stone-100 border-stone-300 text-stone-700';
    case 'pillar':
    case 'column':
      return 'bg-stone-400 border-stone-500';
    case 'flower':
    case 'arch':
      return 'bg-transparent border-transparent';
    case 'partition':
      return 'bg-rose-50 border-rose-200 text-rose-800';
    case 'decal':
      return 'bg-rose-50/80 border-rose-200 text-rose-800';
    case 'pedestal':
      return 'bg-stone-50 border-stone-300 text-stone-700';
    case 'stringLight':
      return 'bg-amber-50 border-amber-300 text-amber-800';
    case 'fountain':
      return 'bg-sky-50 border-sky-300 text-sky-800';
    case 'gazebo':
      return 'bg-stone-50 border-stone-300 text-stone-700';
    case 'djBooth':
      return 'bg-zinc-100 border-zinc-400 text-zinc-800';
    case 'speaker':
      return 'bg-zinc-900 border-zinc-600 text-zinc-100';
    case 'screen':
      return 'bg-zinc-900 border-zinc-600 text-zinc-100';
    case 'instrument':
      return 'bg-zinc-800 border-zinc-500 text-zinc-100';
    case 'bar':
      return 'bg-amber-50 border-amber-700/50 text-amber-950';
    case 'orderCounter':
      return 'bg-amber-100 border-amber-600 text-amber-950';
    case 'pickupCounter':
      return 'bg-sky-100 border-sky-600 text-sky-950';
    case 'pizzaOven':
      return 'bg-orange-100 border-orange-500 text-orange-950';
    case 'kitchenLine':
      return 'bg-slate-200 border-slate-400 text-slate-800';
    case 'displayCase':
      return 'bg-cyan-50 border-cyan-400 text-cyan-950';
    case 'stylingStation':
      return 'bg-indigo-50 border-indigo-400 text-indigo-950';
    case 'washBasin':
      return 'bg-blue-50 border-blue-400 text-blue-950';
    case 'condimentStation':
      return 'bg-stone-100 border-stone-400 text-stone-800';
    case 'loungeSofa':
      return 'bg-emerald-50 border-emerald-400 text-emerald-950';
    case 'car':
      return 'bg-teal-50 border-teal-500 text-teal-900';
    case 'parasol':
      return 'bg-yellow-50 border-yellow-400 text-yellow-900';
    case 'landscape':
      return 'bg-transparent border-transparent';
    case 'homeFurniture':
      return 'bg-amber-50 border-amber-300 text-amber-900';
    case 'perimeter':
      return 'bg-sky-50 border-sky-300 border-dashed text-sky-600';
    default:
      return 'bg-slate-100 border-slate-200';
  }
}

export const tableArrangeLabels: Record<TableArrangePreset, string> = {
  grid: 'Grille',
  banquet: 'Banquet',
  ushape: 'En U',
  circle: 'Cercle',
  longBanquet: 'Tables longues',
};

export const arrangeDensityLabels: Record<ArrangeDensity, string> = {
  compact: 'Serré',
  comfortable: 'Confort',
  ample: 'Aéré',
};

function densityMargin(density: ArrangeDensity): number {
  if (density === 'compact') return 9;
  if (density === 'ample') return 20;
  return 14;
}

function densityItemGap(density: ArrangeDensity): number {
  if (density === 'compact') return 3;
  if (density === 'ample') return 7;
  return 5;
}

function usableTableBounds(blueprint: RoomLayoutBlueprint, density: ArrangeDensity) {
  const o = blueprint.roomOutline ?? defaultRoomOutline();
  const m = densityMargin(density);
  let top = o.y + m;
  let bottom = o.y + o.h - m;
  let left = o.x + m;
  let right = o.x + o.w - m;
  for (const fixture of blueprint.fixtures) {
    if (fixture.kind === 'stage' || fixture.kind === 'podium' || fixture.kind === 'entrance') {
      const edge = fixture.y + fixture.h;
      if (edge < 45) top = Math.max(top, edge + m);
    }
  }
  if (right - left < 16) {
    left = o.x + 6;
    right = o.x + o.w - 6;
  }
  if (bottom - top < 16) {
    top = o.y + 8;
    bottom = o.y + o.h - 8;
  }
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

function arrangePositions(
  count: number,
  preset: TableArrangePreset,
  bounds: ReturnType<typeof usableTableBounds>,
  cell: { w: number; h: number; gap: number },
): Array<{ x: number; y: number }> {
  if (count <= 0) return [];
  const { left, right, top, bottom, width, height } = bounds;
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const inset = Math.min(width, height) * 0.06 + cell.gap * 0.4;

  if (preset === 'circle') {
    const minSep = Math.max(cell.w + cell.gap, cell.h + cell.gap);
    const neededR = count > 1 ? (minSep * count) / (2 * Math.PI) : 0;
    const rx = Math.min(width * 0.34, Math.max(width * 0.22, neededR));
    const ry = Math.min(height * 0.32, Math.max(height * 0.2, neededR * 0.9));
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
    });
  }

  if (preset === 'ushape') {
    const side = Math.max(1, Math.ceil(count / 3));
    const bottomCount = count - side * 2;
    const positions: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < side && positions.length < count; i++) {
      const t = side === 1 ? 0.5 : i / (side - 1);
      positions.push({ x: left + inset, y: top + height * (0.12 + t * 0.76) });
    }
    const along = Math.max(bottomCount, 0);
    for (let i = 0; i < along && positions.length < count; i++) {
      const t = along === 1 ? 0.5 : (i + 1) / (along + 1);
      positions.push({ x: left + width * t, y: bottom - inset });
    }
    for (let i = 0; i < side && positions.length < count; i++) {
      const t = side === 1 ? 0.5 : 1 - i / (side - 1);
      positions.push({ x: right - inset, y: top + height * (0.12 + t * 0.76) });
    }
    return positions.slice(0, count);
  }

  if (preset === 'banquet') {
    const leftCount = Math.ceil(count / 2);
    const rightCount = count - leftCount;
    const lx = left + width * 0.26;
    const rx = left + width * 0.74;
    const col = (n: number, x: number) =>
      Array.from({ length: n }, (_, i) => {
        const t = n === 1 ? 0.5 : (i + 0.5) / n;
        return { x, y: top + height * (0.08 + t * 0.84) };
      });
    return [...col(leftCount, lx), ...col(rightCount, rx)];
  }

  if (preset === 'longBanquet') {
    const cols = count <= 2 ? 1 : count <= 6 ? 2 : 3;
    const perCol = Math.ceil(count / cols);
    return Array.from({ length: count }, (_, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = left + ((col + 0.5) / cols) * width;
      const y = top + ((row + 0.5) / perCol) * height;
      return { x, y };
    });
  }

  const pitchX = cell.w + cell.gap;
  const pitchY = cell.h + cell.gap;
  const cols = Math.max(1, Math.min(count, Math.floor((width + cell.gap) / pitchX) || 1));
  const rows = Math.ceil(count / cols);
  const usedW = cols * cell.w + (cols - 1) * cell.gap;
  const usedH = rows * cell.h + (rows - 1) * cell.gap;
  const originX = left + Math.max(0, (width - usedW) / 2);
  const originY = top + Math.max(0, (height - usedH) / 2);
  return Array.from({ length: count }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      x: originX + col * pitchX + cell.w / 2,
      y: originY + row * pitchY + cell.h / 2,
    };
  });
}

export function autoArrangeTables(
  blueprint: RoomLayoutBlueprint,
  preset: TableArrangePreset,
  density: ArrangeDensity = 'comfortable',
): RoomLayoutBlueprint {
  const tables = blueprint.furniture.filter((item): item is Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }> => item.kind === 'table');
  const movable = tables.filter((item) => !item.locked);
  if (movable.length === 0) return blueprint;
  const bounds = usableTableBounds(blueprint, density);
  const avg = movable.reduce(
    (acc, table) => {
      const size = estimateTableFootprint(table.shape, table.capacity, undefined, table.seatingSide);
      return { w: acc.w + size.w, h: acc.h + size.h };
    },
    { w: 0, h: 0 },
  );
  const cell = {
    w: Math.max(6, avg.w / movable.length),
    h: Math.max(6, avg.h / movable.length),
    gap: densityItemGap(density),
  };
  const positions = arrangePositions(movable.length, preset, bounds, cell);
  let cursor = 0;
  const furniture = blueprint.furniture.map((item) => {
    if (item.kind !== 'table' || item.locked) return item;
    const pos = positions[cursor++];
    return pos ? { ...item, x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10 } : item;
  });
  return sanitizeBlueprintLayout({ ...blueprint, furniture });
}
