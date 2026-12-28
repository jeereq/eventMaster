'use client';

import React, { type ComponentProps, Suspense, useMemo, useRef, useCallback, useEffect, useState, forwardRef, useImperativeHandle, memo } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html, ContactShadows, Environment, Sky, Stars } from '@react-three/drei';
import {
  Compass,
  Sparkles,
  Crown,
  DoorOpen,
  Box,
  X,
  ArrowLeft,
  Mic2,
  Martini,
  Disc3,
  UtensilsCrossed,
  Music,
  Star,
  Users,
  Armchair,
  Flower2,
  Square,
  ChevronRight,
  Eye,
  Footprints,
  Clapperboard,
  RotateCw,
  Square as StopIcon,
  Video,
  Map as MapIcon,
  Check,
  Crosshair,
} from '@/components/icons';
import * as THREE from 'three';
import { ActiveScreenTrailerContext, HouseLightsExposure, ScreenTrailerContext, type ScreenTrailerState } from '@/components/room/ScreenTrailer';
import { pickVideoScreens } from '@/lib/screenTrailer';
import { SurfaceMat } from '@/components/room/SurfaceMaterial';
import {
  calculateBlueprintCapacity,
  RoomBuildingSpace,
  RoomLayoutBlueprint,
  RoomWallSegment,
  RoomWallOpening,
  ensureBlueprintDefaults,
  defaultRoomOutline,
  outlinePolygonPoints,
  resolveBlueprintWalls,
  resolveFurnitureSurfaceAt,
  resolveTableColor,
  isBlueprintRoofVisible,
  isBlueprintWallsVisible,
  type ChairType,
  type ChairStyle,
  type SeatMaterial,
  type TableShape,
  type ZoneMaterial,
  type ZoneKind,
  type DoorStyle,
  type AisleStyle,
  type ChandelierFixtureStyle,
  type OpeningMaterial,
  type PodiumStyle,
  type InstrumentStyle,
  type BarStyle,
  isTentVenue,
} from '@/lib/roomLayoutUtils';
import { activeFootprint, storySlabs } from '@/lib/roomBuildingImport';
import type { StairStyle } from '@/lib/roomStairsUtils';
import { resolveDepthAmount } from '@/lib/roomFloorUtils';
import { ceilingChandelierCount, resolveChandelierType } from '@/lib/roomCeilingUtils';
import { wallArtFace, wallArtHeightM } from '@/lib/roomWallArt';
import { WallArtLayer } from '@/components/room/WallArtMeshes';
import { cleanWallBands, clipToWallPieces } from '@/lib/roomWallPaint';
import { SceneLabel, SceneLabelSorter } from '@/components/room/SceneLabel';
import { SeeThroughWall } from '@/components/room/SeeThroughWall';
import { hungOnWall, wallScreen } from '@/lib/roomSeeThroughWalls';
import { isLowTv } from '@/lib/roomVideoLooks';
import { PricingZoneSurface } from '@/components/room/PricingZoneMeshes';
import { LedShowLights, type LedWallFace } from '@/components/room/LedShowMeshes';
import { isLedShowOn, resolveLedShow } from '@/lib/roomLedShow';
import { poolGroundHole, poolLocalToWorld, resolvePoolOptions, resolvePoolShape } from '@/lib/roomPoolDesign';
import { isStoryVisible, resolveActiveStoryId, resolveFoundation, resolveStories, stackViewFocusY, worldElevationForStory } from '@/lib/roomBuildingUtils';
import { getRoomTheme } from '@/lib/roomThemeUtils';
import { getTableSeatPlacement3D, tablePlateSizeMeters } from '@/lib/tablePlanUtils';
import {
  getWallTexture,
  getDoorMaterialProps,
  wallTextureForSurface,
  resolveChairMap,
  resolveFloorMap,
  resolveTableMaterial,
  resolveZoneMaterialMap,
  tintOnMap,
} from '@/lib/roomWebGLMaterials';
import { wantsHdTextures } from '@/lib/roomTextureDetail';
import { createSlownessWatch, resolveLightingEffects, type LightingEffects } from '@/lib/roomDesktopEffects';
import SceneCommandBar, { SCENE_BAR_SURFACE, type SceneCommand } from '@/components/room/SceneCommandBar';
import { FloorReflectorMaterial } from '@/components/room/FloorReflectorMaterial';
import { installShaderGuard } from '@/lib/roomShaderGuard';
import { installLightShading } from '@/lib/roomLightShading';
import { wallPieceGeometry } from '@/lib/roomWallGeometry';
import { cn } from '@/lib/cn';
import { useHideAiFabWhileVisible } from '@/components/landing/useHideAiFabWhileVisible';
import { usePrefersReducedMotion } from '@/lib/prefersReducedMotion';
import {
  CatalogueBuffet,
  CatalogueChair,
  CatalogueColumn,
  CatalogueFlower,
  CatalogueTableStructure,
  ChairDetailContext,
  FurnitureSelectionHalo,
} from '@/components/CatalogueFurnitureMeshes';
import { CatalogueInterstoryStairs } from '@/components/CatalogueStairs';
import { CatalogueBalcony } from '@/components/CatalogueBalcony';
import { CinemaScreenMesh } from '@/components/room/CinemaScreenMesh';
import {
  InflatableScreenMesh,
  LedCurvedWallMesh,
  LedTotemMesh,
  MotorizedScreenMesh,
  TripodScreenMesh,
  TvCartMesh,
  VideoWallMesh,
} from '@/components/room/ScreenModelMeshes';
import { screenThrowM as computeScreenThrowM } from '@/lib/roomScreenThrow';
import {
  AmphitheaterRiser,
  AmphitheaterBankRails,
  type AmphitheaterBankRail,
  RISER_FRONT_OVERHANG_M,
  RISER_TREAD_M,
  riserExtentX,
  EventStage,
  StageFlowerCluster,
  EventZoneSurface,
} from '@/components/CatalogueEventArchitecture';
import {
  AMBIENT_CHANDELIER_MODEL,
  RoomAmbiance,
  CatalogueDoor,
  CatalogueChandelierFixture,
  CatalogueAisle,
} from '@/components/CatalogueAmbiance';
import { RowSeatsLOD } from '@/components/RowSeatsLOD';
import { EXTRA_CENTERPIECES, ExtraCenterpiece, PlaceSetting } from '@/components/room/TablewareMeshes';
import {
  FloralArchMesh,
  TallCenterpiece,
  CurvedPartitionMesh,
  StraightPartitionMesh,
  FloorDecalMesh,
  SquarePedestalMesh,
  GreeneryRunnerMesh,
  CandleClusterMesh,
  EdisonStringLightMesh,
  FountainMesh,
  GazeboMesh,
  DjBoothMesh,
  ScreenMesh,
  WallTvMesh,
  TableMonitorMesh,
  LaptopMesh,
  DesktopPcMesh,
  GabledStageRoof,
  arcTablePoint,
} from '@/components/roomCelebrationMeshes';
import { ConcertInstrumentMesh, EventBarMesh } from '@/components/CataloguePodiumBarMeshes';
import type { BarBack, BarFront, BarMetal, BarStool, BarTop } from '@/lib/roomBarDesign';
import { clampRowSeatCount, rowArcZ, rowCurveFactor } from '@/lib/roomAmphitheaterGeom';
import { detectLayoutClearanceConflicts } from '@/lib/roomLayoutClearance';
import RoomWalkthroughCamera from '@/components/RoomWalkthroughCamera';
import { entranceViewPose } from '@/lib/roomWalkthrough';
import { buildGuestSimulation, type GuestSimulationSettings, type SimulatedGuest } from '@/lib/roomGuestSimulation';
import { GuestAvatars } from '@/components/room/GuestAvatarMeshes';
import RoomMusicPanel, { type RoomMusicPlayback } from '@/components/room/RoomMusicPanel';
import { MusicDanceClock, MusicEmitterPulses, MusicListenerProbe, createMusicListener, type MusicListener } from '@/components/room/RoomMusicScene';
import { SPEAKER_STYLE_SPECS, activeMusicEmitters, availableMusicSourceModes, danceRateForBpm, musicDanceFill, resolveSpeakerStyle, type MusicSourceMode, type SpeakerStyle } from '@/lib/roomMusic';
import { SpeakerMesh } from '@/components/room/SpeakerMeshes';
import GestureFeedback from '@/components/room/GestureFeedback';
import AvatarEyeCamera, { AVATAR_START_PITCH, type AvatarLook } from '@/components/room/AvatarEyeCamera';
import AvatarSeatMap from '@/components/room/AvatarSeatMap';
import AvatarWalkCamera, { startAvatarWalk, type AvatarWalk } from '@/components/room/AvatarWalkCamera';
import AvatarDock, { SceneHint, type AvatarDockAction } from '@/components/room/AvatarDock';
import AvatarWalkPad from '@/components/room/AvatarWalkPad';
import { useRoomWalk } from '@/components/room/useRoomWalk';
import { audienceViewPose, clearOfRisers, isTieredRoom } from '@/lib/roomAudienceView';
import {
  SEAT_VIEW_GRADE_COLORS,
  SEAT_VIEW_GRADE_LABELS,
  seatViewQuality,
  availableAvatarFilters,
  describeAvatarViewer,
  filterAvatarViewers,
  nearestAvatarViewer,
  pickDefaultAvatarViewer,
  randomAvatarViewer,
  stepAvatarViewer,
  wrapAngle,
  yawToward,
  type AvatarViewFilter,
} from '@/lib/roomAvatarView';
import {
  DOLLHOUSE_WALL_CUT_M,
  dollhouseOverviewPose,
  PORTRAIT_ASPECT,
  findRoomSpace,
  listRoomSpaces,
  portraitOverviewPose,
  roomSpaceCameraPose,
  type RoomSpace,
  type RoomSpaceIcon,
} from '@/lib/roomSpaces';
import {
  isPresetIntroView,
  resolveIntroView,
  smallRoomSetback,
  topDownIntroDistance,
  type RoomIntroPresetView,
  type RoomIntroView,
} from '@/lib/roomIntroView';
import RoomShowcasePostProcessing from '@/components/RoomShowcasePostProcessing';
import { LocalRoomEnvironment } from '@/components/room/LocalRoomEnvironment';
import { SceneEconomy } from '@/components/room/SceneEconomy';
import { MAX_SLOW_LEVEL, maxPointLights, resolvePixelRatio, roomLampSlots } from '@/lib/roomRenderLoad';
import { ShiftedClickGuard } from '@/components/room/ShiftedClickGuard';
import { StandRows, standRowStyleKey, type StandRow } from '@/components/room/StandRows';
import { SportFieldMesh, StandMesh } from '@/components/room/StandMeshes';
import { normalizeStand, standTopM, type StandSpec } from '@/lib/roomStands';
import type { SportFieldKind } from '@/lib/roomSportField';
import { PlotMarking } from '@/components/room/PlotMarkingMeshes';
import { useCoarsePointer } from '@/hooks/useIsMobile';
import { FoliageDetailContext } from '@/components/room/BotanyMeshes';
import { LandscapeMesh, OutdoorSurroundingsScene, seedFromId } from '@/components/room/OutdoorLandscapeMeshes';
import { CorridorMesh } from '@/components/room/CorridorMesh';
import { AtelierGlazing, CassettePanels, DoorHandles, Hinges, handleY } from '@/components/room/DoorHardware';
import { MetalMat } from '@/components/room/BathroomMeshes';
import { Architrave, Cornice, Plinth, WallDecorTrim, ARCHITRAVE_W, TRIM_DEFAULT_COLOR } from '@/components/room/WallTrimMeshes';
import { wallTrimHasBaseAndCornice, wallTrimLayout } from '@/lib/roomWallTrim';
import { WindowUnit } from '@/components/room/WindowMeshes';
import { WindowViewContext } from '@/components/room/WindowView';
import { opensOutdoors, resolveWindowView } from '@/lib/roomWindowView';
import { clearEntrancePose } from '@/lib/roomEntranceClearance';
import { NightSky, StringLightPowerContext, TwilightSky } from '@/components/room/NightSky';
import { CeilingDownlights, collectRoomLamps, createLightPlaceStore, LightPlaceContext, RoomLightRig, useInsideRoom } from '@/components/room/RoomLightRig';
import { ceilingDownlights, daylightAccess, isRoofOpenToSky, lampLevel, mergeLamps, resolveLightRig, roofDaylightShare, type RoomLamp } from '@/lib/roomLightRig';

type SurfaceDecor = Pick<
  RoomLayoutBlueprint['fixtures'][number],
  | 'aisleColor' | 'aisleBorderColor' | 'petalColor' | 'petalDensity' | 'lanternSpacingM' | 'surfaceImageTileM'
  | 'corridorWalls' | 'corridorWallHeightM' | 'corridorWallColor' | 'corridorPlinths' | 'corridorSconces' | 'corridorSconceSpacingM'
  | 'hardwareFinish' | 'stringLightStyle' | 'stringLightLayout' | 'stringLightMount' | 'stageRig' | 'stageStairs'
  | 'sofaStyle' | 'backColor' | 'partitionStyle'
  | 'columnMaterial' | 'columnCapital' | 'columnBase' | 'columnHeightM' | 'columnToCeiling' | 'columnTrimColor'
>;
import { CustomElementMesh } from '@/components/room/CustomElementMesh';
import { columnColorApplies, resolveColumnHeightM, type ColumnMaterial, type ColumnShape } from '@/lib/roomColumnStyles';

/** Texture du fût selon la matière ; sans matière choisie, la pierre d’origine. */
function columnMaterialMap(material: ColumnMaterial | undefined): THREE.Texture | null {
  switch (material) {
    case 'marble': return resolveZoneMaterialMap('marble').map;
    case 'travertine': return getWallTexture('travertine').map;
    case 'concrete': return resolveZoneMaterialMap('concrete').map;
    case 'plaster': return getWallTexture('plaster').map;
    case 'wood': return resolveZoneMaterialMap('wood').map;
    case 'metal':
    case 'painted': return null;
    default: return getWallTexture('stone').map;
  }
}
import { DomeRoof, RoofLantern, StyledRoof, TentSidewall } from '@/components/room/RoofMeshes';
import { CofferedCeiling, RooftopEquipment } from '@/components/room/RoofDetails';
import { DanceFloorDressing } from '@/components/room/DanceFloorMeshes';
import { StageRigDressing } from '@/components/room/StageDressing';
import { offsetRing, polygonArea, roofFootprint, skylightWells, type RoofPoint } from '@/lib/roomRoofGeometry';
import type { CustomElementDefinition } from '@/lib/roomCustomElements';
import { VenueEquipmentMesh, isVenueEquipmentKind, venueEquipmentHeight } from '@/components/room/VenueEquipmentMeshes';
import { HomeFurnitureMesh } from '@/components/room/HomeFurnitureMeshes';
import { HOME_FURNITURE_META, type HomeFurnitureStyle, type HomeMetalFinish } from '@/lib/roomHomeFurniture';
import { mixHex, resolveEnvironmentSettings, resolveOutdoorSurroundings, type LandscapeStyle } from '@/lib/roomOutdoorUtils';
import {
  applyEnvironmentLighting,
  ceilingFinishFromRoomType,
  resolveLightingPreset,
  resolveRenderQuality,
  type CeilingFinish,
  type LightingPreset,
  type RenderQuality,
} from '@/lib/roomRenderQuality';
import { environmentMapUrl } from '@/lib/roomEnvironmentMaps';

export type WebGLSelectableKind = 'table' | 'row' | 'zone' | 'fixture' | 'wall' | 'chair';

export interface WebGLSelection {
  kind: WebGLSelectableKind;
  id: string;
  seatIndex?: number;
}

function describeRoomScene(blueprint: RoomLayoutBlueprint): string {
  let tables = 0;
  let rows = 0;
  const seats = calculateBlueprintCapacity(blueprint);
  for (const item of blueprint.furniture) {
    if (item.kind === 'table') tables += 1;
    else if (item.kind === 'row') rows += 1;
  }
  const parts = ['Vue 3D de la salle'];
  if (tables) parts.push(`${tables} table${tables > 1 ? 's' : ''}`);
  if (rows) parts.push(`${rows} rang${rows > 1 ? 's' : ''}`);
  if (seats) parts.push(`${seats} place${seats > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

export type RoomWebGLCaptureApi = {
  capturePng: (scale?: number) => string | null;
  resetCamera?: () => void;
};

interface RoomWebGLViewerProps {
  blueprint: RoomLayoutBlueprint;
  /** Sélection simple ou multiple. */
  selected: WebGLSelection[];
  onSelect: (sel: WebGLSelection | null, opts?: { additive?: boolean }) => void;
  onMoveItem?: (kind: WebGLSelectableKind, id: string, xPct: number, yPct: number) => void;
  onMoveEnd?: () => void;
  /** Redimensionnement d’une zone ou d’un élément fixe par ses poignées (rectangle en %, coin haut-gauche). */
  onResizeItem?: (kind: 'fixture' | 'zone', id: string, rect: { x: number; y: number; w: number; h: number }) => void;
  onResizeEnd?: () => void;
  readOnly?: boolean;
  className?: string;
  wallEditMode?: boolean;
  /**
   * L’hôte superpose sa propre rangée en haut de la vue (boutons de la fiche salle, badge « Mon emplacement ») :
   * les panneaux ancrés en haut descendent sous cette rangée.
   */
  hostTopInset?: boolean;
  /**
   * Vue destinée aux visiteurs : la barre de commandes passe en bas, à portée de pouce, et réunit aussi
   * les réglages de l’hôte (murs, toit), la bascule 2D / 3D et le plein écran.
   */
  sceneControls?: SceneControls;
  /** Bloque orbit / pan pour déplacer le mobilier sans changer la perspective. */
  lockOrbit?: boolean;
  /** La vue s’éloigne de la vue du dessus, ou y revient (l’utilisateur l’a fait tourner). */
  onTiltChange?: (tilted: boolean) => void;
  /** Mode aperçu (marketplace / fiches) : pas de hints d’édition, orbit libre. */
  previewMode?: boolean;
  /** Override qualité (sinon metadata / défaut). */
  renderQuality?: RenderQuality;
  /** Override éclairage (sinon metadata / auto). */
  lightingPreset?: LightingPreset;
  /** Mode présentation (orbit auto, sans labels). */
  presentationMode?: boolean;
  /** Visite guidée : entrée par la porte puis tour de la salle. */
  walkthroughActive?: boolean;
  onWalkthroughProgress?: (label: string, progress01: number) => void;
  onWalkthroughComplete?: () => void;
  /** Places déjà prises (billetterie) — chaises non cliquables. */
  blockedSeats?: Array<{ tableId: string; seatIndex: number }>;
  /** Billetterie cinéma : les places déjà prises ne sont pas dessinées (fauteuil retiré). */
  hideBlockedSeats?: boolean;
  /** Coupe la boucle de rendu (onglet Identité, panneau masqué). */
  paused?: boolean;
  /** Arrivée cinématique de la caméra au premier affichage (désactivée pour les captures). */
  introFlyIn?: boolean;
  /** Perspective de découverte (sinon celle enregistrée sur le plan, « survol » par défaut). */
  introView?: RoomIntroView;
  /** Change de valeur pour rejouer l’arrivée (aperçu depuis l’éditeur). */
  introReplayKey?: number;
  /** Invités simulés (avatars assis, debout et danseurs) ; null ou absent = salle vide. */
  guestSimulation?: GuestSimulationSettings | null;
  /** Quand la musique joue sans invités simulés, des danseurs viennent quand même sur la piste (forfait avec invités 3D). */
  allowMusicDancers?: boolean;
  /** Masque le bouton « Musique » (captures, vignettes). */
  hideMusic?: boolean;
  /** Demande de « vue depuis la place » : la caméra vole jusqu'aux yeux de ce siège (nouvelle `key` = nouveau vol). */
  seatView?: SeatViewRequest | null;
  /** Bouton d'action proposé sur la place regardée (billetterie : « Choisir cette place »). */
  seatActionFor?: AvatarSeatAction;
  /**
   * Le navigateur a retiré le contexte WebGL (mémoire saturée, fréquent sur iPhone au passage en plein écran) :
   * la scène reste noire tant que le parent ne recrée pas la vue ou ne bascule pas sur un aperçu 2D.
   */
  onContextLost?: () => void;
  /** Première image dessinée (salle chargée, matériaux préparés). */
  onReady?: () => void;
}

/** Commandes de l’hôte réunies dans la barre de la scène. */
export interface SceneControls {
  options: SceneCommand[];
  viewToggle?: { is2d: boolean; onChange: (is2d: boolean) => void };
  onFullscreen?: () => void;
  onStartTour?: () => void;
  onStopTour?: () => void;
}

export interface SeatViewRequest {
  tableId: string;
  seatIndex: number;
  key: number;
}

export type AvatarSeatAction = (
  tableId: string,
  seatIndex: number,
) => { label: string; disabled?: boolean; active?: boolean; onAction: () => void } | null;

/** Marcheur qui arrive par l’entrée, sans avoir de place attribuée. */
const NEW_ARRIVAL: Pick<SimulatedGuest, 'sex' | 'scale' | 'y'> = { sex: 'female', scale: 1, y: 0 };

const SPACE_ICONS: Record<RoomSpaceIcon, React.ComponentType<{ className?: string }>> = {
  stage: Mic2,
  bar: Martini,
  dj: Disc3,
  buffet: UtensilsCrossed,
  dance: Music,
  vip: Star,
  honor: Crown,
  tables: Users,
  rows: Armchair,
  entrance: DoorOpen,
  ceremony: Flower2,
  zone: Square,
};

function pctToWorld(xPct: number, yPct: number, widthM: number, heightM: number): [number, number] {
  const x = ((xPct / 100) - 0.5) * widthM;
  const z = ((yPct / 100) - 0.5) * heightM;
  return [x, z];
}

function worldToPct(x: number, z: number, widthM: number, heightM: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(100, ((x / widthM) + 0.5) * 100)),
    y: Math.max(0, Math.min(100, ((z / heightM) + 0.5) * 100)),
  };
}


let ceilingTiles: THREE.CanvasTexture | null = null;

/** Dalle de faux plafond de 60 cm : fibre finement mouchetée, joint creux et rail clair. */
function ceilingTileTexture(): THREE.CanvasTexture {
  if (ceilingTiles) return ceilingTiles;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2f2f0';
    ctx.fillRect(0, 0, size, size);
    // Mouchetis pseudo-aléatoire fixe : même dalle à chaque chargement.
    let seed = 7;
    for (let i = 0; i < 900; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const px = seed % size;
      seed = (seed * 16807) % 2147483647;
      ctx.fillStyle = i % 3 ? 'rgba(120,120,115,0.16)' : 'rgba(80,80,78,0.22)';
      ctx.fillRect(px, seed % size, 1.5, 1.5);
    }
    ctx.strokeStyle = '#8f8f8c';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 0.6, 1 / 0.6);
  tex.anisotropy = 8;
  ceilingTiles = tex;
  return tex;
}

/**
 * Projecteur de face : éclaire la scène depuis la salle. `decay` nul : l'intensité se règle
 * comme celle de la lumière principale, quelle que soit la profondeur de la salle.
 */
function StageFrontLight({ target, position, intensity, angle }: { target: [number, number, number]; position: [number, number, number]; intensity: number; angle: number }) {
  const lightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  useEffect(() => {
    if (lightRef.current && targetRef.current) lightRef.current.target = targetRef.current;
  }, []);
  return (
    <>
      <spotLight ref={lightRef} position={position} intensity={intensity} angle={angle} penumbra={0.7} decay={0} color="#fff1dc" />
      <object3D ref={targetRef} position={target} />
    </>
  );
}

/**
 * Plafond intérieur, sous un toit plat ou à la place du toit quand il n'est pas affiché. Face tournée vers le bas uniquement :
 * vu d'en haut (vue d'ensemble, survol), il est éliminé par le back-face culling et la salle
 * reste ouverte comme une maquette ; à hauteur d'œil, il remplace le vide noir au-dessus des murs.
 * Il ne porte pas d'ombre lui-même : `RoomLightRig` arrête le soleil au plafond quand on est dessous.
 */
function InteriorCeiling({
  widthM,
  heightM,
  y,
  outline,
  color,
  bounce,
  finish = 'paint',
  holes,
}: {
  widthM: number;
  heightM: number;
  y: number;
  finish?: CeilingFinish;
  outline?: RoomLayoutBlueprint['roomOutline'];
  color: string;
  /** Part d'auto-éclairage simulant la lumière renvoyée (faible la nuit). */
  bounce: number;
  /** Puits de lumière du toit. */
  holes?: ReturnType<typeof skylightWells>;
}) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    const pts = outline && outline.shape !== 'rectangle' ? outlinePolygonPoints(outline) : [];
    if (pts.length >= 3) {
      pts.forEach((p, i) => {
        const [wx, wz] = pctToWorld(p.x, p.y, widthM, heightM);
        if (i === 0) shape.moveTo(wx, wz);
        else shape.lineTo(wx, wz);
      });
    } else {
      const hw = widthM / 2;
      const hh = heightM / 2;
      shape.moveTo(-hw, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(hw, hh);
      shape.lineTo(-hw, hh);
    }
    shape.closePath();
    for (const h of holes ?? []) {
      shape.holes.push(new THREE.Path([[h.minX, h.minZ], [h.maxX, h.minZ], [h.maxX, h.maxZ], [h.minX, h.maxZ]].map(([x, z]) => new THREE.Vector2(x, z))));
    }
    // UV en mètres : la dalle de plafond garde sa vraie taille (60 cm) quelle que soit la salle.
    return new THREE.ShapeGeometry(shape);
  }, [outline, widthM, heightM, holes]);
  const tiles = useMemo(() => (finish === 'tiles' ? ceilingTileTexture() : null), [finish]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    // Rotation +π/2 sur X : la normale +Z de la forme pointe vers le bas (−Y), (x, z) restent alignés.
    <mesh geometry={geometry} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} renderOrder={-1}>
      {/* Lumière renvoyée par le sol et les murs (non simulée) : un léger auto-éclairage garde le plafond clair. */}
      <meshStandardMaterial
        key={finish}
        color={finish === 'dark' ? '#26262b' : color}
        map={tiles}
        emissiveMap={tiles}
        roughness={0.95}
        metalness={0}
        side={THREE.FrontSide}
        envMapIntensity={0.6}
        emissive={finish === 'dark' ? '#26262b' : color}
        emissiveIntensity={bounce}
      />
    </mesh>
  );
}

/**
 * Brouillard qui suit le recul de la caméra. Sur un écran étroit (téléphone en portrait),
 * la caméra doit reculer bien plus loin pour cadrer toute la salle : avec un brouillard fixe,
 * le plan entier se noyait dans la couleur du fond et paraissait très sombre.
 * Au-delà du recul de référence (cadrage habituel sur ordinateur), le brouillard recule d'autant.
 */
function CameraRelativeFog({
  color,
  near,
  far,
  referenceDistance,
}: {
  color: string;
  near: number;
  far: number;
  referenceDistance: number;
}) {
  const fogRef = useRef<THREE.Fog>(null);
  useFrame(({ camera }) => {
    const fog = fogRef.current;
    if (!fog) return;
    const shift = Math.max(0, camera.position.length() - referenceDistance);
    fog.near = near + shift;
    fog.far = far + shift;
  });
  return <fog ref={fogRef} attach="fog" args={[color, near, far]} />;
}

/** Profondeur de vue : un stade de 300 m dépasse largement les 200 m d’une salle de réception. */
function CameraRange({ spanM, topM }: { spanM: number; topM: number }) {
  useFrame(({ camera }) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const far = Math.max(200, spanM * 5);
    // Vue du dessus d’un grand lieu, rien n’est proche : avancer le plan de coupe garde la précision
    // de profondeur, et les marches et les nez de gradin ne clignotent pas.
    const above = camera.position.y - topM;
    const near = spanM < 40 || above < 2 ? 0.1 : Math.min(20, above * 0.5);
    if (camera.far === far && Math.abs(camera.near - near) < near * 0.1) return;
    camera.far = far;
    camera.near = near;
    camera.updateProjectionMatrix();
  });
  return null;
}

function sunDiscPosition(x: number, y: number, z: number, spanM: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  const dist = Math.max(95, spanM * 2.2);
  return [(x / len) * dist, (y / len) * dist, (z / len) * dist];
}

function ScenicLights({
  widthM,
  heightM,
  lighting,
  shadowMapSize,
  hasSurroundings = false,
  indoors = null,
}: {
  widthM: number;
  heightM: number;
  lighting: ReturnType<typeof resolveLightingPreset>;
  shadowMapSize: number;
  /** Abords extérieurs actifs : leur terrain remplace le disque de sol uni. */
  hasSurroundings?: boolean;
  /** Salle couverte : la réglette de scène se fixe en haut du mur du fond, sous le plafond. */
  indoors?: { ceilingM: number; backZ: number } | null;
}) {
  const extent = Math.max(widthM, heightM);
  const [sx, sy, sz] = lighting.sunPosition;
  const isNight = lighting.preset === 'night';
  const isDusk = lighting.preset === 'dusk';
  const isDay = lighting.preset === 'day';
  const isDayLike = lighting.showSky && (isDay || isDusk || lighting.preset === 'tent');

  // Réglette LED au sommet du « chevalet » (bord haut / avant de la scène)
  const ledY = Math.min(Math.max(3.2, extent * 0.22), indoors ? indoors.ceilingM - 0.25 : Infinity);
  const ledZ = indoors ? indoors.backZ + 0.3 : -heightM * 0.48;
  const ledTarget: [number, number, number] = [0, 0.15, -heightM * 0.22];
  const ledSpan = Math.min(widthM * 0.55, 6.5);

  return (
    <>
      {isDayLike && isDusk ? (
        <TwilightSky
          top={lighting.skyTop}
          horizon={lighting.skyHorizon}
          mist={lighting.fogColor}
          sun={lighting.sunPosition}
          // Le crépuscule part d'une turbidité de 12, le réglage « Brume » la monte à 14.
          haze={Math.max(0, Math.min(1, (lighting.skyTurbidity - 12) / 2))}
        />
      ) : isDayLike ? (
        <Sky
          distance={450000}
          sunPosition={[sx, sy, sz]}
          turbidity={lighting.skyTurbidity}
          rayleigh={lighting.skyRayleigh}
          mieCoefficient={lighting.skyMie}
          mieDirectionalG={0.72}
        />
      ) : null}

      {isNight && lighting.showSky ? <NightSky top={lighting.skyTop} horizon={lighting.skyHorizon} /> : null}

      {lighting.showStars ? (
        <Stars radius={Math.max(100, extent * 1.4)} depth={60} count={3200} factor={2.6} saturation={0} fade={false} speed={0} />
      ) : null}

      {lighting.showSky && !isNight && !hasSurroundings ? (
        <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[extent * 2.2, 64]} />
          <meshStandardMaterial color={lighting.hemiGround} roughness={0.96} metalness={0} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} />
        </mesh>
      ) : null}

      {lighting.showSky && !isNight ? (
        // Disque solaire loin sur la direction du soleil : taille apparente réaliste, même si on le monte haut.
        <group position={sunDiscPosition(sx, sy, sz, extent)} scale={Math.max(1, (extent * 2.2) / 95)}>
          <mesh>
            <sphereGeometry args={[isDusk ? 2.4 : 1.15, 24, 24]} />
            <meshBasicMaterial color={isDusk ? '#ff7a3d' : '#fff4a8'} fog={false} />
          </mesh>
          <mesh scale={isDusk ? 3.2 : 2.2}>
            <sphereGeometry args={[isDusk ? 2.4 : 1.15, 16, 16]} />
            <meshBasicMaterial
              color={isDusk ? '#ffb27a' : '#fde68a'}
              transparent
              opacity={isDusk ? 0.28 : 0.14}
              depthWrite={false}
              fog={false}
            />
          </mesh>
        </group>
      ) : null}

      {isNight ? (
        <NightLedStrip
          hung={Boolean(indoors)}
          ledY={ledY}
          ledZ={ledZ}
          ledTarget={ledTarget}
          ledSpan={ledSpan}
          heightM={heightM}
          shadowMapSize={shadowMapSize}
        />
      ) : null}
    </>
  );
}

/** Réglette LED au sommet du chevalet, qui éclaire la scène la nuit. */
function NightLedStrip({
  ledY,
  ledZ,
  ledTarget,
  ledSpan,
  heightM,
  shadowMapSize,
  hung,
}: {
  /** Fixée au mur ou au plafond : pas de pied. */
  hung: boolean;
  ledY: number;
  ledZ: number;
  ledTarget: [number, number, number];
  ledSpan: number;
  heightM: number;
  shadowMapSize: number;
}) {
  const spotRef = React.useRef<THREE.SpotLight>(null);
  const targetRef = React.useRef<THREE.Object3D>(null);

  useEffect(() => {
    if (spotRef.current && targetRef.current) {
      spotRef.current.target = targetRef.current;
      spotRef.current.target.updateMatrixWorld();
    }
  }, []);

  return (
    <group>
      <group position={[0, ledY, ledZ]}>
        {hung ? null : (
          <mesh position={[0, -0.55, 0.08]}>
            <boxGeometry args={[0.08, 1.1, 0.08]} />
            <meshStandardMaterial color="#1c1917" roughness={0.7} metalness={0.2} />
          </mesh>
        )}
        <mesh castShadow>
          <boxGeometry args={[ledSpan, 0.06, 0.12]} />
          <meshStandardMaterial color="#111827" roughness={0.45} metalness={0.55} />
        </mesh>
        <mesh position={[0, -0.04, 0.02]}>
          <boxGeometry args={[ledSpan * 0.96, 0.02, 0.04]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive="#e2e8f0"
            emissiveIntensity={2.4}
            roughness={0.3}
            metalness={0.1}
          />
        </mesh>
      </group>

      <spotLight
        ref={spotRef}
        position={[0, ledY - 0.05, ledZ + 0.05]}
        angle={0.32}
        penumbra={0.22}
        intensity={8.5}
        color="#f1f5f9"
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.0002}
        shadow-normalBias={0.03}
        shadow-radius={1.5 * (shadowMapSize / 1024)}
        distance={heightM * 1.4}
        decay={1.75}
      />
      <object3D ref={targetRef} position={ledTarget} />

      <pointLight
        position={[0, ledY - 0.08, ledZ + 0.06]}
        intensity={1.2}
        color="#eef2ff"
        distance={6}
        decay={2}
      />
    </group>
  );
}

/**
 * Chaque rendu React relance le dessin de ces ombres, soit toute la salle redessinée pendant
 * plusieurs images : on ne le permet que si un réglage ou le plan (`plan`) change.
 */
const SteadyContactShadows = memo(function SteadyContactShadows({ plan, ...props }: Omit<ComponentProps<typeof ContactShadows>, 'position' | 'ref'> & { plan: unknown }) {
  void plan;
  return <ContactShadows {...props} position={[0, 0.028, 0]} />;
});

/** Prévient quand l'ordinateur n'arrive pas à suivre : les effets de lumière sont alors coupés. */
function FluidityWatch({ first, onSlow }: { first: boolean; onSlow: (levels: number) => void }) {
  const [watch] = useState(() => createSlownessWatch(first));
  useFrame((_, delta) => {
    const levels = watch.sample(delta);
    if (levels > 0) onSlow(levels);
  });
  return null;
}

function CaptureBridge({
  apiRef,
}: {
  apiRef: React.MutableRefObject<RoomWebGLCaptureApi | null>;
}) {
  const { gl, scene, camera, size } = useThree();
  useEffect(() => {
    apiRef.current = {
      capturePng: (scale = 1) => {
        try {
          const w = Math.max(1, Math.floor(size.width * scale));
          const h = Math.max(1, Math.floor(size.height * scale));
          const prevPr = gl.getPixelRatio();
          gl.setPixelRatio(1);
          gl.setSize(w, h, false);
          gl.render(scene, camera);
          const url = gl.domElement.toDataURL('image/png');
          gl.setPixelRatio(prevPr);
          gl.setSize(size.width, size.height, false);
          gl.render(scene, camera);
          return url;
        } catch {
          return null;
        }
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, camera, gl, scene, size.height, size.width]);
  return null;
}

installShaderGuard();
installLightShading();

const NO_POOL_HOLES: Array<Array<[number, number]>> = [];

function FloorPlane({
  widthM,
  heightM,
  floorType,
  floorImageUrl,
  floorImageFit,
  floorImageTileM,
  floorColor,
  outline,
  onPointerMissed,
  stairHoles = [],
  poolHoles = NO_POOL_HOLES,
  reflections = false,
  reflectionEvery,
  hdTextures = false,
}: {
  /** Texture de sol 2048 px (ordinateur). */
  hdTextures?: boolean;
  /** Bassins de piscine (contours x, z en mètres) : le sol est percé pour laisser voir le bassin creusé. */
  poolHoles?: Array<Array<[number, number]>>;
  /** Vrais reflets de la salle sur les sols brillants (marbre, résine, terrazzo, piste vitrifiée…). */
  reflections?: boolean;
  reflectionEvery?: LightingEffects['reflectionEvery'];
  widthM: number;
  heightM: number;
  floorType?: import('@/lib/roomThemeUtils').FloorType;
  floorImageUrl?: string;
  floorImageFit?: 'cover' | 'tile';
  floorImageTileM?: number;
  floorColor?: string;
  outline?: RoomLayoutBlueprint['roomOutline'];
  onPointerMissed?: () => void;
  stairHoles?: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
}) {
  const mat = useMemo(
    () => resolveFloorMap(floorType, floorImageUrl, widthM, heightM, floorColor, floorImageFit, floorImageTileM, hdTextures),
    [floorType, floorImageUrl, floorImageFit, floorColor, widthM, heightM, floorImageTileM, hdTextures],
  );

  const shapeGeo = useMemo(() => {
    const hasPolygon = outline && outline.shape !== 'rectangle';
    const hasHoles = (stairHoles && stairHoles.length > 0) || poolHoles.length > 0;
    if (!hasPolygon && !hasHoles) return null;

    const shape = new THREE.Shape();
    if (hasPolygon) {
      const pts = outlinePolygonPoints(outline);
      if (pts.length < 3) return null;
      pts.forEach((p, i) => {
        const [wx, wz] = pctToWorld(p.x, p.y, widthM, heightM);
        if (i === 0) shape.moveTo(wx, -wz);
        else shape.lineTo(wx, -wz);
      });
      shape.closePath();
    } else {
      const halfW = widthM / 2;
      const halfH = heightM / 2;
      shape.moveTo(-halfW, halfH);
      shape.lineTo(halfW, halfH);
      shape.lineTo(halfW, -halfH);
      shape.lineTo(-halfW, -halfH);
      shape.closePath();
    }

    for (const ring of poolHoles) {
      shape.holes.push(new THREE.Path(ring.map(([x, z]) => new THREE.Vector2(x, -z))));
    }
    if (hasHoles) {
      for (const h of stairHoles) {
        const hole = new THREE.Path();
        hole.moveTo(h.minX, -h.minZ);
        hole.lineTo(h.maxX, -h.minZ);
        hole.lineTo(h.maxX, -h.maxZ);
        hole.lineTo(h.minX, -h.maxZ);
        hole.closePath();
        shape.holes.push(hole);
      }
    }

    const geo = new THREE.ShapeGeometry(shape);
    // ShapeGeometry place les UV en mètres : on les ramène sur 0–1 comme le plan rectangulaire,
    // sinon la répétition calculée pour la salle entière s'applique à chaque mètre (sol 10× trop fin).
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) / widthM + 0.5, uv.getY(i) / heightM + 0.5);
    }
    uv.needsUpdate = true;
    // Pas de rotation « cuite » : le maillage est tourné, pour que le miroir du sol trouve sa normale.
    return geo;
  }, [outline, widthM, heightM, stairHoles, poolHoles]);

  // Sols brillants seulement : un parquet mat ne reflète pas la salle.
  const glossy = !mat.isPlan && (mat.roughness < 0.35 || mat.clearcoat >= 0.4);

  return (
    <mesh
      geometry={shapeGeo ?? undefined}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.002, 0]}
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        onPointerMissed?.();
      }}
    >
      {!shapeGeo && <planeGeometry args={[widthM, heightM]} />}
      {reflections && glossy ? (
        <FloorReflectorMaterial
          every={reflectionEvery}
          color={mat.color}
          map={mat.map ?? undefined}
          normalMap={mat.normalMap ?? undefined}
          normalScale={mat.normalScale ? new THREE.Vector2(mat.normalScale, mat.normalScale) : undefined}
          roughnessMap={mat.roughnessMap ?? undefined}
          roughness={mat.roughness}
          metalness={mat.metalness}
          // La salle se reflète pour de vrai : on baisse les reflets du décor générique.
          envMapIntensity={mat.envMapIntensity * 0.35}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      ) : (
      <meshPhysicalMaterial
        color={mat.color}
        map={mat.map ?? undefined}
        bumpMap={mat.bumpMap ?? undefined}
        bumpScale={mat.bumpScale || 0}
        normalMap={mat.normalMap ?? undefined}
        normalScale={mat.normalScale ? new THREE.Vector2(mat.normalScale, mat.normalScale) : undefined}
        roughnessMap={mat.roughnessMap ?? undefined}
        roughness={mat.roughness}
        metalness={mat.metalness}
        clearcoat={mat.clearcoat}
        clearcoatRoughness={mat.clearcoat > 0 ? 0.22 : 1}
        envMapIntensity={mat.envMapIntensity}
        polygonOffset
        polygonOffsetFactor={1}
        polygonOffsetUnits={1}
      />
      )}
    </mesh>
  );
}

/** Toits sous lesquels la salle a un plafond plat. */
/**
 * Dans l’éditeur, un plan regardé à la verticale se montre sans son toit, qui voilait les meubles.
 * Une salle à gradins le perd dès qu’on la survole : ses blocs se placent aussi en perspective.
 */
function HiddenFromAbove({ enabled, belowM, children }: { enabled: boolean; belowM: number | null; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    if (group.current) group.current.visible = !enabled || (belowM == null ? camera.getWorldDirection(look).y > -0.985 : camera.position.y < belowM);
  });
  return <group ref={group}>{children}</group>;
}

const FLAT_CEILING_ROOFS: ReadonlySet<string> = new Set(['flat', 'dome', 'skylight']);

function RoofMesh({
  widthM,
  heightM,
  wallHeightM,
  outline,
  color = '#e7e5e4',
  opacity: shownOpacity = 0.55,
  baseElevationM = 0,
  roofStyle = 'flat',
  blueprint,
}: {
  widthM: number;
  heightM: number;
  wallHeightM: number;
  outline?: RoomLayoutBlueprint['roomOutline'];
  color?: string;
  opacity?: number;
  /** Décalage Y (vue empilée : sommet du dernier étage). */
  baseElevationM?: number;
  roofStyle?: import('@/lib/roomLayoutUtils').RoofStyle;
  blueprint?: RoomLayoutBlueprint;
}) {
  const y = baseElevationM + wallHeightM + 0.04;
  // La transparence sert à voir la salle d'en haut ; depuis la salle, un toit est un toit.
  const inside = useInsideRoom();
  const opacity = inside ? 1 : shownOpacity;

  const fixtures = blueprint?.fixtures;
  const stairHoles = useMemo(() => {
    if (!fixtures) return [];
    return fixtures
      .filter((f) => f.kind === 'stairs')
      .map((f) => {
        const [cx, cz] = pctToWorld(f.x + f.w / 2, f.y + f.h / 2, widthM, heightM);
        const wM = (f.w / 100) * widthM;
        const dM = (f.h / 100) * heightM;
        return {
          minX: cx - (wM * 1.06) / 2,
          maxX: cx + (wM * 1.06) / 2,
          minZ: cz - (dM * 1.06) / 2,
          maxZ: cz + (dM * 1.06) / 2,
        };
      });
  }, [fixtures, widthM, heightM]);

  const footprint = useMemo(() => {
    const pts = outline
      ? outlinePolygonPoints(outline).map((p) => {
          const [wx, wz] = pctToWorld(p.x, p.y, widthM, heightM);
          return { x: wx, z: wz };
        })
      : [
          { x: -widthM / 2, z: -heightM / 2 },
          { x: widthM / 2, z: -heightM / 2 },
          { x: widthM / 2, z: heightM / 2 },
          { x: -widthM / 2, z: heightM / 2 },
        ];
    return { pts, fp: roofFootprint(pts) };
  }, [outline, widthM, heightM]);

  const roofShape = useMemo(() => {
    const shape = new THREE.Shape(footprint.pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    // Évidement complet du toit au-dessus de chaque escalier, et sous chaque lanterneau
    for (const h of roofStyle === 'skylight' ? [...stairHoles, ...skylightWells(footprint.pts)] : stairHoles) {
      const hole = new THREE.Path();
      hole.moveTo(h.minX, -h.minZ);
      hole.lineTo(h.maxX, -h.minZ);
      hole.lineTo(h.maxX, -h.maxZ);
      hole.lineTo(h.minX, -h.maxZ);
      hole.closePath();
      shape.holes.push(hole);
    }
    return shape;
  }, [footprint, stairHoles, roofStyle]);

  const roofTop = baseElevationM + wallHeightM;
  const styledProps = {
    footprint: footprint.fp,
    y: roofTop,
    wallHeightM,
    color,
    opacity,
    withLegs: blueprint ? !isBlueprintWallsVisible(blueprint.metadata) : false,
    wallColor: blueprint?.metadata.wallPaintColor,
  };

  if (
    roofStyle === 'tentSwag' ||
    roofStyle === 'pagoda' ||
    roofStyle === 'gabled' ||
    roofStyle === 'glassCanopy' ||
    roofStyle === 'mansard' ||
    roofStyle === 'pergola' ||
    roofStyle === 'fabricStretch' ||
    roofStyle === 'clearTent' ||
    roofStyle === 'barrel' ||
    roofStyle === 'sawtooth'
  ) {
    return <StyledRoof style={roofStyle} props={styledProps} />;
  }

  const bbox = footprint.pts.reduce(
    (b, p) => ({ x0: Math.min(b.x0, p.x), x1: Math.max(b.x1, p.x), z0: Math.min(b.z0, p.z), z1: Math.max(b.z1, p.z) }),
    { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity },
  );
  const bw = bbox.x1 - bbox.x0;
  const bd = bbox.z1 - bbox.z0;
  const center = footprint.fp.kind === 'radial' ? footprint.fp.center : { x: (bbox.x0 + bbox.x1) / 2, z: (bbox.z0 + bbox.z1) / 2 };

  return (
    <group>
      <FlatRoofSlab
        shape={roofShape}
        pts={footprint.pts}
        y={y - 0.04}
        color={color}
        opacity={roofStyle === 'dome' || roofStyle === 'skylight' || roofStyle === 'coffered' ? Math.max(0.85, opacity) : opacity}
        parapetColor={blueprint?.metadata.wallPaintColor ?? '#ece7df'}
      />
      {roofStyle === 'coffered' ? <CofferedCeiling pts={footprint.pts} holes={stairHoles} y={y - 0.04} color={color} /> : null}
      {roofStyle === 'flat' && opacity >= 0.7 ? <RooftopEquipment pts={footprint.pts} holes={stairHoles} y={y + 0.21} /> : null}
      {roofStyle === 'dome' ? (
        <DomeRoof center={center} radius={Math.max(1.2, Math.min(bw, bd) * 0.27)} props={{ ...styledProps, y: y + 0.21 }} />
      ) : null}
      {roofStyle === 'skylight'
        ? skylightWells(footprint.pts).map((h) => (
            <RoofLantern key={h.minX} x={(h.minX + h.maxX) / 2} z={(h.minZ + h.maxZ) / 2} w={h.maxX - h.minX} d={h.maxZ - h.minZ} y={y + 0.21} />
          ))
        : null}
      {/* Chevêtre / acrotère de bordure de trémie de toiture en aluminium */}
      {stairHoles.map((h, i) => {
        const hw = h.maxX - h.minX;
        const hd = h.maxZ - h.minZ;
        const hcx = (h.minX + h.maxX) / 2;
        const hcz = (h.minZ + h.maxZ) / 2;
        return (
          <group key={`roof-curb-${i}`} position={[0, y + 0.21, 0]}>
            <mesh position={[hcx, 0.06, h.minZ]} castShadow>
              <boxGeometry args={[hw, 0.12, 0.05]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[hcx, 0.06, h.maxZ]} castShadow>
              <boxGeometry args={[hw, 0.12, 0.05]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[h.minX, 0.06, hcz]} castShadow>
              <boxGeometry args={[0.05, 0.12, hd]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[h.maxX, 0.06, hcz]} castShadow>
              <boxGeometry args={[0.05, 0.12, hd]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Toiture-terrasse : dalle épaisse découpée au contour (trémies comprises) et acrotère périphérique. */
function FlatRoofSlab({
  shape,
  pts,
  y,
  color,
  opacity,
  parapetColor,
}: {
  shape: THREE.Shape;
  pts: Array<{ x: number; z: number }>;
  y: number;
  color: string;
  opacity: number;
  parapetColor: string;
}) {
  const slab = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }, [shape]);
  const parapet = useMemo(() => {
    const outer = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    const inner = offsetRing(pts, 0.22);
    outer.holes.push(new THREE.Path(inner.map((p) => new THREE.Vector2(p.x, -p.z))));
    const g = new THREE.ExtrudeGeometry(outer, { depth: 0.5, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }, [pts]);
  // Couvertine métallique : déborde de 4 cm de chaque côté de l’acrotère.
  const coping = useMemo(() => {
    const outer = new THREE.Shape(offsetRing(pts, -0.04).map((p) => new THREE.Vector2(p.x, -p.z)));
    outer.holes.push(new THREE.Path(offsetRing(pts, 0.26).map((p) => new THREE.Vector2(p.x, -p.z))));
    const g = new THREE.ExtrudeGeometry(outer, { depth: 0.05, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.5, 0);
    return g;
  }, [pts]);
  const transparent = opacity < 0.97;
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={slab} receiveShadow castShadow={!transparent}>
        <meshStandardMaterial
          color={color}
          roughness={0.92}
          metalness={0.02}
          transparent={transparent}
          opacity={transparent ? opacity : 1}
          depthWrite={!transparent}
        />
      </mesh>
      <mesh geometry={parapet} castShadow receiveShadow>
        <meshStandardMaterial
          color={parapetColor}
          roughness={0.9}
          transparent={transparent}
          opacity={transparent ? Math.min(1, opacity + 0.2) : 1}
          depthWrite={!transparent}
        />
      </mesh>
      <mesh geometry={coping} castShadow={!transparent}>
        <meshStandardMaterial color="#9ca3af" metalness={0.7} roughness={0.35} transparent={transparent} opacity={transparent ? Math.min(1, opacity + 0.25) : 1} depthWrite={!transparent} />
      </mesh>
    </group>
  );
}

/** Garde-corps de sécurité architectural autour de la trémie d'escalier sur le palier d'étage / mezzanine. */
function MezzanineStairVoidRail({
  minX,
  maxX,
  minZ,
  maxZ,
  stairDirection = 0,
}: {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  stairDirection?: number;
}) {
  const railH = 0.94;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  // Côté d'arrivée où l'ouverture reste libre pour le passage
  const guardNorth = stairDirection !== 0;
  const guardSouth = stairDirection !== 180;
  const guardEast = stairDirection !== 90;
  const guardWest = stairDirection !== 270;

  return (
    <group position={[0, 0, 0]}>
      {/* Profilé aluminium noir de bordure de trémie au sol */}
      {guardNorth && (
        <mesh position={[cx, 0.02, minZ]} castShadow>
          <boxGeometry args={[w, 0.04, 0.04]} />
          <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.2} />
        </mesh>
      )}
      {guardSouth && (
        <mesh position={[cx, 0.02, maxZ]} castShadow>
          <boxGeometry args={[w, 0.04, 0.04]} />
          <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.2} />
        </mesh>
      )}
      {guardWest && (
        <mesh position={[minX, 0.02, cz]} castShadow>
          <boxGeometry args={[0.04, 0.04, d]} />
          <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.2} />
        </mesh>
      )}
      {guardEast && (
        <mesh position={[maxX, 0.02, cz]} castShadow>
          <boxGeometry args={[0.04, 0.04, d]} />
          <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.2} />
        </mesh>
      )}

      {/* Panneaux de garde-corps en verre sécurit avec main courante inox */}
      {guardNorth && (
        <group position={[cx, railH / 2, minZ]}>
          <mesh>
            <boxGeometry args={[w * 0.96, railH * 0.85, 0.012]} />
            <meshPhysicalMaterial color="#f8fafc" transmission={0.9} roughness={0.05} transparent opacity={0.3} />
          </mesh>
          <mesh position={[0, railH * 0.46, 0]} castShadow>
            <boxGeometry args={[w * 1.02, 0.035, 0.04]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      )}
      {guardSouth && (
        <group position={[cx, railH / 2, maxZ]}>
          <mesh>
            <boxGeometry args={[w * 0.96, railH * 0.85, 0.012]} />
            <meshPhysicalMaterial color="#f8fafc" transmission={0.9} roughness={0.05} transparent opacity={0.3} />
          </mesh>
          <mesh position={[0, railH * 0.46, 0]} castShadow>
            <boxGeometry args={[w * 1.02, 0.035, 0.04]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      )}
      {guardWest && (
        <group position={[minX, railH / 2, cz]}>
          <mesh>
            <boxGeometry args={[0.012, railH * 0.85, d * 0.96]} />
            <meshPhysicalMaterial color="#f8fafc" transmission={0.9} roughness={0.05} transparent opacity={0.3} />
          </mesh>
          <mesh position={[0, railH * 0.46, 0]} castShadow>
            <boxGeometry args={[0.04, 0.035, d * 1.02]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      )}
      {guardEast && (
        <group position={[maxX, railH / 2, cz]}>
          <mesh>
            <boxGeometry args={[0.012, railH * 0.85, d * 0.96]} />
            <meshPhysicalMaterial color="#f8fafc" transmission={0.9} roughness={0.05} transparent opacity={0.3} />
          </mesh>
          <mesh position={[0, railH * 0.46, 0]} castShadow>
            <boxGeometry args={[0.04, 0.035, d * 1.02]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      )}

      {/* Poteaux d'angle en inox */}
      {[
        [minX, minZ],
        [maxX, minZ],
        [minX, maxZ],
        [maxX, maxZ],
      ].map(([px, pz], pi) => (
        <mesh key={pi} position={[px, railH / 2, pz]} castShadow>
          <boxGeometry args={[0.04, railH, 0.04]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.88} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

/** Dalles d’étages empilés avec trémies d'escalier et garde-corps de mezzanine. */
/** Rectangle centré (plan XZ, z inversé) percé des trémies d’escalier. */
function rectShapeWithHoles(
  halfW: number,
  halfH: number,
  holes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
) {
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, halfH);
  shape.lineTo(halfW, halfH);
  shape.lineTo(halfW, -halfH);
  shape.lineTo(-halfW, -halfH);
  shape.closePath();
  for (const h of holes) {
    const p = new THREE.Path();
    p.moveTo(h.minX, -h.minZ);
    p.lineTo(h.maxX, -h.minZ);
    p.lineTo(h.maxX, -h.maxZ);
    p.lineTo(h.minX, -h.maxZ);
    p.closePath();
    shape.holes.push(p);
  }
  return shape;
}

/** Recule une dalle dans la profondeur : vue de loin, elle passait devant le sol posé 8 mm plus haut. */
const UNDER_FLOOR = { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 } as const;

function StoryStackDecks({
  widthM,
  heightM,
  wallHeightM,
  stories,
  activeStoryId,
  hideLabels,
  blueprint,
}: {
  widthM: number;
  heightM: number;
  wallHeightM: number;
  stories: ReturnType<typeof resolveStories>;
  activeStoryId: string;
  hideLabels?: boolean;
  blueprint: RoomLayoutBlueprint;
}) {
  const slabH = 0.22;
  const colors = ['#e7e5e4', '#d6d3d1', '#c4c0bb', '#b8b2ab', '#a8a29e'];

  const stairHolesByStory = useMemo(() => {
    const holes: Record<
      string,
      Array<{
        minX: number;
        maxX: number;
        minZ: number;
        maxZ: number;
        stairDirection?: number;
      }>
    > = {};

    const stairs = (blueprint.fixtures || []).filter((f) => f.kind === 'stairs');
    for (const f of stairs) {
      const [cx, cz] = pctToWorld(f.x + f.w / 2, f.y + f.h / 2, widthM, heightM);
      const wM = (f.w / 100) * widthM;
      const dM = (f.h / 100) * heightM;
      const hole = {
        minX: cx - (wM * 1.05) / 2,
        maxX: cx + (wM * 1.05) / 2,
        minZ: cz - (dM * 1.05) / 2,
        maxZ: cz + (dM * 1.05) / 2,
        stairDirection: f.stairDirection,
      };

      if (f.connectsToStoryId) {
        if (!holes[f.connectsToStoryId]) holes[f.connectsToStoryId] = [];
        holes[f.connectsToStoryId].push(hole);
      } else {
        const fromId = f.storyId || stories[0]?.id;
        const idx = stories.findIndex((s) => s.id === fromId);
        if (idx >= 0 && idx + 1 < stories.length) {
          const nextId = stories[idx + 1].id;
          if (!holes[nextId]) holes[nextId] = [];
          holes[nextId].push(hole);
        }
      }
    }
    return holes;
  }, [blueprint.fixtures, widthM, heightM, stories]);

  // Dalles percées d’une trémie : calculées pour tous les étages d’un coup
  // (jamais de hook dans la boucle, sinon ajouter un étage fait planter React).
  // Bâtiment posé salle par salle : chaque étage n’a de dalle que sous ses salles.
  const holeGeometries = useMemo(() => {
    const out: Record<string, { slab: THREE.ExtrudeGeometry; surf: THREE.ShapeGeometry; rooms: boolean }> = {};
    stories.forEach((story, index) => {
      const holes = index > 0 ? stairHolesByStory[story.id] || [] : [];
      const rooms = storySlabs(blueprint, story.id);
      if (rooms.length) {
        const shapes = rooms.map((ring) => {
          const shape = new THREE.Shape(ring.map((p) => new THREE.Vector2(p.x - widthM / 2, heightM / 2 - p.y)));
          const [xs, zs] = [ring.map((p) => p.x - widthM / 2), ring.map((p) => p.y - heightM / 2)];
          for (const h of holes) {
            if (h.minX <= Math.min(...xs) || h.maxX >= Math.max(...xs) || h.minZ <= Math.min(...zs) || h.maxZ >= Math.max(...zs)) continue;
            shape.holes.push(new THREE.Path([[h.minX, h.minZ], [h.maxX, h.minZ], [h.maxX, h.maxZ], [h.minX, h.maxZ]].map(([x, z]) => new THREE.Vector2(x, -z))));
          }
          return shape;
        });
        const slab = new THREE.ExtrudeGeometry(shapes, { depth: slabH, bevelEnabled: false });
        slab.rotateX(-Math.PI / 2);
        const surf = new THREE.ShapeGeometry(shapes);
        surf.rotateX(-Math.PI / 2);
        out[story.id] = { slab, surf, rooms: true };
        return;
      }
      if (holes.length === 0) return;
      const slab = new THREE.ExtrudeGeometry(
        rectShapeWithHoles((widthM * 1.02) / 2, (heightM * 1.02) / 2, holes),
        { depth: slabH, bevelEnabled: false },
      );
      slab.rotateX(-Math.PI / 2);
      const surf = new THREE.ShapeGeometry(
        rectShapeWithHoles((widthM * 0.985) / 2, (heightM * 0.985) / 2, holes),
      );
      surf.rotateX(-Math.PI / 2);
      out[story.id] = { slab, surf, rooms: false };
    });
    return out;
  }, [blueprint, stories, stairHolesByStory, widthM, heightM]);

  useEffect(() => () => {
    for (const g of Object.values(holeGeometries)) {
      g.slab.dispose();
      g.surf.dispose();
    }
  }, [holeGeometries]);

  return (
    <group>
      {stories.map((story, index) => {
        const active = story.id === activeStoryId;
        const elev = story.elevationM;
        const next = stories[index + 1];
        const storyClear = next ? Math.max(2.4, next.elevationM - elev - slabH) : wallHeightM;
        const storyHoles = index > 0 ? stairHolesByStory[story.id] || [] : [];

        const slabGeo = holeGeometries[story.id]?.slab ?? null;
        const surfGeo = holeGeometries[story.id]?.surf ?? null;

        return (
          <group key={`stack-${story.id}`} position={[0, elev, 0]}>
            {/* Plancher épais (avec ou sans trémie) */}
            {slabGeo ? (
              <mesh geometry={slabGeo} position={[0, -slabH, 0]} castShadow receiveShadow>
                <meshStandardMaterial
                  color={colors[index % colors.length]}
                  roughness={0.88}
                  metalness={0.04}
                  {...UNDER_FLOOR}
                />
              </mesh>
            ) : (
              <mesh position={[0, -slabH / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[widthM * 1.02, slabH, heightM * 1.02]} />
                <meshStandardMaterial
                  color={colors[index % colors.length]}
                  roughness={0.88}
                  metalness={0.04}
                  {...UNDER_FLOOR}
                />
              </mesh>
            )}

            {/* Surface supérieure (plus claire si étage actif) */}
            {holeGeometries[story.id]?.rooms ? null : surfGeo ? (
              <mesh geometry={surfGeo} position={[0, 0.002, 0]} receiveShadow>
                <meshStandardMaterial
                  color={active ? '#fafaf9' : '#f5f5f4'}
                  roughness={0.82}
                  metalness={0.02}
                  {...UNDER_FLOOR}
                  transparent={!active}
                  opacity={active ? 1 : 0.92}
                />
              </mesh>
            ) : (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
                <planeGeometry args={[widthM * 0.985, heightM * 0.985]} />
                <meshStandardMaterial
                  color={active ? '#fafaf9' : '#f5f5f4'}
                  roughness={0.82}
                  metalness={0.02}
                  {...UNDER_FLOOR}
                  transparent={!active}
                  opacity={active ? 1 : 0.92}
                />
              </mesh>
            )}

            {/* Garde-corps de sécurité de trémie d'étage */}
            {storyHoles.map((h, hi) => (
              <MezzanineStairVoidRail
                key={`void-rail-${hi}`}
                minX={h.minX}
                maxX={h.maxX}
                minZ={h.minZ}
                maxZ={h.maxZ}
                stairDirection={h.stairDirection}
              />
            ))}

            {/* Rebord pour lire la coupe */}
            {holeGeometries[story.id]?.rooms ? null : (
              <mesh position={[0, -slabH / 2, heightM / 2 + 0.02]}>
                <boxGeometry args={[widthM * 1.02, slabH * 0.95, 0.04]} />
                <meshStandardMaterial color={active ? '#4573d2' : '#78716c'} roughness={0.6} metalness={0.15} />
              </mesh>
            )}

            {/* Poteaux d’angle entre cet étage et le suivant */}
            {next && !holeGeometries[story.id]?.rooms ? (
              ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sz]) => (
                <mesh
                  key={`col-${sx}-${sz}`}
                  position={[
                    sx * (widthM / 2 - 0.2),
                    storyClear / 2,
                    sz * (heightM / 2 - 0.2),
                  ]}
                  castShadow
                >
                  <boxGeometry args={[0.18, storyClear, 0.18]} />
                  <meshStandardMaterial color="#a8a29e" roughness={0.75} metalness={0.08} />
                </mesh>
              ))
            ) : null}

            {!hideLabels ? (
              <SceneLabel
                priority={active ? 2 : 1}
                position={[-widthM / 2 - 0.15, Math.min(1.2, storyClear * 0.35), -heightM / 2]}
              >
                <div
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    background: active ? 'rgba(69,115,210,0.92)' : 'rgba(28,25,23,0.78)',
                    color: '#fff',
                    border: active ? '1px solid rgba(255,255,255,0.35)' : '1px solid rgba(255,255,255,0.12)',
                  }}
                >
                  {story.label}
                  <span style={{ opacity: 0.75, fontWeight: 400, marginLeft: 6 }}>
                    {elev.toFixed(1)} m
                  </span>
                </div>
              </SceneLabel>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

/** Découpe le mur en briques autour des ouvertures (trou réel, pas un overlay). */
function wallBricksAroundOpenings(
  length: number,
  wallH: number,
  openings: RoomWallOpening[],
  /** Vue maquette : les ouvertures qui dépassent la coupe restent ouvertes jusqu’en haut. */
  openTop = false,
): { x0: number; x1: number; y0: number; y1: number }[] {
  type Hole = { left: number; right: number; bottom: number; top: number };
  const holes: Hole[] = openings.map((op) => {
    const sill = op.sillM ?? (op.kind === 'door' ? 0 : 0.9);
    const h = Math.min(op.heightM, Math.max(0.3, wallH - sill - 0.05));
    const w = Math.min(op.widthM, length * 0.85);
    const cx = (op.t - 0.5) * length;
    const reachesCut = openTop && sill + op.heightM >= wallH - 0.12;
    return {
      left: Math.max(-length / 2, cx - w / 2),
      right: Math.min(length / 2, cx + w / 2),
      bottom: Math.max(0, sill),
      top: reachesCut ? wallH : Math.min(wallH, sill + h),
    };
  });

  const xs = new Set<number>([-length / 2, length / 2]);
  for (const hole of holes) {
    xs.add(hole.left);
    xs.add(hole.right);
  }
  const xList = [...xs].sort((a, b) => a - b);
  const bricks: { x0: number; x1: number; y0: number; y1: number }[] = [];

  for (let i = 0; i < xList.length - 1; i++) {
    const x0 = xList[i];
    const x1 = xList[i + 1];
    if (x1 - x0 < 0.015) continue;
    const midX = (x0 + x1) / 2;
    const covering = holes.filter((hole) => hole.left < midX && hole.right > midX);
    const ys = new Set<number>([0, wallH]);
    for (const hole of covering) {
      ys.add(hole.bottom);
      ys.add(hole.top);
    }
    const yList = [...ys].sort((a, b) => a - b);
    for (let j = 0; j < yList.length - 1; j++) {
      const y0 = yList[j];
      const y1 = yList[j + 1];
      if (y1 - y0 < 0.015) continue;
      const midY = (y0 + y1) / 2;
      const inHole = covering.some(
        (hole) => hole.bottom < midY && hole.top > midY && hole.left < midX && hole.right > midX,
      );
      if (!inHole) bricks.push({ x0, x1, y0, y1 });
    }
  }
  return bricks;
}

function OpeningMesh({
  opening,
  wallLengthM,
  wallHeightM,
  wallThicknessM,
  inSide = 1,
  wallOrigin,
  wallAngle = 0,
  plainWall = false,
}: {
  opening: RoomWallOpening;
  wallLengthM: number;
  wallHeightM: number;
  wallThicknessM: number;
  /** Face du mur côté pièce (+1 / −1, repère local du mur). */
  inSide?: 1 | -1;
  /** Milieu du mur au sol [x, z] et direction : savoir si la fenêtre donne dehors. */
  wallOrigin: [number, number];
  wallAngle?: number;
  /** Mur sans moulures (paroi vitrée) : l’encadrement prend la couleur du dormant. */
  plainWall?: boolean;
}) {
  const windowView = React.useContext(WindowViewContext);
  const localX = (opening.t - 0.5) * wallLengthM;
  const outside = windowView && opening.kind !== 'door' && opensOutdoors(
    wallOrigin[0] + Math.cos(wallAngle) * localX,
    wallOrigin[1] + Math.sin(wallAngle) * localX,
    Math.sin(wallAngle) * inSide,
    -Math.cos(wallAngle) * inSide,
    windowView.walls,
  ) ? windowView.mood : null;
  const sill = opening.sillM ?? (opening.kind === 'door' ? 0 : 0.9);
  const h = Math.min(opening.heightM, Math.max(0.3, wallHeightM - sill - 0.05));
  const w = Math.min(opening.widthM, wallLengthM * 0.85);
  const isDoor = opening.kind === 'door';
  const style = opening.style;
  const material = opening.material ?? (isDoor ? (style === 'glass' ? 'glass' : 'wood') : 'glass');
  const leafColor = opening.color ?? (isDoor ? '#6b4423' : '#93c5fd');
  const frameColor = opening.frameColor ?? (isDoor ? '#3f2a1a' : '#f1f5f9');
  const thick = wallThicknessM;
  /** Vantail posé dans l’ébrasement, juste en retrait du nu du mur, entre l’huisserie et les chambranles. */
  const faceZ = thick / 2 - 0.04;
  const frameT = 0.055;
  const doorMat = useMemo(
    () => getDoorMaterialProps(material, leafColor),
    [material, leafColor],
  );

  const hardware: HomeMetalFinish = opening.hardwareFinish ?? 'brass';

  /** Vantail d’une porte double : les deux se touchent au milieu, quelle que soit la largeur. */
  const leafW = Math.max(w * 0.46, w / 2 - 0.05);
  const leafMatProps = (() => {
    if (material === 'glass' || style === 'glass') {
      return {
        color: doorMat.color,
        transparent: true,
        opacity: doorMat.opacity ?? 0.5,
        roughness: doorMat.roughness,
        metalness: doorMat.metalness,
        map: undefined as THREE.Texture | undefined,
      };
    }
    return {
      color: doorMat.color,
      transparent: doorMat.transparent ?? false,
      opacity: doorMat.opacity ?? 1,
      roughness: doorMat.roughness,
      metalness: doorMat.metalness,
      map: doorMat.map,
    };
  })();

  const arch = style === 'arch' || style === 'arched';
  const leafH = arch ? h * 0.72 : h;
  const archR = w * 0.48;
  const localY = sill + h / 2 - wallHeightM / 2;
  const leafZ = faceZ + 0.01;
  const panelColor = material === 'wood' || material === 'oak' || material === 'walnut' ? leafColor : '#3f2a1a';

  // Deux panneaux moulurés sur chaque face (avant : deux plaques plates sur une seule face).
  const renderDoorPanels = (leafW: number, leafHeight: number) => (
    <CassettePanels w={leafW} h={leafHeight * 0.98} t={0.055} color={panelColor} cols={1} rows={2} finish="wood" />
  );
  /** Vantail vitré : cadre (montants et traverses) et grande glace, au lieu d’une boîte translucide. */
  const glassLeafFrame = opening.frameColor ?? '#2f2f2f';
  const renderGlassLeaf = (leafW: number, leafHeight: number) => {
    const bar = 0.07;
    return (
      <>
        {([-1, 1] as const).map((s) => (
          <mesh key={`gv${s}`} position={[s * (leafW / 2 - bar / 2), 0, 0]} castShadow>
            <boxGeometry args={[bar, leafHeight, 0.05]} />
            <SurfaceMat color={glassLeafFrame} finish="metal" roughness={0.4} metalness={0.6} />
          </mesh>
        ))}
        {([-1, 1] as const).map((s) => (
          <mesh key={`gh${s}`} position={[0, s * (leafHeight / 2 - (s < 0 ? bar * 0.9 : bar / 2)), 0]} castShadow>
            <boxGeometry args={[leafW - 2 * bar, s < 0 ? bar * 1.8 : bar, 0.05]} />
            <SurfaceMat color={glassLeafFrame} finish="metal" roughness={0.4} metalness={0.6} />
          </mesh>
        ))}
        <mesh>
          <boxGeometry args={[leafW - 2 * bar + 0.01, leafHeight - 2.7 * bar + 0.01, 0.01]} />
          <SurfaceMat color={leafColor === '#6b4423' ? '#e3eef0' : leafColor} finish="glass" opacity={0.12} envMapIntensity={1.1} />
        </mesh>
      </>
    );
  };

  const renderFrenchPanes = (leafW: number, leafHeight: number, z: number) => (
    <>
      {([-0.22, 0.22] as const).map((tx) =>
        ([-0.2, 0.2] as const).map((ty) => (
          <mesh key={`${tx}-${ty}`} position={[leafW * tx, leafHeight * ty, z]}>
            <boxGeometry args={[leafW * 0.28, leafHeight * 0.28, 0.015]} />
            <SurfaceMat color={leafColor} finish="glass" opacity={0.3} />
          </mesh>
        )),
      )}
    </>
  );

  const jambDepth = thick + 0.06;
  const frameMat = {
    color: frameColor,
    roughness: 0.65,
    metalness: material === 'metal' ? 0.7 : 0.05,
  } as const;

  return (
    <group position={[localX, localY, 0]}>
      {isDoor ? (
        <>
          {/* Huisserie : habillage de l’ébrasement (deux montants et une traverse) */}
          {([-1, 1] as const).map((s) => (
            <mesh key={`lining${s}`} position={[s * (w / 2 - frameT / 4), 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[frameT / 2, h, jambDepth - 0.05]} />
              <meshStandardMaterial {...frameMat} />
            </mesh>
          ))}
          <mesh position={[0, h / 2 - frameT / 4, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, frameT / 2, jambDepth - 0.05]} />
            <meshStandardMaterial {...frameMat} />
          </mesh>
          {/* Chambranles moulurés sur les deux faces */}
          {([-1, 1] as const).map((s) => (
            <Architrave key={`arch${s}`} w={w} h={h} z={s * (thick / 2)} side={s} color={opening.frameColor ?? TRIM_DEFAULT_COLOR} />
          ))}
          {/* Seuil */}
          <mesh position={[0, -h / 2 + 0.006, 0]} receiveShadow>
            <boxGeometry args={[w, 0.012, thick + 0.02]} />
            <SurfaceMat color="#8a8178" finish="stone" roughness={0.5} />
          </mesh>
        </>
      ) : (
        <>
          <Architrave w={w} h={h} z={inSide * (thick / 2)} side={inSide} color={plainWall ? frameColor : TRIM_DEFAULT_COLOR} />
          <WindowUnit
            w={w}
            h={h}
            wallThickness={thick}
            inSide={inSide}
            style={style === 'french' || style === 'arched' || style === 'bay' ? style : 'rectangular'}
            frameColor={frameColor}
            glassTint={opening.color && opening.color.toLowerCase() !== '#93c5fd' ? opening.color : '#e3eef0'}
            hardware={opening.hardwareFinish ?? 'chrome'}
            sillToFloor={sill}
            headroom={wallHeightM - sill - h}
            curtains={opening.hasCurtains}
            curtainColor={opening.curtainColor}
            outside={outside}
          />
        </>
      )}

      {arch && isDoor && (
        <mesh position={[0, -h / 2 + leafH + archR * 0.35, leafZ]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[archR, archR, 0.08, 20, 1, false, 0, Math.PI]} />
          <meshStandardMaterial
            color={leafMatProps.color}
            map={leafMatProps.map}
            transparent={leafMatProps.transparent}
            opacity={leafMatProps.opacity}
            roughness={leafMatProps.roughness}
            metalness={leafMatProps.metalness}
          />
        </mesh>
      )}

      {isDoor && (style === 'double' || style === 'frenchDoor') && (
        <>
          {([-1, 1] as const).map((side) => (
            <group key={side} position={[side * (leafW / 2 + 0.006), -h / 2 + leafH / 2, leafZ]}>
              {style === 'double' && material === 'glass' ? (
                renderGlassLeaf(leafW, leafH * 0.98)
              ) : (
                <mesh castShadow>
                  <boxGeometry args={[leafW, leafH * 0.98, 0.055]} />
                  <meshStandardMaterial {...leafMatProps} />
                </mesh>
              )}
              {style === 'frenchDoor' && renderFrenchPanes(leafW, leafH, 0.035)}
              {(style === 'double') && (material === 'wood' || material === 'oak' || material === 'walnut') && (
                renderDoorPanels(leafW, leafH)
              )}
              <DoorHandles x={-side * (leafW / 2 - 0.07)} y={handleY(leafH)} t={0.055} toward={side as 1 | -1} finish={hardware} />
              <Hinges x={side * (leafW / 2 - 0.01)} leafH={leafH * 0.98} t={0.055} finish={hardware} />
            </group>
          ))}
        </>
      )}

      {isDoor && style === 'sliding' && (
        <>
          <mesh position={[-w * 0.12, -h / 2 + leafH / 2, leafZ + 0.02]} castShadow>
            <boxGeometry args={[w * 0.55, leafH * 0.98, 0.045]} />
            <meshStandardMaterial {...leafMatProps} />
          </mesh>
          <mesh position={[w * 0.18, -h / 2 + leafH / 2, leafZ - 0.01]} castShadow>
            <boxGeometry args={[w * 0.55, leafH * 0.98, 0.045]} />
            <meshStandardMaterial
              {...leafMatProps}
              transparent
              opacity={material === 'glass' ? 0.4 : 0.88}
            />
          </mesh>
          <mesh position={[0, h / 2 - 0.04, leafZ]}>
            <boxGeometry args={[w * 0.95, 0.04, 0.06]} />
            <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
          </mesh>
        </>
      )}

      {isDoor && style === 'folding' && (
        <>
          {([-1.5, -0.5, 0.5, 1.5] as const).map((slot) => (
            <mesh
              key={slot}
              position={[slot * w * 0.18, -h / 2 + leafH / 2, leafZ + Math.abs(slot) * 0.008]}
              rotation={[0, slot * 0.08, 0]}
              castShadow
            >
              <boxGeometry args={[w * 0.22, leafH * 0.96, 0.04]} />
              <meshStandardMaterial {...leafMatProps} />
            </mesh>
          ))}
        </>
      )}

      {isDoor && style === 'fireExit' && (
        <group position={[0, -h / 2 + leafH / 2, leafZ]}>
          <mesh castShadow>
            <boxGeometry args={[w * 0.92, leafH * 0.98, 0.05]} />
            <meshStandardMaterial {...leafMatProps} />
          </mesh>
          <mesh position={[0, 0, 0.04]}>
            <boxGeometry args={[w * 0.75, 0.06, 0.03]} />
            <meshStandardMaterial color="#c9a227" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[w * 0.28, 0, 0.05]}>
            <boxGeometry args={[0.08, 0.12, 0.04]} />
            <meshStandardMaterial color="#ef4444" roughness={0.5} />
          </mesh>
        </group>
      )}

      {isDoor && style === 'atelier' && (
        <group position={[0, -h / 2 + leafH / 2, leafZ]}>
          <AtelierGlazing w={w * 0.96} h={leafH * 0.98} t={0.045} cols={3} rows={5} frameColor={opening.color ?? '#1f1f1f'} />
          <DoorHandles x={w * 0.4} y={handleY(leafH)} t={0.045} toward={-1} finish={opening.hardwareFinish ?? 'black'} />
          <Hinges x={-(w * 0.48 - 0.02)} leafH={leafH * 0.98} t={0.045} finish={opening.hardwareFinish ?? 'black'} />
        </group>
      )}

      {isDoor && style === 'cassette' && (
        <group position={[0, -h / 2 + leafH / 2, leafZ]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w * 0.96, leafH * 0.98, 0.05]} />
            <SurfaceMat color={opening.color ?? '#f4f1ea'} finish="lacquer" roughness={0.38} />
          </mesh>
          <CassettePanels w={w * 0.96} h={leafH * 0.98} t={0.05} color={opening.color ?? '#f4f1ea'} />
          <DoorHandles x={w * 0.38} y={handleY(leafH)} t={0.066} toward={-1} finish={hardware} />
          <Hinges x={-(w * 0.48 - 0.01)} leafH={leafH * 0.98} t={0.05} finish={hardware} />
        </group>
      )}

      {isDoor && style !== 'double' && style !== 'frenchDoor' && style !== 'sliding' && style !== 'folding' && style !== 'fireExit' && style !== 'atelier' && style !== 'cassette' && (
        <group position={[0, -h / 2 + leafH / 2, leafZ]} rotation={style === 'pivot' ? [0, 0.35, 0] : [0, 0, 0]}>
          {material === 'glass' || style === 'glass' ? (
            renderGlassLeaf(w * 0.92, leafH * 0.98)
          ) : (
            <mesh castShadow>
              <boxGeometry args={[w * 0.92, leafH * 0.98, 0.055]} />
              <meshStandardMaterial {...leafMatProps} />
            </mesh>
          )}
          {(style === 'panel' || material === 'wood' || material === 'oak' || material === 'walnut') && style !== 'glass' && material !== 'glass' && (
            renderDoorPanels(w * 0.92, leafH)
          )}
          {style !== 'pivot' ? (
            <>
              <DoorHandles x={w * 0.36} y={handleY(leafH)} t={0.055} toward={-1} finish={hardware} />
              <Hinges x={-(w * 0.46 - 0.01)} leafH={leafH * 0.98} t={0.055} finish={hardware} />
            </>
          ) : (
            // Pivot : longue poignée bâton des deux côtés.
            [1, -1].map((face) => (
              <mesh key={face} position={[w * 0.36, 0, face * 0.06]} castShadow>
                <cylinderGeometry args={[0.014, 0.014, Math.min(1.2, leafH * 0.55), 12]} />
                <MetalMat finish={hardware} />
              </mesh>
            ))
          )}
        </group>
      )}

      {isDoor && opening.hasMat !== false && (
        <mesh
          position={[0, -h / 2 - sill + 0.012, faceZ + 0.35]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[Math.max(0.7, w * 0.85), 0.55]} />
          <meshStandardMaterial color={opening.matColor ?? '#1e3a5f'} roughness={0.95} />
        </mesh>
      )}

    </group>
  );
}

function WallMesh({
  wall,
  widthM,
  heightM,
  selected,
  onSelect,
  paintColor,
  fabric = false,
  cutawayM,
  hdTextures = false,
}: {
  /** Texture murale 2048 px (ordinateur). */
  hdTextures?: boolean;
  wall: RoomWallSegment;
  widthM: number;
  heightM: number;
  selected: boolean;
  onSelect: (mods?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => void;
  paintColor?: string;
  /** Tente : paroi en toile PVC au lieu d’une maçonnerie. */
  fabric?: boolean;
  /** Vue maquette : mur coupé à cette hauteur (m), tranche claire visible. */
  cutawayM?: number;
}) {
  const [sx, sz] = pctToWorld(wall.start.x, wall.start.y, widthM, heightM);
  const [ex, ez] = pctToWorld(wall.end.x, wall.end.y, widthM, heightM);
  const dx = ex - sx;
  const dz = ez - sz;
  const length = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  const midX = (sx + ex) / 2;
  const midZ = (sz + ez) / 2;
  const cutaway = typeof cutawayM === 'number' && cutawayM > 0 && cutawayM < wall.heightM;
  const wallH = cutaway ? (cutawayM as number) : wall.heightM;
  const thick = wall.thicknessM;
  const rawOpenings = wall.openings;
  const openings = useMemo(() => {
    const list = rawOpenings ?? [];
    if (!cutaway) return list;
    // Fenêtres hautes au-dessus de la coupe : on ne garde que celles qui commencent sous la tranche.
    return list.filter((op) => (op.sillM ?? (op.kind === 'door' ? 0 : 0.9)) < wallH - 0.25);
  }, [rawOpenings, cutaway, wallH]);

  const mat = useMemo(
    () => wallTextureForSurface(wall.texture, length, wallH, wall.color ?? paintColor, hdTextures),
    [wall.texture, wall.color, paintColor, length, wallH, hdTextures],
  );

  const bricks = useMemo(
    () => wallBricksAroundOpenings(length, wallH, openings, cutaway),
    [length, wallH, openings, cutaway],
  );
  const brickGeometries = useMemo(
    () => bricks.map((brick) => wallPieceGeometry(brick, length, wallH, thick)),
    [bricks, length, wallH, thick],
  );
  useEffect(() => () => brickGeometries.forEach((geo) => geo.dispose()), [brickGeometries]);

  /** Bandes peintes, arrêtées aux ouvertures. */
  const bands = useMemo(
    () => cleanWallBands(wall.bands, wall.heightM).map((band) => {
      const parts = clipToWallPieces({ x0: -length / 2, x1: length / 2, y0: band.fromM, y1: band.toM }, bricks);
      return {
        key: `${band.fromM}-${band.color}`,
        look: wallTextureForSurface(wall.texture, length, wallH, band.color, hdTextures),
        pieces: parts.map((part) => ({ part, geometry: wallPieceGeometry(part, length, wallH, 0.005) })),
      };
    }),
    [wall.bands, wall.heightM, wall.texture, length, wallH, bricks, hdTextures],
  );
  useEffect(() => () => bands.forEach((band) => band.pieces.forEach((p) => p.geometry.dispose())), [bands]);

  /**
   * Face côté pièce : la normale locale +Z du mur pointe vers (−sin a, cos a) ; on garde
   * celle qui regarde le centre de la salle (plinthes, corniche, rideaux, crémones).
   */
  const inSide: 1 | -1 = wall.inner ?? (Math.sin(angle) * midX - Math.cos(angle) * midZ >= 0 ? 1 : -1);
  /** Plinthe interrompue aux portes (chambranles compris). */
  const plinthRuns = useMemo(() => {
    const cuts = openings
      .filter((op) => op.kind === 'door' || (op.sillM ?? 0.9) < 0.12)
      .map((op) => {
        const w = Math.min(op.widthM, length * 0.85);
        const cx = (op.t - 0.5) * length;
        return [cx - w / 2 - ARCHITRAVE_W, cx + w / 2 + ARCHITRAVE_W] as const;
      })
      .sort((a, b) => a[0] - b[0]);
    const runs: Array<[number, number]> = [];
    let x = -length / 2;
    for (const [a, b] of cuts) {
      if (a > x) runs.push([x, Math.min(a, length / 2)]);
      x = Math.max(x, b);
    }
    if (x < length / 2) runs.push([x, length / 2]);
    return runs.filter(([a, b]) => b - a > 0.03);
  }, [openings, length]);
  /** Corniche seulement si aucune ouverture ne monte jusqu’au plafond. */
  const corniceFree = !openings.some((op) => (op.sillM ?? (op.kind === 'door' ? 0 : 0.9)) + op.heightM > wallH - 0.12);
  const trimStyle = wall.trim;
  const baseAndCornice = wallTrimHasBaseAndCornice(trimStyle);
  /** Boiserie, cimaise, cadres ou pilastres : calculés hors des ouvertures, sur la hauteur réelle du mur. */
  const decor = useMemo(
    () => wallTrimLayout(trimStyle, length, cutaway ? wall.heightM : wallH, openings),
    [trimStyle, length, cutaway, wall.heightM, wallH, openings],
  );
  const visibleDecor = useMemo(() => {
    if (!cutaway) return decor;
    // Vue maquette : on ne garde que les pièces sous la tranche de coupe.
    return {
      boxes: decor.boxes.filter((b) => b.y + b.h / 2 <= wallH),
      rails: decor.rails.filter((r) => r.y + 0.03 <= wallH),
    };
  }, [decor, cutaway, wallH]);
  const trimColor = wall.trimColor ?? TRIM_DEFAULT_COLOR;
  const shownArt = useMemo(
    () => (wall.art ?? []).filter((a) => !cutaway || a.frame === 'none' || a.yM + wallArtHeightM(a) / 2 <= wallH),
    [wall.art, cutaway, wallH],
  );

  if (length < 0.05) return null;

  if (fabric) {
    const holes = openings.map((op) => {
      const sill = op.sillM ?? (op.kind === 'door' ? 0 : 0.9);
      const h = Math.min(op.heightM, Math.max(0.3, wallH - sill - 0.05));
      const w = Math.min(op.widthM, length * 0.85);
      const cx = (op.t - 0.5) * length;
      return { kind: op.kind, x0: Math.max(-length / 2, cx - w / 2), x1: Math.min(length / 2, cx + w / 2), y0: Math.max(0, sill), y1: Math.min(wallH, sill + h) };
    });
    return (
      <group
        position={[midX, wallH / 2, midZ]}
        rotation={[0, -angle, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
        }}
      >
        <TentSidewall
          length={length}
          height={wallH}
          panels={bricks}
          holes={holes.filter((h) => h.kind === 'door')}
          color={wall.color ?? '#f7f5f0'}
          selected={selected}
        />
        <TentSidewall length={length} height={wallH} panels={[]} holes={holes.filter((h) => h.kind === 'window')} selected={selected} />
      </group>
    );
  }

  return (
    <group
      position={[midX, wallH / 2, midZ]}
      rotation={[0, -angle, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
      }}
    >
      {bricks.map((brick, idx) => {
        const cx = (brick.x0 + brick.x1) / 2;
        const cy = (brick.y0 + brick.y1) / 2 - wallH / 2;
        return (
          <mesh key={`brick-${idx}`} geometry={brickGeometries[idx]} position={[cx, cy, 0]} castShadow receiveShadow>
            <meshStandardMaterial
              color={selected ? '#c7d2fe' : mat.color}
              map={mat.map}
              bumpMap={mat.bumpMap}
              bumpScale={mat.bumpScale}
              normalMap={mat.normalMap}
              normalScale={mat.normalMap ? new THREE.Vector2(mat.normalScale ?? 0.6, mat.normalScale ?? 0.6) : undefined}
              roughnessMap={mat.roughnessMap}
              roughness={mat.roughness}
              metalness={mat.metalness}
              emissive={selected ? '#312e81' : '#000000'}
              emissiveIntensity={selected ? 0.2 : 0}
              envMapIntensity={0.45}
              polygonOffset
              polygonOffsetFactor={1}
              polygonOffsetUnits={1}
            />
          </mesh>
        );
      })}
      {/* Bandes peintes : même enduit que le mur, dans leur couleur. */}
      {bands.flatMap((band) => band.pieces.map(({ part, geometry }, idx) => (
        <mesh key={`${band.key}-${idx}`} geometry={geometry} position={[(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2 - wallH / 2, inSide * (thick / 2)]} receiveShadow>
          <meshStandardMaterial
            // Mur sélectionné : ses bandes gardent leur teinte, c’est là qu’on les règle.
            color={band.look.color}
            emissive={selected ? '#312e81' : '#000000'}
            emissiveIntensity={selected ? 0.12 : 0}
            map={band.look.map}
            normalMap={band.look.normalMap}
            normalScale={band.look.normalMap ? new THREE.Vector2(band.look.normalScale ?? 0.6, band.look.normalScale ?? 0.6) : undefined}
            roughnessMap={band.look.roughnessMap}
            roughness={band.look.roughness}
            metalness={band.look.metalness}
            envMapIntensity={0.45}
          />
        </mesh>
      )))}
      {/* Plinthes moulurées côté pièce, coupées aux portes */}
      {baseAndCornice
        ? plinthRuns.map(([a, b]) => (
            <Plinth key={`plinth-${a.toFixed(3)}`} x0={a} x1={b} y={-wallH / 2} z={inSide * (thick / 2)} side={inSide} color={trimColor} />
          ))
        : null}
      {visibleDecor.boxes.length || visibleDecor.rails.length ? (
        <WallDecorTrim layout={visibleDecor} y={-wallH / 2} z={inSide * (thick / 2)} side={inSide} color={trimColor} />
      ) : null}
      {cutaway ? (
        /* Tranche de coupe : bande claire sur le dessus du mur, comme une maquette d’architecte. */
        bricks
          .filter((brick) => brick.y1 >= wallH - 0.001)
          .map((brick, idx) => (
            <mesh key={`cut-${idx}`} position={[(brick.x0 + brick.x1) / 2, wallH / 2 + 0.006, 0]}>
              <boxGeometry args={[brick.x1 - brick.x0, 0.012, thick + 0.004]} />
              <meshStandardMaterial
                color={selected ? '#c7d2fe' : '#f5f1ea'}
                roughness={0.95}
                metalness={0}
                emissive="#f5f1ea"
                emissiveIntensity={0.18}
              />
            </mesh>
          ))
      ) : (
        /* Corniche à gorge sous le plafond */
        corniceFree && baseAndCornice ? <Cornice length={length * 0.998} y={wallH / 2} z={inSide * (thick / 2)} side={inSide} color={trimColor} /> : null
      )}
      {openings.filter((op) => !op.bare && (!cutaway || op.kind !== 'door')).map((op) => (
        <OpeningMesh
          key={op.id}
          opening={op}
          wallLengthM={length}
          wallHeightM={wallH}
          wallThicknessM={thick}
          inSide={inSide}
          wallOrigin={[midX, midZ]}
          wallAngle={angle}
          plainWall={trimStyle === 'none'}
        />
      ))}
      {/* Images et graffitis ; en vue maquette, ceux qui tiennent sous la coupe et les fresques, coupées net. */}
      {shownArt.length ? (
        <WallArtLayer
          art={shownArt}
          pieces={bricks}
          lengthM={length}
          wallHeightM={wallH}
          thicknessM={thick}
          inSide={inSide}
        />
      ) : null}
    </group>
  );
}

function RealisticChair(props: {
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  seatColor?: string;
  frameColor?: string;
  imageUrl?: string;
  position: [number, number, number];
  rotationY?: number;
  selected?: boolean;
  muted?: boolean;
}) {
  return <CatalogueChair {...props} />;
}

const PLACE_SETTING_SCALE = 1.9;
/** Distance siège → centre du couvert (m) : 48 cm de dégagement chaise + 20 cm sur le plateau. */
const PLACE_SETTING_REACH_M = 0.68;
/** Au-delà, on arrête de dessiner des chaises (tables géantes de 40+ convives). */
const MAX_TABLE_CHAIRS = 40;

/**
 * Périmètre de sécurité / zone délimitée : potelets chromés et cordons en velours
 * sur le contour (et non une dalle pleine qui masque le sol).
 */
function PerimeterBarrierMesh({ w, d, color, selected }: { w: number; d: number; color?: string; selected: boolean }) {
  const rope = selected ? '#818cf8' : color && color !== '#78716c' ? color : '#7f1d1d';
  const posts = useMemo(() => {
    const pts: Array<[number, number]> = [];
    const perSide = (len: number) => Math.max(1, Math.round(len / 1.8));
    const nx = perSide(w);
    const nz = perSide(d);
    for (let i = 0; i < nx; i += 1) pts.push([-w / 2 + (w * i) / nx, -d / 2]);
    for (let i = 0; i < nz; i += 1) pts.push([w / 2, -d / 2 + (d * i) / nz]);
    for (let i = 0; i < nx; i += 1) pts.push([w / 2 - (w * i) / nx, d / 2]);
    for (let i = 0; i < nz; i += 1) pts.push([-w / 2, d / 2 - (d * i) / nz]);
    return pts;
  }, [w, d]);
  return (
    <group>
      {posts.map(([x, z], i) => {
        const [nx, nz] = posts[(i + 1) % posts.length];
        const len = Math.hypot(nx - x, nz - z);
        const ang = Math.atan2(nz - z, nx - x);
        return (
          <group key={i}>
            <group position={[x, 0, z]}>
              <mesh position={[0, 0.015, 0]} castShadow>
                <cylinderGeometry args={[0.15, 0.16, 0.03, 20]} />
                <SurfaceMat color="#d4d4d8" finish="chrome" />
              </mesh>
              <mesh position={[0, 0.48, 0]} castShadow>
                <cylinderGeometry args={[0.025, 0.025, 0.95, 12]} />
                <SurfaceMat color="#d4d4d8" finish="chrome" />
              </mesh>
              <mesh position={[0, 0.97, 0]} castShadow>
                <sphereGeometry args={[0.04, 12, 10]} />
                <SurfaceMat color="#d4d4d8" finish="chrome" />
              </mesh>
            </group>
            {/* Cordon qui fléchit entre deux potelets */}
            <group position={[(x + nx) / 2, 0.93, (z + nz) / 2]} rotation={[0, -ang, 0]}>
              <mesh>
                <tubeGeometry
                  args={[
                    new THREE.QuadraticBezierCurve3(
                      new THREE.Vector3(-len / 2, 0, 0),
                      new THREE.Vector3(0, -Math.min(0.32, len * 0.12), 0),
                      new THREE.Vector3(len / 2, 0, 0),
                    ),
                    16,
                    0.018,
                    6,
                    false,
                  ]}
                />
                <SurfaceMat color={rope} finish="velvet" />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}

/** Flûte + serviette cocktail pour mange-debout (au lieu d’un couvert d’assiette). */
function StandingTableGlass({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0.4]} receiveShadow>
        <planeGeometry args={[0.12, 0.12]} />
        <meshStandardMaterial color="#fafaf9" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.006, 0]}>
        <cylinderGeometry args={[0.03, 0.032, 0.004, 16]} />
        <SurfaceMat color="#f8fafc" finish="glass" opacity={0.5} />
      </mesh>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.004, 0.004, 0.1, 8]} />
        <SurfaceMat color="#f8fafc" finish="glass" opacity={0.5} />
      </mesh>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.026, 0.018, 0.12, 14, 1, true]} />
        <SurfaceMat color="#f8fafc" finish="glass" opacity={0.42} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.022, 0.017, 0.07, 14]} />
        <meshStandardMaterial color="#f3d98b" roughness={0.2} transparent opacity={0.8} />
      </mesh>
    </group>
  );
}

function TableMesh({
  xPct,
  yPct,
  shape,
  color,
  name,
  capacity,
  chairType,
  chairStyle,
  seatMaterial,
  chairSeatColor,
  chairFrameColor,
  chairImageUrl,
  tableImageUrl,
  tableSurface,
  hasCouverts = false,
  hasCenterpiece = false,
  centerpieceStyle = 'floral',
  couvertStyle = 'classic',
  showcaseTableware = false,
  dressAllTables = false,
  attachedChairs = true,
  rotation,
  elevationM = 0,
  widthM,
  heightM,
  selected,
  selectedSeatIndices = [],
  hiddenSeatIndices = [],
  blockedSeatIndices = [],
  customWidthM,
  customDepthM,
  customRadiusM,
  cornerRadiusM,
  tableBase,
  tableBaseColor,
  seatingSide,
  onSelect,
  onDragStart,
  readOnly,
  hideLabels = false,
}: {
  xPct: number;
  yPct: number;
  shape: TableShape;
  color: string;
  name: string;
  capacity: number;
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  chairSeatColor?: string;
  chairFrameColor?: string;
  chairImageUrl?: string;
  tableImageUrl?: string;
  tableSurface?: import('@/lib/roomLayoutUtils').TableSurfaceStyle;
  hasCouverts?: boolean;
  hasCenterpiece?: boolean;
  centerpieceStyle?: import('@/lib/roomTableware').CenterpieceStyle;
  couvertStyle?: import('@/lib/roomTableware').CouvertStyle;
  showcaseTableware?: boolean;
  dressAllTables?: boolean;
  attachedChairs?: boolean;
  rotation?: number;
  elevationM?: number;
  widthM: number;
  heightM: number;
  selected: boolean;
  selectedSeatIndices?: number[];
  hiddenSeatIndices?: number[];
  customWidthM?: number;
  customDepthM?: number;
  customRadiusM?: number;
  cornerRadiusM?: number;
  tableBase?: import('@/lib/roomLayoutUtils').TableBaseStyle;
  tableBaseColor?: string;
  seatingSide?: import('@/lib/tablePlanUtils').TableSeatingSide;
  onSelect: (mods?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; seatIndex?: number }) => void;
  onDragStart?: (e: ThreeEvent<PointerEvent>) => void;
  readOnly?: boolean;
  hideLabels?: boolean;
  blockedSeatIndices?: number[];
}) {
  const [wx, wz] = pctToWorld(xPct, yPct, widthM, heightM);
  const { gl } = useThree();
  const size = tablePlateSizeMeters(shape, capacity, { customWidthM, customDepthM, customRadiusM }, seatingSide);
  const [plateW, plateD] = size;
  const mat = useMemo(
    () => resolveTableMaterial(shape, color, tableImageUrl, tableSurface, [plateW, plateD]),
    [shape, color, tableImageUrl, tableSurface, plateW, plateD],
  );
  const topY = shape === 'highTop' ? 1.05 : shape === 'cocktail' ? 0.55 : 0.72;
  const isRound = shape === 'round' || shape === 'oval' || shape === 'cocktail' || shape === 'highTop';
  const seatPicked = selectedSeatIndices.length > 0;
  const tableHalo = selected && !seatPicked;
  const hidden = useMemo(() => new Set(hiddenSeatIndices), [hiddenSeatIndices]);
  const blocked = useMemo(() => new Set(blockedSeatIndices), [blockedSeatIndices]);

  const selectTable = (e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
    onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
  };

  return (
    <group position={[wx, elevationM, wz]} rotation={[0, ((rotation ?? 0) * Math.PI) / 180, 0]}>
      <FurnitureSelectionHalo
        width={size[0]}
        depth={size[1]}
        round={isRound}
        selected={tableHalo}
        hovered={selected && seatPicked}
      />
      <group
        onClick={(e) => {
          e.stopPropagation();
          selectTable(e);
        }}
        onPointerDown={(e) => {
          if (readOnly || !onDragStart) return;
          e.stopPropagation();
          selectTable(e);
          onDragStart(e);
          gl.domElement.style.cursor = 'grabbing';
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          gl.domElement.style.cursor = readOnly ? 'pointer' : 'grab';
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = '';
        }}
      >
        <CatalogueTableStructure
          shape={shape}
          size={size}
          topY={topY}
          mat={mat}
          selected={tableHalo}
          cornerRadiusM={cornerRadiusM}
          base={tableBase}
          baseColor={tableBaseColor}
        />
      </group>
      {(hasCouverts || dressAllTables || (selected && showcaseTableware && shape !== 'cocktail' && shape !== 'highTop' && capacity <= 10)) &&
        Array.from({ length: Math.min(capacity, MAX_TABLE_CHAIRS) }).map((_, i) => {
          if (hidden.has(i)) return null;
          if (shape === 'cocktail' || shape === 'highTop') {
            // Table debout : pas d’assiettes, une flûte et une serviette cocktail par invité.
            const n = Math.min(capacity, 8);
            if (i >= n) return null;
            const a = (i / n) * Math.PI * 2 + Math.PI / 4;
            const rr = Math.min(size[0], size[1]) * 0.3;
            return <StandingTableGlass key={`g-${i}`} position={[Math.sin(a) * rr, topY + 0.03, Math.cos(a) * rr]} />;
          }
          // Un couvert devant chaque convive, orienté vers lui, sur le bord du plateau.
          const seat = getTableSeatPlacement3D(shape, capacity, i, size, seatingSide);
          const fx = Math.sin(seat.rotationY);
          const fz = Math.cos(seat.rotationY);
          return (
            <PlaceSetting
              key={`c-${i}`}
              scale={PLACE_SETTING_SCALE}
              style={couvertStyle}
              position={[seat.x + fx * PLACE_SETTING_REACH_M, topY + 0.055, seat.z + fz * PLACE_SETTING_REACH_M]}
              rotationY={seat.rotationY}
            />
          );
        })}
      {(hasCenterpiece || (dressAllTables && shape !== 'cocktail' && shape !== 'highTop' && capacity >= 4) || (selected && showcaseTableware && shape !== 'cocktail' && shape !== 'highTop' && capacity >= 4)) && shape === 'arc' ? (
        // Table en arc : le centre géométrique est dans le vide — on pose trois compositions sur le plateau.
        [0.2, 0.5, 0.8].map((t) => {
          const [px, pz] = arcTablePoint(size, t);
          return (
            <group key={`arc-cp-${t}`} position={[px, topY, pz]}>
              {centerpieceStyle === 'floral' || !centerpieceStyle ? (
                <group scale={0.62}>
                  <TallCenterpiece selected={selected} />
                </group>
              ) : EXTRA_CENTERPIECES.has(centerpieceStyle) ? (
                <group scale={0.7}>
                  <ExtraCenterpiece style={centerpieceStyle} length={0.8} />
                </group>
              ) : (
                <CandleClusterMesh selected={selected} />
              )}
            </group>
          );
        })
      ) : (hasCenterpiece || (dressAllTables && shape !== 'cocktail' && shape !== 'highTop' && capacity >= 4) || (selected && showcaseTableware && shape !== 'cocktail' && shape !== 'highTop' && capacity >= 4)) && (
        <group position={[0, topY, 0]}>
          {centerpieceStyle === 'greeneryRunner' ? (
            <GreeneryRunnerMesh length={Math.max(size[0], size[1]) * 0.72} selected={selected} />
          ) : centerpieceStyle === 'candleCluster' ? (
            <CandleClusterMesh selected={selected} />
          ) : centerpieceStyle && EXTRA_CENTERPIECES.has(centerpieceStyle) ? (
            <ExtraCenterpiece style={centerpieceStyle} length={Math.max(size[0], size[1])} />
          ) : (
            <TallCenterpiece selected={selected} />
          )}
        </group>
      )}
      {attachedChairs !== false && shape !== 'cocktail' && shape !== 'highTop' && Array.from({ length: Math.min(capacity, MAX_TABLE_CHAIRS) }).map((_, i) => {
        if (hidden.has(i)) return null;
        const seat = getTableSeatPlacement3D(shape, capacity, i, size, seatingSide);
        const chairSelected = selectedSeatIndices.includes(i);
        const taken = blocked.has(i);
        return (
          <group
            key={i}
            position={[seat.x, 0, seat.z]}
            onClick={(e) => {
              if (taken) return;
              e.stopPropagation();
              onSelect({
                shiftKey: e.shiftKey,
                metaKey: e.metaKey,
                ctrlKey: e.ctrlKey,
                seatIndex: i,
              });
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onPointerOver={(e) => {
              if (taken) return;
              e.stopPropagation();
              gl.domElement.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              gl.domElement.style.cursor = '';
            }}
          >
            <RealisticChair
              chairType={chairType}
              chairStyle={chairStyle}
              seatMaterial={seatMaterial}
              seatColor={chairSeatColor}
              frameColor={chairFrameColor}
              imageUrl={chairImageUrl}
              position={[0, 0, 0]}
              rotationY={seat.rotationY}
              selected={chairSelected}
              muted={taken}
            />

            {/* Repère 3D spectaculaire au-dessus du siège sélectionné de l'invité */}
            {chairSelected && (
              <group position={[0, 0, 0]}>
                {/* 1. Halo au sol émeraude vif */}
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
                  <ringGeometry args={[0.2, 0.44, 36]} />
                  <meshBasicMaterial color="#34ad7a" transparent opacity={0.92} depthWrite={false} />
                </mesh>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
                  <circleGeometry args={[0.22, 24]} />
                  <meshBasicMaterial color="#2c8f62" transparent opacity={0.45} depthWrite={false} />
                </mesh>

                {/* 2. Faisceau lumineux vertical doux */}
                <mesh position={[0, 0.45, 0]}>
                  <cylinderGeometry args={[0.18, 0.3, 0.9, 24, 1, true]} />
                  <meshBasicMaterial color="#4cce98" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
                </mesh>

                {/* 3. Badge flottant 3D avec flèche pointant sur l'assise */}
                <SceneLabel priority={3} position={[0, 1.05, 0]}>
                  <div className="flex flex-col items-center em-seat-float select-none drop-shadow-xl">
                    <div className="px-3 py-1.5 rounded-full bg-primary-solid text-primary-foreground text-xs font-black whitespace-nowrap shadow-xl border-2 border-white flex items-center gap-1.5 ring-4 ring-primary/40">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping motion-reduce:hidden absolute inline-flex h-full w-full rounded-full bg-white opacity-90"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                      </span>
                      <span>Votre siège n°{i + 1}</span>
                    </div>
                    <div className="w-2.5 h-2.5 rotate-45 bg-primary-solid -mt-1 border-r-2 border-b-2 border-white shadow-xs" />
                  </div>
                </SceneLabel>
              </group>
            )}
          </group>
        );
      })}
      {selected && !hideLabels && (
        <SceneLabel priority={2} position={[0, topY + 0.35, 0]}>
          <div className="px-2.5 py-1 rounded-md bg-foreground/90 text-white text-xs font-bold whitespace-nowrap shadow-md border border-white/20 flex items-center gap-1.5">
            <span className="text-primary-solid font-black">{name}</span>
            {seatPicked ? (
              <span className="text-emerald-400 font-extrabold">· Siège n°{selectedSeatIndices.map((n) => n + 1).join(', ')} (Votre place)</span>
            ) : (
              <span className="text-white/80">· {capacity} pl.</span>
            )}
          </div>
        </SceneLabel>
      )}
    </group>
  );
}

type StairHole = { minX: number; maxX: number; minZ: number; maxZ: number };
const NO_STAIR_HOLES: StairHole[] = [];

/** Salle d’un bâtiment : son propre sol, son nom, et un contour quand on la choisit. Rien ne s’y attrape : on déplace les meubles, pas la salle. */
function BuildingSpaceFloor({ zone, space, widthM, heightM, hdTextures, selected, hideLabels, stairHoles, poolHoles, onPointerMissed }: {
  zone: { x: number; y: number; w: number; h: number; label: string };
  space: RoomBuildingSpace;
  widthM: number;
  heightM: number;
  hdTextures: boolean;
  selected: boolean;
  hideLabels?: boolean;
  stairHoles: StairHole[];
  poolHoles: typeof NO_POOL_HOLES;
  onPointerMissed: () => void;
}) {
  const w = (zone.w / 100) * widthM;
  const d = (zone.h / 100) * heightM;
  const [cx, cz] = pctToWorld(zone.x + zone.w / 2, zone.y + zone.h / 2, widthM, heightM);
  const inRoom = (x: number, z: number) => Math.abs(x - cx) < w / 2 && Math.abs(z - cz) < d / 2;
  // Trémies et bassins percent aussi le sol de la salle.
  const stairs = useMemo(() => stairHoles
    .filter((h) => inRoom(h.minX, h.minZ) && inRoom(h.maxX, h.maxZ))
    .map((h) => ({ minX: h.minX - cx, maxX: h.maxX - cx, minZ: h.minZ - cz, maxZ: h.maxZ - cz })), [stairHoles, cx, cz, w, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const pools = useMemo(() => poolHoles
    .filter((ring) => ring.every(([x, z]) => inRoom(x, z)))
    .map((ring) => ring.map(([x, z]): [number, number] => [x - cx, z - cz])), [poolHoles, cx, cz, w, d]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={[cx, 0.012, cz]}>
      {space.floorType ? (
        <FloorPlane
          widthM={w}
          heightM={d}
          floorType={space.floorType}
          floorColor={space.floorColor}
          hdTextures={hdTextures}
          stairHoles={stairs}
          poolHoles={pools}
          onPointerMissed={onPointerMissed}
        />
      ) : null}
      {selected ? (
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color="#6366f1" transparent opacity={0.16} depthWrite={false} />
        </mesh>
      ) : null}
      {!hideLabels ? (
        <SceneLabel position={[0, 0.22, 0]}>
          <span className="block whitespace-nowrap text-xs font-bold text-background bg-foreground/85 px-1.5 py-0.5 rounded shadow-sm">{zone.label}</span>
        </SceneLabel>
      ) : null}
    </group>
  );
}

function ZoneMesh({
  xPct,
  yPct,
  wPct,
  hPct,
  label,
  material,
  zoneKind,
  color,
  rotation = 0,
  widthM,
  heightM,
  selected,
  onSelect,
  onDragStart,
  readOnly,
  pickable = true,
  hideLabels = false,
  dance,
  ceilingM = 3,
  plotBorder,
  pricing,
  showPricingLabel = true,
  stand,
  sportField,
}: {
  /** Tribune ou gradin : structure en marches, à la place d’un revêtement de sol. */
  stand?: StandSpec;
  sportField?: SportFieldKind;
  plotBorder?: import('@/lib/roomLayoutUtils').PlotBorderStyle;
  /** Zone tarifaire de billetterie : voile coloré + étiquette « nom · prix ». */
  pricing?: { name: string; priceFc: number; rows?: boolean; elevationM?: number };
  /** Étiquette de prix visible même en aperçu (masquée en visite et vue depuis la place). */
  showPricingLabel?: boolean;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  label: string;
  material?: ZoneMaterial;
  zoneKind?: ZoneKind;
  /** Habillage de piste de danse (style, motif LED, monogramme, boule à facettes). */
  dance?: Pick<Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'zone' }>, 'danceStyle' | 'danceLedPattern' | 'danceMonogram' | 'danceMirrorBall'>;
  ceilingM?: number;
  color?: string;
  rotation?: number;
  widthM: number;
  heightM: number;
  selected: boolean;
  onSelect: (mods?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => void;
  onDragStart?: (e: ThreeEvent<PointerEvent>) => void;
  readOnly?: boolean;
  pickable?: boolean;
  hideLabels?: boolean;
}) {
  const w = (wPct / 100) * widthM;
  const h = (hPct / 100) * heightM;
  const [cx, cz] = pctToWorld(xPct + wPct / 2, yPct + hPct / 2, widthM, heightM);
  const mat = useMemo(() => resolveZoneMaterialMap(material), [material]);
  const { gl } = useThree();
  const rot = ((rotation ?? 0) * Math.PI) / 180;
  const isPlot = zoneKind === 'plot';
  const built = Boolean(stand) || Boolean(sportField);
  const lowDetail = useThree((state) => state.size.width < 768);
  const thickness = isPlot || built ? 0 : (mat.thicknessM ?? 0.03);

  if (pricing) {
    return (
      <group position={[cx, 0, cz]} rotation={[0, rot, 0]}>
        <PricingZoneSurface
          w={w}
          h={h}
          color={color}
          name={pricing.name}
          priceFc={pricing.priceFc}
          selected={selected}
          showLabel={showPricingLabel}
          rows={pricing.rows}
          elevationM={pricing.elevationM}
        />
      </group>
    );
  }

  return (
    <group
      position={[cx, thickness / 2, cz]}
      rotation={[0, rot, 0]}
      onClick={(e) => {
        if (!pickable) return;
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
      }}
      onPointerDown={(e) => {
        if (!pickable || readOnly || !onDragStart) return;
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
        onDragStart(e);
        gl.domElement.style.cursor = 'grabbing';
      }}
    >
      {stand ? (
        <StandMesh stand={stand} seatColor={color} selected={selected} lowDetail={lowDetail} />
      ) : sportField ? (
        <SportFieldMesh kind={sportField} color={color} selected={selected} lowDetail={lowDetail} />
      ) : isPlot ? (
        <PlotMarking w={w} h={h} label={label} border={plotBorder} color={color} selected={selected} pickable={pickable} />
      ) : (
        <EventZoneSurface
          w={w}
          h={h}
          thickness={thickness}
          material={material}
          zoneKind={zoneKind}
          color={color}
          selected={selected}
          pickable={pickable}
        />
      )}
      {dance && (dance.danceStyle && dance.danceStyle !== 'classic' || dance.danceMonogram || dance.danceMirrorBall) ? (
        <DanceFloorDressing
          w={w}
          h={h}
          top={thickness / 2}
          style={dance.danceStyle ?? 'classic'}
          pattern={dance.danceLedPattern}
          color={color}
          monogram={dance.danceMonogram}
          mirrorBall={dance.danceMirrorBall}
          ceilingY={ceilingM - thickness / 2}
        />
      ) : null}
      {/* Repère d’orientation : utile en édition, masqué en aperçu et en visite. */}
      {!hideLabels && !isPlot && !built && !material && (
        <mesh position={[0, thickness + 0.04, -h * 0.35]} rotation={[-Math.PI / 2, 0, Math.PI]}>
          <coneGeometry args={[Math.min(w, h) * 0.06, Math.min(w, h) * 0.14, 3]} />
          <meshStandardMaterial color="#fef3c7" emissive="#f59e0b" emissiveIntensity={0.45} />
        </mesh>
      )}
      {!hideLabels && !isPlot && (
        <SceneLabel position={[0, (stand ? standTopM(stand) + 1.4 : thickness) + 0.22, 0]}>
          <span className="block whitespace-nowrap text-xs font-bold text-background bg-foreground/85 px-1.5 py-0.5 rounded shadow-sm">{label}</span>
        </SceneLabel>
      )}
    </group>
  );
}

function FreeChairMesh({
  xPct,
  yPct,
  chairType,
  chairStyle,
  seatMaterial,
  chairSeatColor,
  chairFrameColor,
  chairImageUrl,
  rotation,
  elevationM = 0,
  widthM,
  heightM,
  selected,
  onSelect,
  onDragStart,
  readOnly,
  label,
  hideLabels = false,
}: {
  xPct: number;
  yPct: number;
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  chairSeatColor?: string;
  chairFrameColor?: string;
  chairImageUrl?: string;
  rotation?: number;
  elevationM?: number;
  widthM: number;
  heightM: number;
  selected: boolean;
  onSelect: (mods?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => void;
  onDragStart?: (e: ThreeEvent<PointerEvent>) => void;
  readOnly?: boolean;
  label?: string;
  hideLabels?: boolean;
}) {
  const [wx, wz] = pctToWorld(xPct, yPct, widthM, heightM);
  const { gl } = useThree();
  return (
    <group
      position={[wx, elevationM, wz]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
      }}
      onPointerDown={(e) => {
        if (readOnly || !onDragStart) return;
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
        onDragStart(e);
        gl.domElement.style.cursor = 'grabbing';
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        gl.domElement.style.cursor = readOnly ? 'pointer' : 'grab';
      }}
      onPointerOut={() => {
        gl.domElement.style.cursor = '';
      }}
    >
      <RealisticChair
        chairType={chairType}
        chairStyle={chairStyle}
        seatMaterial={seatMaterial}
        seatColor={chairSeatColor}
        frameColor={chairFrameColor}
        imageUrl={chairImageUrl}
        position={[0, 0, 0]}
        rotationY={((rotation ?? 0) * Math.PI) / 180}
        selected={selected}
      />
      {selected && !hideLabels && (
        <SceneLabel priority={2} position={[0, 1.05, 0]}>
          <span className="block whitespace-nowrap text-xs font-bold bg-primary-solid text-primary-foreground px-1.5 py-0.5 rounded">{label || 'Chaise'}</span>
        </SceneLabel>
      )}
    </group>
  );
}

type DragSession = {
  kind: WebGLSelectableKind;
  id: string;
  /** Position de l’élément quand on l’a saisi. */
  itemX: number;
  itemY: number;
  originX: number;
  originY: number;
};

const DRAG_THRESHOLD_PX = 8;
/** Pente (tangente) au-delà de laquelle la vue n’est plus un plan vu du dessus : environ 14°. */
const TILTED_FROM = 0.25;

const RESIZE_MIN_M = 0.2;
const RESIZE_SNAP_M = 0.05;

/**
 * Poignées de redimensionnement (coins et milieux des côtés) de la zone ou de
 * l'élément fixe sélectionné. Le côté opposé reste en place ; Maj garde les
 * proportions. Les poignées sont détectées à l'écran (avant les clics 3D), pour
 * rester attrapables même devant un meuble.
 */
function ResizeHandles({
  blueprint,
  selection,
  widthM,
  heightM,
  onResize,
  onEnd,
  orbitControlsRef,
}: {
  blueprint: RoomLayoutBlueprint;
  selection: WebGLSelection;
  widthM: number;
  heightM: number;
  onResize: (kind: 'fixture' | 'zone', id: string, rect: { x: number; y: number; w: number; h: number }) => void;
  onEnd: () => void;
  orbitControlsRef?: React.MutableRefObject<{ enabled?: boolean } | null>;
}) {
  const { camera, gl } = useThree();
  const onResizeRef = useRef(onResize);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onResizeRef.current = onResize;
    onEndRef.current = onEnd;
  });
  const kind = selection.kind === 'fixture' ? 'fixture' : selection.kind === 'zone' ? 'zone' : null;
  const item = kind === 'fixture'
    ? blueprint.fixtures.find((f) => f.id === selection.id)
    : kind === 'zone'
      ? blueprint.furniture.find((f) => f.kind === 'zone' && f.id === selection.id) as Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'zone' }> | undefined
      : undefined;
  const locked = Boolean(item && 'locked' in item && (item as { locked?: boolean }).locked);
  const geom = useMemo(() => {
    // Une salle de bâtiment suit ses murs : pas de poignées qui en détacheraient le sol.
    if (!item || !kind || ('space' in item && item.space)) return null;
    const w = (item.w / 100) * widthM;
    const d = (item.h / 100) * heightM;
    const [cx, cz] = pctToWorld(item.x + item.w / 2, item.y + item.h / 2, widthM, heightM);
    const rot = ((item.rotation ?? 0) * Math.PI) / 180;
    const top = kind === 'fixture' ? Math.min(1.2, Math.max(0.05, (item as { heightM?: number }).heightM ?? 0.05)) : 0.06;
    const y = worldElevationForStory(blueprint, item.storyId) + top + 0.02;
    const handles: Array<{ sx: number; sz: number; x: number; z: number }> = [];
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        if (sx === 0 && sz === 0) continue;
        const lx = (sx * w) / 2;
        const lz = (sz * d) / 2;
        handles.push({ sx, sz, x: cx + lx * Math.cos(rot) + lz * Math.sin(rot), z: cz - lx * Math.sin(rot) + lz * Math.cos(rot) });
      }
    }
    return { w, d, cx, cz, rot, y, handles };
  }, [item, kind, widthM, heightM, blueprint]);

  const [active, setActive] = useState<{ sx: number; sz: number } | null>(null);
  const geomRef = useRef(geom);
  useEffect(() => {
    if (!active) geomRef.current = geom;
  }, [geom, active]);

  // Détection des poignées à l'écran, avant les gestes 3D (déplacement, orbite).
  useEffect(() => {
    if (!geom || !kind || !item || locked) return;
    const el = gl.domElement;
    const v = new THREE.Vector3();
    const pick = (e: PointerEvent) => {
      const g = geomRef.current;
      if (!g) return null;
      const rect = el.getBoundingClientRect();
      let best: { sx: number; sz: number } | null = null;
      let bestDist = 16;
      for (const h of g.handles) {
        v.set(h.x, g.y, h.z).project(camera);
        if (v.z > 1) continue;
        const px = rect.left + ((v.x + 1) / 2) * rect.width;
        const py = rect.top + ((1 - v.y) / 2) * rect.height;
        const dist = Math.hypot(px - e.clientX, py - e.clientY);
        if (dist < bestDist) {
          bestDist = dist;
          best = { sx: h.sx, sz: h.sz };
        }
      }
      return best;
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const hit = pick(e);
      if (!hit) return;
      e.stopPropagation();
      e.preventDefault();
      const ctrl = orbitControlsRef?.current;
      if (ctrl) ctrl.enabled = false;
      setActive(hit);
    };
    const onHover = (e: PointerEvent) => {
      if (active) return;
      const hit = pick(e);
      if (hit) el.style.cursor = hit.sx !== 0 && hit.sz !== 0 ? 'nwse-resize' : hit.sx !== 0 ? 'ew-resize' : 'ns-resize';
      else if (el.style.cursor.endsWith('-resize')) el.style.cursor = '';
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onHover);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onHover);
    };
  }, [geom, kind, item, locked, gl, camera, orbitControlsRef, active]);

  // Glissé d'une poignée : projection sur le plan du sol, côté opposé fixe.
  useEffect(() => {
    if (!active || !kind || !item) return;
    const g = geomRef.current;
    if (!g) return;
    const id = item.id;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -g.y);
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const cos = Math.cos(g.rot);
    const sin = Math.sin(g.rot);
    const anchorX = (-active.sx * g.w) / 2;
    const anchorZ = (-active.sz * g.d) / 2;
    const snapM = (m: number) => Math.max(RESIZE_MIN_M, Math.round(m / RESIZE_SNAP_M) * RESIZE_SNAP_M);
    const onMove = (e: PointerEvent) => {
      e.preventDefault();
      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(plane, hit)) return;
      const dx = hit.x - g.cx;
      const dz = hit.z - g.cz;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      let w = active.sx !== 0 ? snapM(active.sx * (lx - anchorX)) : g.w;
      let d = active.sz !== 0 ? snapM(active.sz * (lz - anchorZ)) : g.d;
      if (e.shiftKey && active.sx !== 0 && active.sz !== 0) {
        const k = Math.max(w / g.w, d / g.d);
        w = Math.max(RESIZE_MIN_M, g.w * k);
        d = Math.max(RESIZE_MIN_M, g.d * k);
      }
      w = Math.min(w, widthM);
      d = Math.min(d, heightM);
      const lcx = active.sx !== 0 ? anchorX + (active.sx * w) / 2 : 0;
      const lcz = active.sz !== 0 ? anchorZ + (active.sz * d) / 2 : 0;
      const wx = g.cx + lcx * cos + lcz * sin;
      const wz = g.cz - lcx * sin + lcz * cos;
      const wPct = (w / widthM) * 100;
      const hPct = (d / heightM) * 100;
      const centre = { x: ((wx / widthM) + 0.5) * 100, y: ((wz / heightM) + 0.5) * 100 };
      onResizeRef.current(kind, id, {
        x: Math.round((centre.x - wPct / 2) * 100) / 100,
        y: Math.round((centre.y - hPct / 2) * 100) / 100,
        w: Math.round(wPct * 100) / 100,
        h: Math.round(hPct * 100) / 100,
      });
    };
    const finish = () => {
      const ctrl = orbitControlsRef?.current;
      if (ctrl) ctrl.enabled = true;
      gl.domElement.style.cursor = '';
      setActive(null);
      onEndRef.current();
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
    // La session garde la géométrie de départ : pas de relance pendant le glissé.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  if (!geom || locked) return null;
  const size = Math.min(0.3, Math.max(0.12, Math.max(widthM, heightM) * 0.011));
  return (
    <group name="resize-handles">
      {geom.handles.map((h) => {
        const corner = h.sx !== 0 && h.sz !== 0;
        const on = active && active.sx === h.sx && active.sz === h.sz;
        return (
          <group key={`${h.sx}:${h.sz}`} position={[h.x, geom.y, h.z]} rotation={[0, geom.rot, 0]}>
            <mesh renderOrder={1000} raycast={() => null}>
              <boxGeometry args={[size * 1.35, size * 0.3, size * 1.35]} />
              <meshBasicMaterial color={on ? '#facc15' : '#166534'} depthTest={false} transparent opacity={0.95} />
            </mesh>
            <mesh renderOrder={1001} position={[0, size * 0.02, 0]} raycast={() => null}>
              <boxGeometry args={[corner ? size : size * 0.8, size * 0.32, corner ? size : size * 0.8]} />
              <meshBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.98} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function DragPlane({
  session,
  widthM,
  heightM,
  onDrag,
  onEnd,
  orbitControlsRef,
}: {
  session: DragSession | null;
  widthM: number;
  heightM: number;
  onDrag: (xPct: number, yPct: number) => void;
  onEnd: () => void;
  orbitControlsRef?: React.MutableRefObject<{ enabled?: boolean } | null>;
}) {
  const { camera, gl } = useThree();
  const onDragRef = useRef(onDrag);
  const onEndRef = useRef(onEnd);
  onDragRef.current = onDrag;
  onEndRef.current = onEnd;

  useEffect(() => {
    if (!session) return;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    let live = false;
    // On suit le chemin du pointeur sur le sol, pas l’endroit touché : un fauteuil de balcon ne saute pas
    // de sa hauteur, et la barre d’outils peut apparaître sans décaler le meuble.
    let base: { x: number; y: number } | null = null;
    const originX = session.originX;
    const originY = session.originY;

    const project = (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return null;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(plane, hit)) return null;
      return worldToPct(hit.x, hit.z, widthM, heightM);
    };

    const onMove = (e: PointerEvent) => {
      if (!live) {
        const dist = Math.hypot(e.clientX - originX, e.clientY - originY);
        if (dist < DRAG_THRESHOLD_PX) return;
        live = true;
      }
      e.preventDefault();
      base ??= project(originX, originY);
      const next = project(e.clientX, e.clientY);
      if (next && base) onDragRef.current(session.itemX + next.x - base.x, session.itemY + next.y - base.y);
    };

    const finish = () => {
      const ctrl = orbitControlsRef?.current;
      if (ctrl) ctrl.enabled = true;
      gl.domElement.style.cursor = '';
      onEndRef.current();
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, [session, camera, gl, widthM, heightM, orbitControlsRef]);

  return null;
}

function FixtureMesh({
  xPct,
  yPct,
  wPct,
  hPct,
  rotation = 0,
  kind,
  label,
  imageUrl,
  color,
  material,
  podiumHeightM,
  steps,
  hasCouverts,
  stairDirection = 0,
  stairStyle,
  balconySide,
  columnShape,
  doorStyle,
  doorSwing,
  hasMat,
  matColor,
  openingMaterial,
  frameColor,
  aisleStyle,
  hasGoldBorder,
  hasSideLanterns,
  hasPetals,
  surfaceDecor,
  chandelierStyle,
  ceilingM = 3,
  lightWarmth,
  stageShape,
  decalKind,
  pedestalStyle,
  stageRoof,
  podiumStyle,
  instrumentStyle,
  instrumentFinish,
  barStyle,
  speakerStyle,
  barFront,
  barTop,
  barBack,
  barStool,
  barMetal,
  landscapeStyle,
  homeStyle,
  homeMetalFinish,
  garden,
  poolShape,
  pool,
  poolSunken,
  customElement,
  flowerType,
  fixtureId,
  screenKind,
  screenRatio,
  screenElevationM,
  screenTiltDeg,
  screenPowered,
  screenFrameColor,
  screenContent,
  screenThrowM,
  imageCrop,
  surfaceElevationM = 0,
  widthM,
  roomDepthM,
  selected,
  onSelect,
  onDragStart,
  readOnly,
  pickable = true,
  hideLabels = false,
}: {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  rotation?: number;
  kind: string;
  label?: string;
  imageUrl?: string;
  color?: string;
  material?: ZoneMaterial;
  podiumHeightM?: number;
  steps?: number;
  hasCouverts?: boolean;
  stairDirection?: 0 | 90 | 180 | 270;
  stairStyle?: StairStyle;
  balconySide?: 'north' | 'south' | 'east' | 'west';
  columnShape?: ColumnShape;
  doorStyle?: DoorStyle;
  doorSwing?: 'left' | 'right' | 'double' | 'sliding' | 'arch';
  hasMat?: boolean;
  matColor?: string;
  openingMaterial?: OpeningMaterial;
  frameColor?: string;
  aisleStyle?: AisleStyle;
  hasGoldBorder?: boolean;
  hasSideLanterns?: boolean;
  hasPetals?: boolean;
  /** Réglages fins d’allée et de couloir (couleurs, pétales, lanternes, murs…). */
  surfaceDecor?: SurfaceDecor;
  chandelierStyle?: ChandelierFixtureStyle;
  /** Hauteur sous plafond (lustres suspendus). */
  ceilingM?: number;
  lightWarmth?: 'warm' | 'candle' | 'neutral' | 'gold' | 'rose' | 'night' | 'golden' | 'cool';
  stageShape?: 'rect' | 'semiCircle';
  decalKind?: 'rose' | 'butterfly' | 'custom' | 'path';
  pedestalStyle?: 'squareWhite' | 'columnGold';
  stageRoof?: 'none' | 'gabled';
  podiumStyle?: PodiumStyle;
  instrumentStyle?: InstrumentStyle;
  instrumentFinish?: string;
  barStyle?: BarStyle;
  speakerStyle?: SpeakerStyle;
  barFront?: BarFront;
  barTop?: BarTop;
  barBack?: BarBack;
  barStool?: BarStool;
  barMetal?: BarMetal;
  landscapeStyle?: LandscapeStyle;
  homeStyle?: HomeFurnitureStyle;
  homeMetalFinish?: HomeMetalFinish;
  garden?: RoomLayoutBlueprint['fixtures'][number]['garden'];
  poolShape?: import('@/lib/roomOutdoorUtils').PoolShape;
  pool?: Partial<import('@/lib/roomPoolDesign').PoolOptions>;
  poolSunken?: boolean;
  customElement?: CustomElementDefinition;
  flowerType?: string;
  fixtureId?: string;
  screenKind?: import('@/lib/roomLayoutUtils').ScreenKind;
  screenRatio?: import('@/lib/roomLayoutUtils').ScreenRatio;
  screenElevationM?: number;
  screenTiltDeg?: number;
  screenPowered?: boolean;
  screenFrameColor?: string;
  screenContent?: import('@/lib/roomLayoutUtils').ScreenContent;
  /** Grand écran de cinéma : distance jusqu'au mur d'en face (cabine de projection). */
  screenThrowM?: number;
  /** Recadrage de l'image personnalisée (écrans : zone affichée sur la dalle). */
  imageCrop?: import('@/lib/roomLayoutUtils').ImageCropRect;
  surfaceElevationM?: number;
  widthM: number;
  roomDepthM: number;
  selected: boolean;
  onSelect: (mods?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => void;
  onDragStart?: (e: ThreeEvent<PointerEvent>) => void;
  readOnly?: boolean;
  pickable?: boolean;
  hideLabels?: boolean;
}) {
  const w = (wPct / 100) * widthM;
  const d = (hPct / 100) * roomDepthM;
  const [cx, cz] = pctToWorld(xPct + wPct / 2, yPct + hPct / 2, widthM, roomDepthM);
  const podiumH = podiumHeightM ?? (kind === 'podium' ? 0.6 : kind === 'stage' ? 0.45 : 0.35);
  const stepCount = Math.max(1, Math.min(4, steps ?? (kind === 'podium' ? 2 : 1)));
  const height =
    kind === 'stage' || kind === 'podium' || kind === 'stairs' ? podiumH :
    kind === 'balcony' ? 0.12 :
    kind === 'column' || kind === 'pillar' ? resolveColumnHeightM(surfaceDecor ?? {}, ceilingM) :
    kind === 'flower' ? 0.7 :
    kind === 'arch' ? 2.2 :
    kind === 'partition' ? 0.92 :
    kind === 'pedestal' ? Math.max(0.7, podiumHeightM ?? 1.15) :
    kind === 'stringLight' ? Math.max(2.4, podiumHeightM ?? 3.4) :
    kind === 'fountain' ? 1.2 :
    kind === 'gazebo' ? Math.max(2.4, podiumHeightM ?? 3.2) :
    kind === 'djBooth' ? 1.1 :
    kind === 'speaker' ? SPEAKER_STYLE_SPECS[resolveSpeakerStyle(speakerStyle)].heightM :
    kind === 'screen' ? Math.max(1.4, podiumHeightM ?? 2.4) :
    kind === 'instrument' ? Math.max(0.7, podiumHeightM ?? 0.95) :
    kind === 'bar' ? Math.max(0.95, podiumHeightM ?? 1.15) :
    kind === 'decal' ? 0.02 :
    kind === 'carpet' ? 0.06 :
    kind === 'buffet' ? 0.9 :
    isVenueEquipmentKind(kind) ? venueEquipmentHeight(kind) :
    kind === 'homeFurniture' ? HOME_FURNITURE_META[homeStyle ?? 'bed']?.heightM ?? 1 :
    0.35;
  const stairSteps = Math.max(3, Math.min(24, steps ?? (kind === 'stairs' ? 6 : 1)));
  // Vidéo des écrans (bande-annonce de la séance, clip de la musique) : seuls les écrans désignés la reçoivent.
  const screenTrailer = React.useContext(ScreenTrailerContext);
  const activeTrailer = kind === 'screen' && screenTrailer && fixtureId != null && screenTrailer.targetFixtureIds.includes(fixtureId) ? screenTrailer : null;


  const map = useMemo(() => {
    if (imageUrl) return resolveChairMap(imageUrl);
    if (kind === 'carpet') return resolveZoneMaterialMap(material ?? 'carpet').map;
    if (kind === 'buffet' || kind === 'bar') return resolveZoneMaterialMap(material ?? 'wood').map;
    if (kind === 'stage' || kind === 'podium' || kind === 'stairs') return resolveZoneMaterialMap(material ?? 'wood').map;
    if (kind === 'column' || kind === 'pillar') return columnMaterialMap(surfaceDecor?.columnMaterial);
    if (kind === 'perimeter') return getWallTexture('concrete').map;
    return null;
  }, [imageUrl, kind, material, surfaceDecor?.columnMaterial]);

  const baseColor =
    color ??
    (kind === 'stage' || kind === 'podium'
      ? '#b45309'
      : kind === 'stairs'
        ? '#a8a29e'
      : kind === 'balcony'
        ? '#d6d3d1'
      : kind === 'buffet'
        ? '#8b6914'
      : kind === 'bar'
        ? '#4a3728'
      : kind === 'instrument'
        ? '#171717'
        : kind === 'flower' || kind === 'arch' || kind === 'pedestal'
          ? '#f4e8e4'
        : kind === 'partition' || kind === 'decal'
          ? '#c4a4a4'
          : kind === 'entrance'
            ? '#2c8f62'
            : kind === 'aisle'
              ? '#e7e5e4'
              : kind === 'corridor'
                ? '#d6d3d1'
              : '#78716c');

  const { gl } = useThree();

  return (
    <group
      position={[cx, surfaceElevationM, cz]}
      rotation={[0, ((rotation ?? 0) * Math.PI) / 180, 0]}
      onClick={(e) => {
        if (!pickable) return;
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
      }}
      onPointerDown={(e) => {
        if (!pickable || readOnly || !onDragStart) return;
        e.stopPropagation();
        onSelect({ shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
        onDragStart(e);
        gl.domElement.style.cursor = 'grabbing';
      }}
    >
      {kind === 'column' || kind === 'pillar' ? (
        <CatalogueColumn
          w={w}
          d={d}
          height={height}
          map={map}
          selected={selected}
          pickable={pickable}
          shape={columnShape}
          capital={surfaceDecor?.columnCapital}
          base={surfaceDecor?.columnBase}
          color={columnColorApplies({ columnMaterial: surfaceDecor?.columnMaterial, color }) ? color : undefined}
          trimColor={surfaceDecor?.columnTrimColor}
          metalness={surfaceDecor?.columnMaterial === 'metal' ? 0.85 : surfaceDecor?.columnMaterial === 'marble' ? 0.08 : 0.05}
          roughness={
            surfaceDecor?.columnMaterial === 'metal' ? 0.32
              : surfaceDecor?.columnMaterial === 'marble' ? 0.25
                : surfaceDecor?.columnMaterial === 'painted' ? 0.6
                  : 0.82
          }
        />
      ) : kind === 'flower' ? (
        <CatalogueFlower
          w={w}
          d={d}
          height={height}
          color={baseColor}
          selected={selected}
          map={map}
          flowerType={flowerType}
        />
      ) : kind === 'arch' ? (
        <FloralArchMesh w={w} d={d} color={baseColor} selected={selected} />
      ) : kind === 'partition' ? (
        surfaceDecor?.partitionStyle === 'straight'
          ? <StraightPartitionMesh w={w} d={d} heightM={podiumHeightM} color={baseColor} selected={selected} />
          : <CurvedPartitionMesh w={w} d={d} color={baseColor} selected={selected} />
      ) : kind === 'decal' ? (
        <FloorDecalMesh w={w} d={d} kind={decalKind ?? 'rose'} color={baseColor} map={map} selected={selected} />
      ) : kind === 'pedestal' ? (
        <SquarePedestalMesh
          color={color ?? '#f8fafc'}
          flowerColor={baseColor}
          heightM={height}
          gold={pedestalStyle === 'columnGold'}
          selected={selected}
        />
      ) : kind === 'stringLight' ? (
        <EdisonStringLightMesh
          w={w}
          d={d}
          heightM={height}
          selected={selected}
          style={surfaceDecor?.stringLightStyle}
          layout={surfaceDecor?.stringLightLayout}
          mount={surfaceDecor?.stringLightMount}
          ceilingM={ceilingM}
        />
      ) : kind === 'fountain' ? (
        <FountainMesh w={w} d={d} color={color} selected={selected} />
      ) : kind === 'gazebo' ? (
        <GazeboMesh w={w} d={d} heightM={height} selected={selected} />
      ) : kind === 'customElement' && customElement ? (
        <CustomElementMesh def={customElement} w={w} d={d} selected={selected} />
      ) : kind === 'landscape' ? (
        <LandscapeMesh
          style={landscapeStyle ?? 'oak'}
          w={w}
          d={d}
          heightM={podiumHeightM}
          seed={seedFromId(fixtureId ?? label ?? 'landscape')}
          poolShape={poolShape}
          pool={pool}
          poolSunken={poolSunken}
          garden={garden}
          selected={selected}
        />
      ) : kind === 'homeFurniture' ? (
        <HomeFurnitureMesh style={homeStyle ?? 'bed'} w={w} d={d} color={color} selected={selected} metalFinish={homeMetalFinish} />
      ) : isVenueEquipmentKind(kind) ? (
        <VenueEquipmentMesh kind={kind} w={w} d={d} color={color} selected={selected} material={material} sofaStyle={surfaceDecor?.sofaStyle} backColor={surfaceDecor?.backColor} />
      ) : kind === 'instrument' ? (
        <ConcertInstrumentMesh style={instrumentStyle ?? 'piano'} w={w} d={d} selected={selected} finish={instrumentFinish} />
      ) : kind === 'bar' ? (
        <EventBarMesh
          w={w}
          d={d}
          height={height}
          style={barStyle ?? 'cocktail'}
          design={{ barFront, barTop, barBack, barStool, barMetal }}
          color={color ?? baseColor}
          selected={selected}
        />
      ) : kind === 'djBooth' ? (
        <DjBoothMesh w={w} d={d} color={color ?? '#1c1917'} selected={selected} />
      ) : kind === 'speaker' ? (
        <SpeakerMesh style={resolveSpeakerStyle(speakerStyle)} w={w} d={d} color={color} selected={selected} />
      ) : kind === 'screen' ? (
        <ActiveScreenTrailerContext.Provider value={activeTrailer}>
        {screenKind === 'cinemaScreen' ? (
          <CinemaScreenMesh
            w={w}
            ratio={screenRatio ?? '21:9'}
            elevationM={screenElevationM ?? 1.2}
            powered={screenPowered ?? true}
            selected={selected}
            imageUrl={imageUrl}
            imageCrop={imageCrop}
            throwM={screenThrowM}
            ceilingM={ceilingM}
            curtainColor={color}
          />
        ) : screenKind === 'ledCurvedWall' ? (
          <LedCurvedWallMesh w={w} ratio={screenRatio ?? '21:9'} elevationM={screenElevationM ?? 0.5} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'videoWall' ? (
          <VideoWallMesh w={w} elevationM={screenElevationM ?? 0.9} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'motorizedScreen' ? (
          <MotorizedScreenMesh w={w} ratio={screenRatio ?? '16:9'} elevationM={screenElevationM ?? 1} ceilingM={ceilingM} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'tripodScreen' ? (
          <TripodScreenMesh w={w} ratio={screenRatio ?? '16:9'} elevationM={screenElevationM ?? 0.9} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'ledTotem' ? (
          <LedTotemMesh w={w} elevationM={screenElevationM ?? 0.08} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'tvCart' ? (
          <TvCartMesh w={w} ratio={screenRatio ?? '16:9'} elevationM={screenElevationM ?? 1.05} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'inflatableScreen' ? (
          <InflatableScreenMesh w={w} d={d} ratio={screenRatio ?? '16:9'} elevationM={screenElevationM ?? 1.3} powered={screenPowered ?? true} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        ) : screenKind === 'wallTv' ? (
          <WallTvMesh
            w={Math.max(0.8, w)}
            ratio={screenRatio ?? '16:9'}
            tiltDeg={screenTiltDeg ?? 4}
            elevationM={screenElevationM ?? 1.6}
            selected={selected}
            powered={screenPowered ?? true}
            frameColor={screenFrameColor ?? color ?? '#0f172a'}
            imageUrl={imageUrl}
            imageCrop={imageCrop}
          />
        ) : screenKind === 'tableMonitor' ? (
          <TableMonitorMesh
            w={Math.max(0.48, Math.min(1.4, w))}
            ratio={screenRatio ?? '16:9'}
            surfaceElevationM={screenElevationM ?? 0}
            selected={selected}
            powered={screenPowered ?? true}
          />
        ) : screenKind === 'laptop' ? (
          <LaptopMesh
            w={Math.min(0.46, Math.max(0.28, w))}
            surfaceElevationM={screenElevationM ?? 0}
            selected={selected}
            powered={screenPowered ?? true}
          />
        ) : screenKind === 'desktopPc' ? (
          <DesktopPcMesh
            w={Math.min(0.72, Math.max(0.42, w))}
            surfaceElevationM={screenElevationM ?? 0}
            selected={selected}
            powered={screenPowered ?? true}
          />
        ) : (
          <ScreenMesh w={w} heightM={height} selected={selected} imageUrl={imageUrl} imageCrop={imageCrop} />
        )}
        </ActiveScreenTrailerContext.Provider>
      ) : kind === 'podium' || kind === 'stage' ? (
        <group>
          <EventStage
            w={w}
            d={d}
            height={height}
            steps={stepCount}
            map={map}
            baseColor={baseColor}
            selected={selected}
            kind={kind === 'podium' ? 'podium' : 'stage'}
            shape={stageShape ?? 'rect'}
            podiumStyle={podiumStyle}
            material={material ?? 'wood'}
            skirtColor={color && color !== '#b45309' ? color : undefined}
            stairs={surfaceDecor?.stageStairs !== false}
            dressed={kind === 'stage' && (surfaceDecor?.stageRig ?? 'none') !== 'none'}
          />
          {kind === 'stage' && surfaceDecor?.stageRig && surfaceDecor.stageRig !== 'none' ? (
            <StageRigDressing
              rig={surfaceDecor.stageRig}
              w={w}
              d={d}
              height={height}
              ceilingY={ceilingM - surfaceElevationM}
              flower={(pos, sc) => <StageFlowerCluster position={pos} scale={sc} />}
              shape={stageShape ?? 'rect'}
            />
          ) : null}
          {stageRoof === 'gabled' ? (
            <GabledStageRoof w={w} d={d} heightM={height + 4.2} selected={selected} />
          ) : null}
        </group>
      ) : kind === 'stairs' ? (
        <group rotation={[0, ((stairDirection ?? 0) * Math.PI) / 180, 0]}>
          <CatalogueInterstoryStairs
            widthM={Math.max(0.9, w)}
            runM={Math.max(1.8, d)}
            riseM={Math.max(0.8, height)}
            steps={Math.max(4, Math.min(24, stairSteps))}
            selected={selected}
            style={stairStyle ?? 'straight'}
          />
        </group>
      ) : kind === 'balcony' ? (
        <CatalogueBalcony
          w={Math.max(0.8, w)}
          d={Math.max(0.6, d)}
          selected={selected}
          side={balconySide ?? 'south'}
          color={baseColor}
        />
      ) : kind === 'buffet' ? (
        <CatalogueBuffet
          w={w}
          d={d}
          height={height}
          map={map}
          baseColor={baseColor}
          selected={selected}
          hasCouverts={hasCouverts}
        />
      ) : kind === 'door' ? (
        <CatalogueDoor
          w={w}
          d={d}
          height={2.3}
          style={doorStyle ?? 'frenchDoor'}
          doorSwing={doorSwing ?? 'double'}
          hasMat={hasMat ?? true}
          matColor={matColor}
          color={color}
          openingMaterial={openingMaterial}
          frameColor={frameColor}
          hardwareFinish={surfaceDecor?.hardwareFinish}
          selected={selected}
        />
      ) : kind === 'chandelier' ? (
        <CatalogueChandelierFixture
          style={chandelierStyle ?? 'crystalCascade'}
          ceilingM={ceilingM}
          lightWarmth={lightWarmth ?? 'warm'}
          selected={selected}
        />
      ) : kind === 'aisle' ? (
        <CatalogueAisle
          w={w}
          d={d}
          style={aisleStyle ?? 'royalRed'}
          hasGoldBorder={hasGoldBorder !== false}
          hasSideLanterns={hasSideLanterns === true}
          hasPetals={hasPetals === true}
          color={surfaceDecor?.aisleColor}
          borderColor={surfaceDecor?.aisleBorderColor}
          petalColor={surfaceDecor?.petalColor}
          petalDensity={surfaceDecor?.petalDensity}
          lanternSpacingM={surfaceDecor?.lanternSpacingM}
          imageUrl={imageUrl}
          imageTileM={surfaceDecor?.surfaceImageTileM}
          seed={seedFromId(fixtureId ?? label ?? 'aisle')}
          selected={selected}
        />
      ) : kind === 'perimeter' ? (
        <PerimeterBarrierMesh w={w} d={d} color={color} selected={selected} />
      ) : kind === 'corridor' ? (
        <CorridorMesh
          w={w}
          d={d}
          material={material}
          color={color}
          imageUrl={imageUrl}
          imageTileM={surfaceDecor?.surfaceImageTileM}
          walls={surfaceDecor?.corridorWalls !== false}
          wallHeightM={surfaceDecor?.corridorWallHeightM}
          wallColor={surfaceDecor?.corridorWallColor}
          plinths={surfaceDecor?.corridorPlinths !== false}
          sconces={surfaceDecor?.corridorSconces === true}
          sconceSpacingM={surfaceDecor?.corridorSconceSpacingM}
          selected={selected}
        />
      ) : kind === 'entrance' ? (
        <group>
          <mesh position={[0, 0.03, 0]} receiveShadow castShadow>
            <boxGeometry args={[w, 0.06, d]} />
            <meshStandardMaterial color={selected ? '#c7d2fe' : '#2c8f62'} roughness={0.75} />
          </mesh>
          {([-1, 1] as const).map((side) => (
            <mesh key={side} position={[side * w * 0.4, 0.55, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.05, 1.1, 12]} />
              <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0, 1.05, 0]} castShadow>
            <boxGeometry args={[w * 0.85, 0.08, 0.08]} />
            <meshStandardMaterial color="#b45309" metalness={0.4} roughness={0.4} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, height, d]} />
          <meshStandardMaterial
            // La moquette du catalogue est claire : sans sa couleur, tout tapis ressortait blanc.
            color={selected ? '#c7d2fe' : map ? (kind === 'carpet' && !imageUrl && (material ?? 'carpet') === 'carpet' ? tintOnMap(baseColor, map) : '#ffffff') : baseColor}
            map={map ?? undefined}
            roughness={kind === 'carpet' ? 0.95 : 0.75}
          />
        </mesh>
      )}
      {(selected || label) && !hideLabels && (
        <SceneLabel priority={selected ? 2 : kind === 'column' ? -1 : 0} position={[0, height + 0.35, 0]}>
          <span className="block whitespace-nowrap text-xs font-bold bg-foreground/85 text-background px-1.5 py-0.5 rounded">
            {label || kind}
          </span>
        </SceneLabel>
      )}
    </group>
  );
}


type CameraPresetKey = 'overview' | 'stage' | 'vip' | 'entrance' | 'audience';

interface TargetCameraPose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

function CinematicCameraController({
  targetPose,
  onArrival,
  orbitControlsRef,
  speed = 5.2,
}: {
  targetPose: TargetCameraPose | null;
  onArrival?: () => void;
  orbitControlsRef?: React.Ref<unknown>;
  /** Vitesse d’approche (plus bas = glissé plus lent, façon travelling de film). */
  speed?: number;
}) {
  const { camera, gl } = useThree();
  const animatingRef = useRef(false);
  const elapsedRef = useRef(0);
  const onArrivalRef = useRef(onArrival);
  useEffect(() => {
    onArrivalRef.current = onArrival;
  }, [onArrival]);

  useEffect(() => {
    if (targetPose) {
      animatingRef.current = true;
      elapsedRef.current = 0;
    }
  }, [targetPose]);

  // Le visiteur reprend la main dès qu’il touche la vue : le travelling s’arrête là où il est,
  // au lieu de ramener la caméra de force vers la perspective visée.
  useEffect(() => {
    const dom = gl.domElement;
    const release = () => {
      if (!animatingRef.current) return;
      animatingRef.current = false;
      setTimeout(() => onArrivalRef.current?.(), 0);
    };
    dom.addEventListener('pointerdown', release);
    dom.addEventListener('wheel', release, { passive: true });
    return () => {
      dom.removeEventListener('pointerdown', release);
      dom.removeEventListener('wheel', release);
    };
  }, [gl]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !targetPose) return;
    const ctrl = (orbitControlsRef as { current?: any } | undefined)?.current;
    // Pose hors des limites de l’orbite (trop bas, trop près) : elle ne serait jamais atteinte et la
    // caméra resterait aimantée. Au-delà du temps d’un travelling, on rend la main.
    elapsedRef.current += delta;
    if (elapsedRef.current > Math.max(4, 12 / speed)) {
      animatingRef.current = false;
      setTimeout(() => onArrivalRef.current?.(), 0);
      return;
    }
    const t = Math.min(1, 1 - Math.exp(-delta * speed));
    camera.position.lerp(targetPose.pos, t);
    if (ctrl?.target) {
      ctrl.target.lerp(targetPose.target, t);
      ctrl.update();
    }
    const distPos = camera.position.distanceTo(targetPose.pos);
    const distTarget = ctrl?.target ? ctrl.target.distanceTo(targetPose.target) : 0;
    if (distPos < 0.04 && distTarget < 0.04) {
      camera.position.copy(targetPose.pos);
      if (ctrl?.target) {
        ctrl.target.copy(targetPose.target);
        ctrl.update();
      }
      animatingRef.current = false;
      setTimeout(() => {
        onArrivalRef.current?.();
      }, 0);
    }
  });

  return null;
}

function SightlineRay({
  start,
  end,
  color,
  isObstructed,
}: {
  start: [number, number, number];
  end: [number, number, number];
  color: string;
  isObstructed: boolean;
}) {
  const line = useMemo(() => {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(...start),
      new THREE.Vector3(...end),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: isObstructed ? 0.35 : 0.75,
      linewidth: 2,
    });
    return new THREE.Line(geo, mat);
  }, [start, end, color, isObstructed]);

  return <primitive object={line} />;
}

function SightlinesOverlay({
  blueprint,
  widthM,
  heightM,
}: {
  blueprint: RoomLayoutBlueprint;
  widthM: number;
  heightM: number;
}) {
  const focusFixture = blueprint.fixtures.find(
    (f) => f.kind === 'stage' || f.kind === 'screen' || f.kind === 'podium' || f.kind === 'djBooth',
  );
  if (!focusFixture) return null;

  const [targetX, targetZ] = pctToWorld(focusFixture.x, focusFixture.y, widthM, heightM);
  const targetY = (focusFixture.heightM ?? 0.4) + 0.8;

  const obstacles = blueprint.fixtures.filter(
    (f) => f.kind === 'column' || f.kind === 'partition',
  );

  return (
    <group position={[0, 0, 0]}>
      {blueprint.furniture.map((item) => {
        if (item.kind !== 'table') return null;
        const [tx, tz] = pctToWorld(item.x, item.y, widthM, heightM);
        const tableY = 0.75;

        const isObstructed = obstacles.some((obs) => {
          const [ox, oz] = pctToWorld(obs.x, obs.y, widthM, heightM);
          const dx = targetX - tx;
          const dz = targetZ - tz;
          const l2 = dx * dx + dz * dz;
          if (l2 < 0.001) return false;
          const t = Math.max(0, Math.min(1, ((ox - tx) * dx + (oz - tz) * dz) / l2));
          const projX = tx + t * dx;
          const projZ = tz + t * dz;
          const distSq = (ox - projX) * (ox - projX) + (oz - projZ) * (oz - projZ);
          return distSq < 0.64;
        });

        const color = isObstructed ? '#ef4444' : '#34ad7a';

        return (
          <group key={`sightline-${item.id}`}>
            <SightlineRay
              start={[tx, tableY + 0.06, tz]}
              end={[targetX, targetY, targetZ]}
              color={color}
              isObstructed={isObstructed}
            />
            <mesh position={[tx, tableY + 0.08, tz]}>
              <sphereGeometry args={[0.065, 12, 12]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function CirculationClearanceOverlay({
  blueprint,
  widthM,
  heightM,
}: {
  blueprint: RoomLayoutBlueprint;
  widthM: number;
  heightM: number;
}) {
  const conflicts = useMemo(() => detectLayoutClearanceConflicts(blueprint).conflicts, [blueprint]);
  const conflictIds = useMemo(() => {
    const map = new Map<string, 'error' | 'warning'>();
    for (const c of conflicts) {
      for (const id of c.itemIds) {
        if (c.severity === 'error') {
          map.set(id, 'error');
        } else if (!map.has(id) || map.get(id) !== 'error') {
          map.set(id, 'warning');
        }
      }
    }
    return map;
  }, [conflicts]);

  return (
    <group position={[0, 0.015, 0]}>
      {blueprint.furniture.map((item) => {
        if (item.kind !== 'table') return null;
        const [wx, wz] = pctToWorld(item.x, item.y, widthM, heightM);
        const conflict = conflictIds.get(item.id);
        const color = conflict === 'error' ? '#ef4444' : conflict === 'warning' ? '#f59e0b' : '#34ad7a';
        const ringRadius = 1.35;

        return (
          <group key={`clearance-${item.id}`} position={[wx, 0, wz]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh>
              <ringGeometry args={[ringRadius - 0.06, ringRadius, 32]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={conflict ? 0.85 : 0.35}
                depthWrite={false}
              />
            </mesh>
            <mesh>
              <circleGeometry args={[ringRadius, 32]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={conflict ? 0.16 : 0.05}
                depthWrite={false}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Sous-gestionnaire d'erreur pour les effets non critiques (Environment HDRI, Post-Processing) */
class Room3DSubErrorBoundary extends React.Component<
  { children: React.ReactNode; name?: string; fallback?: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error) {
    console.warn(`[RoomWebGLViewer] Effet 3D optionnel '${this.props.name ?? 'secondaire'}' ignoré suite à une erreur :`, error?.message || error);
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

/**
 * Surlignage d’un espace (survol / focus du panneau « Espaces ») : contour
 * lumineux au sol qui pulse doucement + étiquette flottante, comme le survol
 * d’un étage dans une visite immobilière 3D.
 */
function SpaceHighlight({ space, reduceMotion }: { space: RoomSpace; reduceMotion: boolean }) {
  const matRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const fillRef = useRef<THREE.MeshBasicMaterial | null>(null);
  useFrame(({ clock }) => {
    const pulse = reduceMotion ? 0.75 : 0.55 + 0.4 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 3.2));
    if (matRef.current) matRef.current.opacity = pulse;
    if (fillRef.current) fillRef.current.opacity = pulse * 0.22;
  });
  const pad = 0.35;
  const w = Math.max(0.8, space.size.w + pad);
  const d = Math.max(0.8, space.size.d + pad);
  const border = 0.09;
  const rot = (-space.rotationDeg * Math.PI) / 180;
  const y = 0.05;
  const edges: Array<{ pos: [number, number, number]; size: [number, number] }> = [
    { pos: [0, y, -d / 2], size: [w + border, border] },
    { pos: [0, y, d / 2], size: [w + border, border] },
    { pos: [-w / 2, y, 0], size: [border, d] },
    { pos: [w / 2, y, 0], size: [border, d] },
  ];
  return (
    <group position={[space.center.x, 0, space.center.z]} rotation={[0, rot, 0]}>
      <mesh position={[0, y - 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[w, d]} />
        <meshBasicMaterial ref={fillRef} color="#fbbf24" transparent opacity={0.15} depthWrite={false} toneMapped={false} />
      </mesh>
      {edges.map((edge, idx) => (
        <mesh key={idx} position={edge.pos} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
          <planeGeometry args={edge.size} />
          <meshBasicMaterial
            ref={idx === 0 ? matRef : undefined}
            color="#fcd34d"
            transparent
            opacity={0.85}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
      <Html position={[0, Math.max(1.6, space.focusHeightM + 1.1), 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-lg border border-amber-300/60 bg-stone-950/85 px-2.5 py-1.5 text-left shadow-lg">
          <div className="text-[13px] font-semibold leading-tight text-amber-100">{space.title}</div>
          <div className="text-xs leading-tight text-stone-300">{space.details}</div>
        </div>
      </Html>
    </group>
  );
}

/**
 * Entrée cinématique : la caméra part de loin, en hauteur et de biais, puis
 * glisse vers la perspective de découverte (≈ 2,4 s), comme l’arrivée sur une
 * maquette. Annulée dès que l’utilisateur touche la vue.
 * Le trajet est déposé dans `pendingRef` par le cadrage ; ce composant le prend
 * en charge à l’image suivante, ce qui permet aussi de le rejouer.
 */
type IntroPath = { from: THREE.Vector3; to: THREE.Vector3 };

function IntroFlyIn({
  pendingRef,
  orbitControlsRef,
  onRunningChange,
}: {
  pendingRef: React.MutableRefObject<IntroPath | null>;
  orbitControlsRef?: React.Ref<unknown>;
  onRunningChange: (running: boolean) => void;
}) {
  const { camera, gl } = useThree();
  const pathRef = useRef<IntroPath | null>(null);
  const startRef = useRef<number | null>(null);
  const duration = 2.4;
  useEffect(() => {
    const stop = () => {
      pendingRef.current = null;
      if (!pathRef.current) return;
      pathRef.current = null;
      onRunningChange(false);
    };
    const dom = gl.domElement;
    dom.addEventListener('pointerdown', stop);
    dom.addEventListener('wheel', stop, { passive: true });
    return () => {
      dom.removeEventListener('pointerdown', stop);
      dom.removeEventListener('wheel', stop);
    };
  }, [gl, onRunningChange, pendingRef]);
  useFrame(({ clock }) => {
    if (pendingRef.current) {
      pathRef.current = pendingRef.current;
      pendingRef.current = null;
      startRef.current = clock.elapsedTime;
      onRunningChange(true);
    }
    const path = pathRef.current;
    if (!path) return;
    const t = Math.min(1, (clock.elapsedTime - (startRef.current ?? clock.elapsedTime)) / duration);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    // Arc : on interpole en coordonnées sphériques autour de la cible pour tourner autour de la salle.
    const ctrl = (orbitControlsRef as { current?: { target?: THREE.Vector3; update?: () => void } } | undefined)?.current;
    const target = ctrl?.target ?? new THREE.Vector3();
    const a = new THREE.Spherical().setFromVector3(path.from.clone().sub(target));
    const b = new THREE.Spherical().setFromVector3(path.to.clone().sub(target));
    let dTheta = b.theta - a.theta;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const sph = new THREE.Spherical(
      a.radius + (b.radius - a.radius) * e,
      a.phi + (b.phi - a.phi) * e,
      a.theta + dTheta * e,
    );
    camera.position.copy(target.clone().add(new THREE.Vector3().setFromSpherical(sph)));
    camera.lookAt(target);
    ctrl?.update?.();
    if (t >= 1) {
      pathRef.current = null;
      onRunningChange(false);
    }
  });
  return null;
}

function SceneContent({
  blueprint: rawBlueprint,
  selected = [],
  onSelect,
  onMoveItem,
  onMoveEnd,
  onResizeItem,
  onResizeEnd,
  readOnly,
  wallEditMode,
  lockOrbit = false,
  qualitySettings,
  lighting,
  captureApiRef,
  presentationMode = false,
  hideLabels = false,
  showPricingLabels = true,
  walkthroughActive = false,
  onWalkthroughProgress,
  onWalkthroughComplete,
  orbitControlsRef,
  reduceMotion = false,
  blockedSeats = [],
  hideBlockedSeats = false,
  cameraTargetPose,
  onCameraTargetArrived,
  dollhouse = false,
  highlightSpace = null,
  introFlyIn = false,
  introView = 'arc',
  introReplayKey = 0,
  onIntroPreset,
  introGlide = false,
  filmActive = false,
  frameTrackRef,
  simulatedGuests = [],
  avatarViewGuest = null,
  avatarLookRef,
  avatarWalk = null,
  onPickGuest,
  onTiltChange,
  danceTimeRef,
  slowLevel,
  onSlow,
  onWarm,
}: Omit<RoomWebGLViewerProps, 'className' | 'previewMode' | 'renderQuality' | 'lightingPreset' | 'presentationMode' | 'introFlyIn' | 'introView' | 'introReplayKey'> & {
  qualitySettings: ReturnType<typeof resolveRenderQuality>;
  lighting: ReturnType<typeof resolveLightingPreset>;
  captureApiRef?: React.MutableRefObject<RoomWebGLCaptureApi | null>;
  presentationMode?: boolean;
  hideLabels?: boolean;
  /** Étiquettes « nom · prix » des zones tarifaires (billetterie), visibles même en aperçu. */
  showPricingLabels?: boolean;
  orbitControlsRef?: React.Ref<unknown>;
  reduceMotion?: boolean;
  cameraTargetPose?: TargetCameraPose | null;
  onCameraTargetArrived?: () => void;
  /** Vue maquette : murs coupés, toit et suspensions masqués. */
  dollhouse?: boolean;
  /** Espace surligné (survol ou focus du panneau « Espaces »). */
  highlightSpace?: RoomSpace | null;
  /** Arrivée cinématique de la caméra au premier affichage. */
  introFlyIn?: boolean;
  /** Perspective de découverte choisie pour ce plan. */
  introView?: RoomIntroView;
  /** Change de valeur pour rejouer l’arrivée. */
  introReplayKey?: number;
  /** Arrivée sur un point de vue précis (entrée, scène, table d’honneur) : travelling confié au parent. */
  onIntroPreset?: (view: RoomIntroPresetView) => void;
  /** Travelling d’arrivée en cours : glissé lent, pas de rotation auto. */
  introGlide?: boolean;
  /** Film de la salle en cours : travellings plus lents, pas de rotation auto. */
  filmActive?: boolean;
  /** Piste vidéo de l’enregistrement : une image est poussée après chaque rendu. */
  frameTrackRef?: React.MutableRefObject<CanvasCaptureMediaStreamTrack | null>;
  /** Invités simulés à dessiner (calculés par le parent, qui choisit aussi le point de vue). */
  simulatedGuests?: SimulatedGuest[];
  /** Vue à la place d’un invité : la caméra est posée dans ses yeux. */
  avatarViewGuest?: SimulatedGuest | null;
  avatarLookRef?: React.MutableRefObject<AvatarLook>;
  /** Promenade à hauteur d’yeux dans la salle, à la place de la vue assise. */
  avatarWalk?: Pick<React.ComponentProps<typeof AvatarWalkCamera>, 'guest' | 'walkRef' | 'plan' | 'floorAt' | 'onTourEnd'> | null;
  /** Clic sur un avatar : prendre son point de vue. */
  onPickGuest?: (guest: SimulatedGuest) => void;
  /** Horloge musicale des danseurs (tempo du morceau). */
  danceTimeRef?: React.RefObject<number>;
  /** Cran d'allègement atteint (0 : rendu complet) et demande du suivant. */
  slowLevel: number;
  onSlow: (levels: number) => void;
  /** Matériaux préparés : la première image peut être dessinée. */
  onWarm: () => void;
}) {
  const blueprint = useMemo(() => ensureBlueprintDefaults(rawBlueprint), [rawBlueprint]);
  const isSmallScreen = useThree((state) => state.size.width < 768);
  const touchScreen = useCoarsePointer();
  const hdTextures = wantsHdTextures({ quality: qualitySettings.quality, touchScreen, smallScreen: isSmallScreen });
  // Projecteur de face : 7 m devant la plus grande scène, sous le plafond, côté salle.
  const stageSpot = useMemo(() => {
    const stage = blueprint.fixtures
      .filter((f) => f.kind === 'stage' || f.kind === 'podium')
      .sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (!stage) return null;
    const { widthM: rw, heightM: rh } = blueprint.canvas;
    const [cx, cz] = pctToWorld(stage.x + stage.w / 2, stage.y + stage.h / 2, rw, rh);
    const toRoom = Math.hypot(cx, cz);
    if (toRoom < 0.5) return null;
    const dist = 7;
    const halfSpan = (Math.max((stage.w / 100) * rw, (stage.h / 100) * rh) / 2) + 1;
    const y = Math.max(2.6, (resolveBlueprintWalls(blueprint)[0]?.heightM ?? 4) - 0.4);
    return {
      target: [cx, 0.8, cz] as [number, number, number],
      position: [cx - (cx / toRoom) * dist, y, cz - (cz / toRoom) * dist] as [number, number, number],
      angle: Math.min(1.1, Math.atan(halfSpan / dist)),
    };
  }, [blueprint]);
  const pendingIntroRef = useRef<IntroPath | null>(null);
  const [introRunning, setIntroRunning] = useState(false);
  const introPlayedRef = useRef(false);
  const introReplaySeenRef = useRef(introReplayKey);
  // Ref : le rappel change à chaque modification du plan, il ne doit pas relancer le cadrage.
  const onIntroPresetRef = useRef(onIntroPreset);
  useEffect(() => {
    onIntroPresetRef.current = onIntroPreset;
  }, [onIntroPreset]);
  useFrame(() => {
    frameTrackRef?.current?.requestFrame?.();
  });
  const dollhouseFraming = blueprint.metadata?.dollhouseView === true;
  const widthM = Number.isFinite(blueprint.canvas?.widthM) && (blueprint.canvas?.widthM ?? 0) > 0 ? blueprint.canvas.widthM : 20;
  const heightM = Number.isFinite(blueprint.canvas?.heightM) && (blueprint.canvas?.heightM ?? 0) > 0 ? blueprint.canvas.heightM : 16;
  const depthAmount = resolveDepthAmount(blueprint.metadata ?? {});
  const theme = getRoomTheme(blueprint.metadata?.roomThemeId, blueprint);
  const floorType = blueprint.metadata?.floorType ?? theme.defaultFloorType;
  const walls = resolveBlueprintWalls(blueprint);
  const footprint = useMemo(() => (blueprint.metadata.stackView ? blueprint.roomOutline : activeFootprint(blueprint)), [blueprint]);
  /** Salles d’un bâtiment : chacune a son sol et sa hauteur de plafond. */
  const spaceRooms = useMemo(() => blueprint.furniture.filter((f): f is Extract<typeof f, { kind: 'zone' }> & { space: RoomBuildingSpace } => (
    f.kind === 'zone' && Boolean(f.space) && isStoryVisible(blueprint, f.storyId)
  )), [blueprint]);
  const wallHeightM = spaceRooms.length && walls.length ? Math.max(...walls.map((wall) => wall.heightM)) : walls[0]?.heightM ?? 3;
  const stackView = blueprint.metadata.stackView === true;
  const stories = resolveStories(blueprint);
  const focusY = stackViewFocusY(blueprint, wallHeightM);
  const topStoryElev = stories.reduce((max, s) => Math.max(max, s.elevationM), 0);
  const ledShow = resolveLedShow(blueprint.metadata.ledShow);
  const ledOn = isLedShowOn(ledShow) && isBlueprintWallsVisible(blueprint.metadata);
  /** Faces intérieures des murs affichés, pour poser uplights et bandeau LED. */
  const ledFaces = useMemo<LedWallFace[]>(() => {
    if (!ledOn) return [];
    return walls
      .filter((w) => isStoryVisible(blueprint, w.storyId))
      .map((w) => {
        const [ax, az] = pctToWorld(w.start.x, w.start.y, widthM, heightM);
        const [bx, bz] = pctToWorld(w.end.x, w.end.y, widthM, heightM);
        const len = Math.hypot(bx - ax, bz - az) || 1;
        let nx = -(bz - az) / len;
        let nz = (bx - ax) / len;
        // Normale tournée vers le centre de la pièce, puis décalage jusqu’à la face du mur.
        if (nx * (0 - (ax + bx) / 2) + nz * (0 - (az + bz) / 2) < 0) {
          nx = -nx;
          nz = -nz;
        }
        const off = w.thicknessM / 2;
        return { ax: ax + nx * off, az: az + nz * off, bx: bx + nx * off, bz: bz + nz * off, nx, nz, y0: worldElevationForStory(blueprint, w.storyId), heightM: w.heightM };
      })
      .filter((f) => Math.hypot(f.bx - f.ax, f.bz - f.az) > 0.3);
  }, [ledOn, walls, blueprint, widthM, heightM]);
  /** Intérieur délimité par les murs extérieurs : les uplights et rideaux automatiques s’y posent, jamais dehors. */
  const ambianceInterior = useMemo(() => {
    const shown = walls.filter((w) => isStoryVisible(blueprint, w.storyId));
    if (!shown.length) return undefined;
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    let t = 0;
    for (const w of shown) {
      for (const p of [w.start, w.end]) {
        const [x, z] = pctToWorld(p.x, p.y, widthM, heightM);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      t = Math.max(t, w.thicknessM);
    }
    const w = x1 - x0 - t;
    const d = z1 - z0 - t;
    if (w < 2 || d < 2) return undefined;
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w, d };
  }, [walls, blueprint, widthM, heightM]);
  /** Lustres automatiques : aucun dès qu’un lustre est posé sur un étage affiché. */
  const ambientChandeliers = ceilingChandelierCount(
    blueprint.metadata,
    blueprint.fixtures.filter((f) => isStoryVisible(blueprint, f.storyId)),
    5,
  );

  const activeStoryStairHoles = useMemo(() => {
    const activeId = resolveActiveStoryId(blueprint);
    const activeStory = stories.find((s) => s.id === activeId);
    if (!activeStory || activeStory.elevationM <= 0.05) return [];

    return (blueprint.fixtures || [])
      .filter((f) => f.kind === 'stairs')
      .filter((f) => {
        if (f.connectsToStoryId) return f.connectsToStoryId === activeId;
        const fromIdx = stories.findIndex((s) => s.id === (f.storyId || stories[0]?.id));
        const activeIdx = stories.findIndex((s) => s.id === activeId);
        return fromIdx >= 0 && fromIdx + 1 === activeIdx;
      })
      .map((f) => {
        const [cx, cz] = pctToWorld(f.x + f.w / 2, f.y + f.h / 2, widthM, heightM);
        const wM = (f.w / 100) * widthM;
        const dM = (f.h / 100) * heightM;
        return {
          minX: cx - (wM * 1.05) / 2,
          maxX: cx + (wM * 1.05) / 2,
          minZ: cz - (dM * 1.05) / 2,
          maxZ: cz + (dM * 1.05) / 2,
        };
      });
  }, [blueprint, stories, widthM, heightM]);

  /** Piscines du rez-de-chaussée : contour du bassin à percer dans le sol et le terrain. */
  const groundPoolHoles = useMemo(() => {
    if (stackView) return NO_POOL_HOLES;
    const holes: Array<Array<[number, number]>> = [];
    for (const f of blueprint.fixtures || []) {
      if (f.kind !== 'landscape' || f.landscapeStyle !== 'pool') continue;
      if (!isStoryVisible(blueprint, f.storyId) || worldElevationForStory(blueprint, f.storyId) > 0.01) continue;
      const o = resolvePoolOptions(f.pool);
      const wM = (f.w / 100) * widthM;
      const dM = (f.h / 100) * heightM;
      const local = poolGroundHole(o, resolvePoolShape(o.type, f.poolShape), wM, dM);
      if (!local) continue;
      const [cx, cz] = pctToWorld(f.x + f.w / 2, f.y + f.h / 2, widthM, heightM);
      holes.push(local.map(([x, z]) => poolLocalToWorld(x, z, cx, cz, f.rotation ?? 0)));
    }
    return holes.length > 0 ? holes : NO_POOL_HOLES;
  }, [blueprint, stackView, widthM, heightM]);
  const sunkenPoolIds = useMemo(() => new Set(
    stackView ? [] : (blueprint.fixtures || [])
      .filter((f) => f.kind === 'landscape' && f.landscapeStyle === 'pool' && worldElevationForStory(blueprint, f.storyId) <= 0.01)
      .map((f) => f.id),
  ), [blueprint, stackView]);

  const { camera, size } = useThree();
  // Arrondi pour ne recadrer qu’au vrai changement de format (agrandir, rotation du mobile).
  const viewportAspect = size.width > 0 && size.height > 0
    ? Math.round((size.width / size.height) * 20) / 20
    : 1.6;
  // Dès que le visiteur oriente lui-même la vue, la salle cesse de tourner seule et n’est plus
  // recadrée quand la hauteur de l’écran bouge (barre d’adresse du téléphone qui apparaît).
  const [userTookControl, setUserTookControl] = useState(false);
  const userTookControlRef = useRef(false);
  const markUserControl = useCallback(() => {
    if (userTookControlRef.current) return;
    userTookControlRef.current = true;
    setUserTookControl(true);
  }, []);
  const lastFramingRef = useRef<{ key: string; aspect: number } | null>(null);
  useEffect(() => {
    if (walkthroughActive) return;
    const framingKey = [depthAmount, widthM, heightM, qualitySettings.fov, stackView, focusY, topStoryElev, wallHeightM, introFlyIn, dollhouseFraming, introView, introReplayKey].join('|');
    const previousFraming = lastFramingRef.current;
    lastFramingRef.current = { key: framingKey, aspect: viewportAspect };
    if (
      previousFraming
      && previousFraming.key === framingKey
      && previousFraming.aspect !== viewportAspect
      && userTookControlRef.current
    ) {
      return;
    }
    const isTopDown = depthAmount === 0;
    const tilt = (depthAmount / 100) * 55;
    const tiltRad = (tilt * Math.PI) / 180;
    const buildingH = stackView ? topStoryElev + wallHeightM : wallHeightM;
    const fov = isTopDown ? Math.min(32, qualitySettings.fov) : qualitySettings.fov;
    let dist: number;
    if (stackView) {
      dist = Math.max(widthM, heightM, buildingH * 1.2) * (1.15 + (100 - depthAmount) * 0.008);
    } else {
      // Cadre la salle entière dans le canvas, quel que soit son format (paysage, portrait).
      const halfTan = Math.tan((fov * Math.PI) / 360);
      const spanV = heightM * Math.cos(tiltRad) + wallHeightM * Math.sin(tiltRad);
      const margin = isTopDown ? 1.1 : 1.16;
      dist = Math.max(
        (spanV / 2) * margin / halfTan,
        (widthM / 2) * margin / (halfTan * viewportAspect),
        6,
      ) * smallRoomSetback(widthM, heightM, isTopDown);
      // Vu du dessus, le haut des murs est plus près que le sol : dans une chambre, il sortait du cadre.
      if (isTopDown) {
        dist = Math.max(dist, wallHeightM + (Math.max(heightM, widthM / viewportAspect) / 2) * 1.04 / halfTan);
      }
    }
    const elev = Math.cos(tiltRad) * dist + (stackView ? focusY * 0.35 : 0);
    const back = isTopDown ? 0.001 : Math.sin(tiltRad) * dist + heightM * (stackView ? 0.35 : 0.05);
    camera.position.set(
      stackView ? dist * 0.35 : 0,
      Math.max(elev, stackView ? focusY + 4 : 4),
      back,
    );
    // Plan prévu pour la vue maquette (appartement témoin…) : cadrage 3/4 plongeant.
    if (dollhouseFraming && !stackView && !isTopDown) {
      const pose = dollhouseOverviewPose({ widthM, depthM: heightM, fovDeg: fov, aspect: viewportAspect });
      camera.position.set(...pose.pos);
    } else if (!stackView && !isTopDown && viewportAspect < PORTRAIT_ASPECT) {
      const pose = portraitOverviewPose({ widthM, depthM: heightM, heightM: wallHeightM, focusY, fovDeg: fov, aspect: viewportAspect });
      camera.position.set(...pose.pos);
    }
    camera.lookAt(0, focusY, 0);
    if ('fov' in camera) {
      (camera as THREE.PerspectiveCamera).fov = fov;
    }
    camera.updateProjectionMatrix();
    // « Recentrer » revient à ce cadrage (et non à la position initiale du canvas).
    const controls = (orbitControlsRef as { current?: { target?: THREE.Vector3; update?: () => void; saveState?: () => void } } | undefined)?.current;
    if (controls?.target) {
      controls.target.set(0, focusY, 0);
      controls.update?.();
      controls.saveState?.();
    }
    if (introReplayKey !== introReplaySeenRef.current) {
      // Aperçu demandé depuis l’éditeur : on rejoue l’arrivée choisie.
      introReplaySeenRef.current = introReplayKey;
      introPlayedRef.current = false;
    }
    if (introFlyIn && !introPlayedRef.current && introView !== 'none') {
      introPlayedRef.current = true;
      const center = new THREE.Vector3(0, focusY, 0);
      const framing = camera.position.clone();
      const offset = framing.clone().sub(center);
      // Départ : plus loin, plus haut, décalé de 70° autour de la salle.
      const start = offset.clone().multiplyScalar(1.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), -1.22);
      start.y = Math.max(start.y, offset.length() * 1.25);
      const from = start.add(center);
      if (isPresetIntroView(introView)) {
        // Entrée, scène, table d’honneur : on part du ciel et le parent conduit le travelling.
        if (!reduceMotion) {
          camera.position.copy(from);
          camera.lookAt(center);
        }
        onIntroPresetRef.current?.(introView);
      } else {
        let to = framing;
        if (introView === 'top') {
          const topDist = topDownIntroDistance({ widthM, depthM: heightM, fovDeg: fov, aspect: viewportAspect })
            + (stackView ? topStoryElev + wallHeightM : wallHeightM) * 0.5;
          // Un léger décalage vers le sud garde le nord en haut de l’écran, comme sur le plan 2D.
          to = new THREE.Vector3(0, focusY + topDist, 0.001);
        } else if (introView === 'dollhouse' && !stackView) {
          const pose = dollhouseOverviewPose({ widthM, depthM: heightM, fovDeg: fov, aspect: viewportAspect });
          to = new THREE.Vector3(...pose.pos);
        }
        if (reduceMotion) {
          // Sans animation (préférence système) : on se pose directement sur la perspective choisie.
          camera.position.copy(to);
          camera.lookAt(center);
          controls?.update?.();
        } else {
          camera.position.copy(from);
          camera.lookAt(center);
          pendingIntroRef.current = { from, to };
        }
      }
    }
  }, [camera, depthAmount, widthM, heightM, qualitySettings.fov, walkthroughActive, stackView, focusY, topStoryElev, wallHeightM, viewportAspect, orbitControlsRef, introFlyIn, reduceMotion, dollhouseFraming, introView, introReplayKey]);

  const tiltedRef = useRef<boolean | null>(null);
  // Le déplacement latéral (deux doigts) reste libre mais la cible ne quitte pas les abords de la salle :
  // on ne peut pas « perdre » la salle hors du cadre.
  const clampOrbitTarget = useCallback((event?: { target?: unknown }) => {
    const ctrl = event?.target as { target?: THREE.Vector3; object?: THREE.Camera } | undefined;
    const target = ctrl?.target;
    const orbitCamera = ctrl?.object;
    if (!target || !orbitCamera) return;
    const across = Math.hypot(orbitCamera.position.x - target.x, orbitCamera.position.z - target.z);
    const tilted = across > Math.max(0, orbitCamera.position.y - target.y) * TILTED_FROM;
    if (tilted !== tiltedRef.current) {
      tiltedRef.current = tilted;
      onTiltChange?.(tilted);
    }
    const halfW = widthM / 2 + 2;
    const halfD = heightM / 2 + 2;
    const topY = focusY + wallHeightM + topStoryElev + 6;
    const x = THREE.MathUtils.clamp(target.x, -halfW, halfW);
    const y = THREE.MathUtils.clamp(target.y, -2, topY);
    const z = THREE.MathUtils.clamp(target.z, -halfD, halfD);
    const dx = x - target.x;
    const dy = y - target.y;
    const dz = z - target.z;
    if (dx === 0 && dy === 0 && dz === 0) return;
    target.set(x, y, z);
    orbitCamera.position.x += dx;
    orbitCamera.position.y += dy;
    orbitCamera.position.z += dz;
  }, [widthM, heightM, focusY, wallHeightM, topStoryElev, onTiltChange]);

  const [dragSession, setDragSession] = React.useState<DragSession | null>(null);

  const moveAny = useCallback(
    (kind: WebGLSelectableKind, id: string, x: number, y: number) => onMoveItem?.(kind, id, x, y),
    [onMoveItem],
  );

  const armDrag = useCallback(
    (kind: WebGLSelectableKind, id: string, itemX: number, itemY: number, e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      const ctrl = orbitControlsRef as { current?: { enabled?: boolean } | null } | undefined;
      if (ctrl?.current) ctrl.current.enabled = false;
      setDragSession({
        kind,
        id,
        itemX,
        itemY,
        originX: e.nativeEvent.clientX,
        originY: e.nativeEvent.clientY,
      });
    },
    [orbitControlsRef],
  );

  // Marche de chaque gradin prolongée jusqu’à la rangée qui la surplombe (même bloc de gradins),
  // et hauteur de contremarche de chaque rang par rapport à celui du dessous (demi-marches d’allée).
  const { riserTreadById, riserRiseById } = useMemo(() => {
    const rows = blueprint.furniture.filter(
      (f): f is Extract<typeof f, { kind: 'row' }> => f.kind === 'row',
    );
    const tread = new Map<string, number>();
    const rise = new Map<string, number>();
    for (const row of rows) {
      const elev = row.elevationM ?? (row.tier > 0 ? row.tier * 0.38 : 0);
      let best = Infinity;
      let above: { id: string; elev: number } | null = null;
      for (const other of rows) {
        if (other.id === row.id || other.storyId !== row.storyId) continue;
        const otherElev = other.elevationM ?? (other.tier > 0 ? other.tier * 0.38 : 0);
        if (otherElev <= elev + 0.02 || Math.abs(other.x - row.x) > 8 || (other.rotation ?? 0) !== (row.rotation ?? 0)) continue;
        const dy = ((other.y - row.y) / 100) * heightM;
        if (dy > 0.3 && dy < best) {
          best = dy;
          above = { id: other.id, elev: otherElev };
        }
      }
      if (Number.isFinite(best) && best < 3 && above) {
        tread.set(row.id, Math.max(0.5, best - RISER_FRONT_OVERHANG_M + 0.02));
        rise.set(above.id, Math.min(rise.get(above.id) ?? Infinity, above.elev - elev));
      }
    }
    return { riserTreadById: tread, riserRiseById: rise };
  }, [blueprint.furniture, heightM]);
  const riserFinish = blueprint.metadata.showWalls === false ? 'stone' : 'wood';
  const finishForRow = (row: { chairStyle?: string }) =>
    riserFinish === 'wood' && row.chairStyle === 'cinema' ? 'carpet' as const : riserFinish;

  // Blocs de gradins (même groupe, même orientation) : garde-corps continus qui suivent la pente
  // sur les deux flancs, et lisse de sécurité derrière le dernier rang.
  const amphitheaterBanks = useMemo(() => {
    const rows = blueprint.furniture.filter(
      (f): f is Extract<typeof f, { kind: 'row' }> =>
        f.kind === 'row' && !f.onStand && Boolean(f.groupId) && ((f.elevationM ?? 0) > 0.05 || f.tier > 0),
    );
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = `${row.groupId}|${row.storyId ?? ''}|${row.rotation ?? 0}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const banks: Array<{ key: string; storyId?: string; finish: 'wood' | 'stone' | 'carpet'; rails: AmphitheaterBankRail[] }> = [];
    for (const [key, list] of groups) {
      if (list.length < 2) continue;
      const sorted = [...list].sort(
        (a, b) => (a.elevationM ?? a.tier * 0.38) - (b.elevationM ?? b.tier * 0.38),
      );
      const top = sorted[sorted.length - 1];
      const topElev = top.elevationM ?? top.tier * 0.38;
      if (topElev < 0.6) continue;
      const RAIL_H = 0.9;
      const toWorld = (row: (typeof sorted)[number], lx: number, y: number, lz: number): [number, number, number] => {
        const [wx, wz] = pctToWorld(row.x, row.y, widthM, heightM);
        const r = ((row.rotation ?? 0) * Math.PI) / 180;
        return [wx + lx * Math.cos(r) + lz * Math.sin(r), y, wz - lx * Math.sin(r) + lz * Math.cos(r)];
      };
      const geom = (row: (typeof sorted)[number]) => {
        const count = clampRowSeatCount(row.seatCount);
        const ext = riserExtentX(count, 0.55, row.aisleSplit === true, row.aisleWidthPct ?? 14, row.sideAisleM ?? 0);
        const curveF = rowCurveFactor(row.curve ?? 0);
        const elev = Math.max(row.elevationM ?? row.tier * 0.38, 0.14);
        const tread = riserTreadById.get(row.id) ?? RISER_TREAD_M;
        return {
          ...ext,
          elev,
          zFront: (x: number) => rowArcZ(x, 0.55, curveF) - RISER_FRONT_OVERHANG_M,
          zBack: (x: number) => rowArcZ(x, 0.55, curveF) + tread,
        };
      };
      const rails: AmphitheaterBankRail[] = [];
      for (const side of [-1, 1] as const) {
        const points: AmphitheaterBankRail['points'] = [];
        const posts: AmphitheaterBankRail['posts'] = [];
        sorted.forEach((row, i) => {
          const g = geom(row);
          const x = side < 0 ? g.x0 + 0.07 : g.x1 - 0.07;
          const front = toWorld(row, x, g.elev, g.zFront(x) + 0.1);
          // La main courante démarre au sol devant le premier gradin, comme une rampe d’escalier.
          if (i === 0) {
            const start = toWorld(row, x, 0, g.zFront(x) - 0.25);
            points.push([start[0], RAIL_H, start[2]]);
            posts.push([start[0], 0, start[2], RAIL_H]);
          }
          points.push([front[0], g.elev + RAIL_H, front[2]]);
          if (i % 2 === 1 || i === sorted.length - 1) posts.push([front[0], g.elev, front[2], RAIL_H]);
          if (i === sorted.length - 1) {
            const back = toWorld(row, x, g.elev, g.zBack(x) - 0.06);
            points.push([back[0], g.elev + RAIL_H, back[2]]);
            posts.push([back[0], g.elev, back[2], RAIL_H]);
          }
        });
        rails.push({ points, posts });
      }
      // Lisse arrière du dernier rang (chute vers l’arrière du bloc).
      const g = geom(top);
      const back: AmphitheaterBankRail = { points: [], posts: [] };
      const n = 12;
      for (let i = 0; i <= n; i += 1) {
        const x = g.x0 + 0.07 + ((g.x1 - g.x0 - 0.14) * i) / n;
        const p = toWorld(top, x, g.elev + RAIL_H + 0.1, g.zBack(x) - 0.06);
        back.points.push(p);
        // Pas de poteau au milieu d’une allée centrale.
        if (i % 3 === 0 && !(top.aisleSplit && i === n / 2)) back.posts.push([p[0], g.elev, p[2], RAIL_H + 0.1]);
      }
      rails.push(back);
      banks.push({ key, storyId: top.storyId, finish: finishForRow(top), rails });
    }
    return banks;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blueprint.furniture, widthM, heightM, riserTreadById, riserFinish]);

  const blockedByTable = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const seat of blockedSeats) {
      const list = map.get(seat.tableId) ?? [];
      list.push(seat.seatIndex);
      map.set(seat.tableId, list);
    }
    return map;
  }, [blockedSeats]);
  // Point le plus haut du lieu : murs, ou dernier rang avec son garde-corps et sa toiture.
  const venueTopM = useMemo(() => Math.max(
    stackViewFocusY(blueprint) * 2,
    ...resolveBlueprintWalls(blueprint).map((w) => worldElevationForStory(blueprint, w.storyId) + (w.heightM ?? 3)),
    ...blueprint.furniture.map((f) => (f.kind === 'zone' && f.stand ? standTopM(normalizeStand(f.stand)) + (f.stand.roof ? 14 : 3) : 0)),
  ), [blueprint]);
  // Fauteuils des gradins, regroupés par étage et par style.
  const standRowSets = useMemo(() => {
    const sets = new Map<string, StandRow[]>();
    for (const f of blueprint.furniture) {
      if (f.kind !== 'row' || !f.onStand) continue;
      const key = standRowStyleKey(f);
      sets.set(key, [...(sets.get(key) ?? []), f]);
    }
    return [...sets.values()].map((rows) => ({ key: standRowStyleKey(rows[0]), rows }));
  }, [blueprint.furniture]);
  // Au-delà de 200 places (40 sur téléphone), les coutures ne se voient plus et coûteraient trop de triangles.
  const seats = useMemo(() => calculateBlueprintCapacity(blueprint), [blueprint]);
  const fineChairs = qualitySettings.quality !== 'draft' && seats <= (touchScreen || isSmallScreen ? 40 : 200);
  const effects = resolveLightingEffects({
    quality: qualitySettings.quality,
    desktop: !touchScreen && !isSmallScreen,
    seats,
    reduceMotion: Boolean(reduceMotion),
    tooSlow: slowLevel > 0,
  });
  const showcaseEffects = qualitySettings.quality === 'showcase' && !reduceMotion;
  // Occlusion ambiante légère (pieds de chaises, dessous des tables, coins), sans laquelle la scène
  // paraît plate. Téléphones et tablettes en sont dispensés : mémoire et fluidité d'abord.
  const standardEffects = qualitySettings.quality === 'standard' && !reduceMotion && !isSmallScreen && !touchScreen;
  const surfacePickable = !lockOrbit && !dragSession;
  const outdoorSurroundings = resolveOutdoorSurroundings(blueprint.metadata.outdoorSurroundings);

  const windowMood = resolveWindowView(lighting, outdoorSurroundings !== 'none');
  const windowView = useMemo(() => {
    if (!windowMood) return null;
    return {
      mood: windowMood,
      walls: walls.map((wall) => {
        const [x0, z0] = pctToWorld(wall.start.x, wall.start.y, widthM, heightM);
        const [x1, z1] = pctToWorld(wall.end.x, wall.end.y, widthM, heightM);
        return { x0, z0, x1, z1 };
      }),
    };
  }, [windowMood, walls, widthM, heightM]);

  const [lightPlace] = useState(createLightPlaceStore);
  const lampSlots = roomLampSlots(qualitySettings.quality, touchScreen || isSmallScreen);
  const environmentIntensity = lighting.environmentIntensity * (qualitySettings.environment ? qualitySettings.environmentIntensity / 0.28 : 0.8);
  const roofShown = !dollhouse && isBlueprintRoofVisible(blueprint.metadata);
  const roofStyle = blueprint.metadata.roofStyle ?? 'flat';
  /** Murs vus de la caméra : ceux qui cachent la salle s’effacent dans l’éditeur, et aucun ne laisse voir une étiquette au travers. */
  const wallScreens = useMemo(() => {
    if (stackView || dollhouse || !isBlueprintWallsVisible(blueprint.metadata)) return [];
    const outline = (footprint ? outlinePolygonPoints(footprint) : []).map((p) => {
      const [x, z] = pctToWorld(p.x, p.y, widthM, heightM);
      return { x, z };
    });
    return walls.filter((wall) => isStoryVisible(blueprint, wall.storyId)).map((wall) => {
      const [x0, z0] = pctToWorld(wall.start.x, wall.start.y, widthM, heightM);
      const [x1, z1] = pctToWorld(wall.end.x, wall.end.y, widthM, heightM);
      return wallScreen({ id: wall.id, x0, z0, x1, z1, topM: worldElevationForStory(blueprint, wall.storyId) + (wall.heightM ?? 3) }, outline);
    });
  }, [blueprint, footprint, walls, widthM, heightM, stackView, dollhouse]);
  /** Restent visibles, d’où qu’on les regarde : le mur en cours de réglage, et ceux décorés côté rue. */
  const seenWalls = useMemo(() => {
    const kept = new Set(selected.filter((s) => s.kind === 'wall').map((s) => s.id));
    for (const wall of walls) if (wall.art?.some((art) => wallArtFace(art) === 'outside')) kept.add(wall.id);
    return kept.size ? wallScreens.map((wall) => (kept.has(wall.id) ? { ...wall, out: undefined } : wall)) : wallScreens;
  }, [wallScreens, walls, selected]);
  // Avec un toit, la salle se regarde aussi du dehors : la façade reste entière.
  const openWalls = !readOnly && !wallEditMode && !roofShown && !presentationMode;
  /** Ce qui éclaire la salle : le jour, arrêté par le toit ou le plafond, et ses luminaires. */
  const lightRoom = useMemo(() => {
    const floors = resolveStories(blueprint);
    // Même emprise que le toit : un débord fantôme arrêterait le soleil avant les fenêtres.
    const outlinePts = footprint ? outlinePolygonPoints(footprint) : [];
    const corners = outlinePts.length >= 3 ? outlinePts : [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const outline: RoofPoint[] = corners.map((p) => {
      const [x, z] = pctToWorld(p.x, p.y, widthM, heightM);
      return { x, z };
    });
    const wallsShown = isBlueprintWallsVisible(blueprint.metadata) ? resolveBlueprintWalls(blueprint).filter((w) => isStoryVisible(blueprint, w.storyId)) : [];
    const walled = wallsShown.length > 0;
    const roofed = roofShown && !isRoofOpenToSky(roofStyle);
    // Cour à ciel ouvert : des murs, mais pas de plafond à poser dessus.
    const openSky = blueprint.metadata.openSky === true && !roofShown;
    // Salle par salle, le plafond n’est visible que d’en dessous : un étage empilé ne le cache pas.
    const ceiled = !dollhouse && !roofShown && !openSky && walled && (spaceRooms.length > 0 || (!stackView && floors.length <= 1));
    const covered = roofed || ceiled;
    const ceilingY = (stackView ? topStoryElev : floors.length <= 1 ? floors[0]?.elevationM ?? 0 : worldElevationForStory(blueprint, resolveActiveStoryId(blueprint))) + wallHeightM;
    const roofShare = roofShown ? roofDaylightShare(roofStyle) : 0;
    const type = resolveChandelierType(blueprint.metadata.chandelierType);
    const { ceiling, small } = collectRoomLamps({
      blueprint,
      widthM,
      heightM,
      wallHeightM,
      autoChandeliers: { count: dollhouse ? 0 : ambientChandeliers, style: type === 'recessed' ? null : AMBIENT_CHANDELIER_MODEL[type] },
      autoBaseY: stackView ? topStoryElev : 0,
      openAirNight: lighting.preset === 'night' && !walled && !covered,
    });
    const floorM2 = Math.abs(polygonArea(outline));
    const placed = ceiling.length > 0;
    const fabric = isTentVenue(blueprint) || roofShare >= 0.25;
    // Bâtiment : un plafond et des spots par salle ; un lustre dans l’une n’éteint pas les autres.
    const ceilings = spaceRooms.filter((room) => !room.space.openSky).map((room) => {
      const [x0, z0] = pctToWorld(room.x, room.y, widthM, heightM);
      const [x1, z1] = pctToWorld(room.x + room.w, room.y + room.h, widthM, heightM);
      const lit = ceiling.some((lamp) => lamp.x > x0 && lamp.x < x1 && lamp.z > z0 && lamp.z < z1);
      const y = worldElevationForStory(blueprint, room.storyId) + (room.space.ceilingM ?? wallHeightM);
      const corners4 = [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];
      return { id: room.id, y, outline: { shape: 'custom' as const, x: room.x, y: room.y, w: room.w, h: room.h }, spots: lit ? [] : ceilingDownlights(corners4, y, Math.max(6, Math.round(60 / spaceRooms.length))) };
    });
    const spots = spaceRooms.length ? ceilings : [{ id: 'salle', y: ceilingY, spots: placed ? [] : ceilingDownlights(outline, ceilingY) }];
    const downlights = walled && !fabric && !openSky ? spots.flatMap((group) => group.spots) : [];
    // Tente ou plein air la nuit, sans luminaire posé : une lueur chaude (bougies, lanternes) au-dessus des tables.
    const glow: RoomLamp[] = !placed && !downlights.length && lighting.preset === 'night'
      ? [1, -1].map((s) => ({ x: s * widthM * 0.22, y: 2.9, z: s * heightM * 0.16, color: '#ffce82', intensity: walled || covered ? 9 : 1.3, reach: Math.max(widthM, heightM) * 1.1 }))
      : [];
    const main = placed || downlights.length ? [...ceiling, ...downlights] : glow;
    const level = lampLevel(main, floorM2) + (walled && blueprint.metadata.showUplights === true ? 0.2 : 0);
    const color = mergeLamps(main, 1)[0]?.color ?? '#fff1dc';
    const cover = {
      walled,
      covered,
      roofShare,
      daylight: daylightAccess(outline, wallsShown.map((w) => {
        const [x0, z0] = pctToWorld(w.start.x, w.start.y, widthM, heightM);
        const [x1, z1] = pctToWorld(w.end.x, w.end.y, widthM, heightM);
        return { x0, z0, x1, z1, heightM: w.heightM, openings: w.openings ?? [] };
      }), wallHeightM),
    };
    const summary = { level, color, placed };
    return {
      outline,
      covered,
      roofed,
      ceiled,
      ceilingY,
      wells: roofShown && roofStyle === 'skylight' ? skylightWells(outline) : [],
      lamps: mergeLamps([...main, ...small], lampSlots),
      // Une charpente apparente n'a pas de faux plafond où les encastrer.
      spots: downlights.length && covered && (ceiled || FLAT_CEILING_ROOFS.has(roofStyle)) ? spots : [],
      ceilings,
      rigs: {
        open: resolveLightRig(lighting, cover, summary, 'open'),
        outside: resolveLightRig(lighting, cover, summary, 'outside'),
        inside: resolveLightRig(lighting, cover, summary, 'inside'),
      },
    };
  }, [blueprint, footprint, spaceRooms, widthM, heightM, wallHeightM, topStoryElev, stackView, dollhouse, roofShown, roofStyle, ambientChandeliers, lighting, lampSlots]);

  return (
    <WindowViewContext.Provider value={windowView}>
    <LightPlaceContext.Provider value={lightPlace}>
    <StringLightPowerContext.Provider value={0}>
    <ChairDetailContext.Provider value={fineChairs}>
    <FoliageDetailContext.Provider value={fineChairs && !touchScreen && !isSmallScreen ? 1 : 0.5}>
      {captureApiRef ? <CaptureBridge apiRef={captureApiRef} /> : null}
      {slowLevel < MAX_SLOW_LEVEL ? <FluidityWatch key={slowLevel} first={slowLevel === 0} onSlow={onSlow} /> : null}
      <CameraRange spanM={Math.max(widthM, heightM)} topM={venueTopM} />
      <ScenicLights
        widthM={widthM}
        heightM={heightM}
        lighting={lighting}
        shadowMapSize={qualitySettings.shadowMapSize}
        hasSurroundings={outdoorSurroundings !== 'none'}
        indoors={lightRoom.covered ? { ceilingM: wallHeightM, backZ: ambianceInterior ? ambianceInterior.cz - ambianceInterior.d / 2 : -heightM * 0.48 } : null}
      />
      <RoomLightRig
        rigs={lightRoom.rigs}
        place={lightPlace}
        lamps={lightRoom.lamps}
        slots={lampSlots}
        outline={lightRoom.outline}
        holes={lightRoom.wells}
        ceilingY={lightRoom.ceilingY}
        roofed={lightRoom.roofed}
        ceiled={lightRoom.ceiled}
        shadowMapSize={qualitySettings.shadowMapSize}
        // Cadre d'ombre resserré sur la salle (demi-diagonale ≤ 0,71 × la plus grande dimension, plus
        // la marge des murs vus de biais) : des texels fins, donc des ombres nettes et visibles.
        shadowFrame={Math.max(widthM, heightM) * 0.75 + 2}
        // Pénombre PCF en texels, ramenée à une largeur constante au sol. Au-delà d'environ 8 cm de
        // flou, l'ombre d'un pied de chaise ou d'une assise s'efface.
        shadowRadius={(lighting.preset === 'day' ? 0.9 : lighting.preset === 'night' ? 1.5 : 1.2) * (qualitySettings.shadowMapSize / 1024)}
        shadowNormalBias={lighting.preset === 'day' ? 0.018 : 0.04}
        skyBias={lighting.preset === 'day' ? -0.00008 : -0.00018}
        environmentIntensity={environmentIntensity}
      />
      {lighting.stageLight && stageSpot ? <StageFrontLight {...stageSpot} intensity={lighting.stageLight} /> : null}
      {/* Lumières de la salle : baissées en fondu pendant une vidéo à l'écran. */}
      <HouseLightsExposure exposure={lighting.exposure * (qualitySettings.exposure / 1.16)} />

      {lighting.fogStrength !== undefined ? (
        lighting.fogStrength > 0.01 ? (
          // Brouillard réglé à la main : de très lointain (0) à épais autour de la salle (1).
          <CameraRelativeFog
            color={lighting.fogColor}
            near={Math.max(widthM, heightM) * (0.4 + (1 - lighting.fogStrength) * 4)}
            far={Math.max(widthM, heightM) * (1.6 + (1 - lighting.fogStrength) * 12)}
            referenceDistance={Math.max(widthM, heightM) * 1.2}
          />
        ) : null
      ) : qualitySettings.fog ? (
        <CameraRelativeFog
          color={lighting.fogColor}
          near={Math.max(10, Math.max(widthM, heightM) * (lighting.preset === 'night' ? 0.7 : 1.0))}
          far={Math.max(32, Math.max(widthM, heightM) * (lighting.preset === 'dusk' ? 3.6 : lighting.preset === 'night' ? 2.0 : 3.0))}
          referenceDistance={Math.max(widthM, heightM) * 1.2}
        />
      ) : null}

      {qualitySettings.environment ? (
        <Room3DSubErrorBoundary
          name="Environment"
          fallback={<LocalRoomEnvironment intensity={environmentIntensity} />}
        >
          <Environment
            files={environmentMapUrl(lighting.environmentPreset)}
            environmentIntensity={environmentIntensity}
          />
        </Room3DSubErrorBoundary>
      ) : (
        // Sans HDRI (brouillon / mobile) : reflets locaux légers pour que métaux et vernis restent lisibles.
        <LocalRoomEnvironment intensity={environmentIntensity} />
      )}

      {walkthroughActive ? (
        <RoomWalkthroughCamera
          blueprint={blueprint}
          active={walkthroughActive}
          onProgress={onWalkthroughProgress}
          onComplete={onWalkthroughComplete}
        />
      ) : null}

      {qualitySettings.contactShadows ? (
        <SteadyContactShadows
          plan={blueprint}
          key={`contact-shadows-${blueprint.furniture.length}-${blueprint.fixtures?.length}-${stackView ? 'stack' : 'single'}`}
          opacity={
            qualitySettings.contactShadowsOpacity
            * (lighting.preset === 'night' ? 0.45 : lighting.preset === 'dusk' ? 0.75 : 0.85)
            * (blueprint.metadata.floorImageFit === 'cover' || blueprint.metadata.floorImageUrl ? 0.55 : 1)
          }
          scale={Math.max(widthM, heightM) * 1.35}
          blur={qualitySettings.contactShadowsBlur * (lighting.preset === 'dusk' ? 1.15 : 1)}
          far={8}
          resolution={Math.min(qualitySettings.contactShadowsResolution, touchScreen || isSmallScreen ? 512 : 1024)}
          color={
            lighting.preset === 'night' ? '#020617'
              : lighting.preset === 'dusk' ? '#431407'
                : lighting.preset === 'banquet' ? '#2a1810'
                  : '#1c1917'
          }
          frames={qualitySettings.quality === 'showcase' ? 24 : touchScreen || isSmallScreen ? 3 : 12}
        />
      ) : null}

      {stackView ? (
        <StoryStackDecks
          widthM={widthM}
          heightM={heightM}
          wallHeightM={wallHeightM}
          stories={stories}
          activeStoryId={resolveActiveStoryId(blueprint)}
          hideLabels={hideLabels}
          blueprint={blueprint}
        />
      ) : (
        <FloorPlane
          widthM={widthM}
          heightM={heightM}
          floorType={floorType}
          floorImageUrl={blueprint.metadata.floorImageUrl}
          floorImageFit={blueprint.metadata.floorImageFit}
          floorImageTileM={blueprint.metadata.floorImageTileM}
          floorColor={blueprint.metadata.floorColor}
          outline={footprint}
          onPointerMissed={() => onSelect(null)}
          stairHoles={activeStoryStairHoles}
          poolHoles={groundPoolHoles}
          reflections={effects.floorReflections}
          reflectionEvery={effects.reflectionEvery}
          hdTextures={hdTextures}
        />
      )}

      {!stackView && outdoorSurroundings !== 'none' ? (
        <OutdoorSurroundingsScene
          kind={outdoorSurroundings}
          settings={blueprint.metadata.environment}
          widthM={widthM}
          depthM={heightM}
          lite={qualitySettings.quality === 'draft'}
          groundHoles={groundPoolHoles}
        />
      ) : null}

      {/* Texture de sol sur l’étage RDC en vue empilée */}
      {stackView ? (
        <group position={[0, (stories[0]?.elevationM ?? 0) + 0.01, 0]}>
          <FloorPlane
            widthM={spaceRooms.length ? widthM : widthM * 0.98}
            heightM={spaceRooms.length ? heightM : heightM * 0.98}
            floorType={floorType}
            floorImageUrl={blueprint.metadata.floorImageUrl}
            floorImageFit={blueprint.metadata.floorImageFit}
            floorImageTileM={blueprint.metadata.floorImageTileM}
            floorColor={blueprint.metadata.floorColor}
            outline={blueprint.roomOutline}
            onPointerMissed={() => onSelect(null)}
          />
        </group>
      ) : null}

      {(() => {
        const foundation = resolveFoundation(blueprint);
        if (foundation.kind === 'none' || foundation.heightM <= 0) return null;
        const h = foundation.heightM;
        return (
          <mesh position={[0, -h / 2 - 0.01, 0]} receiveShadow castShadow>
            <boxGeometry args={[widthM * 1.04, h, heightM * 1.04]} />
            {/* Face du dessus masquée quand une piscine est creusée : sinon elle bouche le bassin. */}
            {[0, 1, 2, 3, 4, 5].map((face) => (
              <meshStandardMaterial
                key={face}
                attach={`material-${face}`}
                color={foundation.color ?? '#78716c'}
                roughness={0.92}
                metalness={0.05}
                // Le sol de la salle, 8 mm plus haut, est lui-même reculé : sans marge ils se disputaient l’image en vue rasante.
                polygonOffset
                polygonOffsetFactor={3}
                polygonOffsetUnits={3}
                visible={!(face === 2 && groundPoolHoles.length > 0)}
              />
            ))}
          </mesh>
        );
      })()}

      {lightRoom.ceiled || (lightRoom.roofed && !stackView && FLAT_CEILING_ROOFS.has(roofStyle)) ? (spaceRooms.length ? lightRoom.ceilings : [{
        id: 'salle', y: (stories[0]?.elevationM ?? 0) + wallHeightM, outline: blueprint.roomOutline,
      }]).map((ceiling) => (
        <InteriorCeiling
          key={ceiling.id}
          widthM={widthM}
          heightM={heightM}
          y={ceiling.y - 0.01}
          outline={ceiling.outline}
          finish={ceilingFinishFromRoomType(blueprint.roomType)}
          bounce={lightRoom.rigs.inside.ceilingGlow}
          holes={lightRoom.wells}
          color={/^#[0-9a-f]{6}$/i.test(blueprint.metadata.wallPaintColor ?? '') ? mixHex(blueprint.metadata.wallPaintColor as string, '#ffffff', 0.7) : '#f3efe8'}
        />
      )) : null}

      {lightRoom.spots.map((group) => <CeilingDownlights key={group.id} spots={group.spots} ceilingY={group.y} />)}

      {roofShown && (
        <HiddenFromAbove enabled={!readOnly} belowM={standRowSets.length ? venueTopM : null}>
          <RoofMesh
            widthM={widthM}
            heightM={heightM}
            wallHeightM={wallHeightM}
            outline={blueprint.roomOutline}
            color={blueprint.metadata.roofColor ?? '#d6d3d1'}
            opacity={blueprint.metadata.roofOpacity ?? 0.45}
            roofStyle={roofStyle}
            baseElevationM={stackView ? topStoryElev : 0}
            blueprint={blueprint}
          />
        </HiddenFromAbove>
      )}

      <group position={[0, stackView ? topStoryElev : 0, 0]}>
        <RoomAmbiance
          widthM={widthM}
          heightM={heightM}
          wallHeightM={wallHeightM}
          flags={{
            chandeliers: !dollhouse && ambientChandeliers > 0,
            // Les uplights du jeu LED remplacent les uplights classiques (jamais les deux).
            uplights: isBlueprintWallsVisible(blueprint.metadata) && blueprint.metadata.showUplights === true && !(ledOn && ledShow.uplights),
            curtains: !dollhouse && isBlueprintWallsVisible(blueprint.metadata) && blueprint.metadata.showCurtains === true,
            plants: blueprint.metadata.showDecorPlants === true,
          }}
          curtainColor={blueprint.metadata.curtainColor}
          interior={ambianceInterior}
          maxUplights={qualitySettings.maxUplights}
          chandelierType={blueprint.metadata.chandelierType}
          chandelierCount={ambientChandeliers}
        />
      </group>

      {ledOn && ledFaces.length ? (
        <LedShowLights show={dollhouse ? { ...ledShow, cove: false } : ledShow} faces={ledFaces} maxPointLights={Math.max(2, qualitySettings.maxChandeliers * 2)} />
      ) : null}

      {!presentationMode && !hideLabels && !stackView ? (
        <gridHelper
          args={[Math.max(widthM, heightM), 24, '#64748b', '#334155']}
          position={[0, 0.015, 0]}
          // Repère d’édition discret : il guide la pose sans quadriller le sol comme un carrelage.
          onUpdate={(grid: THREE.GridHelper) => {
            const m = grid.material as THREE.LineBasicMaterial;
            m.transparent = true;
            m.opacity = 0.22;
            m.depthWrite = false;
          }}
        />
      ) : null}

      {isBlueprintWallsVisible(blueprint.metadata)
        ? walls.filter((wall) => isStoryVisible(blueprint, wall.storyId)).map((wall) => (
        <group key={wall.id} position={[0, worldElevationForStory(blueprint, wall.storyId), 0]}>
          <SeeThroughWall enabled={openWalls} screen={seenWalls.find((w) => w.id === wall.id)}>
          <WallMesh
            wall={wall}
            widthM={widthM}
            heightM={heightM}
            paintColor={blueprint.metadata.wallPaintColor}
            fabric={isTentVenue(blueprint)}
            cutawayM={dollhouse ? DOLLHOUSE_WALL_CUT_M : undefined}
            hdTextures={hdTextures}
            selected={selected.some((s) => s.kind === 'wall' && s.id === wall.id)}
            onSelect={(e) => onSelect({ kind: 'wall', id: wall.id }, { additive: Boolean(e?.shiftKey || e?.metaKey || e?.ctrlKey) })}
          />
          </SeeThroughWall>
        </group>
      ))
        : null}

      {blueprint.fixtures
        .filter((f) => isStoryVisible(blueprint, f.storyId))
        // Vue maquette : les suspensions flotteraient au-dessus des murs coupés.
        .filter((f) => !dollhouse || (f.kind !== 'chandelier' && f.kind !== 'stringLight'))
        .map((f) => {
        /** Surfaces plates : ne capturent pas les clics en mode caméra bloquée. */
        const isSurfaceFixture = f.kind === 'carpet' || f.kind === 'aisle' || f.kind === 'corridor' || f.kind === 'perimeter' || f.kind === 'decal';
        const fixturePickable = isSurfaceFixture
          ? surfacePickable || selected.some((s) => s.kind === 'fixture' && s.id === f.id)
          : true;
        const canDragFixture = !readOnly && !wallEditMode && (!isSurfaceFixture || surfacePickable || selected.some((s) => s.kind === 'fixture' && s.id === f.id));
        const isTabletopScreen =
          f.kind === 'screen' &&
          (f.screenKind === 'tableMonitor' ||
            f.screenKind === 'laptop' ||
            f.screenKind === 'desktopPc');
        const sitsOnRaisedSurface =
          f.kind === 'instrument' ||
          f.kind === 'bar' ||
          isTabletopScreen;
        const raisedSurface = sitsOnRaisedSurface
          ? resolveFurnitureSurfaceAt(blueprint, f.x + f.w / 2, f.y + f.h / 2, {
              allowTable: isTabletopScreen,
              ignoreId: f.id,
            })
          : null;
        const isFixtureSelected = selected.some((s) => s.kind === 'fixture' && s.id === f.id);
        const [fixtureX, fixtureZ] = pctToWorld(f.x + f.w / 2, f.y + f.h / 2, widthM, heightM);
        // Accrochée au mur, une télévision ou une enseigne s’efface avec lui au lieu de flotter.
        const carrier = (f.screenKind === 'wallTv' && !isLowTv(f)) || (f.customElement?.elevationM ?? 0) > 0.3
          ? hungOnWall(seenWalls, { x: fixtureX, z: fixtureZ, depthM: Math.min((f.w / 100) * widthM, (f.h / 100) * heightM) })
          : undefined;
        return (
          <group key={f.id} position={[0, worldElevationForStory(blueprint, f.storyId), 0]}>
          <SeeThroughWall enabled={openWalls && !isFixtureSelected} screen={carrier}>
          <FixtureMesh
            xPct={f.x}
            yPct={f.y}
            wPct={f.w}
            hPct={f.h}
            rotation={f.rotation ?? 0}
            kind={f.kind}
            label={f.label}
            imageUrl={f.imageUrl}
            color={f.color ?? f.flowerColor}
            material={f.material}
            podiumHeightM={f.heightM}
            steps={f.steps}
            hasCouverts={f.hasCouverts}
            stairDirection={f.stairDirection}
            stairStyle={f.stairStyle}
            balconySide={f.balconySide}
            columnShape={f.columnShape}
            doorStyle={f.doorStyle}
            doorSwing={f.doorSwing}
            hasMat={f.hasMat}
            matColor={f.matColor}
            openingMaterial={f.openingMaterial}
            frameColor={f.frameColor}
            aisleStyle={f.aisleStyle}
            hasGoldBorder={f.hasGoldBorder}
            hasSideLanterns={f.hasSideLanterns}
            hasPetals={f.hasPetals}
            surfaceDecor={f}
            chandelierStyle={f.chandelierStyle}
            ceilingM={wallHeightM}
            lightWarmth={f.lightWarmth}
            stageShape={f.stageShape}
            decalKind={f.decalKind}
            pedestalStyle={f.pedestalStyle}
            stageRoof={f.stageRoof}
            podiumStyle={f.podiumStyle}
            instrumentStyle={f.instrumentStyle}
            instrumentFinish={f.instrumentFinish}
            barStyle={f.barStyle}
            speakerStyle={f.speakerStyle}
            barFront={f.barFront}
            barTop={f.barTop}
            barBack={f.barBack}
            barStool={f.barStool}
            barMetal={f.barMetal}
            landscapeStyle={f.landscapeStyle}
            homeStyle={f.homeStyle}
            homeMetalFinish={f.homeMetalFinish}
            garden={f.garden}
            poolShape={f.poolShape}
            pool={f.pool}
            poolSunken={sunkenPoolIds.has(f.id)}
            customElement={f.customElement}
            flowerType={f.flowerType}
            fixtureId={f.id}
            screenKind={f.screenKind}
            screenRatio={f.screenRatio}
            screenElevationM={f.screenElevationM}
            screenTiltDeg={f.screenTiltDeg}
            screenPowered={f.screenPowered}
            screenFrameColor={f.screenFrameColor}
            screenContent={f.screenContent}
            screenThrowM={
              f.kind === 'screen' && f.screenKind === 'cinemaScreen' && isBlueprintWallsVisible(blueprint.metadata)
                ? computeScreenThrowM({
                    cxPct: f.x + f.w / 2,
                    cyPct: f.y + f.h / 2,
                    rotationDeg: f.rotation ?? 0,
                    outline: blueprint.roomOutline ?? defaultRoomOutline(),
                    widthM,
                    depthM: heightM,
                  }) ?? undefined
                : undefined
            }
            imageCrop={f.imageCrop}
            surfaceElevationM={raisedSurface?.elevationM ?? 0}
            widthM={widthM}
            roomDepthM={heightM}
            selected={isFixtureSelected}
            onSelect={(e) => onSelect({ kind: 'fixture', id: f.id }, { additive: Boolean(e?.shiftKey || e?.metaKey || e?.ctrlKey) })}
            onDragStart={canDragFixture ? (e) => armDrag('fixture', f.id, f.x, f.y, e) : undefined}
            readOnly={readOnly || wallEditMode}
            pickable={fixturePickable}
            hideLabels={hideLabels}
          />
          </SeeThroughWall>
          </group>
        );
      })}

      {amphitheaterBanks
        .filter((bank) => isStoryVisible(blueprint, bank.storyId))
        .map((bank) => (
          <group key={`bank-${bank.key}`} position={[0, worldElevationForStory(blueprint, bank.storyId), 0]}>
            <AmphitheaterBankRails rails={bank.rails} finish={bank.finish} />
          </group>
        ))}
      {standRowSets.filter(({ rows }) => isStoryVisible(blueprint, rows[0].storyId)).map(({ key, rows }) => (
        <group key={key} position={[0, worldElevationForStory(blueprint, rows[0].storyId), 0]}>
          <StandRows
            rows={rows}
            widthM={widthM}
            heightM={heightM}
            selected={selected}
            blockedByTable={blockedByTable}
            hideBlocked={hideBlockedSeats}
            castShadow={qualitySettings.rowChairShadows && !(touchScreen || isSmallScreen)}
            light={qualitySettings.quality === 'draft' || touchScreen || isSmallScreen}
            onSelect={onSelect}
            onGrab={readOnly || wallEditMode ? undefined : (row, e, select) => {
              if (select) onSelect({ kind: 'row', id: row.id }, { additive: e.shiftKey || e.metaKey || e.ctrlKey });
              armDrag('row', row.id, row.x, row.y, e);
            }}
          />
        </group>
      ))}

      {blueprint.furniture.filter((item) => isStoryVisible(blueprint, item.storyId)).map((item) => {
        const storyElev = worldElevationForStory(blueprint, item.storyId);
        if (item.kind === 'zone' && item.space) {
          return (
            <group key={item.id} position={[0, storyElev, 0]}>
              <BuildingSpaceFloor
                zone={item}
                space={item.space}
                widthM={widthM}
                heightM={heightM}
                hdTextures={hdTextures}
                selected={selected.some((s) => s.kind === 'zone' && s.id === item.id)}
                hideLabels={hideLabels}
                stairHoles={stackView ? NO_STAIR_HOLES : activeStoryStairHoles}
                poolHoles={groundPoolHoles}
                onPointerMissed={() => onSelect(null)}
              />
            </group>
          );
        }
        if (item.kind === 'zone') {
          return (
            <group key={item.id} position={[0, storyElev, 0]}>
            <ZoneMesh
              xPct={item.x}
              yPct={item.y}
              wPct={item.w}
              hPct={item.h}
              label={item.label}
              material={item.material}
              zoneKind={item.zoneKind}
              color={item.color}
              rotation={item.rotation}
              widthM={widthM}
              heightM={heightM}
              selected={selected.some((s) => s.kind === 'zone' && s.id === item.id)}
              onSelect={(e) => onSelect({ kind: 'zone', id: item.id }, { additive: Boolean(e?.shiftKey || e?.metaKey || e?.ctrlKey) })}
              onDragStart={wallEditMode || readOnly ? undefined : (e) => armDrag('zone', item.id, item.x, item.y, e)}
              readOnly={readOnly || wallEditMode}
              pickable={surfacePickable || Boolean(item.stand) || selected.some((s) => s.kind === 'zone' && s.id === item.id)}
              hideLabels={hideLabels}
              dance={item.zoneKind === 'dance' ? item : undefined}
              plotBorder={item.plotBorder}
              stand={item.stand}
              sportField={item.sportField}
              ceilingM={wallHeightM}
              pricing={item.pricing}
              showPricingLabel={showPricingLabels}
            />
            </group>
          );
        }
        if (item.kind === 'chair') {
          const surface = resolveFurnitureSurfaceAt(blueprint, item.x, item.y, {
            allowTable: false,
            ignoreId: item.id,
          });
          const chairBlocked = (blockedByTable.get(item.id) ?? []).includes(0);
          if (chairBlocked && hideBlockedSeats) return null;
          return (
            <group key={item.id} position={[0, storyElev, 0]}>
            <FreeChairMesh
              xPct={item.x}
              yPct={item.y}
              chairType={item.chairType}
              chairStyle={item.chairStyle}
              seatMaterial={item.seatMaterial}
              chairSeatColor={item.chairSeatColor}
              chairFrameColor={item.chairFrameColor}
              chairImageUrl={item.chairImageUrl}
              rotation={item.rotation}
              elevationM={surface?.elevationM ?? 0}
              label={item.label}
              widthM={widthM}
              heightM={heightM}
              selected={selected.some((s) => (s.kind === 'chair' || s.kind === 'table') && s.id === item.id)}
              onSelect={(e) => {
                if (chairBlocked) return;
                onSelect(
                  { kind: 'chair', id: item.id, seatIndex: 0 },
                  { additive: Boolean(e?.shiftKey || e?.metaKey || e?.ctrlKey) },
                );
              }}
              onDragStart={wallEditMode || readOnly || item.locked ? undefined : (e) => armDrag('chair', item.id, item.x, item.y, e)}
              readOnly={readOnly || wallEditMode || item.locked}
              hideLabels={hideLabels}
            />
            </group>
          );
        }
        // Rangées posées sur un gradin : dessinées en un seul lot, plus bas.
        if (item.kind === 'row' && item.onStand) return null;
        if (item.kind === 'row') {
          const [wx, wz] = pctToWorld(item.x, item.y, widthM, heightM);
          const count = clampRowSeatCount(item.seatCount);
          const surface = resolveFurnitureSurfaceAt(blueprint, item.x, item.y, {
            allowTable: false,
            ignoreId: item.id,
          });
          const elevation = Math.max(
            item.elevationM ?? (item.tier > 0 ? item.tier * 0.38 : 0),
            surface?.elevationM ?? 0,
          );
          const curve = item.curve ?? 0;
          const spacing = 0.55;
          // Si aucun focus explicite n'est défini sur la rangée, orienter vers la scène ou le podium du plan
          const stageFixture = !item.focusX && !item.focusY
            ? blueprint.fixtures.find((f) => f.kind === 'stage' || f.kind === 'podium')
            : undefined;
          const targetFocusX = item.focusX ?? (stageFixture ? stageFixture.x + stageFixture.w / 2 : item.x);
          const targetFocusY = item.focusY ?? (stageFixture ? stageFixture.y + stageFixture.h / 2 : Math.max(4, item.y - 25));
          const [fx, fz] = pctToWorld(targetFocusX, targetFocusY, widthM, heightM);
          const rowRot = ((item.rotation ?? 0) * Math.PI) / 180;

          return (
            <group
              key={item.id}
              position={[wx, storyElev, wz]}
              rotation={[0, rowRot, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ kind: 'row', id: item.id }, { additive: e.shiftKey || e.metaKey || e.ctrlKey });
              }}
              onPointerDown={(e) => {
                if (readOnly || wallEditMode) return;
                e.stopPropagation();
                onSelect({ kind: 'row', id: item.id }, { additive: e.shiftKey || e.metaKey || e.ctrlKey });
                armDrag('row', item.id, item.x, item.y, e);
              }}
            >
              {/* Plateforme / gradin amphithéâtre */}
              {(item.elevationM ?? 0) > 0.05 || item.tier > 0 ? (
                <AmphitheaterRiser
                  seatCount={count}
                  spacing={spacing}
                  elevation={elevation}
                  curve={curve}
                  aisleSplit={item.aisleSplit === true}
                  aisleWidthPct={item.aisleWidthPct}
                  selected={selected.some((s) => s.kind === 'row' && s.id === item.id)}
                  treadBackM={riserTreadById.get(item.id)}
                  riseM={riserRiseById.get(item.id)}
                  sideAisleM={item.sideAisleM}
                  finish={finishForRow(item)}
                />
              ) : null}
              {(() => {
                const dx = fx - wx;
                const dz = fz - wz;
                // Transformation inverse R_y(-rowRot) du vecteur monde (dx, dz) dans le repère local de la rangée
                const focusLocal = {
                  x: Math.cos(rowRot) * dx - Math.sin(rowRot) * dz,
                  z: Math.sin(rowRot) * dx + Math.cos(rowRot) * dz,
                };
                return (
                  <RowSeatsLOD
                    count={count}
                    spacing={spacing}
                    curve={curve}
                    elevation={elevation}
                    focusLocal={focusLocal}
                    chairType={item.chairType}
                    chairStyle={item.chairStyle}
                    seatMaterial={item.seatMaterial}
                    chairSeatColor={item.chairSeatColor}
                    chairFrameColor={item.chairFrameColor}
                    chairImageUrl={item.chairImageUrl}
                    selected={selected.some((s) => s.kind === 'row' && s.id === item.id)}
                    selectedSeatIndices={selected
                      .filter((s) => s.kind === 'row' && s.id === item.id && typeof s.seatIndex === 'number')
                      .map((s) => s.seatIndex as number)}
                    blockedSeatIndices={blockedByTable.get(item.id)}
                    hiddenSeatIndices={hideBlockedSeats ? blockedByTable.get(item.id) : undefined}
                    onSelectSeat={(seatIndex, mods) =>
                      onSelect(
                        { kind: 'row', id: item.id, seatIndex },
                        { additive: Boolean(mods?.shiftKey || mods?.metaKey || mods?.ctrlKey) },
                      )
                    }
                    lod={qualitySettings.rowChairLod}
                    castShadow={qualitySettings.rowChairShadows}
                    aisleSplit={item.aisleSplit === true}
                    aisleWidthPct={item.aisleWidthPct}
                    showSeatNumbers={item.showSeatNumbers !== false}
                    rowName={item.rowName || item.label}
                    pmrSeatIndices={item.pmrSeatIndices}
                  />
                );
              })()}
              {!hideLabels && (
                <SceneLabel position={[0, elevation + 1.1, 0]}>
                  <span className="block whitespace-nowrap text-xs font-bold bg-foreground/85 text-background px-1.5 py-0.5 rounded shadow-sm">{item.label}</span>
                </SceneLabel>
              )}
            </group>
          );
        }

        const tableColor = resolveTableColor(item.tableColor, blueprint.metadata.defaultTableColor) ?? '#f8fafc';
        const surface = resolveFurnitureSurfaceAt(blueprint, item.x, item.y, {
          allowTable: false,
          ignoreId: item.id,
        });
        return (
          <group key={item.id} position={[0, storyElev, 0]}>
          <TableMesh
            xPct={item.x}
            yPct={item.y}
            shape={item.shape}
            color={tableColor}
            name={item.name}
            capacity={item.capacity}
            chairType={item.chairType}
            chairStyle={item.chairStyle}
            seatMaterial={item.seatMaterial}
            chairSeatColor={item.chairSeatColor}
            chairFrameColor={item.chairFrameColor}
            chairImageUrl={item.chairImageUrl}
            tableImageUrl={item.tableImageUrl}
            tableSurface={item.tableSurface ?? blueprint.metadata.defaultTableSurface}
            hasCouverts={item.hasCouverts}
            hasCenterpiece={item.hasCenterpiece}
            centerpieceStyle={item.centerpieceStyle}
            couvertStyle={item.couvertStyle}
            showcaseTableware={qualitySettings.quality === 'showcase'}
            dressAllTables={blueprint.metadata.dressAllTables === true}
            attachedChairs={item.attachedChairs}
            rotation={item.rotation}
            elevationM={surface?.elevationM ?? 0}
            widthM={widthM}
            heightM={heightM}
            selected={selected.some((s) => s.kind === 'table' && s.id === item.id)}
            selectedSeatIndices={selected
              .filter((s) => s.kind === 'table' && s.id === item.id && typeof s.seatIndex === 'number')
              .map((s) => s.seatIndex as number)}
            hiddenSeatIndices={
              hideBlockedSeats && blockedByTable.has(item.id)
                ? [...(item.hiddenSeatIndices ?? []), ...(blockedByTable.get(item.id) ?? [])]
                : item.hiddenSeatIndices
            }
            blockedSeatIndices={blockedByTable.get(item.id)}
            customWidthM={item.customWidthM}
            customDepthM={item.customDepthM}
            customRadiusM={item.customRadiusM}
            cornerRadiusM={item.cornerRadiusM}
            tableBase={item.tableBase}
            tableBaseColor={item.tableBaseColor}
            seatingSide={item.seatingSide}
            onSelect={(e) =>
              onSelect(
                { kind: 'table', id: item.id, seatIndex: e?.seatIndex },
                { additive: Boolean(e?.shiftKey || e?.metaKey || e?.ctrlKey) },
              )
            }
            onDragStart={wallEditMode || readOnly || item.locked ? undefined : (e) => armDrag('table', item.id, item.x, item.y, e)}
            readOnly={readOnly || wallEditMode || item.locked}
            hideLabels={hideLabels}
          />
          </group>
        );
      })}

      {blueprint.metadata.showSightlines && (
        <SightlinesOverlay
          blueprint={blueprint}
          widthM={widthM}
          heightM={heightM}
        />
      )}

      {blueprint.metadata.showCirculationHeatmap && (
        <CirculationClearanceOverlay
          blueprint={blueprint}
          widthM={widthM}
          heightM={heightM}
        />
      )}

      <ShiftedClickGuard />
      <DragPlane
        session={wallEditMode ? null : dragSession}
        widthM={widthM}
        heightM={heightM}
        orbitControlsRef={orbitControlsRef as React.MutableRefObject<{ enabled?: boolean } | null>}
        onDrag={(x, y) => {
          if (!dragSession) return;
          moveAny(dragSession.kind, dragSession.id, x, y);
        }}
        onEnd={() => {
          setDragSession(null);
          onMoveEnd?.();
        }}
      />

      {onResizeItem && !readOnly && !wallEditMode && !dragSession && selected.length === 1 ? (
        <ResizeHandles
          blueprint={blueprint}
          selection={selected[0]}
          widthM={widthM}
          heightM={heightM}
          onResize={onResizeItem}
          onEnd={() => onResizeEnd?.()}
          orbitControlsRef={orbitControlsRef as React.MutableRefObject<{ enabled?: boolean } | null>}
        />
      ) : null}

      {highlightSpace ? <SpaceHighlight space={highlightSpace} reduceMotion={reduceMotion} /> : null}
      {simulatedGuests.length > 0 ? (
        <GuestAvatars
          guests={simulatedGuests}
          animate={!reduceMotion}
          castShadow={qualitySettings.quality !== 'draft'}
          hiddenGuestId={avatarViewGuest?.id ?? null}
          onPickGuest={walkthroughActive || filmActive || avatarWalk ? undefined : onPickGuest}
          danceTimeRef={danceTimeRef}
        />
      ) : null}
      {avatarWalk ? (
        <AvatarWalkCamera {...avatarWalk} reduceMotion={reduceMotion} />
      ) : avatarViewGuest && avatarLookRef ? (
        <AvatarEyeCamera guest={avatarViewGuest} lookRef={avatarLookRef} reduceMotion={reduceMotion} danceTimeRef={danceTimeRef} ceilingM={walls.length > 0 ? wallHeightM : null} />
      ) : null}
      <IntroFlyIn
        pendingRef={pendingIntroRef}
        orbitControlsRef={orbitControlsRef}
        onRunningChange={setIntroRunning}
      />
      <SceneLabelSorter walls={seenWalls} openWalls={openWalls} />
      <CinematicCameraController
        targetPose={cameraTargetPose ?? null}
        onArrival={onCameraTargetArrived}
        orbitControlsRef={orbitControlsRef}
        speed={filmActive || introGlide ? 1.7 : 5.2}
      />

      <OrbitControls
        ref={orbitControlsRef as never}
        key={stackView ? `stack-${stories.length}-${focusY.toFixed(1)}` : 'floor'}
        enabled={!dragSession && !walkthroughActive && !avatarViewGuest && !avatarWalk}
        enablePan={!wallEditMode && !lockOrbit && !dragSession && !walkthroughActive}
        enableRotate={(!wallEditMode && !lockOrbit && !dragSession && !walkthroughActive) || (presentationMode && !walkthroughActive)}
        enableZoom={!walkthroughActive}
        onStart={markUserControl}
        onChange={clampOrbitTarget}
        autoRotate={presentationMode && !userTookControl && !walkthroughActive && !avatarViewGuest && !avatarWalk && !reduceMotion && !filmActive && !introRunning && !introGlide}
        autoRotateSpeed={0.55}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={3}
        maxDistance={Math.max(widthM, heightM, stackView ? topStoryElev + wallHeightM : 0) * (stackView ? 4.5 : 3)}
        target={[0, focusY, 0]}
      />

      {showcaseEffects ? (
        <Room3DSubErrorBoundary name="PostProcessing">
          <RoomShowcasePostProcessing lighting={lighting} />
        </Room3DSubErrorBoundary>
      ) : standardEffects ? (
        <Room3DSubErrorBoundary name="PostProcessing">
          <RoomShowcasePostProcessing lighting={lighting} variant="standard" glow={effects.glow} occlusion={slowLevel === 0} />
        </Room3DSubErrorBoundary>
      ) : null}
      <SceneEconomy
        maxLamps={maxPointLights(qualitySettings.quality, touchScreen || isSmallScreen)}
        batch={Boolean(readOnly)}
        tolerance={touchScreen || isSmallScreen ? 0.0025 : 0.0007}
        shadowEvery={touchScreen || isSmallScreen ? 4 : 2}
        offscreen={showcaseEffects || standardEffects}
        onReady={onWarm}
      />
    </FoliageDetailContext.Provider>
    </ChairDetailContext.Provider>
    </StringLightPowerContext.Provider>
    </LightPlaceContext.Provider>
    </WindowViewContext.Provider>
  );
}

const RoomWebGLViewer = forwardRef<RoomWebGLCaptureApi, RoomWebGLViewerProps>(function RoomWebGLViewer({
  blueprint: rawBlueprint,
  selected = [],
  onSelect,
  onMoveItem,
  onMoveEnd,
  onResizeItem,
  onResizeEnd,
  readOnly = false,
  className,
  wallEditMode = false,
  hostTopInset = false,
  sceneControls,
  lockOrbit = false,
  onTiltChange,
  previewMode = false,
  renderQuality: renderQualityProp,
  lightingPreset: lightingPresetProp,
  presentationMode: presentationModeProp,
  walkthroughActive = false,
  onWalkthroughProgress,
  onWalkthroughComplete,
  paused = false,
  blockedSeats = [],
  hideBlockedSeats = false,
  introFlyIn = false,
  introView: introViewProp,
  introReplayKey = 0,
  guestSimulation: guestSimulationProp = null,
  allowMusicDancers = false,
  hideMusic = false,
  seatView = null,
  seatActionFor,
  onContextLost,
  onReady,
}, ref) {
  const blueprint = useMemo(() => ensureBlueprintDefaults(rawBlueprint), [rawBlueprint]);
  const onContextLostRef = useRef(onContextLost);
  useEffect(() => {
    onContextLostRef.current = onContextLost;
    // Le contexte est aussi libéré volontairement après le démontage : ce n'est pas une perte à signaler.
    return () => {
      onContextLostRef.current = undefined;
    };
  }, [onContextLost]);
  const touchScreen = useCoarsePointer();
  // La consigne de geste s'efface après quelques secondes pour rendre le plan, et revient quand le geste change.
  const [hintVisible, setHintVisible] = useState(true);
  const [hintMode, setHintMode] = useState(lockOrbit);
  if (hintMode !== lockOrbit) {
    setHintMode(lockOrbit);
    setHintVisible(true);
  }
  useEffect(() => {
    if (!hintVisible) return undefined;
    const timer = window.setTimeout(() => setHintVisible(false), 12_000);
    return () => window.clearTimeout(timer);
  }, [hintVisible, hintMode]);
  const [tourCaption, setTourCaption] = useState('entrée par la porte');
  const presentationMode = presentationModeProp ?? blueprint.metadata.presentationMode === true;
  // Perspective de découverte : choisie par l’éditeur, sinon celle enregistrée sur le plan.
  // Salle en gradins (amphithéâtre, cinéma) : sans choix, on arrive à la place du public.
  const tieredRoom = useMemo(() => isTieredRoom(blueprint), [blueprint]);
  const blueprintWalls = useMemo(() => resolveBlueprintWalls(blueprint), [blueprint]);
  const introView = introViewProp ?? resolveIntroView(blueprint.metadata.introView, tieredRoom ? 'audience' : 'arc');
  // En mode présentation, l’arrivée n’était pas jouée : on la joue seulement si une perspective a été choisie.
  const introChosen = introViewProp !== undefined || blueprint.metadata.introView !== undefined;
  const orbitLocked = previewMode || presentationMode || walkthroughActive ? false : lockOrbit;
  const hideLabels = presentationMode || previewMode || walkthroughActive;
  const qualitySettings = useMemo(
    () => resolveRenderQuality(
      renderQualityProp ?? blueprint.metadata.renderQuality,
      { preview: previewMode },
    ),
    [renderQualityProp, blueprint.metadata.renderQuality, previewMode],
  );
  const tentVenue = isTentVenue(blueprint);
  const openAirAmphi = blueprint.roomType === 'AMPHITHEATER' && !isBlueprintWallsVisible(blueprint.metadata);
  // Plein air avec des abords (parc, plage…) : « Auto » veut dire le jour, pas un ciel noir de salle fermée.
  const openAirGrounds = !tentVenue
    && !isBlueprintWallsVisible(blueprint.metadata)
    && resolveOutdoorSurroundings(blueprint.metadata.outdoorSurroundings) !== 'none';
  const chosenLighting = lightingPresetProp ?? blueprint.metadata.lightingPreset;
  const lighting = useMemo(
    () => applyEnvironmentLighting(
      resolveLightingPreset(
        openAirGrounds && (!chosenLighting || chosenLighting === 'auto') ? 'day' : chosenLighting,
        // Amphithéâtre sans murs, donc en plein air : pas de pénombre de salle de spectacle.
        tentVenue ? 'TENT' : openAirAmphi ? 'CONFERENCE' : blueprint.roomType,
      ),
      resolveEnvironmentSettings(blueprint.metadata.environment),
    ),
    [chosenLighting, openAirGrounds, blueprint.roomType, tentVenue, openAirAmphi, blueprint.metadata.environment],
  );
  const captureApiRef = useRef<RoomWebGLCaptureApi | null>(null);
  const viewerRootRef = useRef<HTMLDivElement | null>(null);
  const orbitControlsRef = useRef<{
    getAzimuthalAngle: () => number;
    setAzimuthalAngle: (v: number) => void;
    getPolarAngle: () => number;
    setPolarAngle: (v: number) => void;
    getDistance: () => number;
    minDistance: number;
    maxDistance: number;
    object: { position: THREE.Vector3; updateProjectionMatrix?: () => void };
    target: THREE.Vector3;
    update: () => void;
    enabled?: boolean;
  } | null>(null);
  const [inView, setInView] = useState(true);
  const [cameraTargetPose, setCameraTargetPose] = useState<TargetCameraPose | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPresetKey | null>(null);
  const [dollhouse, setDollhouse] = useState(blueprint.metadata.dollhouseView === true);
  const [dollhouseFromMeta, setDollhouseFromMeta] = useState(blueprint.metadata.dollhouseView === true);
  if ((blueprint.metadata.dollhouseView === true) !== dollhouseFromMeta) {
    // Changement de modèle : on suit sa préférence de vue (maquette ou non).
    setDollhouseFromMeta(blueprint.metadata.dollhouseView === true);
    setDollhouse(blueprint.metadata.dollhouseView === true);
  }
  const [spacesOpen, setSpacesOpen] = useState(false);
  const [focusedSpaceId, setFocusedSpaceId] = useState<string | null>(null);
  const [hoveredSpaceId, setHoveredSpaceId] = useState<string | null>(null);
  const spaces = useMemo(() => listRoomSpaces(blueprint), [blueprint]);
  const focusedSpace = spaces.find((sp) => sp.id === focusedSpaceId) ?? null;
  const highlightSpace = spaces.find((sp) => sp.id === hoveredSpaceId) ?? focusedSpace;
  const reduceMotion = usePrefersReducedMotion();
  const sceneLabel = useMemo(() => describeRoomScene(blueprint), [blueprint]);
  // Matériaux en préparation : aucune image tant qu'ils ne sont pas prêts, sinon la page se fige.
  const [warm, setWarm] = useState(false);
  const freezeFrames = paused || !inView || !warm;
  const [slowLevel, setSlowLevel] = useState(0);
  const [viewSize, setViewSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const node = viewerRootRef.current;
    if (!node) return;
    const measure = () => setViewSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const pixelRatio = typeof window === 'undefined' ? 1 : resolvePixelRatio({
    width: viewSize?.width ?? window.innerWidth,
    height: viewSize?.height ?? window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    quality: qualitySettings.quality,
    touch: touchScreen || (viewSize?.width ?? window.innerWidth) < 768,
    max: qualitySettings.dpr[1],
    slowLevel,
  });
  useEffect(() => {
    if (warm) onReady?.();
    // Signalé une fois, à la première image.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warm]);

  const viewAspect = useCallback(() => {
    const node = viewerRootRef.current;
    return node && node.clientHeight > 0 ? node.clientWidth / node.clientHeight : 1.6;
  }, []);

  const flyToSpace = useCallback((space: RoomSpace) => {
    const widthM = Number.isFinite(blueprint.canvas?.widthM) && (blueprint.canvas?.widthM ?? 0) > 0 ? blueprint.canvas.widthM : 20;
    const heightM = Number.isFinite(blueprint.canvas?.heightM) && (blueprint.canvas?.heightM ?? 0) > 0 ? blueprint.canvas.heightM : 16;
    const stage = findRoomSpace(spaces, ['stage', 'dj']);
    const pose = roomSpaceCameraPose(
      space,
      { widthM, depthM: heightM, fovDeg: qualitySettings.fov, aspect: viewAspect() },
      stage && stage.id !== space.id ? stage.center : undefined,
    );
    // Mobile : le panneau est une feuille en bas ; on vise plus bas pour remonter l’espace dans le cadre.
    const node = viewerRootRef.current;
    if (node && node.clientWidth < 640) {
      pose.target[1] -= (pose.pos[1] - pose.target[1]) * 0.45;
    }
    setCameraTargetPose({ pos: new THREE.Vector3(...pose.pos), target: new THREE.Vector3(...pose.target) });
  }, [blueprint.canvas, qualitySettings.fov, viewAspect, spaces]);

  const handleSelectPreset = useCallback((key: CameraPresetKey) => {
    setActivePreset(key);
    setFocusedSpaceId(null);
    // Gradins : en haut des rangs (« Gradins ») ou assis au milieu (« Scène ») ; le sol de la salle
    // est sous les rangs surélevés, une caméra posée à 2 m y serait enterrée.
    if (key === 'audience' || (key === 'stage' && tieredRoom)) {
      // Toiture ou plafond intérieur : dans les deux cas la caméra doit rester dessous.
      const roofed = blueprintWalls.length > 0 && (blueprint.metadata.showRoof === true || isBlueprintWallsVisible(blueprint.metadata));
      const pose = audienceViewPose(blueprint, key === 'audience' ? 'top' : 'middle', {
        ceilingM: roofed ? blueprintWalls[0]?.heightM ?? null : null,
      });
      if (pose) {
        setCameraTargetPose({ pos: new THREE.Vector3(...pose.pos), target: new THREE.Vector3(...pose.target) });
        return;
      }
    }
    // Scène / Table VIP : on vise l’élément réel du plan quand il existe.
    const realSpace = key === 'stage' || key === 'audience'
      ? findRoomSpace(spaces, ['stage', 'dj'])
      : key === 'vip'
        ? findRoomSpace(spaces, ['honor', 'vip'])
        : undefined;
    if (realSpace) {
      flyToSpace(realSpace);
      return;
    }
    const widthM = Number.isFinite(blueprint.canvas?.widthM) && (blueprint.canvas?.widthM ?? 0) > 0 ? blueprint.canvas.widthM : 20;
    const heightM = Number.isFinite(blueprint.canvas?.heightM) && (blueprint.canvas?.heightM ?? 0) > 0 ? blueprint.canvas.heightM : 16;
    let pos: [number, number, number];
    let target: [number, number, number];
    switch (key) {
      case 'overview':
        pos = [0, Math.max(widthM, heightM) * 0.85, Math.max(widthM, heightM) * 0.72];
        target = [0, 0, 0];
        // Stade : vu de trois quarts, les anneaux et la façade se lisent mieux que d’en haut.
        if (blueprint.furniture.some((f) => f.kind === 'zone' && f.sportField)) {
          const span = Math.max(widthM, heightM);
          pos = [span * 0.42, span * 0.5, span * 0.72];
        }
        if (viewAspect() < PORTRAIT_ASPECT) {
          ({ pos, target } = portraitOverviewPose({ widthM, depthM: heightM, fovDeg: qualitySettings.fov, aspect: viewAspect() }));
        }
        break;
      case 'stage':
      case 'audience':
        pos = [0, 2.2, Math.max(heightM * 0.32, 4.2)];
        target = [0, 1.4, -Math.max(heightM * 0.38, 4.2)];
        break;
      case 'vip':
        pos = [-Math.max(widthM * 0.22, 2.6), 1.9, Math.max(heightM * 0.18, 2.2)];
        target = [0, 0.85, 0];
        break;
      case 'entrance': {
        // Depuis la vraie porte d’entrée quand le plan en a une (sinon, bord sud de la salle).
        const door = entranceViewPose(blueprint);
        pos = door?.pos ?? [0, 1.7, Math.max(heightM * 0.48, 5.2)];
        target = door?.target ?? [0, 1.4, 0];
        // Porte derrière ou sous les gradins : on entre par l'allée haute, au-dessus des rangs.
        // Toiture ou plafond intérieur : dans les deux cas la caméra doit rester dessous.
      const roofed = blueprintWalls.length > 0 && (blueprint.metadata.showRoof === true || isBlueprintWallsVisible(blueprint.metadata));
        const cleared = clearOfRisers(blueprint, { pos, target }, { ceilingM: roofed ? blueprintWalls[0]?.heightM ?? null : null });
        // Porte juste derrière un comptoir ou une vitrine : on se décale jusqu'à voir la salle.
        const open = clearEntrancePose(blueprint, cleared);
        pos = open.pos;
        target = open.target;
        break;
      }
    }
    setCameraTargetPose({
      pos: new THREE.Vector3(...pos),
      target: new THREE.Vector3(...target),
    });
  }, [blueprint, spaces, flyToSpace, tieredRoom, blueprintWalls, viewAspect, qualitySettings.fov]);

  // Découverte « depuis l’entrée / face à la scène / table d’honneur » : travelling lent depuis le ciel.
  const [introGlide, setIntroGlide] = useState(false);
  const handleIntroPreset = useCallback((view: RoomIntroPresetView) => {
    setIntroGlide(!reduceMotion);
    handleSelectPreset(view);
  }, [handleSelectPreset, reduceMotion]);

  const dollhouseOverview = useCallback(() => {
    const widthM = Number.isFinite(blueprint.canvas?.widthM) && (blueprint.canvas?.widthM ?? 0) > 0 ? blueprint.canvas.widthM : 20;
    const heightM = Number.isFinite(blueprint.canvas?.heightM) && (blueprint.canvas?.heightM ?? 0) > 0 ? blueprint.canvas.heightM : 16;
    const pose = dollhouseOverviewPose({ widthM, depthM: heightM, fovDeg: qualitySettings.fov, aspect: viewAspect() });
    setCameraTargetPose({ pos: new THREE.Vector3(...pose.pos), target: new THREE.Vector3(...pose.target) });
  }, [blueprint.canvas, qualitySettings.fov, viewAspect]);

  const toggleDollhouse = useCallback(() => {
    const next = !dollhouse;
    setDollhouse(next);
    setActivePreset(null);
    // On passe en plongée 3/4 pour « lire » la maquette ; en sortant, on garde l’angle courant.
    if (next && !focusedSpaceId) dollhouseOverview();
  }, [dollhouse, focusedSpaceId, dollhouseOverview]);

  const focusSpace = useCallback((space: RoomSpace) => {
    setActivePreset(null);
    setFocusedSpaceId(space.id);
    setHoveredSpaceId(null);
    flyToSpace(space);
  }, [flyToSpace]);

  const backToOverview = useCallback(() => {
    setFocusedSpaceId(null);
    setActivePreset(null);
    if (dollhouse) {
      dollhouseOverview();
      return;
    }
    try {
      (orbitControlsRef.current as { reset?: () => void } | null)?.reset?.();
    } catch {
      /* ignore */
    }
  }, [dollhouse, dollhouseOverview]);

  // ───────────── Film de la salle : visite automatique d’espace en espace ─────────────
  const [film, setFilm] = useState<null | { step: number; total: number; caption: string; recording: boolean }>(null);
  const filmTimersRef = useRef<number[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const frameTrackRef = useRef<CanvasCaptureMediaStreamTrack | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const dollhouseBeforeFilmRef = useRef(false);

  const clearFilmTimers = useCallback(() => {
    filmTimersRef.current.forEach((id) => window.clearTimeout(id));
    filmTimersRef.current = [];
  }, []);

  const finishRecording = useCallback(() => {
    frameTrackRef.current = null;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
    recorderRef.current = null;
  }, []);

  const stopFilm = useCallback(() => {
    clearFilmTimers();
    finishRecording();
    setFilm(null);
    setFocusedSpaceId(null);
    setCameraTargetPose(null);
    setDollhouse(dollhouseBeforeFilmRef.current);
  }, [clearFilmTimers, finishRecording]);

  useEffect(() => () => {
    clearFilmTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
  }, [clearFilmTimers]);

  const startFilm = useCallback((record: boolean) => {
    clearFilmTimers();
    setActivePreset(null);
    setSpacesOpen(false);
    setHoveredSpaceId(null);
    dollhouseBeforeFilmRef.current = dollhouse;
    setDollhouse(true);

    if (record) {
      const canvas = viewerRootRef.current?.querySelector('canvas') as HTMLCanvasElement | null;
      const RecorderCtor = typeof window !== 'undefined' ? window.MediaRecorder : undefined;
      if (canvas && RecorderCtor && typeof canvas.captureStream === 'function') {
        const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
          .find((type) => RecorderCtor.isTypeSupported?.(type)) ?? '';
        try {
          // Capture image par image (requestFrame après chaque rendu) : fiable même quand le GPU est lent.
          const stream = canvas.captureStream(0);
          frameTrackRef.current = (stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined) ?? null;
          const rec = new RecorderCtor(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
          recordChunksRef.current = [];
          rec.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
          };
          rec.onstop = () => {
            const type = rec.mimeType || mime || 'video/webm';
            const blob = new Blob(recordChunksRef.current, { type });
            recordChunksRef.current = [];
            if (blob.size === 0) return;
            const ext = type.includes('mp4') ? 'mp4' : 'webm';
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `visite-salle-${new Date().toISOString().slice(0, 10)}.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
          };
          rec.start(250);
          recorderRef.current = rec;
        } catch {
          recorderRef.current = null;
        }
      }
    }

    // Plan de tournage : vue d’ensemble → chaque espace → vue d’ensemble.
    const shots: Array<{ caption: string; space: RoomSpace | null; holdMs: number }> = [
      { caption: 'Vue d’ensemble', space: null, holdMs: 3200 },
      ...spaces.slice(0, 8).map((space) => ({ caption: space.title, space, holdMs: 3800 })),
      { caption: 'Vue d’ensemble', space: null, holdMs: 3000 },
    ];
    const recording = recorderRef.current !== null;
    let at = 0;
    shots.forEach((shot, index) => {
      const id = window.setTimeout(() => {
        setFilm({ step: index + 1, total: shots.length, caption: shot.caption, recording });
        if (shot.space) {
          setFocusedSpaceId(shot.space.id);
          flyToSpace(shot.space);
        } else {
          setFocusedSpaceId(null);
          dollhouseOverview();
        }
      }, at);
      filmTimersRef.current.push(id);
      at += shot.holdMs;
    });
    filmTimersRef.current.push(window.setTimeout(() => stopFilm(), at));
    setFilm({ step: 0, total: shots.length, caption: 'Préparation…', recording });
  }, [clearFilmTimers, dollhouse, spaces, flyToSpace, dollhouseOverview, stopFilm]);

  const handleResetCamera = useCallback(() => {
    setActivePreset(null);
    setFocusedSpaceId(null);
    setCameraTargetPose(null);
    try {
      (orbitControlsRef.current as any)?.reset?.();
    } catch {
      handleSelectPreset('overview');
    }
  }, [handleSelectPreset]);

  // ───────────── Musique : sono de la scène, régie DJ ou enceintes, et la piste qui danse ─────────────
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicMode, setMusicMode] = useState<MusicSourceMode>('auto');
  const [musicPlayback, setMusicPlayback] = useState<RoomMusicPlayback>({ playing: false, bpm: 114 });
  const musicListenerRef = useRef<MusicListener>(createMusicListener());
  const danceTimeRef = useRef(0);
  const musicPlaying = musicPlayback.playing;
  const musicModes = useMemo(() => availableMusicSourceModes(blueprint), [blueprint]);
  const effectiveMusicMode: MusicSourceMode = musicModes.includes(musicMode) ? musicMode : 'auto';
  const musicEmitters = useMemo(
    () => activeMusicEmitters(blueprint, effectiveMusicMode, { storyElevation: (storyId) => worldElevationForStory(blueprint, storyId) }),
    [blueprint, effectiveMusicMode],
  );
  const hasDanceFloor = useMemo(
    () => (blueprint.furniture ?? []).some((f) => f.kind === 'zone' && f.zoneKind === 'dance'),
    [blueprint.furniture],
  );
  // La musique fait danser : piste remplie, et des danseurs même sans invités simulés si le forfait le permet.
  const guestSimulation = useMemo<GuestSimulationSettings | null>(() => {
    if (!musicPlaying || !hasDanceFloor) return guestSimulationProp;
    if (guestSimulationProp) return { ...guestSimulationProp, dancing: true };
    return allowMusicDancers ? { fill: 0, dancing: true } : null;
  }, [musicPlaying, hasDanceFloor, guestSimulationProp, allowMusicDancers]);
  const musicDanceNote = !hasDanceFloor
    ? 'Sans piste de danse au plan, personne ne danse.'
    : !guestSimulation
      ? 'Invités 3D non inclus dans votre forfait.'
      : null;
  const handleMusicPlayback = useCallback((state: RoomMusicPlayback) => {
    setMusicPlayback((cur) => (
      cur.playing === state.playing && cur.bpm === state.bpm && cur.video === state.video && cur.dimLights === state.dimLights ? cur : state
    ));
  }, []);
  // Le clip de la musique passe, sans le son, sur les écrans de la salle (sinon la vidéo posée par la page).
  const pageScreenVideo = React.useContext(ScreenTrailerContext);
  const musicScreenIds = useMemo(() => pickVideoScreens(blueprint.fixtures), [blueprint.fixtures]);
  const musicVideo = musicPlayback.video ?? null;
  const musicDim = musicPlayback.dimLights !== false;
  const screenVideo = useMemo<ScreenTrailerState | null>(() => {
    if (!musicPlaying || !musicVideo || musicScreenIds.length === 0) return pageScreenVideo;
    if (musicVideo.kind === 'youtube') {
      return {
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(musicVideo.videoId)}`,
        startSec: musicVideo.startSec,
        loop: false,
        muted: true,
        playing: true,
        targetFixtureIds: musicScreenIds,
        dimHouseLights: musicDim,
      };
    }
    return {
      url: musicVideo.url,
      localFile: true,
      master: musicVideo.media,
      muted: true,
      playing: true,
      targetFixtureIds: musicScreenIds,
      dimHouseLights: musicDim,
    };
  }, [musicPlaying, musicVideo, musicScreenIds, musicDim, pageScreenVideo]);

  // ───────────── Vue à la place d’un invité : la salle vue par les yeux d’un avatar ─────────────
  const simulatedGuests = useMemo(() => {
    if (!guestSimulation) return [] as SimulatedGuest[];
    return buildGuestSimulation(blueprint, {
      ...guestSimulation,
      danceFill: musicPlaying ? musicDanceFill(guestSimulationProp?.fill) : undefined,
      surfaceElevationAt: (x, y, id) => resolveFurnitureSurfaceAt(blueprint, x, y, { allowTable: false, ignoreId: id })?.elevationM ?? 0,
      storyElevation: (storyId) => worldElevationForStory(blueprint, storyId),
      storyVisible: (storyId) => isStoryVisible(blueprint, storyId),
    }).guests;
  }, [blueprint, guestSimulation, musicPlaying, guestSimulationProp?.fill]);
  const [avatarActive, setAvatarActive] = useState(false);
  const [avatarViewId, setAvatarViewId] = useState<string | null>(null);
  const [avatarFilter, setAvatarFilter] = useState<AvatarViewFilter>('all');
  const avatarLookRef = useRef<AvatarLook>({ yaw: 0, pitch: AVATAR_START_PITCH });
  const cameraBeforeAvatarRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const hasSeating = useMemo(
    () => (blueprint.furniture ?? []).some((f) => f.kind === 'table' || f.kind === 'row' || f.kind === 'chair'),
    [blueprint.furniture],
  );
  // Sans invités simulés, on peut quand même s’asseoir à n’importe quelle place (avatar invisible).
  const avatarViewers = useMemo(() => {
    if (simulatedGuests.length > 0) return simulatedGuests;
    if (!avatarActive) return [] as SimulatedGuest[];
    return buildGuestSimulation(blueprint, {
      fill: 1,
      dancing: false,
      surfaceElevationAt: (x, y, id) => resolveFurnitureSurfaceAt(blueprint, x, y, { allowTable: false, ignoreId: id })?.elevationM ?? 0,
      storyElevation: (storyId) => worldElevationForStory(blueprint, storyId),
      storyVisible: (storyId) => isStoryVisible(blueprint, storyId),
    }).guests;
  }, [simulatedGuests, avatarActive, blueprint]);
  const avatarAvailable = simulatedGuests.length > 0 || hasSeating;
  const stageSpace = useMemo(() => findRoomSpace(spaces, ['stage', 'dj']) ?? null, [spaces]);
  const avatarFilters = useMemo(() => availableAvatarFilters(avatarViewers), [avatarViewers]);
  const effectiveAvatarFilter: AvatarViewFilter = avatarFilters.includes(avatarFilter) ? avatarFilter : 'all';
  const avatarViewer = useMemo(() => {
    if (!avatarActive) return null;
    return avatarViewers.find((g) => g.id === avatarViewId)
      ?? pickDefaultAvatarViewer(filterAvatarViewers(avatarViewers, effectiveAvatarFilter), stageSpace?.center)
      ?? pickDefaultAvatarViewer(avatarViewers, stageSpace?.center);
  }, [avatarActive, avatarViewers, avatarViewId, effectiveAvatarFilter, stageSpace]);
  const avatarList = useMemo(() => filterAvatarViewers(avatarViewers, effectiveAvatarFilter), [avatarViewers, effectiveAvatarFilter]);
  const avatarIndex = avatarViewer ? avatarList.findIndex((g) => g.id === avatarViewer.id) : -1;
  const avatarLabel = avatarViewer ? describeAvatarViewer(blueprint, avatarViewer) : '';
  const avatarSeatView = avatarViewer && stageSpace ? seatViewQuality(avatarViewer, stageSpace.center) : null;
  // Plan miniature des places : ouvert d'office sur ordinateur, à la demande au doigt.
  const [seatMapPref, setSeatMapPref] = useState<boolean | null>(null);
  // Scène étroite ou basse : le plan ouvert couvre la vue, il se referme dès qu’une place est choisie.
  const planCoversScene = (viewSize?.width ?? 1024) < 640 || (viewSize?.height ?? 720) < 480;
  const seatMapOpen = seatMapPref ?? (!touchScreen && !planCoversScene);
  const closeCoveringPlan = () => {
    if (planCoversScene) setSeatMapPref(false);
  };
  const planAction: AvatarDockAction = {
    id: 'plan',
    label: 'Plan',
    title: seatMapOpen ? 'Masquer le plan' : 'Choisir un endroit sur le plan',
    icon: MapIcon,
    active: seatMapOpen,
    onSelect: () => setSeatMapPref(!seatMapOpen),
  };

  const lookAtStage = useCallback((viewer: SimulatedGuest | null) => {
    if (!viewer || !stageSpace) return false;
    avatarLookRef.current = {
      yaw: wrapAngle(yawToward(viewer, stageSpace.center) - viewer.rotY),
      pitch: AVATAR_START_PITCH * 0.5,
    };
    return true;
  }, [stageSpace]);

  const showAvatar = useCallback((viewer: SimulatedGuest | null) => {
    if (!viewer) return;
    avatarLookRef.current = { yaw: 0, pitch: AVATAR_START_PITCH };
    setAvatarViewId(viewer.id);
  }, []);

  // ───────────── Promenade : se lever et faire le tour de la salle à hauteur d’yeux ─────────────
  const [walkFrom, setWalkFrom] = useState<{ seat: SimulatedGuest | null } | null>(null);
  const [walkTour, setWalkTour] = useState(false);
  const walking = avatarActive && walkFrom !== null;
  const walkRef = useRef<AvatarWalk>(startAvatarWalk({ x: 0, z: 0, yaw: 0, pitch: 0 }));
  const roomWalk = useRoomWalk(blueprint, simulatedGuests, walking);
  const endWalkTour = useCallback(() => setWalkTour(false), []);
  const walkScene = useMemo(
    () => (walkFrom && roomWalk ? { guest: walkFrom.seat ?? NEW_ARRIVAL, walkRef, ...roomWalk, onTourEnd: endWalkTour } : null),
    [walkFrom, roomWalk, endWalkTour],
  );

  const enterAvatarView = useCallback((guest?: SimulatedGuest) => {
    // Déjà dans les yeux d'un invité : un clic sur un autre avatar fait passer dans sa tête.
    if (avatarActive) {
      if (guest) showAvatar(guest);
      return;
    }
    const controls = orbitControlsRef.current;
    cameraBeforeAvatarRef.current = controls
      ? { pos: controls.object.position.clone(), target: controls.target.clone() }
      : null;
    if (film) stopFilm();
    setSpacesOpen(false);
    setFocusedSpaceId(null);
    setActivePreset(null);
    setCameraTargetPose(null);
    setAvatarViewId(guest?.id ?? null);
    // Un avatar cliqué hors du filtre courant : on repasse sur « Tous » pour le garder.
    if (guest) setAvatarFilter('all');
    avatarLookRef.current = { yaw: 0, pitch: AVATAR_START_PITCH };
    setWalkFrom(null);
    setAvatarActive(true);
  }, [avatarActive, showAvatar, film, stopFilm]);

  /** Se lever de sa place, ou arriver par l’entrée quand on n’est assis nulle part. */
  const startWalk = useCallback((seat: SimulatedGuest | null) => {
    if (seat) {
      walkRef.current = startAvatarWalk({ x: seat.x, z: seat.z, yaw: seat.rotY + avatarLookRef.current.yaw, pitch: avatarLookRef.current.pitch });
    } else {
      enterAvatarView();
      // Gradins : on arrive par l’allée haute, derrière le dernier rang.
      const door = audienceViewPose(blueprint, 'top') ?? entranceViewPose(blueprint);
      const [x, , z] = door?.pos ?? [0, 0, (blueprint.canvas?.heightM ?? 16) * 0.38];
      walkRef.current = startAvatarWalk({ x, z, yaw: door ? yawToward({ x, z }, { x: door.target[0], z: door.target[2] }) : Math.PI, pitch: -0.08 });
    }
    setWalkTour(false);
    setWalkFrom({ seat });
  }, [blueprint, enterAvatarView]);

  const sitDown = useCallback((seat: SimulatedGuest | null) => {
    if (!seat) return;
    setWalkFrom(null);
    setWalkTour(false);
    setAvatarFilter('all');
    showAvatar(seat);
  }, [showAvatar]);

  const toggleWalkTour = useCallback(() => {
    if (walkTour) walkRef.current.goal = { x: walkRef.current.x, z: walkRef.current.z };
    else walkRef.current.tour = 'asked';
    setWalkTour(!walkTour);
  }, [walkTour]);

  const exitAvatarView = useCallback(() => {
    setAvatarActive(false);
    setWalkFrom(null);
    setWalkTour(false);
    const before = cameraBeforeAvatarRef.current;
    cameraBeforeAvatarRef.current = null;
    // On ressort par un travelling jusqu’au point de vue d’avant.
    if (before) setCameraTargetPose({ pos: before.pos, target: before.target });
    else handleSelectPreset('overview');
  }, [handleSelectPreset]);

  // Billetterie : « Voir depuis cette place » fait voler la caméra jusqu'au siège demandé.
  const seatViewKey = seatView ? `${seatView.tableId}:${seatView.seatIndex}#${seatView.key}` : null;
  useEffect(() => {
    if (!seatViewKey) return;
    // Entrée par la caméra (mémorise le point de vue d'avant), puis choix du siège demandé.
    // Réponse à une demande extérieure (bouton de la billetterie) : un seul passage par demande.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    enterAvatarView();
    avatarLookRef.current = { yaw: 0, pitch: AVATAR_START_PITCH };
    setAvatarFilter('all');
    setAvatarViewId(seatViewKey.slice(0, seatViewKey.lastIndexOf('#')));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- un vol par nouvelle demande, pas à chaque rendu
  }, [seatViewKey]);
  const avatarSeat = useMemo(() => {
    if (!avatarViewer) return null;
    const sep = avatarViewer.id.lastIndexOf(':');
    const seatIndex = sep >= 0 ? Number.parseInt(avatarViewer.id.slice(sep + 1), 10) : Number.NaN;
    return sep >= 0 && Number.isFinite(seatIndex) ? { tableId: avatarViewer.id.slice(0, sep), seatIndex } : null;
  }, [avatarViewer]);
  const avatarSeatAction = avatarSeat && seatActionFor ? seatActionFor(avatarSeat.tableId, avatarSeat.seatIndex) : null;

  useEffect(() => {
    if (!avatarActive) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === 'Escape') {
        if (walkFrom?.seat) sitDown(walkFrom.seat);
        else exitAvatarView();
        return;
      }
      // En promenade, les flèches font marcher (voir AvatarWalkCamera).
      if (walkFrom) return;
      const step = Math.PI / 18;
      if (e.key === 'ArrowLeft') avatarLookRef.current.yaw += step;
      else if (e.key === 'ArrowRight') avatarLookRef.current.yaw -= step;
      else if (e.key === 'ArrowUp') avatarLookRef.current.pitch = Math.min(1.2, avatarLookRef.current.pitch + step);
      else if (e.key === 'ArrowDown') avatarLookRef.current.pitch = Math.max(-1.2, avatarLookRef.current.pitch - step);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [avatarActive, exitAvatarView, sitDown, walkFrom]);

  // À la première personne, les commandes du bas ne partagent pas la place avec le bouton flottant du site.
  useHideAiFabWhileVisible(avatarActive ? viewerRootRef : null);

  // Une visite guidée qui démarre reprend la main sur la caméra.
  if (walkthroughActive && avatarActive) setAvatarActive(false);

  useEffect(() => {
    const node = viewerRootRef.current;
    if (!node) return;
    const stopPageScroll = (event: Event) => {
      event.stopPropagation();
    };
    node.addEventListener('wheel', stopPageScroll, { passive: true });
    node.addEventListener('touchmove', stopPageScroll, { passive: true });
    node.addEventListener('pointerdown', stopPageScroll);
    const io = typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(
        ([entry]) => {
          setInView(Boolean(entry?.isIntersecting && (entry.intersectionRatio ?? 0) > 0.04));
        },
        { threshold: [0, 0.04, 0.2] },
      );
    io?.observe(node);
    return () => {
      node.removeEventListener('wheel', stopPageScroll);
      node.removeEventListener('touchmove', stopPageScroll);
      node.removeEventListener('pointerdown', stopPageScroll);
      io?.disconnect();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    capturePng: (scale) => captureApiRef.current?.capturePng(scale) ?? null,
    resetCamera: () => {
      try {
        (orbitControlsRef.current as any)?.reset?.();
      } catch {
        /* ignore */
      }
    },
  }), []);

  const barAtBottom = Boolean(sceneControls);
  const viewCommands: SceneCommand[] = [
    { id: 'overview', label: 'Vue d’ensemble', hint: 'Toute la salle, vue de haut', icon: Compass, active: activePreset === 'overview', onSelect: () => handleSelectPreset('overview') },
    { id: 'stage', label: 'Scène', hint: 'Face à la scène', icon: Sparkles, active: activePreset === 'stage', onSelect: () => handleSelectPreset('stage') },
    tieredRoom
      ? { id: 'audience', label: 'Gradins', hint: 'En haut des gradins, face à l’écran ou à la scène', icon: Armchair, active: activePreset === 'audience', onSelect: () => handleSelectPreset('audience') }
      : { id: 'vip', label: 'Table VIP', hint: 'Près de la table d’honneur', icon: Crown, active: activePreset === 'vip', onSelect: () => handleSelectPreset('vip') },
    { id: 'entrance', label: 'Entrée', hint: 'Ce que l’on voit en arrivant', icon: DoorOpen, active: activePreset === 'entrance', onSelect: () => handleSelectPreset('entrance') },
    { id: 'recenter', label: 'Recentrer', hint: 'Revenir à la vue de départ', icon: Crosshair, onSelect: handleResetCamera },
  ];
  const visitCommands: SceneCommand[] = [
    { id: 'walk', label: 'Se promener', hint: 'Marcher dans la salle, à hauteur d’yeux', icon: Footprints, onSelect: () => startWalk(null) },
    ...(avatarAvailable
      ? [{ id: 'guest', label: 'Vue invité', hint: 'Voir la salle depuis la place d’un invité', icon: Eye, onSelect: () => enterAvatarView() }]
      : []),
    ...(sceneControls?.onStartTour
      ? [{ id: 'tour', label: 'Visite guidée', hint: 'Entrer par la porte et faire le tour', icon: DoorOpen, onSelect: sceneControls.onStartTour }]
      : []),
    { id: 'film', label: 'Film de la salle', hint: 'La caméra passe d’un espace à l’autre', icon: Clapperboard, onSelect: () => startFilm(false) },
    { id: 'record', label: 'Enregistrer le film', hint: 'Vidéo téléchargée à la fin', icon: Video, onSelect: () => startFilm(true) },
  ];
  const optionCommands: SceneCommand[] = [
    ...(sceneControls?.options ?? []),
    { id: 'dollhouse', label: 'Maquette', hint: 'Murs coupés à mi-hauteur', icon: Box, active: dollhouse, isSwitch: true, onSelect: toggleDollhouse },
    ...(hideMusic
      ? []
      : [{ id: 'music', label: 'Musique', hint: 'Faire jouer la sono et danser la piste', icon: Music, active: musicPlaying, onSelect: () => setMusicOpen(true) }]),
  ];

  return (
    <div
      ref={viewerRootRef}
      role="group"
      tabIndex={0}
      aria-label={`${sceneLabel}. Flèches pour orbiter, plus et moins pour zoomer.`}
      onKeyDown={(event) => {
        const controls = orbitControlsRef.current;
        if (!controls || orbitLocked) return;
        const yaw = 0.12;
        const pitch = 0.08;
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          controls.setAzimuthalAngle(controls.getAzimuthalAngle() + yaw);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          controls.setAzimuthalAngle(controls.getAzimuthalAngle() - yaw);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          controls.setPolarAngle(Math.max(0.12, controls.getPolarAngle() - pitch));
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          controls.setPolarAngle(Math.min(Math.PI / 2.05, controls.getPolarAngle() + pitch));
        } else if (event.key === '+' || event.key === '=') {
          event.preventDefault();
          const next = Math.max(controls.minDistance, controls.getDistance() * 0.9);
          const dir = controls.object.position.clone().sub(controls.target).normalize();
          controls.object.position.copy(controls.target.clone().add(dir.multiplyScalar(next)));
        } else if (event.key === '-' || event.key === '_') {
          event.preventDefault();
          const next = Math.min(controls.maxDistance, controls.getDistance() * 1.1);
          const dir = controls.object.position.clone().sub(controls.target).normalize();
          controls.object.position.copy(controls.target.clone().add(dir.multiplyScalar(next)));
        } else {
          return;
        }
        controls.update();
      }}
      className={cn(
        'relative w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-foreground touch-none overscroll-none',
        avatarActive && '[&_canvas]:cursor-grab [&_canvas:active]:cursor-grabbing',
        className,
      )}
      onPointerDown={() => {
        if (film) return;
        if (cameraTargetPose) {
          setCameraTargetPose(null);
          setActivePreset(null);
        }
      }}
    >
      {/* Commandes de la scène, rangées par intention. Masquées pendant une visite : elle a ses propres boutons. */}
      {!walkthroughActive && !wallEditMode && !avatarActive && !film ? (
        <SceneCommandBar
          placement={barAtBottom ? 'bottom' : 'top'}
          views={viewCommands}
          visits={visitCommands}
          options={optionCommands}
          spaces={spaces.length > 0 ? {
            count: spaces.length,
            open: spacesOpen,
            onToggle: () => {
              setMusicOpen(false);
              setSpacesOpen((open) => !open);
            },
          } : null}
          viewToggle={sceneControls?.viewToggle}
          fullscreen={sceneControls?.onFullscreen}
          onMenuOpen={() => {
            setSpacesOpen(false);
            setHoveredSpaceId(null);
            setMusicOpen(false);
          }}
        />
      ) : null}

      {film ? (
        <div className="absolute inset-x-2.5 bottom-12 z-20 flex justify-center pointer-events-none">
          <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl border border-white/15 bg-stone-950/85 py-1 pl-4 pr-1 text-white shadow-lg">
            {film.recording ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" aria-hidden /> Rec
              </span>
            ) : (
              <Clapperboard className="h-4 w-4 text-amber-200" aria-hidden />
            )}
            <span className="min-w-0 truncate text-sm font-semibold" aria-live="polite">{film.caption}</span>
            <span className="text-xs tabular-nums text-stone-300">{Math.max(1, film.step)}/{film.total}</span>
            <button
              type="button"
              onClick={stopFilm}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold hover:bg-white/20"
            >
              <StopIcon className="h-3 w-3" /> {film.recording ? 'Arrêter et télécharger' : 'Arrêter'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Panneau « Espaces » : liste, survol = surlignage 3D, clic = la caméra s’envole vers l’espace. */}
      {spacesOpen && !walkthroughActive && !wallEditMode && spaces.length > 0 ? (
        <div
          className={cn(
            'absolute inset-x-2.5 z-10 flex max-h-[46%] flex-col sm:inset-x-auto sm:right-2.5 sm:max-h-none sm:w-72 overflow-hidden rounded-2xl border border-border/70 bg-background/90 shadow-lg dark:bg-surface-elevated/90 pointer-events-auto',
            barAtBottom ? 'bottom-[4.75rem]' : 'bottom-12',
            barAtBottom && !hostTopInset ? 'sm:top-2.5' : 'sm:top-[4.5rem]',
          )}
          role="region"
          aria-label="Espaces de la salle"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-muted">Explorer la salle</p>
              <p className="truncate text-sm font-semibold text-foreground">
                {focusedSpace ? focusedSpace.title : `${spaces.length} espace${spaces.length > 1 ? 's' : ''}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSpacesOpen(false);
                setHoveredSpaceId(null);
              }}
              aria-label="Fermer le panneau des espaces"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {spaces.map((space) => {
              const Icon = SPACE_ICONS[space.icon];
              const active = space.id === focusedSpaceId;
              return (
                <li key={space.id}>
                  <button
                    type="button"
                    onClick={() => focusSpace(space)}
                    onPointerEnter={() => setHoveredSpaceId(space.id)}
                    onPointerLeave={() => setHoveredSpaceId((cur) => (cur === space.id ? null : cur))}
                    onFocus={() => setHoveredSpaceId(space.id)}
                    onBlur={() => setHoveredSpaceId((cur) => (cur === space.id ? null : cur))}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'group flex w-full min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                      active ? 'bg-primary-solid/10 ring-1 ring-primary-solid/40' : 'hover:bg-surface-muted',
                    )}
                  >
                    <span className={cn(
                      'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      active ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground/80',
                    )}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">{space.title}</span>
                      <span className="block truncate text-xs text-muted">{space.details}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                  </button>
                  {/* Fiche de l’espace sous l’élément actif : les éléments au-dessus ne bougent pas. */}
                  {active ? (
                    <div className="flex flex-wrap gap-1.5 px-2.5 pb-2.5 pt-1.5">
                      <button
                        type="button"
                        onClick={backToOverview}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Vue d&apos;ensemble
                      </button>
                      {!readOnly && !previewMode && space.selection ? (
                        <button
                          type="button"
                          onClick={() => {
                            const sel = space.selection;
                            if (sel) onSelect({ kind: sel.kind, id: sel.id });
                          }}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-button)] bg-primary-solid px-3 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                        >
                          Modifier
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {!hideMusic && !wallEditMode ? (
        <RoomMusicPanel
          open={musicOpen && !walkthroughActive && !film}
          onClose={() => setMusicOpen(false)}
          emitters={musicEmitters}
          modes={musicModes}
          mode={effectiveMusicMode}
          onModeChange={setMusicMode}
          listenerRef={musicListenerRef}
          onPlaybackChange={handleMusicPlayback}
          danceNote={musicDanceNote}
          hasVideoScreens={musicScreenIds.length > 0}
          className={cn(
            // Téléphone : en bas, sur la moitié de l'écran pour garder la piste visible ; ordinateur : à gauche.
            'absolute inset-x-2.5 bottom-[4.75rem] z-20 max-h-[55%] sm:inset-x-auto sm:left-2.5 sm:w-[19rem]',
            barAtBottom && !avatarActive ? 'sm:bottom-[4.75rem] sm:top-auto' : 'sm:bottom-auto',
            // Barre en bas : le panneau s'ouvre juste au-dessus ; barre en haut (éditeur) : juste en dessous.
            avatarActive
              ? 'sm:top-12 sm:max-h-[calc(100%-12rem)] max-sm:bottom-40'
              : barAtBottom
                ? 'sm:max-h-[calc(100%-9.5rem)]'
                : 'sm:top-[4.5rem] sm:max-h-[calc(100%-8rem)]',
          )}
        />
      ) : null}

      <ScreenTrailerContext.Provider value={screenVideo}>
      <Canvas
        // Type d'ombre explicite : `shadows` seul demande PCFSoftShadowMap, déprécié dans three
        // (remplacé par PCF avec un avertissement). La douceur se règle par lumière (`shadow-radius`).
        shadows={qualitySettings.softShadows ? 'percentage' : 'basic'}
        style={{ touchAction: 'none' }}
        frameloop={freezeFrames ? 'never' : 'always'}
        dpr={pixelRatio}
        performance={{ min: 0.5 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
          // Tonalité Khronos PBR Neutral : restitue fidèlement les teintes choisies (nappes, tissus,
          // bois), là où ACES désaturait et jaunissait les blancs ; les hautes lumières restent douces.
          toneMapping: THREE.NeutralToneMapping,
          // Pas d'exposition ici : R3F réapplique `gl` à chaque rendu du Canvas et écraserait
          // celle de l'ambiance et du réglage utilisateur, posée par HouseLightsExposure.
        }}
        camera={{ position: [0, 18, 12], fov: qualitySettings.fov, near: 0.1, far: 200 }}
        onPointerMissed={() => onSelect(null)}
        onCreated={({ gl }) => {
          const dom = gl.domElement;
          const handleContextLost = (event: Event) => {
            event.preventDefault();
            console.warn('[RoomWebGLViewer] webglcontextlost intercepté pour éviter le crash fatal.');
            onContextLostRef.current?.();
          };
          dom.addEventListener('webglcontextlost', handleContextLost, false);
          gl.outputColorSpace = THREE.SRGBColorSpace;
          // Relire chaque matériau pour y chercher des erreurs oblige à attendre la carte graphique.
          gl.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
          // Canvas opaque : three efface alors aussi les textures de rendu en noir plein, et les
          // ombres de contact posaient un voile gris sur tout le sol (visible sur téléphone, où
          // aucun effet d'écran ne remet cette valeur à zéro).
          gl.setClearAlpha(0);
        }}
      >
        <color attach="background" args={[lighting.background]} />
        <Suspense fallback={null}>
          <SceneContent
            blueprint={blueprint}
            selected={selected}
            onSelect={onSelect}
            onMoveItem={onMoveItem}
            onMoveEnd={onMoveEnd}
            onResizeItem={onResizeItem}
            onResizeEnd={onResizeEnd}
            readOnly={readOnly || previewMode || avatarActive}
            wallEditMode={wallEditMode}
            lockOrbit={orbitLocked}
            onTiltChange={onTiltChange}
            qualitySettings={qualitySettings}
            lighting={lighting}
            captureApiRef={captureApiRef}
            presentationMode={presentationMode}
            hideLabels={hideLabels || avatarActive || !qualitySettings.showHints}
            showPricingLabels={!walkthroughActive && !avatarActive}
            walkthroughActive={walkthroughActive}
            reduceMotion={reduceMotion}
            onWalkthroughProgress={(label, progress) => {
              setTourCaption(label);
              onWalkthroughProgress?.(label, progress);
            }}
            onWalkthroughComplete={onWalkthroughComplete}
            orbitControlsRef={orbitControlsRef}
            blockedSeats={blockedSeats}
            hideBlockedSeats={hideBlockedSeats}
            cameraTargetPose={cameraTargetPose}
            onCameraTargetArrived={() => {
              setCameraTargetPose(null);
              setIntroGlide(false);
            }}
            dollhouse={dollhouse && !avatarActive}
            highlightSpace={walkthroughActive || avatarActive ? null : highlightSpace}
            introFlyIn={introFlyIn && !walkthroughActive && (!presentationMode || introChosen)}
            introView={introView}
            introReplayKey={introReplayKey}
            onIntroPreset={handleIntroPreset}
            introGlide={introGlide}
            simulatedGuests={simulatedGuests}
            avatarViewGuest={walking ? walkFrom?.seat ?? null : avatarViewer}
            avatarLookRef={avatarLookRef}
            avatarWalk={walkScene}
            onPickGuest={enterAvatarView}
            filmActive={film !== null}
            frameTrackRef={frameTrackRef}
            danceTimeRef={danceTimeRef}
            slowLevel={slowLevel}
            onSlow={(levels) => setSlowLevel((level) => Math.min(MAX_SLOW_LEVEL, level + levels))}
            onWarm={() => setWarm(true)}
          />
          {!hideMusic ? (
            <>
              <MusicListenerProbe listenerRef={musicListenerRef} />
              <MusicDanceClock danceTimeRef={danceTimeRef} rate={musicPlaying ? danceRateForBpm(musicPlayback.bpm) : 1} />
              {musicPlaying && !reduceMotion ? <MusicEmitterPulses emitters={musicEmitters} bpm={musicPlayback.bpm} /> : null}
            </>
          ) : null}
        </Suspense>
      </Canvas>
      </ScreenTrailerContext.Provider>
      {!warm ? (
        <p role="status" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-sm font-medium text-white/80">
          Préparation de la salle…
        </p>
      ) : null}
      {/* Retours de déplacement sobres : disque sous le doigt, pastille de zoom. */}
      <GestureFeedback targetRef={viewerRootRef} reduceMotion={reduceMotion} />
      {avatarActive ? (
        <>
          {seatMapOpen && (walking || avatarViewers.length > 1) ? (
            <AvatarSeatMap
              widthM={blueprint.canvas?.widthM ?? 20}
              heightM={blueprint.canvas?.heightM ?? 16}
              guests={avatarViewers}
              filter={effectiveAvatarFilter}
              filters={avatarFilters}
              onFilter={(f) => {
                setAvatarFilter(f);
                if (f !== 'all' && avatarViewer?.pose !== f) {
                  showAvatar(pickDefaultAvatarViewer(filterAvatarViewers(avatarViewers, f), stageSpace?.center));
                }
              }}
              onRandom={() => {
                showAvatar(randomAvatarViewer(avatarViewers, avatarViewer?.id ?? null, effectiveAvatarFilter));
                closeCoveringPlan();
              }}
              current={walking ? null : avatarViewer}
              walkRef={walking ? walkRef : undefined}
              stage={stageSpace}
              onPick={(guest) => {
                showAvatar(guest);
                closeCoveringPlan();
              }}
              onGo={closeCoveringPlan}
              onClose={() => setSeatMapPref(false)}
              className={hostTopInset ? '@min-[640px]:top-[4.5rem]' : '@min-[640px]:top-2.5'}
            />
          ) : null}
          <SceneHint key={walking ? 'walk' : 'seat'} className={hostTopInset ? 'top-[4.5rem]' : 'top-2.5'}>
            {walking
              ? touchScreen
                ? 'Poussez la manette ou touchez le sol pour marcher'
                : 'Flèches ou ZQSD pour marcher · glissez pour regarder'
              : touchScreen
                ? 'Glissez pour tourner la tête · pincez pour zoomer'
                : 'Glissez pour tourner la tête · molette pour zoomer'}
          </SceneHint>
          {walking ? (
            <AvatarDock
              ariaLabel="Promenade dans la salle"
              status={walkTour ? 'Tour de la salle en cours' : 'Vous vous promenez dans la salle'}
              above={touchScreen && !(seatMapOpen && planCoversScene) ? <AvatarWalkPad walkRef={walkRef} className="ml-1 self-start" /> : null}
              actions={[
                {
                  id: 'tour',
                  label: walkTour ? 'Arrêter le tour' : 'Faire le tour',
                  shortLabel: walkTour ? 'Arrêter' : 'Le tour',
                  title: walkTour ? 'S’arrêter ici' : 'Marcher tout seul autour de la salle',
                  icon: walkTour ? StopIcon : RotateCw,
                  onSelect: toggleWalkTour,
                  primary: true,
                },
                ...(avatarViewers.length > 0 ? [{
                  id: 'sit',
                  label: 'S’asseoir ici',
                  shortLabel: 'S’asseoir',
                  title: 'S’asseoir à la place occupée la plus proche',
                  icon: Armchair,
                  onSelect: () => sitDown(nearestAvatarViewer(avatarViewers, walkRef.current)),
                }] : []),
                ...(walkFrom?.seat ? [{
                  id: 'back',
                  label: 'Ma place',
                  title: `Revenir à ma place : ${describeAvatarViewer(blueprint, walkFrom.seat)} (Échap)`,
                  icon: ArrowLeft,
                  onSelect: () => sitDown(walkFrom.seat),
                }] : []),
                planAction,
                { id: 'exit', label: 'Quitter', title: 'Quitter la promenade', icon: X, onSelect: exitAvatarView },
              ]}
            />
          ) : (
            <AvatarDock
              ariaLabel="Vue à la place d’un invité"
              seat={{
                title: avatarViewer ? avatarLabel : 'Aucune place dans cette salle',
                counter: avatarList.length > 1 && avatarIndex >= 0 ? `${avatarIndex + 1} / ${avatarList.length}` : null,
                view: avatarSeatView ? {
                  color: SEAT_VIEW_GRADE_COLORS[avatarSeatView.grade],
                  label: `${SEAT_VIEW_GRADE_LABELS[avatarSeatView.grade]}, à ${Math.round(avatarSeatView.distanceM)} m`,
                } : null,
                onPrevious: () => showAvatar(stepAvatarViewer(avatarViewers, avatarViewer?.id ?? null, -1, effectiveAvatarFilter)),
                onNext: () => showAvatar(stepAvatarViewer(avatarViewers, avatarViewer?.id ?? null, 1, effectiveAvatarFilter)),
                canStep: avatarList.length > 1,
              }}
              booking={avatarSeatAction ? {
                label: avatarSeatAction.label,
                active: avatarSeatAction.active,
                disabled: avatarSeatAction.disabled,
                icon: avatarSeatAction.active ? Check : null,
                onSelect: avatarSeatAction.onAction,
              } : null}
              actions={[
                {
                  id: 'walk',
                  label: 'Se promener',
                  title: 'Se lever et marcher dans la salle',
                  icon: Footprints,
                  onSelect: () => startWalk(avatarViewer),
                  primary: !avatarSeatAction,
                },
                ...(stageSpace ? [{
                  id: 'stage',
                  label: 'Voir la scène',
                  shortLabel: 'Scène',
                  title: 'Tourner la tête vers la scène',
                  icon: Sparkles,
                  onSelect: () => { lookAtStage(avatarViewer); },
                }] : []),
                ...(avatarViewers.length > 1 ? [planAction] : []),
                { id: 'exit', label: 'Quitter', title: 'Quitter la vue invité (Échap)', icon: X, onSelect: exitAvatarView },
              ]}
            />
          )}
        </>
      ) : walkthroughActive ? (
        <div className="pointer-events-none absolute inset-x-2.5 bottom-[calc(0.625rem+var(--scene-safe-bottom,0px))] z-20 flex justify-center">
          <div className={cn('pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl p-1 pl-4', SCENE_BAR_SURFACE)}>
            <span className="min-w-0 truncate py-2 pr-3 text-sm font-semibold" aria-live="polite">
              Visite guidée · {tourCaption || 'entrée par la porte'}
            </span>
            {sceneControls?.onStopTour ? (
              <button
                type="button"
                onClick={sceneControls.onStopTour}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-stage-foreground/15 px-3 text-xs font-semibold hover:bg-stage-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stage-foreground/80"
              >
                <StopIcon className="h-3 w-3" /> Arrêter
              </button>
            ) : null}
          </div>
        </div>
      ) : film || previewMode || presentationMode ? null : qualitySettings.showHints && hintVisible ? (
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-end justify-between gap-2">
          <div role="note" className="max-w-[min(26rem,55%)] rounded-md bg-foreground/85 px-2 py-1 text-xs font-medium text-background">
            {touchScreen
              ? previewMode
                ? 'Glissez un doigt pour tourner · pincez pour zoomer'
                : orbitLocked
                  ? 'Touchez un objet puis faites-le glisser · « Regarder » pour tourner la vue'
                  : 'Glissez un doigt pour tourner · pincez pour zoomer'
              : previewMode
                ? 'Glissez pour tourner la vue · molette pour zoomer'
                : orbitLocked
                  ? 'Glissez un objet pour le déplacer · flèches du clavier pour l’ajuster'
                  : 'Glissez un objet pour le déplacer · glissez le sol pour tourner la vue'}
          </div>
          {previewMode ? (
            <div className="rounded-md bg-foreground/85 px-2 py-1 text-xs font-bold text-background">
              {blueprint.canvas?.widthM ?? 20}×{blueprint.canvas?.heightM ?? 16} m
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

export default memo(RoomWebGLViewer);
