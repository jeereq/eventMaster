'use client';

import React, { useState, useCallback, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { resolveChairVisual } from '@/lib/roomChairVisual';
import { centerpieceStyleHints, couvertStyleHints, couvertStyleLabels, type CouvertStyle } from '@/lib/roomTableware';
import { useHideAiFabWhileVisible } from '@/components/landing/useHideAiFabWhileVisible';
import { introViewLabel, introViewsFor, resolveIntroView, type RoomIntroView } from '@/lib/roomIntroView';
import { isTieredRoom } from '@/lib/roomAudienceView';
import StandPanel from '@/components/room/StandPanel';
import { STAND_BOOKABLE_MAX, STAND_CHOICE_LABELS, addRingStands, addSportFieldZone, bookableStandSeats, createStandZone, editStand, looseRowCount, resizeVenueCanvas, standBlockSeats, venueFocusRect, standRowsOf, standSeatMaterial, standZones, venueSpacing, type StandKindChoice } from '@/lib/roomStandEdit';
import { SPORT_FIELDS, SPORT_FIELD_LABELS, isRoundField, type SportFieldKind } from '@/lib/roomSportField';
import { VENUE_SIDE_MAX_M } from '@/lib/roomImportedSeating';
import {
  DEFAULT_GUEST_SIMULATION,
  GUEST_DRESS_CODES,
  MAX_GUEST_PORTRAITS,
  buildGuestSimulation,
  firstFreeGuestSeat,
  listGuestSeats,
  type GuestDressCode,
  type GuestPortrait,
  type GuestSimulationSettings,
} from '@/lib/roomGuestSimulation';
import { SPEAKER_STYLES, SPEAKER_STYLE_SPECS, resolveSpeakerStyle, speakerStyleLabels, type SpeakerStyle } from '@/lib/roomMusic';
import GuestDressCodePicker from '@/components/room/GuestDressCodePicker';
import GuestFillPicker from '@/components/room/GuestFillPicker';
import RowBlockPanel from '@/components/room/RowBlockPanel';
import { rowBlockRows } from '@/lib/roomRowBlock';
import { clampRowSeatCount } from '@/lib/roomAmphitheaterGeom';
import GuestPortraitsModal, { preparePortraitPhoto } from '@/components/room/GuestPortraitsModal';
import dynamic from 'next/dynamic';
import StudioLoadingPanel from '@/components/StudioLoadingPanel';
import {
  GraduationCap, MessageCircle, Plus, Trash2, RefreshCw, Maximize2, Minimize2, LayoutGrid, LayoutTemplate, Shapes, Columns3, ImagePlus, Flower2, Palette, Sparkles, Layers, Copy, Lock, Unlock, Ruler, Circle, Columns2, BoxSelect, Eye, EyeOff, BookmarkPlus, BrickWall, Undo2, Redo2, Video, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Home, StepForward, AlignLeft, AlignCenter, AlignRight, AlignStartVertical, AlignEndVertical, AlignCenterVertical, Group, Ungroup, BetweenHorizontalStart, BetweenVerticalStart, Download, Upload, Link2, Cloud, History, Building2, Search, Aperture, Sun, Moon, ListTree, ClipboardList, Presentation, DoorOpen, ChevronDown, RotateCw, RotateCcw, FlipHorizontal2, FlipVertical2, Music2, Wine, Crosshair, Keyboard, MoveHorizontal, Move, Rotate3d, ShieldCheck, Box, Check, CheckCircle2, SlidersHorizontal, X, Compass, Pencil, Trees, SquareDashed, Fence, Users, Camera,
} from '@/components/icons';
import {
  POOL_ACCESS_LABELS,
  POOL_COPING_META,
  POOL_EDGE_LABELS,
  POOL_FLOATING_LABELS,
  POOL_LIGHT_PRESETS,
  POOL_LINER_META,
  POOL_TYPE_META,
  POOL_TYPE_ORDER,
  POOL_WATER_PRESETS,
  poolDepthRange,
  resolvePoolDepth,
  resolvePoolOptions,
  resolvePoolShape,
  type PoolAccess,
  type PoolCoping,
  type PoolEdge,
  type PoolFloating,
  type PoolLiner,
  type PoolOptions,
  type PoolType,
} from '@/lib/roomPoolDesign';
import { buildPlotGrid, buildSinglePlot, findFreePlotSpot, isOpenSpace, nextPlotLabel, normalizePlotGrid, plotGridFootprint, PLOT_COLORS, PLOT_GRID_DEFAULTS, type PlotGridOptions } from '@/lib/roomPlots';
import {
  LANDSCAPE_GROUP_LABELS,
  LANDSCAPE_STYLE_META,
  LANDSCAPE_STYLE_ORDER,
  POOL_SHAPE_LABELS,
  POOL_SHAPE_ORDER,
  type PoolShape,
  OUTDOOR_SURROUNDINGS_META,
  resolveEnvironmentSettings,
  sunAnglesFromPosition,
  type EnvironmentSettings,
  OUTDOOR_SURROUNDINGS_ORDER,
  landscapeFootprintPct,
  resolveOutdoorSurroundings,
  type LandscapeGroup,
  type LandscapeStyle,
  type OutdoorSurroundings,
} from '@/lib/roomOutdoorUtils';
import {
  HOME_FURNITURE_GROUP_LABELS,
  HOME_METAL_FINISH_LABELS,
  type HomeMetalFinish,
  HOME_FURNITURE_META,
  HOME_FURNITURE_ORDER,
  homeFurnitureFootprintPct,
  type HomeFurnitureGroup,
  type HomeFurnitureStyle,
} from '@/lib/roomHomeFurniture';
import { ROOM_SIZE_MIN_M } from '@/lib/roomVideoImport';
import { buildingAreaM2, buildingRooms, joinImportedSpace, nextRoomName, type SpacePlacement } from '@/lib/roomBuildingImport';
import { useAuth } from '@/context/AuthContext';
import LayoutActionPanel from '@/components/LayoutActionPanel';
import ImageCropModal from '@/components/ImageCropModal';
import Room2DScaleCompass from '@/components/Room2DScaleCompass';
import type { RoomWebGLCaptureApi } from '@/components/RoomWebGLViewer';

const CustomElementCreator = dynamic(() => import('@/components/room/CustomElementCreator'), { ssr: false });
const RoomWebGLViewer = dynamic(() => import('@/components/RoomWebGLViewer'), {
  ssr: false,
  loading: () => (
    <StudioLoadingPanel compact className="flex-1 min-h-24 w-full" label="Chargement de la vue 3D" />
  ),
});
import RoomWallEditorPanel from '@/components/RoomWallEditorPanel';
import { ChairTypePicker, SeatMaterialPicker, RoomAmbienceCard, TableSurfacePicker, ZoneMaterialPicker } from '@/components/room/RoomMaterialPreviews';
import RoomAmbiencePreviewModal from '@/components/room/RoomAmbiencePreviewModal';
import SurfaceRulesNotice from '@/components/room/SurfaceRulesNotice';
import {
  applySurfaceRuleAction,
  collectFloorRules,
  collectWallRules,
  type SurfaceRuleAction,
} from '@/lib/roomSurfaceRules';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { AiRoomPlanFullscreenLoader } from '@/components/AiComposeFullscreenLoader';
import {
  ChairType,
  ColumnShape,
  FlowerType,
  ImageCropRect,
  RoomLayoutBlueprint,
  RoomOutlineShape,
  RoomType,
  TableShape,
  ROOM_LAYOUT_TEMPLATES,
  applyRoomTemplate,
  applySavedRoomTemplate,
  ROOM_AMBIENCE_PRESETS,
  saveCustomAmbienceToBlueprint,
  deleteCustomAmbienceFromBlueprint,
  importCustomAmbiencesToBlueprint,
  roomAmbienceMatchesBlueprint,
  parseAmbienceImport,
  recordAmbienceHistory,
  applyTableStyleToAll,
  applyFixtureStyleToSameKind,
  fixtureStyleFamilyLabel,
  captureRoomAmbienceFromBlueprint,
  autoArrangeTables,
  arrangeDensityLabels,
  chairTypeLabels,
  chairStyleLabels,
  zoneKindLabels,
  plotBorderLabels,
  type PlotBorderStyle,
  doorStyleLabels,
  doorStyleHints,
  aisleStyleLabels,
  aisleStyleHints,
  zoneMaterialLabels,
  sofaStyleLabels,
  partitionStyleLabels,
  type PartitionStyle,
  type SofaStyle,
  tableBaseLabels,
  tableBaseDefaultColor,
  tableAcceptsBase,
  chandelierFixtureStyleLabels,
  chandelierFixtureStyleHints,
  amphitheaterStyleLabels,
  generateAmphitheaterRows,
  estimateAmphitheaterSeats,
  createBlueprintChair,
  composeArcRing,
  createBlueprintFixture,
  placeFixtureWithClearance,
  placeCenteredItemWithClearance,
  findClearLayoutSlot,
  estimateTableFootprint,
  createBlueprintRow,
  createBlueprintTable,
  makeLayoutId,
  createBlueprintZone,
  createAislesBatch,
  createChairRowGroups,
  createSavedRoomTemplate,
  defaultRoomOutline,
  deleteCustomTemplateFromBlueprint,
  detachTableChairs,
  detachOneTableChair,
  ensureBlueprintDefaults,
  flowerTypeLabels,
  getRoomOutlineClipPath,
  ROOM_OUTLINE_CHOICES,
  refreshBlueprintMetadata,
  roomOutlineLabels,
  roomTypeLabels,
  sanitizeBlueprintLayout,
  saveCustomTemplateToBlueprint,
  tableArrangeLabels,
  tableShapeLabels,
  stageShapeLabels,
  podiumStyleLabels,
  podiumStyleHints,
  podiumStylePresets,
  instrumentStyleLabels,
  instrumentStyleHints,
  instrumentStylePresets,
  realFixtureFootprintPct,
  barStyleLabels,
  barStyleHints,
  barStylePresets,
  nextOwnedLabel,
  roofStyleLabels,
  stageRigLabels,
  type StageRig,
  screenKindLabels,
  screenKindDefaults,
  screenKindDefaultRatio,
  isTabletopScreenKind,
  screenRatioLabels,
  centerpieceStyleLabels,
  wallsFromRoomOutline,
  resolveFurnitureSurfaceAt,
  isBlueprintRoofVisible,
  isBlueprintWallsVisible,
  type ArrangeDensity,
  type ChairStyle,
  type LayoutParams,
  type SeatMaterial,
  type TableArrangePreset,
  type StageShape,
  type PodiumStyle,
  type InstrumentStyle,
  type BarStyle,
  type RoofStyle,
  type ScreenKind,
  type ScreenRatio,
  type TableSurfaceStyle,
  type ZoneKind,
  type ZoneMaterial,
  type TableBaseStyle,
  type AmbienceApplyScope,
  type DoorStyle,
  type AisleStyle,
  type ChandelierFixtureStyle,
  type AmphitheaterStyle,
  type FloorDecalKind,
  type PedestalStyle,
  type CenterpieceStyle,
  type StageRoofStyle,
  type OpeningMaterial,
  openingMaterialLabels,
  isTentVenue,
  wallLengthMeters,
  resolveBlueprintWalls,
  type RoomWallSegment,
} from '@/lib/roomLayoutUtils';
import QuickAddPalette, { type QuickAddAction } from '@/components/room/QuickAddPalette';
import EditorTour from '@/components/room/EditorTour';
import EditorAssistant from '@/components/room/EditorAssistant';
import WallArtPanel from '@/components/room/WallArtPanel';
import WallBandsPanel from '@/components/room/WallBandsPanel';
import WallElevationEditor from '@/components/room/WallElevationEditor';
import { ItemPlacementFields } from '@/components/room/ItemPlacementFields';
import LedShowControls from '@/components/room/LedShowControls';
import { STRING_LIGHT_LAYOUT_LABELS, STRING_LIGHT_MOUNT_LABELS, STRING_LIGHT_STYLE_LABELS } from '@/lib/roomStringLights';
import { EDITOR_TOOLBAR_MORE_GROUPS } from '@/lib/roomEditorGuide';
import { buildEditorTour, editorTourSummary, EDITOR_TOUR_SEEN_KEY, START_EDITOR_TOUR_EVENT, type EditorTourAction } from '@/lib/roomEditorTour';
import { BAR_BACK_LABELS, BAR_FRONT_LABELS, BAR_METAL_LABELS, BAR_STOOL_LABELS, BAR_STYLE_DESIGN, BAR_TOP_LABELS } from '@/lib/roomBarDesign';
import {
  applyAmbienceWithTheme,
  copyAmbienceShareLink,
  decodeAmbienceShareToken,
} from '@/lib/roomAmbienceUtils';
import { describeAmbienceRules } from '@/lib/roomAmbienceRules';
import AmbienceRulesList from '@/components/room/AmbienceRulesList';
import {
  addAmbienceToLibrary,
  captureAmbienceToLibrary,
  downloadAmbienceExport,
  loadAmbienceLibrary,
  mergeAmbienceLibraryImport,
  removeAmbienceFromLibrary,
  replaceAmbienceLibrary,
} from '@/lib/roomAmbienceLibrary';
import {
  deleteCloudAmbience,
  isCloudAmbienceId,
  pushCloudAmbience,
  syncAmbienceLibraryWithCloud,
} from '@/lib/roomAmbienceCloud';
import {
  deleteOrgAmbience,
  fetchOrgAmbiences,
  publishBlueprintAmbienceToOrg,
  publishOrgAmbience,
} from '@/lib/roomAmbienceOrg';
import { parseRoomEditorLevel, roomEditorCapabilities, snapLayoutPct, smartSnapLayoutPct } from '@/lib/roomEditorAccess';
import {
  downloadDataUrl,
  exportPixelRatio,
  lightingPresetGroups,
  lightingPresetLabels,
  renderQualityLabels,
  resolveLightingPreset,
  type LightingPreset,
  type RenderQuality,
} from '@/lib/roomRenderQuality';
import {
  alignLayoutSelection,
  alignModeLabels,
  copyLayoutSelection,
  duplicateLayoutSelection,
  expandSelectionWithGroups,
  pasteLayoutClipboard,
  type LayoutClipboard,
  flipLayoutSelection,
  getSelectionBounds,
  groupLayoutSelection,
  moveLayoutSelectionByDelta,
  rotateLayoutSelection,
  toggleSelectionItem,
  ungroupLayoutSelection,
  selectAllItems,
  selectItemsByKind,
  invertSelection,
  orientSelectionTowards,
  type SmartOrientationTarget,
  type AlignMode,
  type LayoutSelectionItem,
} from '@/lib/roomSelectionUtils';
import { prependLayoutAction, sanitizeLayoutActions, type LayoutActionEntry, type RoomActionContext } from '@/lib/layoutActionLog';
import {
  enforceRealLayoutClearances,
  detectLayoutClearanceConflicts,
  normalizeDoorOrthogonal,
  type ClearancePreset,
} from '@/lib/roomLayoutClearance';
import { readImageFile } from '@/lib/imageCropUtils';
import { uploadImageFile, uploadVideoFile } from '@/lib/cloudinaryUpload';
import { buildCustomElementFromVideoObject, type RoomPlanVisionCustomObject } from '@/lib/roomPlanCustomObjects';
import { mapWithLimit } from '@/lib/roomPlanVideoFrames';
import { buildVideoMuralImage } from '@/lib/roomMuralImage';
import type { VideoMural } from '@/lib/roomVideoMurals';
import { RoomEnvironmentPanel } from '@/components/room/RoomEnvironmentPanel';
import { LEGACY_CORRIDOR_GREY } from '@/lib/roomAisleLayout';
import { instrumentFinishPresets } from '@/lib/roomInstrumentFinish';
import {
  GARDEN_BORDER_LABELS,
  GARDEN_FLOWER_PALETTES,
  GARDEN_LAWN_LABELS,
  GARDEN_PATH_LABELS,
  resolveGardenOptions,
  type GardenBorder,
  type GardenLawn,
  type GardenOptions,
  type GardenPath,
} from '@/lib/roomGardenLayout';
import { EditorGate as Gate, EditorGateProvider, EditorUpsellDialog, LockedSectionCard, type LockedUpsell } from '@/components/room/EditorLocks';
import { describeEditorUpsell } from '@/lib/roomEditorUpsell';
import {
  CUSTOM_ELEMENT_MODES,
  CUSTOM_ELEMENT_MODE_META,
  customElementFootprintM,
  type CustomElementDefinition,
} from '@/lib/roomCustomElements';
import { loadElementLibrary, removeElementFromLibrary, saveElementToLibrary } from '@/lib/roomElementLibrary';
import type { PlanCreationPathId } from '@/components/PlanCreationPath';
import RoomPlanAiStudioModal from '@/components/RoomPlanAiStudioModal';
import RoomVideoReviewModal from '@/components/RoomVideoReviewModal';
import { scrollToElementId } from '@/lib/prefersReducedMotion';
import {
  AI_ROOM_PLAN_TOKEN_COST,
  analyzeRoomPlanFromPhoto,
  applyRoomPlanVisionDraft,
  emptyRoomPlanSeed,
  ROOM_PLAN_PHOTO_ACCEPT,
  roomPlanPhotoError,
  type RoomPlanVisionDraft,
} from '@/lib/roomPlanAi';
import {
  applyRoomTheme,
  getRoomTheme,
  groupThemesByCategory,
  listAvailableThemes,
  RoomThemeId,
  type FloorType,
} from '@/lib/roomThemeUtils';
import {
  FLOOR_CATEGORIES,
  FLOOR_TYPE_PICKER_ORDER,
  floorsForCategory,
  floorTypeLabels,
  resolveDepthAmount,
  resolveFloorStyle,
  type FloorCategory,
} from '@/lib/roomFloorUtils';
import { computeRoomInventory } from '@/lib/roomInventoryUtils';
import {
  CHANDELIER_TYPE_ORDER,
  chandelierTypeHints,
  chandelierTypeLabels,
  resolveChandelierCount,
  resolveChandelierType,
} from '@/lib/roomCeilingUtils';
import StairsUserGuide from '@/components/StairsUserGuide';
import CustomRoomThemePanel from '@/components/CustomRoomThemePanel';
import {
  formatStairSummary,
  resolveStairDefinition,
  STAIR_DIRECTION_ORDER,
  stairDirectionLabels,
  stairStyleHints,
  stairStyleLabels,
  type StairStyle,
} from '@/lib/roomStairsUtils';
import {
  addBalconies,
  addStairsLinkingStories,
  addStory,
  applyBuildingStoryPreset,
  applyStyleToSelection,
  belongsToActiveStory,
  balconySideLabels,
  BUILDING_STORY_PRESETS,
  createCorridorFixture,
  foundationKindLabels,
  linkStairsToStory,
  punchCorridorOpenings,
  removeStory,
  resolveActiveStoryId,
  resolveBuildingPresetId,
  resolveFoundation,
  resolveStories,
  setActiveStory,
  setStackView,
  updateFoundation,
  type BalconySide,
  type FoundationKind,
} from '@/lib/roomBuildingUtils';
import { cn } from '@/lib/cn';
import { DANCE_FLOOR_STYLE_LABELS, DANCE_LED_PATTERN_LABELS, type DanceFloorStyle, type DanceLedPattern } from '@/lib/roomDanceFloor';
import { TEMPLATE_CATEGORIES, templateMatchesCategory, type TemplateCategory } from '@/lib/roomTemplateCategories';
import { supportsOneSideSeating, tablePlateSizeMeters } from '@/lib/tablePlanUtils';
import { SCENE_BAR_SURFACE } from '@/components/room/SceneCommandBar';
import { StudioMobileDock } from '@/components/StudioMobileDock';
import { Alert, Button, IconButton, Input, Kbd, Modal, Toolbar } from '@/components/ui';
import {
  COLUMN_STYLE_PRESETS,
  MAX_COLUMN_HEIGHT_M,
  MIN_COLUMN_HEIGHT_M,
  columnBaseLabels,
  columnCapitalLabels,
  columnMaterialLabels,
  columnPresetPatch,
  columnShapeLabels,
  isTexturedColumnMaterial,
  matchColumnStylePreset,
  resolveColumnHeightM,
  type ColumnBase,
  type ColumnCapital,
  type ColumnMaterial,
} from '@/lib/roomColumnStyles';

const EDITOR_FIELD =
  'w-full min-h-11 px-3 py-2 rounded-[var(--radius-button)] border border-border bg-surface-muted text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary';
const EDITOR_CHIP =
  'inline-flex items-center justify-center min-h-11 px-3 rounded-full border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
const EDITOR_PANEL_BTN =
  'inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-[var(--radius-button)] border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40 disabled:cursor-not-allowed';
const EDITOR_HEADING = 'text-sm font-semibold text-foreground flex items-center gap-1';
const EDITOR_SWATCH = 'min-h-11 min-w-11 shrink-0 rounded-[var(--radius-button)] border border-border cursor-pointer';

/** Ligne « libellé + nuancier + réinitialiser » pour une couleur facultative. */
function DecorColorField({ label, value, fallback, onChange }: { label: string; value?: string; fallback: string; onChange: (next: string | undefined) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value ?? fallback} onChange={(e) => onChange(e.target.value)} aria-label={label} title={label} className={EDITOR_SWATCH} />
      <span className="flex-1 text-sm text-foreground">{label}</span>
      {value ? (
        <button type="button" onClick={() => onChange(undefined)} className="min-h-11 px-2 text-xs font-semibold text-muted hover:text-foreground">
          Par défaut
        </button>
      ) : null}
    </div>
  );
}

/** Teintes rapides pour l’assise (tissus de location courants) et la structure. */
const CHAIR_SEAT_SWATCHES: Array<[string, string]> = [
  ['#faf7f2', 'Ivoire'], ['#ffffff', 'Blanc'], ['#d6d3d1', 'Gris perle'], ['#1c1917', 'Noir'],
  ['#e8c4c4', 'Rose poudré'], ['#9f1239', 'Bordeaux'], ['#b91c1c', 'Rouge'], ['#c2410c', 'Terracotta'],
  ['#ca8a04', 'Moutarde'], ['#d9c08f', 'Champagne'], ['#8fa98a', 'Vert sauge'], ['#065f46', 'Émeraude'],
  ['#1e3a5f', 'Bleu nuit'], ['#1d4ed8', 'Bleu roi'], ['#7dd3fc', 'Bleu ciel'], ['#5b21b6', 'Violet'],
];
const CHAIR_FRAME_SWATCHES: Array<[string, string]> = [
  ['#c9a227', 'Or'], ['#b76e79', 'Or rose'], ['#d4d4d8', 'Argent'], ['#1c1917', 'Noir'],
  ['#f8fafc', 'Blanc'], ['#c9a273', 'Bois clair'], ['#7a5536', 'Noyer'], ['#3b2416', 'Wengé'],
];

/** Couleurs libres d’une chaise (assise et structure) : nuancier + sélecteur, « Par défaut » revient au matériau. */
function ChairColorFields({
  chairType,
  chairStyle,
  seatMaterial,
  seatColor,
  frameColor,
  onChange,
}: {
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  seatColor?: string;
  frameColor?: string;
  onChange: (patch: { chairSeatColor?: string; chairFrameColor?: string }, message: string) => void;
}) {
  const base = resolveChairVisual(chairType, chairStyle, seatMaterial);
  const row = (swatches: Array<[string, string]>, current: string | undefined, key: 'chairSeatColor' | 'chairFrameColor', what: string) => (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Teintes ${what}`}>
      {swatches.map(([hex, name]) => (
        <button
          key={hex}
          type="button"
          title={name}
          aria-label={`${what} : ${name}`}
          aria-pressed={current?.toLowerCase() === hex}
          onClick={() => onChange({ [key]: hex }, `${what} : ${name}`)}
          className={cn(
            'size-7 rounded-full border shadow-sm transition-transform hover:scale-110',
            current?.toLowerCase() === hex ? 'ring-2 ring-primary ring-offset-1 border-transparent' : 'border-border',
          )}
          style={{ background: hex }}
        />
      ))}
    </div>
  );
  return (
    <div className="space-y-2 text-xs">
      <span className="font-semibold text-muted">Couleurs de la chaise</span>
      <DecorColorField
        label="Assise / tissu"
        value={seatColor}
        fallback={base.seatColor}
        onChange={(next) => onChange({ chairSeatColor: next }, next ? 'Couleur d’assise' : 'Couleur d’assise par défaut')}
      />
      {row(CHAIR_SEAT_SWATCHES, seatColor, 'chairSeatColor', 'Assise')}
      <DecorColorField
        label="Structure / pieds"
        value={frameColor}
        fallback={base.frameColor}
        onChange={(next) => onChange({ chairFrameColor: next }, next ? 'Couleur de structure' : 'Couleur de structure par défaut')}
      />
      {row(CHAIR_FRAME_SWATCHES, frameColor, 'chairFrameColor', 'Structure')}
    </div>
  );
}

/** Curseur avec valeur affichée (mètres, pourcentage…). */
function DecorRangeField({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-foreground">{label} : {format(value)}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="w-full accent-primary" aria-label={label} />
    </label>
  );
}

const fmtM = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m`;
const EDITOR_HINT = 'text-sm text-muted leading-snug';
/** Teintes de toiture courantes (tuile, ardoise, zinc, toile, bois, cuivre…). */
const ROOF_COLOR_PRESETS = [
  { color: '#d6d3d1', label: 'Pierre claire' },
  { color: '#ffffff', label: 'Blanc / toile' },
  { color: '#f2e8d5', label: 'Toile ivoire' },
  { color: '#c2643d', label: 'Tuile terre cuite' },
  { color: '#64748b', label: 'Ardoise' },
  { color: '#9ca3af', label: 'Zinc' },
  { color: '#8b5a2b', label: 'Bois' },
  { color: '#5f8f7a', label: 'Cuivre vert-de-gris' },
  { color: '#1f2937', label: 'Anthracite' },
] as const;
const EDITOR_CARD_ACTION =
  'inline-flex items-center justify-center min-h-11 min-w-11 rounded-[var(--radius-button)] border border-border bg-surface text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
const EDITOR_REMOVE =
  'inline-flex items-center min-h-11 text-sm font-medium text-rose-700 dark:text-rose-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-[var(--radius-button)]';

const EDITOR_TOOL =
  'inline-flex items-center justify-center gap-1 min-h-11 px-3 lg:pointer-coarse:px-2 rounded-[var(--radius-button)] text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40 disabled:cursor-not-allowed';
const EDITOR_TOOL_IDLE = 'bg-surface border-border text-foreground hover:bg-surface-muted';
const EDITOR_TOOL_MUTED = 'bg-surface border-border text-muted hover:bg-surface-muted hover:text-foreground';
const EDITOR_TOOL_ON = 'bg-primary/10 border-primary/40 text-primary';
/**
 * Sélecteur d'image en français. Le champ natif affichait « Choose File / No file chosen »
 * (langue du navigateur) au milieu d'un panneau tout en français.
 */
function EditorImagePicker({
  label,
  onFile,
  hasImage = false,
  accept = 'image/*',
}: {
  /** Ce que l'image représente, pour les lecteurs d'écran (« Image de chaise »…). */
  label: string;
  onFile: (file: File) => void | Promise<void>;
  hasImage?: boolean;
  accept?: string;
}) {
  const [fileName, setFileName] = useState('');
  const status = fileName || (hasImage ? 'Image en place' : 'Aucune image choisie');
  return (
    <div className="flex items-center gap-2 min-w-0">
      <label className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'shrink-0 cursor-pointer focus-within:ring-2 focus-within:ring-primary/40')}>
        <ImagePlus className="w-3.5 h-3.5" aria-hidden />
        {hasImage || fileName ? 'Changer l’image' : 'Choisir une image'}
        <input
          type="file"
          accept={accept}
          className="sr-only"
          aria-label={`${label} : choisir un fichier`}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setFileName(file.name);
            await onFile(file);
          }}
        />
      </label>
      <span className="min-w-0 truncate text-xs text-muted" title={fileName || undefined}>{status}</span>
    </div>
  );
}

const launchedPlanPhotoSeeds = new WeakSet<File>();
const EDITOR_TOOL_PRIMARY = 'bg-primary-solid text-primary-foreground border-transparent hover:bg-primary-solid-hover';
const EDITOR_TOOL_ICON =
  'inline-flex items-center justify-center min-h-11 min-w-11 rounded-[var(--radius-button)] border border-border bg-surface text-foreground hover:bg-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
/** Boutons posés sur la scène : mêmes couleurs que la barre de commandes 3D. */
const SCENE_TOOL = 'rounded-xl text-stage-foreground/90 hover:bg-stage-foreground/10 hover:text-stage-foreground';
const SCENE_TOOL_ON = 'bg-primary-solid text-primary-foreground hover:bg-primary-solid hover:text-primary-foreground';
const EDITOR_PICK =
  'min-h-11 p-2.5 rounded-[var(--radius-card)] border border-border bg-surface hover:border-primary/40 hover:bg-primary/5 text-left transition flex flex-col justify-between';
const QUICK_PANEL = {
  podiums: { id: 'editor-quick-podiums', titleId: 'editor-quick-podiums-title' },
  instruments: { id: 'editor-quick-instruments', titleId: 'editor-quick-instruments-title' },
  bars: { id: 'editor-quick-bars', titleId: 'editor-quick-bars-title' },
  chandeliers: { id: 'editor-quick-chandeliers', titleId: 'editor-quick-chandeliers-title' },
  aisles: { id: 'editor-quick-aisles', titleId: 'editor-quick-aisles-title' },
  hospitality: { id: 'editor-quick-hospitality', titleId: 'editor-quick-hospitality-title' },
} as const;

function DiscloseChevron({ open }: { open: boolean }) {
  return (
    <ChevronDown
      className={cn('h-4 w-4 shrink-0 text-muted transition-transform', open && 'rotate-180')}
      aria-hidden
    />
  );
}

type EditorToolGroupId = 'display' | 'view' | 'light' | 'furniture' | 'zones' | 'building' | 'scene' | 'hospitality' | 'home' | 'outdoor' | 'custom';

function ToolbarCluster({
  label,
  labelClassName,
  className,
  children,
}: {
  label: string;
  labelClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap items-center gap-1.5 min-w-0', className)}>
      <span className={cn('text-xs font-semibold text-muted shrink-0 w-full lg:w-auto lg:mr-0.5', labelClassName)}>
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * Menus flottants de la barre d’outils : ceux du bout de la barre (Rendu, Lumière…)
 * débordaient à droite de l’écran. S’il dépasse, le menu s’aligne sur le bord droit de son bouton.
 */
/** Écran tactile large mais peu haut : tablette en paysage. */
const TOUCH_LANDSCAPE_TABLET_QUERY = '(pointer: coarse) and (min-width: 1024px) and (max-height: 900px)';

function keepPanelOnScreen(panel: HTMLDivElement | null) {
  if (!panel || typeof window === 'undefined') return;
  if (!window.matchMedia('(min-width: 1024px)').matches) return;
  const rect = panel.getBoundingClientRect();
  if (rect.right > window.innerWidth - 8) {
    panel.style.left = 'auto';
    panel.style.right = '0';
  }
}

function EditorToolGroup({
  id,
  label,
  openId,
  onToggle,
  icon,
  closeOnPick = false,
  inline = false,
  children,
}: {
  id: EditorToolGroupId;
  label: string;
  openId: EditorToolGroupId | null;
  onToggle: (id: EditorToolGroupId) => void;
  icon?: React.ReactNode;
  /** Menu d’ajout : se referme après un choix pour laisser voir l’élément posé. */
  closeOnPick?: boolean;
  /** Dans le panneau « Plus » : le menu se déplie sous son bouton, dans le flux. */
  inline?: boolean;
  children: React.ReactNode;
}) {
  const items = React.Children.toArray(children).filter(Boolean);
  const open = openId === id;
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = `editor-tool-group-${id}`;

  // Menu flottant (desktop) : clic à l’extérieur ou Échap referme sans bouger le plan.
  // Dans « Plus », c’est le panneau qui gère clic extérieur et Échap pour tous ses menus.
  useEffect(() => {
    if (!open || inline) return;
    const onPointer = (event: PointerEvent) => {
      const node = wrapRef.current;
      if (!node || !(event.target instanceof Element)) return;
      // La barre d’outils existe en deux exemplaires (ordinateur / mobile, l’un masqué) :
      // un clic dans l’un ne doit pas être pris pour un clic « à l’extérieur » par l’autre,
      // sinon le menu se refermait avant que le bouton touché ne réagisse (sur mobile).
      if (event.target.closest(`[data-tool-group="${id}"]`)) return;
      onToggle(id);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onToggle(id);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, inline, id, onToggle]);

  if (items.length === 0) return null;
  return (
    <div ref={wrapRef} data-tool-group={id} className={inline ? 'flex flex-wrap items-center gap-1.5 w-full' : 'contents lg:relative lg:inline-flex'}>
      <button
        type="button"
        className={cn(
          'inline-flex items-center gap-1.5 shrink-0 min-h-11 px-3 rounded-full border text-sm font-medium transition-colors lg:pointer-coarse:gap-1 lg:pointer-coarse:px-2 lg:pointer-coarse:text-[13px]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          open
            ? 'bg-primary-solid text-primary-foreground border-transparent'
            : 'bg-surface border-border text-foreground hover:bg-surface-muted',
        )}
        aria-expanded={open}
        aria-controls={panelId}
        data-tour={`tool-${id}`}
        onClick={() => onToggle(id)}
      >
        {icon}
        {label}
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 opacity-80 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <div
          id={panelId}
          ref={inline ? undefined : keepPanelOnScreen}
          className={cn(
            'basis-full w-full flex flex-wrap items-center gap-1.5',
            !inline && 'lg:absolute lg:left-0 lg:top-full lg:z-40 lg:mt-2 lg:w-max lg:max-w-[min(40rem,calc(100vw-4rem))]',
            !inline && 'lg:p-2 lg:rounded-[var(--radius-card)] lg:border lg:border-border lg:bg-surface lg:shadow-xl',
          )}
          onClick={closeOnPick ? (e) => {
            // Seuls les boutons referment : un champ ou un import de fichier garde le menu ouvert.
            if (e.target instanceof Element && e.target.closest('button')) onToggle(id);
          } : undefined}
        >
          {items}
        </div>
      ) : null}
    </div>
  );
}

const MORE_PANEL_GAP = 8;
const MORE_PANEL_EDGE = 8;

/**
 * Bouton « Plus » du groupe « Ajouter » : les menus suivant les cinq premiers s’y déplient.
 * Le panneau est rendu hors de l’éditeur (portail) pour ne jamais être coupé par le mode agrandi.
 * La barre d’outils existe en deux exemplaires (ordinateur / mobile) : seul celui dont le bouton
 * est visible affiche le panneau.
 */
function EditorToolMore({
  open,
  onToggle,
  onClose,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // null : pas encore mesuré ; 'hidden' : bouton de l’exemplaire masqué, pas de panneau.
  const [pos, setPos] = useState<{ top: number; left: number; maxWidth: number; maxHeight: number } | 'hidden' | null>(null);
  const panelId = 'editor-tool-group-more';
  const placed = pos !== null && pos !== 'hidden' ? pos : null;
  const shown = open && placed !== null;

  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger || trigger.getClientRects().length === 0) {
        setPos('hidden');
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxWidth = Math.min(640, vw - MORE_PANEL_EDGE * 2);
      const width = Math.min(panelRef.current?.offsetWidth ?? 0, maxWidth);
      const height = panelRef.current?.offsetHeight ?? 0;
      const left = Math.max(MORE_PANEL_EDGE, Math.min(rect.left, vw - MORE_PANEL_EDGE - width));
      const below = vh - rect.bottom - MORE_PANEL_GAP - MORE_PANEL_EDGE;
      const above = rect.top - MORE_PANEL_GAP - MORE_PANEL_EDGE;
      const placeAbove = below < 200 && above > below;
      const maxHeight = Math.max(120, placeAbove ? above : below);
      const top = placeAbove
        ? Math.max(MORE_PANEL_EDGE, rect.top - MORE_PANEL_GAP - Math.min(height, maxHeight))
        : rect.bottom + MORE_PANEL_GAP;
      setPos((prev) =>
        prev && prev !== 'hidden' && prev.top === top && prev.left === left && prev.maxWidth === maxWidth && prev.maxHeight === maxHeight
          ? prev
          : { top, left, maxWidth, maxHeight },
      );
    };
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (panelRef.current) observer?.observe(panelRef.current);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      setPos(null);
    };
  }, [open, shown]);

  // Ouvert au clavier depuis son bouton : le focus passe au premier menu du panneau.
  useEffect(() => {
    if (!shown || document.activeElement !== triggerRef.current) return;
    panelRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [shown]);

  // Clic à l’extérieur ou Échap referme le panneau (et le menu déplié dedans).
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-tool-group="more"]')) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const fromPanel = event.target instanceof Node && panelRef.current?.contains(event.target);
      onClose();
      if (fromPanel) triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-tool-group="more"
        data-tour="tool-more"
        className={cn(
          'inline-flex items-center gap-1.5 shrink-0 min-h-11 px-3 rounded-full border text-sm font-medium transition-colors lg:pointer-coarse:gap-1 lg:pointer-coarse:px-2 lg:pointer-coarse:text-[13px]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          open
            ? 'bg-primary-solid text-primary-foreground border-transparent'
            : 'bg-surface border-border text-foreground hover:bg-surface-muted',
        )}
        aria-expanded={shown}
        aria-controls={shown ? panelId : undefined}
        onClick={onToggle}
      >
        Plus
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 opacity-80 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && pos !== 'hidden' && typeof document !== 'undefined'
        ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            data-tool-group="more"
            role="group"
            aria-label="Plus d’outils d’ajout"
            style={{
              position: 'fixed',
              top: placed?.top ?? 0,
              left: placed?.left ?? 0,
              maxWidth: placed?.maxWidth,
              maxHeight: placed?.maxHeight,
              visibility: placed ? 'visible' : 'hidden',
            }}
            className="z-[11100] w-max overflow-y-auto overscroll-contain flex flex-col items-start gap-2 p-2 rounded-[var(--radius-card)] border border-border bg-surface shadow-xl"
            onClick={(event) => {
              // Un choix dans un menu déplié referme aussi « Plus », pour laisser voir l’élément posé.
              const target = event.target;
              if (target instanceof Element && target.closest('button') && target.closest('[id^="editor-tool-group-"]:not(#editor-tool-group-more)')) {
                onClose();
              }
            }}
          >
            {children}
          </div>,
          document.body,
        )
        : null}
    </>
  );
}

type SelectableKind = 'table' | 'row' | 'zone' | 'fixture' | 'wall' | 'chair';

function getDirectionLabel(deg: number): string {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  if (norm >= 338 || norm < 23) return 'Sud (Face avant)';
  if (norm >= 23 && norm < 68) return 'Sud-Est';
  if (norm >= 68 && norm < 113) return 'Est (Droite)';
  if (norm >= 113 && norm < 158) return 'Nord-Est';
  if (norm >= 158 && norm < 203) return 'Nord (Face scène)';
  if (norm >= 203 && norm < 248) return 'Nord-Ouest';
  if (norm >= 248 && norm < 293) return 'Ouest (Gauche)';
  return 'Sud-Ouest';
}

interface ElementRotationControlsProps {
  rotation: number;
  onChange: (angle: number, actionName?: string) => void;
  onDelta?: (delta: number, actionName?: string) => void;
  onSmartOrient?: (target: SmartOrientationTarget, label: string) => void;
  isChair?: boolean;
  isScreen?: boolean;
  isMulti?: boolean;
  title?: string;
}

function ElementRotationControls({
  rotation,
  onChange,
  onDelta,
  onSmartOrient,
  isChair = false,
  isScreen = false,
  isMulti = false,
  title = 'Rotation & Orientation',
}: ElementRotationControlsProps) {
  const normAngle = ((Math.round(rotation) % 360) + 360) % 360;
  const dialRef = useRef<SVGSVGElement | null>(null);
  const [isDraggingDial, setIsDraggingDial] = useState(false);

  const updateFromPointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement> | PointerEvent) => {
      if (!dialRef.current) return;
      const rect = dialRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      if (Math.hypot(dx, dy) < 4) return;
      let deg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
      if (deg < 0) deg += 360;
      if (e.shiftKey) {
        deg = Math.round(deg / 15) * 15;
      }
      onChange(deg % 360, `Orientation ${deg % 360}°`);
    },
    [onChange],
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    dialRef.current?.setPointerCapture(e.pointerId);
    setIsDraggingDial(true);
    updateFromPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDraggingDial) return;
    updateFromPointer(e);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isDraggingDial) {
      dialRef.current?.releasePointerCapture(e.pointerId);
      setIsDraggingDial(false);
    }
  };

  // Coordonnées de l'aiguille : 0° = bas (+Y), 180° = haut (-Y), 90° = droite (+X), 270° = gauche (-X)
  const rad = (normAngle * Math.PI) / 180;
  const needleLen = 22;
  const needleX = 36 + Math.sin(rad) * needleLen;
  const needleY = 36 + Math.cos(rad) * needleLen;

  return (
    <div className="space-y-2.5 p-3 rounded-xl border border-border bg-surface dark:bg-surface-elevated/40">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-muted flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden />
          {title}
        </span>
        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
          {normAngle}° · {getDirectionLabel(normAngle)}
        </span>
      </div>

      {/* Cadran d'orientation interactif + Presets cardinaux */}
      <div className="flex items-center gap-3">
        <div className="relative shrink-0 flex flex-col items-center">
          <svg
            ref={dialRef}
            viewBox="0 0 72 72"
            className="w-18 h-18 cursor-grab active:cursor-grabbing select-none touch-none filter drop-shadow-xs"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            aria-label={`Cadran de rotation actuel ${normAngle} degrés. Glissez pour orienter.`}
            role="slider"
            aria-valuenow={normAngle}
            aria-valuemin={0}
            aria-valuemax={360}
          >
            {/* Fond du cadran */}
            <circle cx="36" cy="36" r="33" className="fill-surface stroke-border stroke-[1.5]" />
            <circle cx="36" cy="36" r="28" className="fill-surface-muted/60 stroke-border/40 stroke-1" />

            {/* Repères cardinaux N, E, S, O */}
            <text x="36" y="14" textAnchor="middle" className="text-[8px] font-extrabold fill-muted">N</text>
            <text x="61" y="39" textAnchor="middle" className="text-[8px] font-extrabold fill-muted">E</text>
            <text x="36" y="63" textAnchor="middle" className="text-[8px] font-extrabold fill-muted">S</text>
            <text x="11" y="39" textAnchor="middle" className="text-[8px] font-extrabold fill-muted">O</text>

            {/* Graduations à 45° */}
            {[45, 135, 225, 315].map((d) => {
              const r = (d * Math.PI) / 180;
              const x1 = 36 + Math.sin(r) * 25;
              const y1 = 36 + Math.cos(r) * 25;
              const x2 = 36 + Math.sin(r) * 28;
              const y2 = 36 + Math.cos(r) * 28;
              return <line key={d} x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-border stroke-1" />;
            })}

            {/* Aiguille de direction */}
            <line
              x1="36"
              y1="36"
              x2={needleX}
              y2={needleY}
              className="stroke-primary stroke-[2.5] stroke-linecap-round"
            />
            {/* Pointe de flèche / repère mobile */}
            <circle cx={needleX} cy={needleY} r="3.5" className="fill-primary stroke-surface stroke-[1.5]" />
            {/* Pivot central */}
            <circle cx="36" cy="36" r="3" className="fill-foreground" />
          </svg>
          <span className="text-xs text-muted text-center mt-0.5">Glisser ou cliquer</span>
        </div>

        {/* 4 Directions cardinales instantanées */}
        <div className="flex-1 grid grid-cols-2 gap-1.5">
          {([
            { deg: 180, label: 'Nord', hint: 'Face scène' },
            { deg: 0, label: 'Sud', hint: 'Face avant' },
            { deg: 90, label: 'Est', hint: 'Vers droite' },
            { deg: 270, label: 'Ouest', hint: 'Vers gauche' },
          ] as const).map(({ deg, label, hint }) => {
            const active = normAngle === deg;
            return (
              <button
                key={deg}
                type="button"
                onClick={() => onChange(deg, `Orienté ${label} (${deg}°)`)}
                className={cn(
                  'min-h-11 px-2 py-1 rounded-[var(--radius-button)] border text-left transition flex flex-col justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  active
                    ? 'bg-primary/15 border-primary text-primary font-bold shadow-xs'
                    : 'bg-surface border-border hover:bg-surface-muted text-foreground',
                )}
                title={`${label} (${deg}°) - ${hint}`}
              >
                <span className="text-xs font-semibold leading-tight">{label}</span>
                <span className="text-xs text-muted truncate leading-tight">{hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Boutons de pas fins (+/- 15° et 90°) */}
      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/70">
        <button
          type="button"
          onClick={() => (onDelta ? onDelta(-90, 'Pivoter -90°') : onChange((normAngle - 90 + 360) % 360, 'Pivoter -90°'))}
          className="min-h-11 flex-1 px-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold flex items-center justify-center gap-1 text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title="Tourner 90° anti-horaire"
        >
          <RotateCcw className="w-3.5 h-3.5" /> -90°
        </button>
        <button
          type="button"
          onClick={() => (onDelta ? onDelta(-15, 'Rotation fine -15°') : onChange((normAngle - 15 + 360) % 360, 'Rotation -15°'))}
          className="min-h-11 flex-1 px-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold flex items-center justify-center text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title="Ajustement fin -15°"
        >
          -15°
        </button>
        <button
          type="button"
          onClick={() => (onDelta ? onDelta(15, 'Rotation fine +15°') : onChange((normAngle + 15) % 360, 'Rotation +15°'))}
          className="min-h-11 flex-1 px-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold flex items-center justify-center text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title="Ajustement fin +15°"
        >
          +15°
        </button>
        <button
          type="button"
          onClick={() => (onDelta ? onDelta(90, 'Pivoter +90°') : onChange((normAngle + 90) % 360, 'Pivoter +90°'))}
          className="min-h-11 flex-1 px-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold flex items-center justify-center gap-1 text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title="Tourner 90° horaire (R)"
        >
          <RotateCw className="w-3.5 h-3.5" /> +90°
        </button>
      </div>

      {/* Orientations intelligentes contextuelles */}
      {onSmartOrient && (
        <div className="pt-1.5 border-t border-border/70 space-y-1">
          <span className="text-xs font-bold text-muted block">
            Orientation intelligente
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onSmartOrient('stage', 'Face à la scène')}
              className="min-h-11 px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground flex items-center gap-2 text-xs font-medium text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Oriente automatiquement pour faire face à la scène ou au podium"
            >
              <Presentation className="w-4 h-4 text-primary shrink-0" />
              <div className="truncate">
                <span className="block font-semibold">Face à la scène</span>
                <span className="block text-xs text-muted">Oriente vers l'estrade</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onSmartOrient('center', 'Face au centre')}
              className="min-h-11 px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground flex items-center gap-2 text-xs font-medium text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Oriente vers le centre de la salle"
            >
              <Crosshair className="w-4 h-4 text-primary shrink-0" />
              <div className="truncate">
                <span className="block font-semibold">Face au centre</span>
                <span className="block text-xs text-muted">Milieu de la pièce</span>
              </div>
            </button>
            {isChair && (
              <button
                type="button"
                onClick={() => onSmartOrient('closestTable', 'Face à la table')}
                className="col-span-full min-h-11 px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground flex items-center gap-2 text-xs font-medium text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                title="Oriente la chaise pour faire face à la table la plus proche"
              >
                <Circle className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="truncate">
                  <span className="block font-semibold">Face à la table la plus proche</span>
                  <span className="block text-xs text-muted">Tourne le siège vers le convive / table</span>
                </div>
              </button>
            )}
            {isScreen && (
              <button
                type="button"
                onClick={() => onSmartOrient('closestWall', 'Face à la salle')}
                className="col-span-full min-h-11 px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground flex items-center gap-2 text-xs font-medium text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                title="Oriente l'écran ou la télé vers l'intérieur de la pièce"
              >
                <BrickWall className="w-4 h-4 text-amber-500 shrink-0" />
                <div className="truncate">
                  <span className="block font-semibold">Face à la salle</span>
                  <span className="block text-xs text-muted">Projette vers les spectateurs</span>
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Slider fluide & champ degré */}
      <div className="pt-1.5 border-t border-border/70 flex items-center gap-2">
        <label htmlFor="orientation-slider" className="sr-only">Angle d'orientation</label>
        <input
          id="orientation-slider"
          type="range"
          min={0}
          max={360}
          step={1}
          value={normAngle}
          onChange={(e) => onChange(parseFloat(e.target.value) || 0, `Rotation ${e.target.value}°`)}
          className="flex-1 accent-primary cursor-pointer min-h-11"
          aria-label="Ajuster l'angle de rotation avec le curseur"
        />
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={0}
            max={360}
            value={normAngle}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              onChange(isNaN(v) ? 0 : ((v % 360) + 360) % 360, `Angle ${v}°`);
            }}
            className="w-16 min-h-11 px-2 py-1 rounded-[var(--radius-button)] border border-border bg-surface text-xs font-bold text-center text-foreground"
            aria-label="Degré exact de rotation"
          />
          <span className="text-xs font-bold text-muted">°</span>
        </div>
      </div>
    </div>
  );
}

interface RoomLayoutEditorProps {
  blueprint: RoomLayoutBlueprint;
  onChange: (blueprint: RoomLayoutBlueprint) => void;
  onRegenerate?: () => void;
  readOnly?: boolean;
  /** Thèmes, textures de sol et fixtures décoratives (scène, fleurs…). */
  allowThemesFixtures?: boolean;
  /** Invités avec photo (option du forfait) : visage de la personne sur son avatar 3D. */
  allowGuestPhotos?: boolean;
  /** Invités simulés (option du forfait) : avatars assis, debout et danseurs dans la salle. */
  allowGuestAvatars?: boolean;
  /** Niveau d’éditeur selon le forfait (basic / standard / advanced / complete). */
  editorLevel?: string | null;
  /** Coupe le rendu 3D sans démonter l’éditeur (historique conservé). */
  paused?: boolean;
  /** Ouvre le panneau d’import photo / lecture IA. */
  focusPlanImport?: boolean;
  /** Photo déjà choisie (wizard) — lance la lecture IA au montage. */
  seedPlanPhoto?: File | null;
  onSeedPlanPhotoConsumed?: () => void;
  /**
   * Offset du dock mobile.
   * - `none` (défaut) : éditeur en modale / plein écran — collé au bas utile.
   * - `dashboard` : page dashboard avec bottom-nav visible.
   */
  mobileDockOffset?: 'none' | 'dashboard';
  /**
   * `fill` : occupe tout l’hôte déjà plein écran (landing / plans 2D-3D).
   * Évite un second overlay `fixed` derrière la modale vitrine.
   */
  layout?: 'inline' | 'fill';
}

type CropTarget = { kind: 'fixture'; id: string } | null;

const TABLE_SHAPE_OPTIONS: ReadonlyArray<readonly [TableShape, string]> = [
  ['round', 'Ronde'],
  ['rectangular', 'Rectangulaire'],
  ['square', 'Carrée'],
  ['oval', 'Ovale'],
  ['cocktail', 'Cocktail (basse)'],
  ['highTop', 'Mange-debout'],
  ['arc', 'Courbe (arc)'],
];

/** `?guide=1` dans l’adresse ouvre directement la visite guidée (liens « Découvrir l’éditeur »). */
function readGuideParam(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('guide') === '1';
}

/** Retire `?guide=1` une fois la visite fermée, pour qu’elle ne reparte pas à chaque salle ouverte. */
function clearGuideParam() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('guide')) return;
  url.searchParams.delete('guide');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function tourAlreadySeen(): boolean {
  try {
    return window.localStorage.getItem(EDITOR_TOUR_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

function markTourSeen() {
  try {
    window.localStorage.setItem(EDITOR_TOUR_SEEN_KEY, '1');
  } catch {
    /* navigation privée : le guide sera simplement reproposé */
  }
}

export default function RoomLayoutEditor({
  blueprint: rawBlueprint,
  onChange,
  onRegenerate,
  readOnly = false,
  allowThemesFixtures = true,
  allowGuestPhotos = false,
  allowGuestAvatars = true,
  editorLevel = 'complete',
  paused = false,
  focusPlanImport = false,
  seedPlanPhoto = null,
  onSeedPlanPhotoConsumed,
  mobileDockOffset = 'none',
  layout = 'inline',
}: RoomLayoutEditorProps) {
  const fillHost = layout === 'fill';
  const { user, tenant } = useAuth();
  const { site } = usePlatformSite();
  const isRoomBlocked = site?.studioVisibility?.room === false;
  const blueprint = ensureBlueprintDefaults(rawBlueprint);
  const caps = roomEditorCapabilities(editorLevel, allowThemesFixtures);
  /** Lustres posés à la main : ils remplacent les lustres automatiques du plafond. */
  const placedChandelierCount = blueprint.fixtures.filter((f) => f.kind === 'chandelier').length;
  const canOpenStudio = caps.canPlanFromPhoto && !readOnly && !isRoomBlocked;
  const [upsell, setUpsell] = useState<LockedUpsell | null>(null);
  const parsedEditorLevel = parseRoomEditorLevel(editorLevel);
  /** Les formes hors forfait restent listées, grisées, avec le forfait qui les débloque. */
  const tableShapeOptionLabel = (shape: TableShape, label: string): string => {
    if (caps.tableShapes.includes(shape)) return label;
    const plan = describeEditorUpsell(label, { shape }, parsedEditorLevel).planLabel;
    return `${label} — ${plan ?? 'non inclus'}`;
  };
  const [selection, setSelection] = useState<LayoutSelectionItem[]>([]);
  const [mobilePane, setMobilePane] = useState<'plan' | 'tools' | 'edit'>('plan');
  const [isExpanded, setIsExpanded] = useState(false);
  /**
   * Tablette en paysage (iPad 1024 × 768, 1180 × 820…) : dans une fenêtre, l’en-tête et les barres
   * d’outils laissaient moins de la moitié du plan à l’écran, et le doigt sur le plan ne fait pas
   * défiler la fenêtre. L’éditeur s’ouvre donc directement en plein écran ; « Réduire » reste possible.
   */
  useEffect(() => {
    if (fillHost || readOnly || typeof window === 'undefined') return;
    if (window.matchMedia(TOUCH_LANDSCAPE_TABLET_QUERY).matches) setIsExpanded(true);
    // Seulement à l’ouverture : on ne force pas le plein écran si l’utilisateur l’a réduit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const actionLog = sanitizeLayoutActions(blueprint.metadata.layoutActions);
  const [cropTarget, setCropTarget] = useState<CropTarget>(null);
  const [aiPlanReading, setAiPlanReading] = useState(false);
  const [aiPlanError, setAiPlanError] = useState('');
  const [aiPlanSuccess, setAiPlanSuccess] = useState('');
  const [aiPlanWarnings, setAiPlanWarnings] = useState<string[]>([]);
  const [retryPlanPhoto, setRetryPlanPhoto] = useState<File | null>(null);
  const [aiPlanBrief, setAiPlanBrief] = useState('');
  const [lastPlanPhotoUrl, setLastPlanPhotoUrl] = useState('');
  const [planPath, setPlanPath] = useState<PlanCreationPathId>(focusPlanImport ? 'photo' : 'manual');
  const [studioOpen, setStudioOpen] = useState(false);
  /** Dernier plan lu dans une vidéo, et le plan d’avant : la personne peut corriger ce que l’IA a vu. */
  const [videoImport, setVideoImport] = useState<{ draft: RoomPlanVisionDraft; base: RoomLayoutBlueprint; reviewed: boolean; imageUrl?: string; placement?: SpacePlacement | null; pending?: boolean } | null>(null);
  const [videoReviewOpen, setVideoReviewOpen] = useState(false);
  /** Objets de la vidéo déjà découpés : une correction ne les redécoupe pas. */
  const videoObjectCacheRef = useRef(new Map<string, CustomElementDefinition>());
  const videoObjectRunRef = useRef(0);
  const videoMuralCacheRef = useRef(new Map<string, string>());
  const videoMuralRunRef = useRef(0);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [hudAlignOpen, setHudAlignOpen] = useState(false);
  const [hudColorOpen, setHudColorOpen] = useState(false);
  const [hudRotateOpen, setHudRotateOpen] = useState(false);
  const aiPlanFileRef = useRef<HTMLInputElement>(null);
  const [arrangeDensity, setArrangeDensity] = useState<ArrangeDensity>('comfortable');
  const [keepTemplateStyle, setKeepTemplateStyle] = useState(true);
  const [keepThemeFloor, setKeepThemeFloor] = useState(false);
  const [accordion, setAccordion] = useState<string>('');
  const [toolbarGroup, setToolbarGroup] = useState<EditorToolGroupId | null>(null);
  const toggleToolbarGroup = useCallback((id: EditorToolGroupId) => {
    setToolbarGroup((current) => (current === id ? null : id));
  }, []);
  // « Plus » du groupe « Ajouter » : ouvert par son bouton, ou parce qu’un de ses menus est déplié.
  const [toolbarMoreOpen, setToolbarMoreOpen] = useState(false);
  const toolbarMoreShown = toolbarMoreOpen
    || (toolbarGroup !== null && (EDITOR_TOOLBAR_MORE_GROUPS as readonly string[]).includes(toolbarGroup));
  const closeToolbarMore = useCallback(() => {
    setToolbarMoreOpen(false);
    setToolbarGroup((current) => (current !== null && (EDITOR_TOOLBAR_MORE_GROUPS as readonly string[]).includes(current) ? null : current));
  }, []);
  const toggleToolbarMore = useCallback(() => {
    if (toolbarMoreShown) closeToolbarMore();
    else setToolbarMoreOpen(true);
  }, [toolbarMoreShown, closeToolbarMore]);
  const [wallEditMode, setWallEditMode] = useState(false);
  const [lockOrbit, setLockOrbit] = useState(true);
  const [walkthroughActive, setWalkthroughActive] = useState(false);
  // Aperçu de la « découverte du plan » : chaque incrément rejoue l’arrivée choisie.
  const [introReplayKey, setIntroReplayKey] = useState(0);
  const [portraitsOpen, setPortraitsOpen] = useState(false);
  const [portraitBusy, setPortraitBusy] = useState(false);
  const [portraitError, setPortraitError] = useState('');
  const [walkthroughLabel, setWalkthroughLabel] = useState('');
  const [quickCreate, setQuickCreate] = useState<null | 'aisles' | 'chairs' | 'stairs' | 'balconies' | 'amphitheater' | 'chandeliers' | 'doors' | 'podiums' | 'instruments' | 'bars' | 'hospitality' | 'environment' | 'elements' | 'plots'>(null);
  const [elementCreatorOpen, setElementCreatorOpen] = useState(false);
  const [elementLibrary, setElementLibrary] = useState<CustomElementDefinition[] | null>(null);
  const envCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const [aisleCount, setAisleCount] = useState(2);
  const [chairGroups, setChairGroups] = useState(2);
  const [plotGrid, setPlotGrid] = useState<PlotGridOptions>(PLOT_GRID_DEFAULTS);
  const [rowsPerGroup, setRowsPerGroup] = useState(4);
  const [seatsPerRow, setSeatsPerRow] = useState(12);
  const [amphiStyle, setAmphiStyle] = useState<AmphitheaterStyle>('modernFan');
  const [amphiTiers, setAmphiTiers] = useState(4);
  const [amphiSeatsPerRow, setAmphiSeatsPerRow] = useState(12);
  const [amphiChairType, setAmphiChairType] = useState<ChairType>('THEATER');
  const [amphiChairStyle] = useState<ChairStyle>('napoleon');
  const [amphiSeatMaterial] = useState<SeatMaterial>('velvet');
  const [amphiAisleSplit, setAmphiAisleSplit] = useState(true);
  const [quickChandelierStyle] = useState<ChandelierFixtureStyle>('crystalCascade');
  const [quickDoorStyle] = useState<DoorStyle>('frenchDoor');
  const [quickAisleStyle] = useState<AisleStyle>('royalRed');
  const [elementsFilter, setElementsFilter] = useState<'all' | LayoutSelectionItem['kind']>('all');
  const [elementsQuery, setElementsQuery] = useState('');
  // Replié par défaut : le panneau s’ouvre sur « Créer le plan » et les réglages.
  const [elementsOpen, setElementsOpen] = useState(false);
  const [groupStyleColor, setGroupStyleColor] = useState('#c4a06a');
  const [customAmbienceName, setCustomAmbienceName] = useState('');
  const [ambienceLibrary, setAmbienceLibrary] = useState<import('@/lib/roomLayoutUtils').SavedRoomAmbience[]>([]);
  const [ambiencePreviewPreset, setAmbiencePreviewPreset] = useState<import('@/lib/roomLayoutUtils').RoomAmbiencePreset | null>(null);
  const [ambienceCloudSyncing, setAmbienceCloudSyncing] = useState(false);
  const [orgAmbiences, setOrgAmbiences] = useState<import('@/lib/roomLayoutUtils').SharedRoomAmbience[]>([]);
  const [ambiencePresetQuery, setAmbiencePresetQuery] = useState('');
  const ambienceImportRef = useRef<HTMLInputElement>(null);
  const webglRef = useRef<RoomWebGLCaptureApi>(null);
  /** Actions des raccourcis V (vue 2D/3D) et C (recentrer), mises à jour à chaque rendu. */
  const viewShortcutsRef = useRef<{ toggleView: () => void; recenter: () => void }>({
    toggleView: () => {},
    recenter: () => {},
  });
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const pastRef = useRef<RoomLayoutBlueprint[]>([]);
  const futureRef = useRef<RoomLayoutBlueprint[]>([]);
  const skipHistoryRef = useRef(false);
  const dragHistPushedRef = useRef(false);
  const [customTplName, setCustomTplName] = useState('');
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>('all');
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  /** Palette Ctrl+K : liste figée à l’ouverture (la palette est modale, le plan ne bouge pas entre-temps). */
  const [quickAddActions, setQuickAddActions] = useState<QuickAddAction[] | null>(null);
  const buildQuickAddRef = useRef<() => QuickAddAction[]>(() => []);
  const openQuickAdd = useCallback(() => setQuickAddActions(buildQuickAddRef.current()), []);
  const clipboardRef = useRef<LayoutClipboard | null>(null);
  /** Guide interactif : ouvert, ou proposé d’office à la première visite. */
  const [tourOpen, setTourOpen] = useState(() => !readOnly && readGuideParam());
  /** Assistant (chat d’aide sur les actions de l’éditeur). */
  const [assistantOpen, setAssistantOpen] = useState(false);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);
  /** Sélection lue par les guides pas à pas : « table », « row », « fixture:door »… */
  const guideSelection = useMemo(
    () => selection.map((s) => (s.kind === 'fixture' ? `fixture:${blueprint.fixtures.find((f) => f.id === s.id)?.kind ?? ''}` : s.kind)),
    [selection, blueprint.fixtures],
  );
  // Outil de vérification des guides (développement) : sélectionne le premier élément d'un type.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const w = window as unknown as { __emEditorTest?: unknown };
    w.__emEditorTest = {
      select: (want: string) => {
        if (want === 'none') {
          setSelection([]);
          return true;
        }
        if (want === 'wall') {
          const wall = blueprint.walls?.[0];
          if (!wall) return false;
          setWallEditMode(true);
          setSelection([{ kind: 'wall', id: wall.id }]);
          return true;
        }
        if (want.startsWith('fixture')) {
          const fk = want.split(':')[1];
          const f = blueprint.fixtures.find((x) => !fk || x.kind === fk);
          if (!f) return false;
          setSelection([{ kind: 'fixture', id: f.id }]);
          return true;
        }
        const pool = want === 'any' || want === 'many' ? blueprint.furniture : blueprint.furniture.filter((x) => x.kind === want);
        const picked = pool.slice(0, want === 'many' ? 3 : 1);
        if (!picked.length || (want === 'many' && picked.length < 2)) return false;
        setSelection(picked.map((x) => ({ kind: x.kind, id: x.id })));
        return true;
      },
    };
    return () => {
      delete w.__emEditorTest;
    };
  }, [blueprint.walls, blueprint.fixtures, blueprint.furniture]);
  const [tourOffer, setTourOffer] = useState(() => !readOnly && !readGuideParam() && !tourAlreadySeen());
  const startTour = useCallback(() => {
    markTourSeen();
    setTourOffer(false);
    setTourOpen(true);
  }, []);
  useEffect(() => {
    if (readOnly) return;
    // `preventDefault` signale au bandeau de la page Salles que l’éditeur a pris la main.
    const onStart = (event: Event) => {
      event.preventDefault();
      startTour();
    };
    window.addEventListener(START_EDITOR_TOUR_EVENT, onStart);
    return () => window.removeEventListener(START_EDITOR_TOUR_EVENT, onStart);
  }, [readOnly, startTour]);
  const [clearanceModalOpen, setClearanceModalOpen] = useState(false);
  const [clearancePreset, setClearancePreset] = useState<ClearancePreset>('standard');
  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);
  const [copiedInventory, setCopiedInventory] = useState(false);
  const [floorCategory, setFloorCategory] = useState<FloorCategory>('all');
  const [floorSearch, setFloorSearch] = useState('');

  const clearanceReport = useMemo(() => detectLayoutClearanceConflicts(blueprint), [blueprint]);
  const inventoryReport = useMemo(() => computeRoomInventory(blueprint), [blueprint]);

  const displayedFloors = useMemo(() => {
    let list = floorsForCategory(floorCategory);
    if (floorSearch.trim()) {
      const q = floorSearch.toLowerCase().trim();
      list = list.filter((type) => floorTypeLabels[type].toLowerCase().includes(q) || type.toLowerCase().includes(q));
    }
    return list;
  }, [floorCategory, floorSearch]);

  const filteredTemplates = useMemo(
    () => ROOM_LAYOUT_TEMPLATES.filter((tpl) => templateMatchesCategory(tpl.id, templateCategory)),
    [templateCategory],
  );

  const [tplParams, setTplParams] = useState<LayoutParams>({
    tableCount: 8,
    seatsPerTable: 8,
    tableShape: 'round',
    chairType: 'BANQUET',
    totalSeats: 64,
  });

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(pastRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
  }, []);

  const pushHistory = useCallback((snapshot: RoomLayoutBlueprint) => {
    pastRef.current = [...pastRef.current.slice(-49), structuredClone(snapshot)];
    futureRef.current = [];
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const latestBlueprintRef = useRef(blueprint);
  latestBlueprintRef.current = blueprint;

  const withLoggedAction = useCallback((
    next: RoomLayoutBlueprint,
    action?: { message: string; kind?: LayoutActionEntry['kind']; context?: RoomActionContext },
  ): RoomLayoutBlueprint => {
    const prepared = ensureBlueprintDefaults(next);
    if (!action) return prepared;

    const previousSeats = latestBlueprintRef.current.metadata.totalSeats ?? 0;
    const nextSeats = prepared.metadata.totalSeats ?? 0;
    const computedSeatsDelta = nextSeats - previousSeats;

    const activeStoryId = resolveActiveStoryId(prepared);
    const activeStoryObj = resolveStories(prepared).find((s) => s.id === activeStoryId);

    const mergedContext: RoomActionContext = {
      source: action.context?.source ?? 'manual',
      category: action.context?.category,
      targetLabel: action.context?.targetLabel,
      targetId: action.context?.targetId,
      itemCount: action.context?.itemCount,
      storyId: action.context?.storyId ?? activeStoryId,
      storyLabel: action.context?.storyLabel ?? activeStoryObj?.label ?? 'RDC',
      seatsDelta: action.context?.seatsDelta ?? (computedSeatsDelta !== 0 ? computedSeatsDelta : undefined),
      totalSeats: nextSeats,
      authorName: action.context?.authorName ?? user?.name ?? user?.email ?? undefined,
      authorRole: action.context?.authorRole ?? user?.role ?? undefined,
    };

    return {
      ...prepared,
      metadata: {
        ...prepared.metadata,
        layoutActions: prependLayoutAction(
          sanitizeLayoutActions(latestBlueprintRef.current.metadata.layoutActions),
          action.message,
          action.kind ?? 'info',
          undefined,
          mergedContext,
        ),
      },
    };
  }, [user]);

  const emitBlueprint = useCallback((next: RoomLayoutBlueprint) => {
    const prepared = refreshBlueprintMetadata(ensureBlueprintDefaults(next));
    latestBlueprintRef.current = prepared;
    onChange(prepared);
  }, [onChange]);

  const log = useCallback((message: string, kind: LayoutActionEntry['kind'] = 'info', context?: RoomActionContext) => {
    skipHistoryRef.current = true;
    emitBlueprint(withLoggedAction(latestBlueprintRef.current, { message, kind, context }));
    skipHistoryRef.current = false;
  }, [emitBlueprint, withLoggedAction]);

  const updateBlueprint = useCallback((
    next: RoomLayoutBlueprint,
    action?: { message: string; kind?: LayoutActionEntry['kind']; context?: RoomActionContext },
  ) => {
    if (!skipHistoryRef.current) {
      pushHistory(latestBlueprintRef.current);
    }
    emitBlueprint(withLoggedAction(next, action));
  }, [pushHistory, emitBlueprint, withLoggedAction]);

  /** Passe du plan 2D (0) à la perspective 3D (100). Lit toujours le plan à jour. */
  const setDepthAmount = useCallback((amount: number) => {
    const current = latestBlueprintRef.current;
    const next = Math.max(0, Math.min(100, Math.round(amount)));
    updateBlueprint({
      ...current,
      metadata: { ...current.metadata, depthAmount: next, depthView: next > 0 },
    }, { message: next <= 0 ? 'Vue du dessus' : `Perspective 3D : ${next}%`, kind: 'settings' });
  }, [updateBlueprint]);

  const undo = useCallback(() => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current = [...futureRef.current, structuredClone(latestBlueprintRef.current)];
    skipHistoryRef.current = true;
    emitBlueprint(withLoggedAction(prev, { message: 'Annuler (Ctrl+Z)', kind: 'info', context: { source: 'shortcut' } }));
    skipHistoryRef.current = false;
    syncHistoryFlags();
  }, [emitBlueprint, syncHistoryFlags, withLoggedAction]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current = [...pastRef.current, structuredClone(latestBlueprintRef.current)];
    skipHistoryRef.current = true;
    emitBlueprint(withLoggedAction(next, { message: 'Rétablir (Ctrl+Y)', kind: 'info', context: { source: 'shortcut' } }));
    skipHistoryRef.current = false;
    syncHistoryFlags();
  }, [emitBlueprint, syncHistoryFlags, withLoggedAction]);

  const optimizeClearances = useCallback((preset: ClearancePreset = clearancePreset) => {
    const next = enforceRealLayoutClearances(blueprint, { preset });
    const reportBefore = detectLayoutClearanceConflicts(blueprint);
    const reportAfter = detectLayoutClearanceConflicts(next);
    const fixedCount = Math.max(0, reportBefore.conflicts.length - reportAfter.conflicts.length);

    updateBlueprint(next, {
      message: `Espacements optimisés (${fixedCount > 0 ? `${fixedCount} conflits résolus` : 'conformité vérifiée'})`,
      kind: 'edit',
      context: {
        source: 'clearance',
        category: 'furniture',
      },
    });

    log(
      reportAfter.isCompliant
        ? 'Espacements réels optimisés : 0 collision, circulation fluide garantie.'
        : `Espacements ajustés : ${reportAfter.conflicts.length} point(s) à vérifier.`,
      'info',
      { source: 'clearance', category: 'furniture' },
    );
  }, [blueprint, clearancePreset, updateBlueprint, log]);

  useEffect(() => {
    if (!focusPlanImport && !seedPlanPhoto) return;
    setPlanPath('photo');
    window.requestAnimationFrame(() => scrollToElementId('plan-import-ia'));
  }, [focusPlanImport, seedPlanPhoto]);

  // Ne plus forcer l’onglet Régler au tap : on reste sur le Plan pour déplacer.
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      // Raccourcis à une lettre, sans Ctrl/⌘ : Ctrl+L et Ctrl+2/3 sont pris par le navigateur
      // (barre d'adresse, changement d'onglet), et les chiffres demandent Maj sur un clavier AZERTY.
      if (!mod && !e.altKey) {
        if (walkthroughActive) return;
        if (key === 'v') {
          e.preventDefault();
          viewShortcutsRef.current.toggleView();
        } else if (key === 'l') {
          e.preventDefault();
          setLockOrbit((v) => !v);
        } else if (key === 'c') {
          e.preventDefault();
          viewShortcutsRef.current.recenter();
        }
        return;
      }
      if (!mod) return;
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
      } else if ((key === 'o' || key === 'e') && (e.altKey || e.shiftKey)) {
        e.preventDefault();
        optimizeClearances();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [readOnly, undo, redo, optimizeClearances, walkthroughActive]);

  useEffect(() => {
    if (!aiPlanSuccess) return;
    const timer = setTimeout(() => setAiPlanSuccess(''), 8000);
    return () => clearTimeout(timer);
  }, [aiPlanSuccess]);

  const primary = selection.length === 1 ? selection[0] : null;
  const selected = primary; // compat panneaux propriété (sélection unique)
  const multiSelection = selection.length >= 2;
  const selectedFurniture = selected && selected.kind !== 'fixture' && selected.kind !== 'wall'
    ? blueprint.furniture.find((f) => f.id === selected.id)
    : null;
  const selectedFixture = selected?.kind === 'fixture'
    ? blueprint.fixtures.find((f) => f.id === selected.id)
    : null;

  const handleWalkthroughProgress = useCallback((label: string) => {
    setWalkthroughLabel(label);
  }, []);

  const handleWalkthroughComplete = useCallback(() => {
    setWalkthroughActive(false);
    setWalkthroughLabel('');
    log('Visite guidée terminée', 'info');
  }, [log]);

  const handleCanvasSelect = useCallback((sel: LayoutSelectionItem | null, opts?: { additive?: boolean }) => {
    if (!sel) {
      setSelection([]);
      return;
    }
    if (opts?.additive) {
      setSelection((prev) => toggleSelectionItem(prev, sel));
      return;
    }
    setSelection(expandSelectionWithGroups(blueprint, [sel]));
  }, [blueprint]);

  const applyAlign = useCallback((mode: AlignMode) => {
    if (selection.length < 2 || readOnly) return;
    updateBlueprint(alignLayoutSelection(blueprint, selection, mode), {
      message: alignModeLabels[mode],
      kind: 'edit',
    });
  }, [blueprint, readOnly, selection, updateBlueprint]);

  const groupSelection = useCallback(() => {
    if (selection.length < 2 || readOnly) return;
    const next = groupLayoutSelection(blueprint, selection);
    updateBlueprint(next, { message: `Groupe créé (${selection.length} éléments)`, kind: 'edit' });
    setSelection(expandSelectionWithGroups(next, selection));
  }, [blueprint, readOnly, selection, updateBlueprint]);

  const ungroupSelection = useCallback(() => {
    if (selection.length === 0 || readOnly) return;
    updateBlueprint(ungroupLayoutSelection(blueprint, selection), {
      message: 'Groupe dissous',
      kind: 'edit',
    });
  }, [blueprint, readOnly, selection, updateBlueprint]);

  const duplicateSelection = useCallback(() => {
    if (readOnly || selection.length === 0) return;
    if (!caps.canDuplicate) {
      log('La duplication n’est pas incluse dans votre forfait', 'info');
      return;
    }
    const tablesToAdd = selection.filter((s) => s.kind === 'table').length;
    const bolted = new Map(blueprint.furniture.flatMap((f) => (f.kind === 'row' && f.onStand ? [[f.id, f.seatCount] as const] : [])));
    const rowsToAdd = selection.filter((s) => s.kind === 'row' && !bolted.has(s.id)).length;
    const seatsToAdd = selection.reduce((n, s) => n + (bolted.get(s.id) ?? 0), 0);
    const tableCount = blueprint.furniture.filter((f) => f.kind === 'table').length;
    const rowCount = looseRowCount(blueprint.furniture);
    if (tablesToAdd && tableCount + tablesToAdd > caps.maxTables) {
      log(`Limite de ${caps.maxTables} tables atteinte (${caps.label})`, 'info');
      return;
    }
    if (rowsToAdd && rowCount + rowsToAdd > caps.maxRows) {
      log(`Limite de ${caps.maxRows} rangées atteinte (${caps.label})`, 'info');
      return;
    }
    if (seatsToAdd && bookableStandSeats(blueprint.furniture) + seatsToAdd > STAND_BOOKABLE_MAX) {
      log(`Limite de ${STAND_BOOKABLE_MAX} fauteuils réservables un à un : passez un bloc en places vendues par bloc`, 'info');
      return;
    }
    const result = duplicateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection));
    if (result.selection.length === 0) return;
    updateBlueprint(result.blueprint, {
      message: result.selection.length > 1
        ? `${result.selection.length} éléments dupliqués`
        : 'Élément dupliqué',
      kind: 'add',
    });
    setSelection(result.selection);
  }, [blueprint, caps.canDuplicate, caps.label, caps.maxRows, caps.maxTables, log, readOnly, selection, updateBlueprint]);

  const rotateSelection = useCallback(() => {
    if (readOnly || selection.length === 0) return;
    updateBlueprint(rotateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection)), {
      message: 'Sélection tournée de 90°',
      kind: 'edit',
    });
  }, [blueprint, readOnly, selection, updateBlueprint]);

  const flipSelection = useCallback((axis: 'horizontal' | 'vertical') => {
    if (readOnly || selection.length === 0) return;
    updateBlueprint(flipLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection), axis), {
      message: axis === 'horizontal' ? 'Sélection miroir horizontal' : 'Sélection miroir vertical',
      kind: 'edit',
    });
  }, [blueprint, readOnly, selection, updateBlueprint]);

  const handleWebGLMove = useCallback((kind: SelectableKind, id: string, xPct: number, yPct: number) => {
    if (readOnly) return;
    if (!dragHistPushedRef.current) {
      pushHistory(blueprint);
      dragHistPushedRef.current = true;
    }
    const movingInSelection = selection.some((s) => s.kind === kind && s.id === id);
    const moveSet = movingInSelection && selection.length > 1
      ? expandSelectionWithGroups(blueprint, selection)
      : [{ kind, id } as LayoutSelectionItem];

    // Magnétisme intelligent : alignement automatique sur les axes des autres tables et éléments
    let x = xPct;
    let y = yPct;
    if (moveSet.length === 1) {
      const otherItems: Array<{ x: number; y: number }> = [];
      for (const f of blueprint.furniture) {
        if (f.id !== id) otherItems.push({ x: f.x, y: f.y });
      }
      for (const fix of blueprint.fixtures) {
        if (fix.id !== id) otherItems.push({ x: fix.x, y: fix.y });
      }
      const snapped = smartSnapLayoutPct(xPct, yPct, otherItems, caps.canSnapGrid);
      x = snapped.x;
      y = snapped.y;
    } else {
      x = snapLayoutPct(xPct, caps.canSnapGrid);
      y = snapLayoutPct(yPct, caps.canSnapGrid);
    }
    skipHistoryRef.current = true;

    if (moveSet.length > 1) {
      const box = getSelectionBounds(blueprint, { kind, id });
      if (box) {
        const dx = x - box.x;
        const dy = y - box.y;
        emitBlueprint(moveLayoutSelectionByDelta(blueprint, moveSet, dx, dy));
      }
    } else if (kind === 'fixture') {
      emitBlueprint({
        ...blueprint,
        fixtures: blueprint.fixtures.map((f) => (f.id === id ? { ...f, x, y } : f)),
      });
    } else {
      emitBlueprint({
        ...blueprint,
        furniture: blueprint.furniture.map((f) => (f.id === id ? { ...f, x, y } : f)),
      });
    }
    skipHistoryRef.current = false;
  }, [blueprint, caps.canSnapGrid, emitBlueprint, pushHistory, readOnly, selection]);

  const handleWebGLMoveEnd = useCallback(() => {
    if (dragHistPushedRef.current) {
      const current = latestBlueprintRef.current;
      const conflicts = detectLayoutClearanceConflicts(current).conflicts;
      const criticalConflicts = conflicts.filter((c) => c.severity === 'error');

      if (criticalConflicts.length > 0) {
        // Magnétisme répulsif : micro-relaxation locale pour expulser l'élément hors d'une collision
        const sanitized = sanitizeBlueprintLayout(current, { iterations: 12 });
        emitBlueprint(withLoggedAction(sanitized, {
          message: `Position ajustée automatiquement (${criticalConflicts[0].message})`,
          kind: 'move',
        }));
      } else {
        log('Élément déplacé', 'move');
      }
    }
    dragHistPushedRef.current = false;
  }, [emitBlueprint, log, withLoggedAction]);

  const handleWebGLResize = useCallback((kind: 'fixture' | 'zone', id: string, rect: { x: number; y: number; w: number; h: number }) => {
    if (readOnly) return;
    // Plan le plus récent : plusieurs mouvements arrivent entre deux rendus pendant le glisser.
    const blueprint = latestBlueprintRef.current;
    if (!dragHistPushedRef.current) {
      pushHistory(blueprint);
      dragHistPushedRef.current = true;
    }
    const r = (v: number) => Math.round(v * 100) / 100;
    const next = { x: r(rect.x), y: r(rect.y), w: r(rect.w), h: r(rect.h) };
    skipHistoryRef.current = true;
    if (kind === 'fixture') {
      emitBlueprint({
        ...blueprint,
        fixtures: blueprint.fixtures.map((f) => (f.id === id ? { ...f, ...next } : f)),
      });
    } else {
      emitBlueprint({
        ...blueprint,
        furniture: blueprint.furniture.map((f) => (f.kind === 'zone' && f.id === id ? { ...f, ...next } : f)),
      });
    }
    skipHistoryRef.current = false;
  }, [emitBlueprint, pushHistory, readOnly]);

  const handleWebGLResizeEnd = useCallback(() => {
    if (dragHistPushedRef.current) log('Élément redimensionné', 'edit');
    dragHistPushedRef.current = false;
  }, [log]);

  const deleteSelected = useCallback(() => {
    if (selection.length === 0 || readOnly) return;
    const wallIds = new Set(selection.filter((s) => s.kind === 'wall').map((s) => s.id));
    const fixtureIds = new Set(selection.filter((s) => s.kind === 'fixture').map((s) => s.id));
    const furnitureIds = new Set(
      selection.filter((s) => s.kind !== 'wall' && s.kind !== 'fixture').map((s) => s.id),
    );
    updateBlueprint({
      ...blueprint,
      walls: (blueprint.walls ?? []).filter((w) => !wallIds.has(w.id)),
      fixtures: blueprint.fixtures.filter((f) => !fixtureIds.has(f.id)),
      furniture: blueprint.furniture.filter((f) => !furnitureIds.has(f.id)),
    }, {
      message: selection.length > 1 ? `${selection.length} éléments supprimés` : 'Élément supprimé',
      kind: 'delete',
    });
    setSelection([]);
  }, [blueprint, readOnly, selection, updateBlueprint]);

  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (e.key === 'Escape') {
        setSelection([]);
        return;
      }
      // Palette d’ajout et aide : Ctrl+K ou « / », « ? ».
      if ((mod && key === 'k') || (!mod && !e.altKey && e.key === '/')) {
        e.preventDefault();
        openQuickAdd();
        return;
      }
      if (!mod && e.key === '?') {
        e.preventDefault();
        setShortcutsModalOpen(true);
        return;
      }
      if (mod && (key === 'c' || key === 'x') && selection.length > 0 && !window.getSelection()?.toString()) {
        const clip = copyLayoutSelection(blueprint, selection);
        if (!clip) return;
        e.preventDefault();
        clipboardRef.current = clip;
        const n = clip.furniture.length + clip.fixtures.length;
        if (key === 'x') {
          deleteSelected();
          log(n > 1 ? `${n} éléments coupés` : 'Élément coupé', 'info');
        } else {
          log(n > 1 ? `${n} éléments copiés (Ctrl+V pour coller)` : 'Élément copié (Ctrl+V pour coller)', 'info');
        }
        return;
      }
      if (mod && key === 'v' && clipboardRef.current) {
        e.preventDefault();
        if (!caps.canDuplicate) {
          log('La duplication n’est pas incluse dans votre forfait', 'info');
          return;
        }
        const result = pasteLayoutClipboard(blueprint, clipboardRef.current, resolveActiveStoryId(blueprint));
        if (result.selection.length === 0) return;
        updateBlueprint(result.blueprint, {
          message: result.selection.length > 1 ? `${result.selection.length} éléments collés` : 'Élément collé',
          kind: 'add',
        });
        setSelection(result.selection);
        // Coller encore décale de nouveau, comme une duplication en chaîne.
        clipboardRef.current = copyLayoutSelection(result.blueprint, result.selection) ?? clipboardRef.current;
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length > 0) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (key === 'r' && !mod && selection.length > 0) {
        e.preventDefault();
        if (e.shiftKey) {
          updateBlueprint(rotateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection), -90), {
            message: 'Sélection tournée de -90°',
            kind: 'edit',
          });
        } else {
          rotateSelection();
        }
        return;
      }
      if (selection.length > 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        // Maj = grand pas, Alt = calage fin.
        const step = e.shiftKey ? 2.5 : e.altKey ? 0.25 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateBlueprint(moveLayoutSelectionByDelta(blueprint, expandSelectionWithGroups(blueprint, selection), dx, dy), {
          message: 'Élément déplacé',
          kind: 'edit',
        });
        return;
      }
      if (!mod) return;
      if (key === 'd') {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if (key === 'g' && !e.shiftKey && selection.length >= 2) {
        e.preventDefault();
        groupSelection();
      } else if (key === 'g' && e.shiftKey) {
        e.preventDefault();
        ungroupSelection();
      } else if (key === 'a') {
        e.preventDefault();
        setSelection(selectAllItems(blueprint));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [readOnly, selection, blueprint, groupSelection, ungroupSelection, duplicateSelection, updateBlueprint, rotateSelection, deleteSelected, log, caps.canDuplicate, openQuickAdd]);

  const addTable = () => {
    const tableCount = blueprint.furniture.filter((f) => f.kind === 'table').length;
    if (tableCount >= caps.maxTables) {
      log(`Limite de ${caps.maxTables} tables atteinte (${caps.label})`, 'info');
      return;
    }
    const count = tableCount + 1;
    const defaultChair: ChairType =
      blueprint.roomType === 'CONFERENCE' || blueprint.roomType === 'AMPHITHEATER' ? 'THEATER' : 'BANQUET';
    const table = placeCenteredItemWithClearance(
      blueprint,
      {
        ...createBlueprintTable(count, { chairType: defaultChair, shape: caps.tableShapes[0] }),
        storyId: resolveActiveStoryId(blueprint),
      },
      estimateTableFootprint(caps.tableShapes[0], 8),
      'table',
    );
    updateBlueprint({ ...blueprint, furniture: [...blueprint.furniture, table] }, { message: `Table « ${table.name} » ajoutée`, kind: 'add' });
    setSelection([{ kind: 'table', id: table.id }]);
  };

  const addArcRing = () => {
    if (!caps.tableShapes.includes('arc')) {
      log('Les tables en arc ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const existing = blueprint.furniture.filter((f) => f.kind === 'table').length;
    const remaining = caps.maxTables - existing;
    if (remaining < 2) {
      log(`Limite de ${caps.maxTables} tables atteinte (${caps.label})`, 'info');
      return;
    }
    const tables = composeArcRing({
      segmentCount: Math.min(6, remaining),
      capacity: 8,
      startIndex: existing + 1,
      tableColor: blueprint.metadata.defaultTableColor ?? '#e8d4c8',
    }).map((table) => ({ ...table, storyId: resolveActiveStoryId(blueprint) }));
    updateBlueprint(
      { ...blueprint, furniture: [...blueprint.furniture, ...tables] },
      { message: `Anneau de ${tables.length} tables en arc`, kind: 'add' },
    );
    setSelection(tables.map((table) => ({ kind: 'table' as const, id: table.id })));
  };

  const duplicateSelectedTable = duplicateSelection;
  const duplicateSelectedChair = duplicateSelection;

  const addRow = () => {
    if (!caps.canAddRows) {
      log('Les rangées ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const rowCount = looseRowCount(blueprint.furniture);
    if (rowCount >= caps.maxRows) {
      log(`Limite de ${caps.maxRows} rangées atteinte (${caps.label})`, 'info');
      return;
    }
    const count = rowCount + 1;
    const draftRow = { ...createBlueprintRow(count), storyId: resolveActiveStoryId(blueprint) };
    const row = placeCenteredItemWithClearance(
      blueprint,
      draftRow,
      { w: Math.min(40, Math.max(8, draftRow.seatCount * 2.2)), h: 5 },
      'row',
    );
    updateBlueprint({ ...blueprint, furniture: [...blueprint.furniture, row] }, { message: `Rangée « ${row.label} » ajoutée`, kind: 'add' });
    setSelection([{ kind: 'row', id: row.id }]);
  };

  const addAislesQuick = () => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('aisle')) {
      log('Les allées ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const existing = blueprint.fixtures.filter((f) => f.kind === 'aisle').length;
    const batch = createAislesBatch(aisleCount, existing).map((f) => ({
      ...f,
      storyId: resolveActiveStoryId(blueprint),
    }));
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, ...batch] },
      { message: `${batch.length} allée${batch.length > 1 ? 's' : ''} ajoutée${batch.length > 1 ? 's' : ''}`, kind: 'add' },
    );
    setQuickCreate(null);
    if (batch[0]) setSelection([{ kind: 'fixture', id: batch[0].id }]);
  };

  const addChairGroupsQuick = () => {
    if (!caps.canAddRows) {
      log('Les rangées ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const rowCount = looseRowCount(blueprint.furniture);
    const toAdd = chairGroups * rowsPerGroup;
    if (rowCount + toAdd > caps.maxRows) {
      log(`Limite de ${caps.maxRows} rangées (il reste ${Math.max(0, caps.maxRows - rowCount)})`, 'info');
      return;
    }
    const rows = createChairRowGroups({
      groupCount: chairGroups,
      rowsPerGroup,
      seatsPerRow,
      startRowIndex: rowCount + 1,
    });
    const nextBp = sanitizeBlueprintLayout({ ...blueprint, furniture: [...blueprint.furniture, ...rows] });
    updateBlueprint(
      nextBp,
      { message: `${chairGroups} groupe${chairGroups > 1 ? 's' : ''} · ${rows.length} rangées ajoutées`, kind: 'add' },
    );
    setQuickCreate(null);
    if (rows[0]) setSelection(rows.map((r) => ({ kind: 'row' as const, id: r.id })));
  };

  const addZone = (label: string, opts?: { zoneKind?: ZoneKind; material?: ZoneMaterial }) => {
    if (!caps.canZones) {
      log('Les zones (piste, VIP, buffet) ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const count = blueprint.furniture.filter((f) => f.kind === 'zone').length + 1;
    const draftZone = {
      ...createBlueprintZone(label, count, opts),
      storyId: resolveActiveStoryId(blueprint),
    };
    const zoneSlot = findClearLayoutSlot(blueprint, {
      w: draftZone.w,
      h: draftZone.h,
      preferred: { x: draftZone.x, y: draftZone.y },
      storyId: draftZone.storyId,
      kind: 'zone',
    });
    const zone = { ...draftZone, x: zoneSlot.x, y: zoneSlot.y };
    updateBlueprint({ ...blueprint, furniture: [...blueprint.furniture, zone] }, { message: `Zone « ${zone.label} » ajoutée`, kind: 'add' });
    setSelection([{ kind: 'zone', id: zone.id }]);
  };

  /** Sélectionne un bloc de places entier (tribune et ses rangées) : il se déplace d’un seul tenant. */
  const selectStand = (zoneId: string, bp: RoomLayoutBlueprint = blueprint) => {
    setSelection(expandSelectionWithGroups(bp, [{ kind: 'zone', id: zoneId }]));
  };

  /** Gradins, balcon ou tribune : posés face à la scène, avec leurs escaliers et leurs fauteuils. */
  const addStand = (choice: StandKindChoice) => {
    if (!caps.canZones || (choice !== 'bleacher' && !caps.canAddRows)) {
      log('Les gradins ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const same = standZones(blueprint).filter((z) => z.label.startsWith(STAND_CHOICE_LABELS[choice])).length;
    const seed = createBlueprintZone(`${STAND_CHOICE_LABELS[choice]}${same ? ` ${same + 1}` : ''}`, 1, { zoneKind: 'stand' });
    const zone = createStandZone(blueprint, choice, { ...seed, groupId: makeLayoutId('stand'), storyId: resolveActiveStoryId(blueprint) });
    const withZone = { ...blueprint, furniture: [...blueprint.furniture, zone] };
    const next = choice === 'bleacher' || bookableStandSeats(blueprint.furniture) > STAND_BOOKABLE_MAX - 600 ? withZone : editStand(withZone, zone.id, { bookable: true, seatMaterial: standSeatMaterial(choice) }, () => makeLayoutId('row'));
    const onTop = choice !== 'balcony' && venueSpacing(next).some((c) => c.id === 'overlap' && !c.ok);
    updateBlueprint(next, { message: onTop ? `« ${zone.label} » ajouté sur un autre bloc : plus de place libre, déplacez-le ou agrandissez la salle` : `« ${zone.label} » ajouté`, kind: 'add' });
    selectStand(zone.id, next);
  };

  /** Anneau de gradins autour de l’arène, du terrain ou de la scène centrale. */
  const addStandRing = () => {
    if (!caps.canZones || !caps.canAddRows) {
      log('Les gradins ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const storyId = resolveActiveStoryId(blueprint);
    const ring = addRingStands(blueprint, (label) => ({ ...createBlueprintZone(label, 1, { zoneKind: 'stand' }), groupId: makeLayoutId('stand'), storyId }), () => makeLayoutId('row'));
    if (!ring) {
      log(venueFocusRect(blueprint) ? 'La scène est trop près d’un mur pour des gradins tout autour : placez-la au milieu ou agrandissez la salle' : 'Ajoutez d’abord une arène, une piste, un terrain ou une scène : les gradins en feront le tour', 'info');
      return;
    }
    const grown = ring.blueprint.canvas.widthM > blueprint.canvas.widthM + 0.05 || ring.blueprint.canvas.heightM > blueprint.canvas.heightM + 0.05;
    const seats = standZones(ring.blueprint).filter((z) => ring.zoneIds.includes(z.id)).reduce((n, z) => n + standBlockSeats(ring.blueprint, z), 0);
    updateBlueprint(ring.blueprint, {
      message: `Gradins tout autour : ${seats.toLocaleString('fr-FR')} places${grown ? `, lieu porté à ${ring.blueprint.canvas.widthM.toLocaleString('fr-FR')} × ${ring.blueprint.canvas.heightM.toLocaleString('fr-FR')} m` : ''}`,
      kind: 'add',
    });
    selectStand(ring.zoneIds[0], ring.blueprint);
  };

  /** Terrain aux dimensions officielles ; la salle s’agrandit s’il n’y tient pas. */
  const addSportField = (kind: SportFieldKind) => {
    if (!caps.canZones) {
      log('Les zones (piste, VIP, buffet) ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const zone = { ...createBlueprintZone(SPORT_FIELD_LABELS[kind], 1, { zoneKind: 'sport' }), storyId: resolveActiveStoryId(blueprint) };
    const added = addSportFieldZone(blueprint, kind, zone);
    updateBlueprint(added.blueprint, { message: `« ${zone.label} » ajouté${added.openAir ? ', en plein air : murs et toit masqués' : ''}`, kind: 'add' });
    setSelection([{ kind: 'zone', id: zone.id }]);
  };

  /** Emplacement sans murs : surface délimitée au sol (marquage), à sa taille réelle. */
  const addPlot = () => {
    if (!caps.canZones) {
      log('Les emplacements ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const storyId = resolveActiveStoryId(blueprint);
    const plot = { ...buildSinglePlot(blueprint.canvas, nextPlotLabel(blueprint)), storyId };
    // Les emplacements se meublent librement, mais ne se chevauchent pas entre eux.
    const spot = findFreePlotSpot(
      blueprint.furniture.filter(
        (f): f is Extract<typeof f, { kind: 'zone' }> => f.kind === 'zone' && f.zoneKind === 'plot' && (f.storyId ?? storyId) === storyId,
      ),
      plot,
    );
    const placed = { ...plot, ...spot };
    updateBlueprint({ ...blueprint, furniture: [...blueprint.furniture, placed] }, { message: `« ${placed.label} » ajouté (sans murs)`, kind: 'add' });
    setSelection([{ kind: 'zone', id: placed.id }]);
  };

  /** Grille d’emplacements numérotés (A1, A2…) avec allées, centrée dans l’espace. */
  const addPlotGridQuick = () => {
    if (!caps.canZones) {
      log('Les emplacements ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const { plots, fits } = buildPlotGrid(blueprint.canvas, { ...plotGrid, storyId: resolveActiveStoryId(blueprint) });
    updateBlueprint(
      { ...blueprint, furniture: [...blueprint.furniture, ...plots] },
      { message: `${plots.length} emplacement${plots.length > 1 ? 's' : ''} ajouté${plots.length > 1 ? 's' : ''}`, kind: 'add' },
    );
    if (!fits) log('La grille dépasse l’espace : agrandissez le plan ou réduisez les emplacements', 'info');
    setSelection(plots.map((p) => ({ kind: 'zone' as const, id: p.id })));
    setQuickCreate(null);
  };

  const addStoryFromHeader = () => {
    const next = addStory(blueprint);
    updateBlueprint(setStackView(next, false), { message: 'Nouvel étage ajouté', kind: 'add' });
    setSelection([]);
    setAccordion('batiment');
  };

  /** Espace ouvert : murs et toit masqués d’un geste (rien n’est supprimé). */
  const openSpace = isOpenSpace(blueprint.metadata);
  const toggleOpenSpace = () => {
    const next = !openSpace;
    if (next) {
      setWallEditMode(false);
      if (accordion === 'murs') setAccordion('');
      if (quickCreate === 'doors' || quickCreate === 'balconies') setQuickCreate(null);
    }
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, showWalls: !next, showRoof: !next },
    }, { message: next ? 'Espace ouvert : murs et toit masqués' : 'Murs et toit réaffichés', kind: 'settings' });
  };

  const addFreeChair = () => {
    const count = blueprint.furniture.filter((f) => f.kind === 'chair').length + 1;
    const chair = placeCenteredItemWithClearance(
      blueprint,
      {
        ...createBlueprintChair(count, {
          chairType: 'ARMCHAIR',
          chairStyle: 'lounge',
          seatMaterial: 'velvet',
        }),
        storyId: resolveActiveStoryId(blueprint),
      },
      { w: 3, h: 3 },
      'chair',
    );
    updateBlueprint({ ...blueprint, furniture: [...blueprint.furniture, chair] }, { message: 'Fauteuil ajouté', kind: 'add' });
    setSelection([{ kind: 'chair', id: chair.id }]);
  };

  const addCarpet = () => {
    if (caps.canZones) {
      addZone('Moquette', { zoneKind: 'carpet', material: 'carpet' });
      return;
    }
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('carpet'),
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint({ ...blueprint, fixtures: [...blueprint.fixtures, fixture] }, { message: 'Moquette ajoutée', kind: 'add' });
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  const roofVisible = isBlueprintRoofVisible(blueprint.metadata);
  const wallsVisible = isBlueprintWallsVisible(blueprint.metadata);

  const toggleRoofVisible = () => {
    const next = !roofVisible;
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, showRoof: next },
    }, { message: next ? 'Toit affiché' : 'Toit masqué', kind: 'settings' });
  };

  const toggleWallsVisible = () => {
    const next = !wallsVisible;
    if (!next) setWallEditMode(false);
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, showWalls: next },
    }, { message: next ? 'Murs affichés' : 'Murs masqués', kind: 'settings' });
  };

  const addAmphitheaterQuick = () => {
    const activeStoryId = resolveActiveStoryId(blueprint);
    const groupId = `amphi_${Date.now().toString(36)}`;
    const cinema = amphiStyle === 'cinemaStadium';
    const rows = generateAmphitheaterRows({
      style: amphiStyle,
      tierCount: amphiTiers,
      seatsPerRow: amphiSeatsPerRow,
      chairType: amphiChairType,
      // Salle de cinéma : fauteuils haut dossier à porte-gobelet par défaut.
      chairStyle: cinema && amphiChairType === 'THEATER' ? 'cinema' : amphiChairStyle,
      seatMaterial: amphiSeatMaterial,
      aisleSplit: amphiAisleSplit,
      groupId,
      depthM: blueprint.canvas.heightM,
      ...(cinema ? { focusY: 8 } : {}),
    }).map((r) => ({ ...r, storyId: activeStoryId }));

    const hasStage = blueprint.fixtures.some((f) => f.kind === 'stage' || f.kind === 'podium');
    const hasCinemaScreen = blueprint.fixtures.some((f) => f.kind === 'screen' && f.screenKind === 'cinemaScreen');
    // Cinéma : grand écran scope presque mur à mur au lieu d’une scène.
    const screenWidthM = Math.min(16, blueprint.canvas.widthM * 0.82);
    const screenWPct = (screenWidthM / blueprint.canvas.widthM) * 100;
    const extras = cinema
      ? hasCinemaScreen
        ? []
        : [{
            ...createBlueprintFixture('screen', blueprint.canvas),
            x: 50 - screenWPct / 2,
            y: 4,
            w: screenWPct,
            h: (0.6 / blueprint.canvas.heightM) * 100,
            screenKind: 'cinemaScreen' as const,
            screenRatio: '21:9' as const,
            screenElevationM: 1.2,
            label: 'Grand écran',
            storyId: activeStoryId,
            groupId,
          }]
      : hasStage
      ? []
      : [{
          ...createBlueprintFixture('stage'),
          x: 28,
          y: 3,
          w: 44,
          h: 10,
          label: 'Scène',
          storyId: activeStoryId,
          groupId,
        }];

    updateBlueprint(
      {
        ...blueprint,
        furniture: [...blueprint.furniture, ...rows],
        fixtures: extras.length ? [...blueprint.fixtures, ...extras] : blueprint.fixtures,
      },
      {
        message: cinema
          ? `Salle de cinéma créée (${rows.length} rangs, grand écran)`
          : `Amphithéâtre ${amphitheaterStyleLabels[amphiStyle]} créé (${rows.length} gradins)`,
        kind: 'add',
      },
    );
    setQuickCreate(null);
    setSelection(rows.map((r) => ({ kind: 'row' as const, id: r.id })));
  };

  const addChandelierFixture = (style: ChandelierFixtureStyle = quickChandelierStyle) => {
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('chandelier', blueprint.canvas),
      chandelierStyle: style,
      label: chandelierFixtureStyleLabels[style],
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `Lustre « ${fixture.label} » ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addDoorFixture = (style: DoorStyle = quickDoorStyle) => {
    const isGrand = style === 'grandPortal';
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture(isGrand ? 'entrance' : 'door', blueprint.canvas),
      doorStyle: style,
      label: doorStyleLabels[style],
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `Porte « ${fixture.label} » ajoutée`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addAisleCustomStyle = (style: AisleStyle = quickAisleStyle) => {
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('aisle'),
      aisleStyle: style,
      label: aisleStyleLabels[style],
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `Allée « ${fixture.label} » ajoutée`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addPodiumFixture = (style: PodiumStyle) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('podium')) {
      log('Les podiums ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const preset = podiumStylePresets[style];
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('podium', blueprint.canvas),
      ...preset,
      ...realFixtureFootprintPct('podium', blueprint.canvas, { podiumStyle: style }),
      podiumStyle: style,
      label: podiumStyleLabels[style],
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `Podium « ${fixture.label} » ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addInstrumentFixture = (style: InstrumentStyle) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('instrument')) {
      log('Les instruments ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const preset = instrumentStylePresets[style];
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('instrument', blueprint.canvas),
      ...preset,
      ...realFixtureFootprintPct('instrument', blueprint.canvas, { instrumentStyle: style }),
      instrumentStyle: style,
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `${fixture.label} ajouté — placez-le sur un podium`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addSpeakerFixture = (style: SpeakerStyle) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('speaker')) {
      log('Les enceintes ne sont pas incluses dans votre forfait', 'info');
      return;
    }
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('speaker', blueprint.canvas),
      ...realFixtureFootprintPct('speaker', blueprint.canvas, { speakerStyle: style }),
      speakerStyle: style,
      label: speakerStyleLabels[style],
      heightM: SPEAKER_STYLE_SPECS[style].heightM,
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `${fixture.label} ajoutée — lancez la musique depuis la vue 3D`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addLandscapeFixture = (style: LandscapeStyle, poolType?: PoolType) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('landscape')) {
      log('Les aménagements extérieurs ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const meta = LANDSCAPE_STYLE_META[style];
    const cw = blueprint.canvas?.widthM ?? 20;
    const ch = blueprint.canvas?.heightM ?? 16;
    const poolMeta = style === 'pool' ? POOL_TYPE_META[poolType ?? 'classic'] : null;
    const size = poolMeta
      ? { w: Math.max(1.5, Math.min(90, (poolMeta.widthM / cw) * 100)), h: Math.max(1.5, Math.min(90, (poolMeta.depthM / ch) * 100)) }
      : landscapeFootprintPct(style, cw, ch);
    const label = poolMeta?.label ?? meta.label;
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('landscape'),
      ...size,
      x: 50 - size.w / 2,
      y: 50 - size.h / 2,
      label,
      color: meta.color,
      heightM: poolMeta?.waterDepthM ?? meta.heightM,
      landscapeStyle: style,
      ...(poolMeta ? { pool: { type: poolType ?? 'classic' }, poolShape: poolMeta.shape } : {}),
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `${label} ajouté${poolMeta && !['lap', 'spa', 'mirror'].includes(poolType ?? 'classic') ? 'e' : ''}`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  const addHomeFurniture = (style: HomeFurnitureStyle) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('homeFurniture')) {
      log('Le mobilier résidentiel n’est pas inclus dans votre forfait', 'info');
      return;
    }
    const meta = HOME_FURNITURE_META[style];
    const size = homeFurnitureFootprintPct(style, blueprint.canvas?.widthM ?? 20, blueprint.canvas?.heightM ?? 16);
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('homeFurniture'),
      ...size,
      x: 50 - size.w / 2,
      y: 50 - size.h / 2,
      label: meta.label,
      color: meta.color,
      heightM: meta.heightM,
      homeStyle: style,
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `${meta.label} ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  const outdoorSurroundings = resolveOutdoorSurroundings(blueprint.metadata.outdoorSurroundings);
  const setOutdoorSurroundings = (value: OutdoorSurroundings) => {
    updateBlueprint(
      { ...blueprint, metadata: { ...blueprint.metadata, outdoorSurroundings: value } },
      {
        message: value === 'none' ? 'Abords extérieurs retirés' : `Abords : ${OUTDOOR_SURROUNDINGS_META[value].label}`,
        kind: 'settings',
      },
    );
  };

  const environmentSettings = useMemo(
    () => resolveEnvironmentSettings(blueprint.metadata.environment),
    [blueprint.metadata.environment],
  );
  /** Les mouvements successifs d’un même curseur forment une seule étape d’annulation. */
  const setEnvironmentSettings = (next: EnvironmentSettings, label: string, coalesceKey?: string) => {
    const now = Date.now();
    const last = envCoalesceRef.current;
    const coalesce = !!coalesceKey && last?.key === coalesceKey && now - last.at < 900;
    envCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    const current = latestBlueprintRef.current;
    const nextBlueprint = {
      ...current,
      metadata: { ...current.metadata, environment: Object.keys(next).length ? next : undefined },
    };
    if (coalesce) {
      skipHistoryRef.current = true;
      emitBlueprint(nextBlueprint);
      skipHistoryRef.current = false;
    } else {
      updateBlueprint(nextBlueprint, { message: label, kind: 'settings' });
    }
  };

  const canCustomElements = caps.canFixtures && caps.fixtureKinds.includes('customElement');

  const addCustomElementFixture = (def: CustomElementDefinition) => {
    if (!canCustomElements) {
      log('Les éléments personnalisés ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const current = latestBlueprintRef.current;
    const fp = customElementFootprintM(def);
    const widthM = current.canvas?.widthM ?? 20;
    const depthM = current.canvas?.heightM ?? 16;
    const w = Math.max(0.4, Math.min(95, (fp.w / widthM) * 100));
    const h = Math.max(0.4, Math.min(95, (fp.d / depthM) * 100));
    const fixture = placeFixtureWithClearance(current, {
      ...createBlueprintFixture('customElement'),
      w,
      h,
      x: 50 - w / 2,
      y: 50 - h / 2,
      label: def.name,
      color: def.edgeColor ?? '#6366f1',
      heightM: def.heightM,
      customElement: def,
      storyId: resolveActiveStoryId(current),
    });
    updateBlueprint(
      { ...current, fixtures: [...current.fixtures, fixture] },
      { message: `${def.name} ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  /**
   * Objets vus dans la vidéo sans équivalent au catalogue : découpés dans l’image où ils
   * sont les plus nets, recréés en éléments personnalisés et posés à leur place.
   */
  const addVideoCustomObjects = async (objects: RoomPlanVisionCustomObject[]) => {
    const run = videoObjectRunRef.current + 1;
    videoObjectRunRef.current = run;
    if (!objects.length) return;
    const names = objects.map((o) => o.name).join(', ');
    if (!canCustomElements) {
      setAiPlanWarnings((prev) => [...prev, `Objets à placer à la main (éléments personnalisés absents de votre forfait) : ${names}.`]);
      return;
    }
    log(`Création de ${objects.length} objet${objects.length > 1 ? 's' : ''} vu${objects.length > 1 ? 's' : ''} dans la vidéo : ${names}…`, 'info');
    const cache = videoObjectCacheRef.current;
    const defs = await mapWithLimit(objects, 3, async (obj) => {
      const key = `${obj.frameUrl}|${obj.name}|${JSON.stringify(obj.box)}`;
      const known = cache.get(key);
      if (known) return known;
      const def = await buildCustomElementFromVideoObject(obj, uploadElementImage).catch(() => null);
      if (def) cache.set(key, def);
      return def;
    });
    // Le plan a été corrigé entre-temps : c’est la nouvelle liste qui pose les objets.
    if (videoObjectRunRef.current !== run) return;
    const current = latestBlueprintRef.current;
    const widthM = current.canvas?.widthM ?? 20;
    const depthM = current.canvas?.heightM ?? 16;
    const storyId = resolveActiveStoryId(current);
    const fixtures: RoomLayoutBlueprint['fixtures'] = [];
    const failed: string[] = [];
    defs.forEach((def, index) => {
      const obj = objects[index];
      if (!def) {
        failed.push(obj.name);
        return;
      }
      const fp = customElementFootprintM(def);
      const w = Math.max(0.4, Math.min(95, (fp.w / widthM) * 100));
      const h = Math.max(0.4, Math.min(95, (fp.d / depthM) * 100));
      // Centre de l’emprise donnée par l’IA, puis taille réelle de l’élément.
      const cx = obj.x + (obj.w ?? w) / 2;
      const cy = obj.y + (obj.h ?? h) / 2;
      fixtures.push({
        ...createBlueprintFixture('customElement'),
        w,
        h,
        x: Math.max(0, Math.min(100 - w, cx - w / 2)),
        y: Math.max(0, Math.min(100 - h, cy - h / 2)),
        ...(obj.rotation ? { rotation: obj.rotation } : {}),
        label: def.name,
        color: def.edgeColor ?? '#6366f1',
        heightM: def.heightM,
        customElement: def,
        storyId,
      });
    });
    if (fixtures.length) {
      updateBlueprint(
        { ...current, fixtures: [...current.fixtures, ...fixtures] },
        { message: `${fixtures.length} objet${fixtures.length > 1 ? 's' : ''} créé${fixtures.length > 1 ? 's' : ''} depuis la vidéo`, kind: 'add' },
      );
    }
    if (failed.length) {
      setAiPlanWarnings((prev) => [...prev, `Objets non recréés (image illisible), à placer à la main : ${failed.join(', ')}.`]);
    }
  };

  /** Fresques filmées : redressées depuis l’image de la vidéo puis peintes sur leur mur. */
  const addVideoMurals = async (murals: VideoMural[]) => {
    const run = videoMuralRunRef.current + 1;
    videoMuralRunRef.current = run;
    if (!murals.length) return;
    const cache = videoMuralCacheRef.current;
    const urls = await mapWithLimit(murals, 2, async (mural) => {
      const key = JSON.stringify([mural.frameUrl, mural.corners, mural.repeat, mural.art.aspect]);
      const known = cache.get(key);
      if (known) return known;
      const url = await buildVideoMuralImage(mural, uploadElementImage).catch(() => null);
      if (url) cache.set(key, url);
      return url;
    });
    if (videoMuralRunRef.current !== run) return;
    const current = latestBlueprintRef.current;
    const done = murals.map((mural, i) => ({ mural, url: urls[i] })).filter(({ mural, url }) => url && current.walls?.some((wall) => wall.id === mural.wallId));
    if (done.length) {
      updateBlueprint({
        ...current,
        walls: current.walls?.map((wall) => {
          const own = done.filter(({ mural }) => mural.wallId === wall.id).map(({ mural, url }) => ({ ...mural.art, imageUrl: url! }));
          return own.length ? { ...wall, art: [...(wall.art ?? []), ...own] } : wall;
        }),
      }, { message: `${done.length} mur${done.length > 1 ? 's' : ''} peint${done.length > 1 ? 's' : ''} repris de la vidéo`, kind: 'edit' });
    }
    const missed = urls.filter((url) => !url).length;
    if (missed) {
      setAiPlanWarnings((prev) => [...prev, `${missed} fresque${missed > 1 ? 's' : ''} non reprise${missed > 1 ? 's' : ''} (image trop floue ou trop petite) : ajoutez une photo depuis « Images et graffitis » du mur.`]);
    }
  };

  /** Pose un plan composé par le Studio IA (ou corrigé après l’import d’une vidéo). */
  const applyStudioPlan = ({ blueprint: nextRaw, warnings, draft, murals, roomName }: {
    blueprint: RoomLayoutBlueprint;
    warnings: string[];
    selection: LayoutSelectionItem[];
    draft: RoomPlanVisionDraft;
    murals?: VideoMural[];
    /** Salle ajoutée à un bâtiment. */
    roomName?: string;
  }) => {
    // Une vraie salle filmée garde ses places : une table contre le mur ne doit pas être ramenée au milieu.
    const next = draft.source === 'video' && !draft.seating?.length ? refreshBlueprintMetadata(nextRaw) : sanitizeBlueprintLayout(nextRaw);
    updateBlueprint(next, {
      message: roomName ? `« ${roomName} » ajouté au bâtiment` : `Studio IA (${next.furniture.length + next.fixtures.length} éléments)`,
      kind: 'template',
      context: {
        source: 'ai_studio',
        category: 'all',
        itemCount: next.furniture.length + next.fixtures.length,
        totalSeats: next.metadata.totalSeats,
      },
    });
    // Rien de sélectionné : le premier glisser emporterait tout le plan, et la teinte cacherait les couleurs relevées.
    setSelection([]);
    setAiPlanWarnings(warnings);
    setAiPlanError('');
    setAiPlanSuccess(roomName
      ? `« ${roomName} » ajouté : le bâtiment compte ${buildingRooms(next).length} salles. Filmez la suivante depuis le Studio IA.`
      : draft.scope === 'architecture'
      ? `Salle vide importée : ${next.canvas.widthM.toLocaleString('fr-FR')} × ${next.canvas.heightM.toLocaleString('fr-FR')} m, prête à aménager.`
      : `Plan 2D/3D composé avec succès par l’IA ! ${next.furniture.length + next.fixtures.length} éléments disposés${next.metadata.totalSeats > 0 ? ` (capacité estimée : ${next.metadata.totalSeats} places)` : ''}.`);
    log(
      warnings.length
        ? 'Plan composé — vérifiez les positions avant d’enregistrer.'
        : 'Plan composé depuis le studio IA.',
      'info',
    );
    // L’une après l’autre : chacune part du plan laissé par la précédente.
    void addVideoCustomObjects(draft.customObjects ?? []).then(() => addVideoMurals(murals ?? []));
  };

  const openElementLibrary = () => {
    setQuickCreate(quickCreate === 'elements' ? null : 'elements');
    if (elementLibrary === null) {
      void loadElementLibrary().then(setElementLibrary);
    }
  };

  const handleElementCreated = (def: CustomElementDefinition, opts: { saveToLibrary: boolean }) => {
    addCustomElementFixture(def);
    if (opts.saveToLibrary) {
      void saveElementToLibrary(def).then((saved) => {
        setElementLibrary((prev) => [saved, ...(prev ?? []).filter((d) => d.id !== saved.id)]);
      });
    }
  };

  const uploadElementImage = async (file: File): Promise<string> => {
    try {
      const uploaded = await uploadImageFile(file);
      if (uploaded?.url) return uploaded.url;
    } catch {
      /* image intégrée en secours si l’envoi cloud n’est pas disponible */
    }
    return readImageFile(file);
  };

  const uploadElementVideo = async (file: File): Promise<string> => {
    const uploaded = await uploadVideoFile(file);
    if (!uploaded?.url) throw new Error('upload');
    return uploaded.url;
  };

  const addBarFixture = (style: BarStyle) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('bar')) {
      log('Les bars ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const preset = barStylePresets[style];
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture('bar', blueprint.canvas),
      ...preset,
      ...realFixtureFootprintPct('bar', blueprint.canvas, { barStyle: style }),
      barStyle: style,
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `Bar « ${fixture.label} » ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
    setQuickCreate(null);
  };

  const addFixture = (kind: RoomLayoutBlueprint['fixtures'][number]['kind']) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes(kind as (typeof caps.fixtureKinds)[number])) {
      log('Cet élément n’est pas inclus dans votre forfait', 'info');
      return;
    }
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createBlueprintFixture(kind, blueprint.canvas),
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint({ ...blueprint, fixtures: [...blueprint.fixtures, fixture] }, { message: `${fixture.label || kind} ajouté`, kind: 'add' });
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  const addScreenFixture = (screenKind: ScreenKind = 'stageLedWall') => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('screen')) {
      log('Les écrans ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const base = createBlueprintFixture('screen', blueprint.canvas);
    const def = screenKindDefaults[screenKind];
    const realSize = realFixtureFootprintPct('screen', blueprint.canvas, { screenKind }) ?? { w: 10, h: 3 };
    const fixture = placeFixtureWithClearance(blueprint, {
      ...base,
      screenKind,
      w: realSize.w,
      h: realSize.h,
      screenElevationM: def.elevationM,
      screenTiltDeg: def.tiltDeg,
      screenRatio: screenKindDefaultRatio[screenKind] ?? base.screenRatio,
      label: screenKindLabels[screenKind],
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `${screenKindLabels[screenKind]} ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  const addCorridor = () => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('corridor')) {
      log('Les couloirs ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const n = blueprint.fixtures.filter((f) => f.kind === 'corridor').length + 1;
    const fixture = placeFixtureWithClearance(blueprint, {
      ...createCorridorFixture(n),
      storyId: resolveActiveStoryId(blueprint),
    });
    updateBlueprint(
      { ...blueprint, fixtures: [...blueprint.fixtures, fixture] },
      { message: `${fixture.label} ajouté`, kind: 'add' },
    );
    setSelection([{ kind: 'fixture', id: fixture.id }]);
  };

  /** Escalier déjà relié vers un autre étage (1 clic). */
  const addStairsToStory = (toStoryId: string) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('stairs')) {
      log('Les escaliers ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const stories = resolveStories(blueprint);
    if (stories.length < 2) {
      log('Ajoutez d’abord un étage (panneau Étages)', 'info');
      setAccordion('batiment');
      return;
    }
    const result = addStairsLinkingStories(blueprint, toStoryId);
    if (!result) {
      log('Impossible de relier cet étage', 'info');
      return;
    }
    const toLabel = stories.find((s) => s.id === toStoryId)?.label ?? 'étage';
    updateBlueprint(result.blueprint, {
      message: `Escalier vers « ${toLabel} » ajouté`,
      kind: 'add',
    });
    setSelection([{ kind: 'fixture', id: result.stairsId }]);
    setQuickCreate(null);
  };

  const addParasolTable = () => {
    const tableCount = blueprint.furniture.filter((f) => f.kind === 'table').length;
    if (tableCount >= caps.maxTables) {
      log(`Limite de ${caps.maxTables} tables atteinte (${caps.label})`, 'info');
      return;
    }
    const count = tableCount + 1;
    const table = placeCenteredItemWithClearance(
      blueprint,
      {
        ...createBlueprintTable(count, { chairType: 'CROSSBACK', shape: 'round', capacity: 4 }),
        name: `Terrasse ${count}`,
        hasParasol: true,
        storyId: resolveActiveStoryId(blueprint),
      },
      { w: 10, h: 10 },
      'table',
    );
    updateBlueprint(
      { ...blueprint, furniture: [...blueprint.furniture, table] },
      { message: `Table avec parasol ajoutée`, kind: 'add' },
    );
    setSelection([{ kind: 'table', id: table.id }]);
    setQuickCreate(null);
  };

  const addBoothAssembly = () => {
    const rowCount = looseRowCount(blueprint.furniture);
    const tableCount = blueprint.furniture.filter((f) => f.kind === 'table').length;
    if (rowCount >= caps.maxRows || tableCount >= caps.maxTables) {
      log(`Capacité maximale atteinte pour ajouter une cabine`, 'info');
      return;
    }
    const targetStory = resolveActiveStoryId(blueprint);
    const groupId = `booth-${Date.now()}`;
    const draftRow = {
      ...createBlueprintRow(rowCount + 1, { seatCount: 4, chairType: 'BANQUET', label: `Banquette ${rowCount + 1}` }),
      groupId,
      storyId: targetStory,
    };
    const row = placeCenteredItemWithClearance(blueprint, draftRow, { w: 14, h: 5 }, 'row');
    const table = {
      ...createBlueprintTable(tableCount + 1, { shape: 'rectangular', capacity: 4, chairType: 'BANQUET' }),
      name: `Box ${tableCount + 1}`,
      x: row.x,
      y: Math.min(94, row.y + 7),
      groupId,
      storyId: targetStory,
    };
    updateBlueprint(
      { ...blueprint, furniture: [...blueprint.furniture, row, table] },
      { message: `Cabine restaurant (banquette + table) ajoutée`, kind: 'add' },
    );
    setSelection([
      { kind: 'row', id: row.id },
      { kind: 'table', id: table.id },
    ]);
    setQuickCreate(null);
  };

  const openStairsQuickCreate = () => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('stairs')) {
      log('Les escaliers ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const stories = resolveStories(blueprint);
    if (stories.length < 2) {
      setAccordion('batiment');
      log('Ajoutez un étage, puis créez l’escalier vers celui-ci', 'info');
      return;
    }
    const others = stories.filter((s) => s.id !== resolveActiveStoryId(blueprint));
    if (others.length === 1 && others[0]) {
      addStairsToStory(others[0].id);
      return;
    }
    setQuickCreate(quickCreate === 'stairs' ? null : 'stairs');
  };

  const removeActiveOrStory = (storyId: string) => {
    const stories = resolveStories(blueprint);
    if (stories.length <= 1) {
      log('Impossible de supprimer le dernier étage', 'info');
      return;
    }
    const label = stories.find((s) => s.id === storyId)?.label ?? 'étage';
    const next = removeStory(blueprint, storyId);
    updateBlueprint(next, {
      message: `Étage « ${label} » supprimé`,
      kind: 'edit',
    });
    setSelection([]);
  };

  const addBalconyOnSide = (side: BalconySide) => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('balcony')) {
      log('Les balcons ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const { blueprint: next, ids } = addBalconies(blueprint, [side]);
    if (ids.length === 0) {
      log(`Un balcon existe déjà côté ${balconySideLabels[side]}`, 'info');
      return;
    }
    updateBlueprint(next, { message: `Balcon ${balconySideLabels[side]} ajouté`, kind: 'add' });
    setSelection(ids.map((id) => ({ kind: 'fixture' as const, id })));
  };

  const addAllFacadesBalconies = () => {
    if (!caps.canFixtures || !caps.fixtureKinds.includes('balcony')) {
      log('Les balcons ne sont pas inclus dans votre forfait', 'info');
      return;
    }
    const sides: BalconySide[] = ['north', 'south', 'east', 'west'];
    const { blueprint: next, ids } = addBalconies(blueprint, sides);
    if (ids.length === 0) {
      log('Les quatre façades ont déjà un balcon', 'info');
      return;
    }
    updateBlueprint(next, {
      message: `${ids.length} balcon${ids.length > 1 ? 's' : ''} ajouté${ids.length > 1 ? 's' : ''}`,
      kind: 'add',
    });
    setSelection(ids.map((id) => ({ kind: 'fixture' as const, id })));
  };

  const applyTemplate = (templateId: string) => {
    const tpl = ROOM_LAYOUT_TEMPLATES.find((t) => t.id === templateId);
    const next = applyRoomTemplate(templateId, tplParams, blueprint, { keepStyle: keepTemplateStyle });
    if (!next) return;
    const seats = next.metadata.totalSeats;
    updateBlueprint(next, {
      message: `Modèle « ${tpl?.name} » généré${seats ? ` — ${seats} places` : ''}`,
      kind: 'template',
    });
    setSelection([]);
  };

  const saveCurrentAsTemplate = () => {
    const template = createSavedRoomTemplate(blueprint, customTplName || 'Mon modèle');
    updateBlueprint(saveCustomTemplateToBlueprint(blueprint, template), {
      message: `Modèle « ${template.name} » enregistré`,
      kind: 'template',
    });
    setCustomTplName('');
  };

  const applyCustomTemplate = (templateId: string) => {
    const rawNext = applySavedRoomTemplate(blueprint, templateId, { keepStyle: keepTemplateStyle });
    if (!rawNext) return;
    const next = sanitizeBlueprintLayout(rawNext);
    const name = blueprint.metadata.customTemplates?.find((t) => t.id === templateId)?.name ?? 'perso.';
    updateBlueprint(next, { message: `Modèle « ${name} » appliqué`, kind: 'template' });
    setSelection([]);
  };

  const setRoomOutlineShape = (shape: RoomOutlineShape) => {
    const outline = { ...(blueprint.roomOutline ?? defaultRoomOutline(shape)), shape };
    const walls = wallsFromRoomOutline(outline, {
      heightM: blueprint.walls?.[0]?.heightM ?? 3,
      thicknessM: blueprint.walls?.[0]?.thicknessM ?? 0.2,
      texture: blueprint.walls?.[0]?.texture ?? 'plaster',
      withEntrance: true,
    });
    updateBlueprint({
      ...blueprint,
      roomOutline: outline,
      walls,
    }, { message: `Forme de salle : ${roomOutlineLabels[shape]}`, kind: 'settings' });
  };

  const updateFurniture = (id: string, patch: Record<string, unknown>, actionMsg?: string) => {
    updateBlueprint({
      ...blueprint,
      furniture: blueprint.furniture.map((f) => (f.id === id ? { ...f, ...patch } as typeof f : f)),
    }, actionMsg ? { message: actionMsg, kind: 'edit' } : undefined);
  };

  const updateFixture = (id: string, patch: Record<string, unknown>, actionMsg?: string) => {
    updateBlueprint({
      ...blueprint,
      fixtures: blueprint.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }, actionMsg ? { message: actionMsg, kind: 'edit' } : undefined);
  };

  const setDefaultTableColor = (color: string) => {
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, defaultTableColor: color },
    }, { message: `Couleur par défaut des tables : ${color}`, kind: 'settings' });
  };

  const applyTableColorToAll = (color: string) => {
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, defaultTableColor: color },
      furniture: blueprint.furniture.map((f) =>
        f.kind === 'table' ? { ...f, tableColor: color } : f,
      ),
    }, { message: 'Couleur appliquée à toutes les tables', kind: 'settings' });
  };

  const handleCropApply = (imageUrl: string, crop: ImageCropRect) => {
    if (!cropTarget) return;
    updateFixture(cropTarget.id, { imageUrl, imageCrop: crop }, 'Image personnalisée appliquée');
    setCropTarget(null);
  };

  const cropFixture = cropTarget ? blueprint.fixtures.find((f) => f.id === cropTarget.id) : null;

  const applyTheme = (themeId: RoomThemeId) => {
    const next = applyRoomTheme(blueprint, themeId, { keepFloor: keepThemeFloor });
    updateBlueprint(next, { message: `Thème « ${getRoomTheme(themeId, blueprint).name} » appliqué`, kind: 'settings' });
  };

  const setFloorType = (floorType: FloorType) => {
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, floorType, floorImageUrl: undefined, floorImageFit: undefined },
    }, { message: `Sol : ${floorTypeLabels[floorType]}`, kind: 'settings' });
  };

  /** Texture de sol répétée (photo). */
  const setFloorImage = async (file: File) => {
    const url = await readImageFile(file);
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, floorImageUrl: url, floorType: 'custom', floorImageFit: 'tile' },
    }, { message: 'Texture de sol importée', kind: 'settings' });
  };

  /** Plan de salle complet (image entière affichée sur le sol). */
  const importRoomPlanImage = async (file: File) => {
    const url = await readImageFile(file);
    updateBlueprint({
      ...blueprint,
      metadata: {
        ...blueprint.metadata,
        floorImageUrl: url,
        floorType: 'custom',
        floorImageFit: 'cover',
      },
    }, { message: 'Plan de salle importé depuis l’image', kind: 'settings' });
  };

  const resolvePlanImageUrl = async (file: File): Promise<string> => {
    try {
      const uploaded = await uploadImageFile(file);
      if (uploaded?.url) return uploaded.url;
    } catch {
      /* data URL en secours si l’upload cloud n’est pas disponible */
    }
    return readImageFile(file);
  };

  const readRoomPlanWithAi = async (file?: File): Promise<boolean> => {
    if (readOnly || aiPlanReading) return false;
    setAiPlanError('');
    setAiPlanWarnings([]);
    if (file) {
      const problem = roomPlanPhotoError(file);
      if (problem) {
        setAiPlanError(problem);
        setRetryPlanPhoto(null);
        return false;
      }
      setRetryPlanPhoto(file);
    }
    let imageUrl = lastPlanPhotoUrl;
    if (file) {
      imageUrl = await resolvePlanImageUrl(file);
    }
    if (!imageUrl) {
      setAiPlanError('Choisissez une photo JPEG, PNG ou WebP de la salle (8 Mo max).');
      aiPlanFileRef.current?.click();
      return false;
    }
    setAiPlanReading(true);
    try {
      const result = await analyzeRoomPlanFromPhoto({
        imageUrl,
        roomType: latestBlueprintRef.current.roomType,
        widthM: latestBlueprintRef.current.canvas.widthM,
        heightM: latestBlueprintRef.current.canvas.heightM,
        brief: aiPlanBrief.trim() || undefined,
      });
      const applied = applyRoomPlanVisionDraft(latestBlueprintRef.current, result.draft, caps, { imageUrl });
      updateBlueprint(applied.blueprint, {
        message: `Plan importé (${applied.selection.length} éléments déduits, ${Math.round((result.draft.confidence || 0) * 100)} %)`,
        kind: 'template',
      });
      setSelection([]);
      setAiPlanWarnings(applied.warnings);
      setLastPlanPhotoUrl(imageUrl);
      setRetryPlanPhoto(null);
      if (applied.selection.length === 0) {
        log('Aucun élément déduit. Placez le mobilier à la main ou réessayez avec une photo plus nette.', 'info');
      } else {
        log('Éléments importés depuis la photo — déplacez, tournez ou supprimez avant d’enregistrer.', 'info');
      }
      return true;
    } catch (err) {
      const message = err instanceof Error && err.message
        ? err.message
        : 'Impossible de lire le plan avec l’IA.';
      setAiPlanError(message);
      log(message, 'info');
      return false;
    } finally {
      setAiPlanReading(false);
    }
  };

  useEffect(() => {
    if (!seedPlanPhoto || readOnly) return;
    if (launchedPlanPhotoSeeds.has(seedPlanPhoto)) return;
    launchedPlanPhotoSeeds.add(seedPlanPhoto);
    void (async () => {
      const ok = await readRoomPlanWithAi(seedPlanPhoto);
      if (ok) {
        onSeedPlanPhotoConsumed?.();
        return;
      }
      launchedPlanPhotoSeeds.delete(seedPlanPhoto);
    })();
    // Une fois par fichier fourni par le wizard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedPlanPhoto]);

  const activeTheme = getRoomTheme(blueprint.metadata.roomThemeId, blueprint);
  const effectiveFloorType = blueprint.metadata.floorType ?? activeTheme.defaultFloorType;
  /** Ce qui ne s’appliquera pas (ou pas entièrement) aux murs et au sol, et pourquoi. */
  const floorSurfaceRules = collectFloorRules(blueprint);
  const wallSurfaceRules = collectWallRules(blueprint);
  const handleSurfaceRuleAction = (action: SurfaceRuleAction) => {
    const { blueprint: next, message } = applySurfaceRuleAction(blueprint, action);
    updateBlueprint(next, { message, kind: 'settings' });
  };
  const availableThemes = listAvailableThemes(blueprint);
  const themesByCategory = groupThemesByCategory(availableThemes);
  const depthAmount = resolveDepthAmount(blueprint.metadata);
  // Un plan 2D que l’on fait tourner n’est plus vu du dessus : le bouton « 2D » ramène alors à plat.
  const [viewTilted, setViewTilted] = useState(false);
  const flatView = depthAmount === 0 && !viewTilted;
  const showFlatView = () => (depthAmount === 0 ? webglRef.current?.resetCamera?.() : setDepthAmount(0));

  const applyArrange = (preset: TableArrangePreset) => {
    const tables = blueprint.furniture.filter((item) => item.kind === 'table' && !item.locked);
    if (tables.length === 0) {
      log('Ajoutez des tables (déverrouillées) pour les agencer.', 'info');
      return;
    }
    updateBlueprint(autoArrangeTables(blueprint, preset, arrangeDensity), {
      message: `Tables agencées — ${tableArrangeLabels[preset]} (${arrangeDensityLabels[arrangeDensity]})`,
      kind: 'edit',
    });
  };

  // Raccourcis V et C : toujours la version à jour du plan (n'écrase pas une modification récente).
  useEffect(() => {
    viewShortcutsRef.current = {
      toggleView: () => (flatView ? setDepthAmount(60) : showFlatView()),
      recenter: () => webglRef.current?.resetCamera?.(),
    };
  });

  const outline = blueprint.roomOutline!;
  const renderQualityRaw = (blueprint.metadata.renderQuality ?? 'standard') as RenderQuality;
  const renderQuality =
    renderQualityRaw === 'showcase' && !caps.canShowcaseRender ? 'standard' : renderQualityRaw;
  const lightingPreset = (blueprint.metadata.lightingPreset ?? 'auto') as LightingPreset;

  const replayIntro = () => setIntroReplayKey((k) => k + 1);

  // Simulation des invités : réglage enregistré avec le plan (l’éditeur la rouvre telle quelle),
  // réservé aux forfaits qui l’incluent. Les visiteurs et la billetterie ne voient jamais ces avatars.
  const guestSim: GuestSimulationSettings | null = allowGuestAvatars ? (blueprint.metadata.guestSimulation ?? null) : null;
  const setGuestSim = (next: GuestSimulationSettings | null, message?: string) => {
    const current = ensureBlueprintDefaults(latestBlueprintRef.current);
    updateBlueprint(
      { ...current, metadata: { ...current.metadata, guestSimulation: next ?? undefined } },
      { message: message ?? (next ? 'Invités simulés réglés' : 'Invités simulés masqués'), kind: 'settings' },
    );
  };
  const guestAvatarsUpsell = () => setUpsell({
    planLabel: 'Business',
    label: 'Invités simulés',
    message: '« Invités simulés » (avatars dans la salle) n’est pas inclus dans votre forfait actuel. Choisissez un forfait qui l’inclut pour remplir la salle d’invités en 3D.',
  });
  const guestSummary = guestSim ? buildGuestSimulation(blueprint, guestSim) : null;
  const hasDanceFloor = blueprint.furniture.some((f) => f.kind === 'zone' && f.zoneKind === 'dance');
  const toggleGuestSim = () => {
    if (!allowGuestAvatars) {
      guestAvatarsUpsell();
      return;
    }
    const next = guestSim ? null : DEFAULT_GUEST_SIMULATION;
    setGuestSim(next, next ? 'Invités simulés affichés' : 'Invités simulés masqués');
  };

  // Thème de la soirée : enregistré sur le plan, il habille les invités simulés.
  const guestDressCode = blueprint.metadata.guestDressCode ?? { id: 'mixte' as GuestDressCode };
  const setGuestDressCode = (next: { id: GuestDressCode; colors?: string[] }) => {
    const current = ensureBlueprintDefaults(latestBlueprintRef.current);
    const label = GUEST_DRESS_CODES.find((d) => d.id === next.id)?.label ?? next.id;
    updateBlueprint(
      { ...current, metadata: { ...current.metadata, guestDressCode: next.id === 'mixte' ? undefined : next } },
      { message: `Thème de la soirée : ${label}`, kind: 'settings' },
    );
  };

  // Invités avec photo : enregistrés sur le plan, réservés aux forfaits qui incluent l’option.
  const guestPortraits = blueprint.metadata.guestPortraits ?? [];
  const guestSeats = portraitsOpen ? listGuestSeats(blueprint) : [];
  const setGuestPortraits = (next: GuestPortrait[], message: string) => {
    const current = ensureBlueprintDefaults(latestBlueprintRef.current);
    updateBlueprint(
      { ...current, metadata: { ...current.metadata, guestPortraits: next.length > 0 ? next : undefined } },
      { message, kind: 'settings' },
    );
  };
  const openGuestPortraits = () => {
    if (!allowGuestAvatars) {
      guestAvatarsUpsell();
      return;
    }
    if (!allowGuestPhotos) {
      setUpsell({
        planLabel: 'Premium',
        label: 'Invités avec photo',
        message: '« Invités avec photo » est inclus dans les forfaits Premium, Enterprise, Particulier, Salle et Salle & presta.',
      });
      return;
    }
    setPortraitError('');
    setPortraitsOpen(true);
    if (!guestSim) setGuestSim(DEFAULT_GUEST_SIMULATION);
  };
  const addGuestPortrait = async (file: File) => {
    setPortraitError('');
    const picked = selection.find((s) => s.kind === 'table' || s.kind === 'row' || s.kind === 'chair');
    setPortraitBusy(true);
    try {
      const photoUrl = await preparePortraitPhoto(file);
      const current = ensureBlueprintDefaults(latestBlueprintRef.current);
      const existing = current.metadata.guestPortraits ?? [];
      if (existing.length >= MAX_GUEST_PORTRAITS) return;
      const taken = existing.map((p) => p.seatKey);
      const exactKey = picked && picked.seatIndex != null ? `${picked.id}:${picked.seatIndex}` : null;
      const seats = listGuestSeats(current);
      const exact = exactKey && !taken.includes(exactKey) ? seats.find((s) => s.key === exactKey) : undefined;
      const seat = exact ?? firstFreeGuestSeat(current, taken, picked?.id);
      if (!seat) {
        setPortraitError('Toutes les places ont déjà une personne : ajoutez des chaises ou retirez quelqu’un.');
        return;
      }
      const portrait: GuestPortrait = {
        id: `gp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        photoUrl,
        seatKey: seat.key,
      };
      setGuestPortraits([...existing, portrait], `Invité avec photo ajouté : ${seat.label}`);
    } catch {
      setPortraitError('Impossible de lire cette photo. Essayez une image JPG ou PNG.');
    } finally {
      setPortraitBusy(false);
    }
  };
  const updateGuestPortrait = (id: string, patch: Partial<GuestPortrait>, message: string) => {
    const existing = ensureBlueprintDefaults(latestBlueprintRef.current).metadata.guestPortraits ?? [];
    setGuestPortraits(existing.map((p) => (p.id === id ? { ...p, ...patch } : p)), message);
  };
  const removeGuestPortrait = (id: string) => {
    const existing = ensureBlueprintDefaults(latestBlueprintRef.current).metadata.guestPortraits ?? [];
    const gone = existing.find((p) => p.id === id);
    setGuestPortraits(existing.filter((p) => p.id !== id), `Invité retiré${gone?.name ? ` : ${gone.name}` : ''}`);
  };
  const guestPortraitsModal = (
    <GuestPortraitsModal
      open={portraitsOpen}
      onClose={() => setPortraitsOpen(false)}
      portraits={guestPortraits}
      seats={guestSeats}
      onAdd={addGuestPortrait}
      onUpdate={updateGuestPortrait}
      onRemove={removeGuestPortrait}
      busy={portraitBusy}
      error={portraitError}
    />
  );

  // Amphithéâtre, cinéma : sans choix enregistré, les visiteurs arrivent en haut des gradins.
  const tieredRoom = isTieredRoom(blueprint);
  const introViewValue = resolveIntroView(blueprint.metadata.introView, tieredRoom ? 'audience' : 'arc');

  const setIntroView = (view: RoomIntroView) => {
    updateBlueprint(
      { ...blueprint, metadata: { ...blueprint.metadata, introView: view } },
      { message: `Découverte du plan : ${introViewLabel(view)}`, kind: 'settings' },
    );
    // Aperçu immédiat : on montre l’arrivée telle que les visiteurs la verront.
    if (view !== 'none') replayIntro();
  };

  const setRenderQuality = (q: RenderQuality) => {
    if (q === 'showcase' && !caps.canShowcaseRender) {
      log('Showcase réservé aux forfaits Premium / Complet', 'info');
      return;
    }
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, renderQuality: q },
    }, { message: `Qualité rendu : ${renderQualityLabels[q]}`, kind: 'settings' });
  };

  const setLightingPreset = (p: LightingPreset) => {
    updateBlueprint({
      ...blueprint,
      metadata: { ...blueprint.metadata, lightingPreset: p },
    }, { message: `Éclairage : ${lightingPresetLabels[p]}`, kind: 'settings' });
  };

  const applyAmbience = (preset: import('@/lib/roomLayoutUtils').RoomAmbiencePreset, scope?: AmbienceApplyScope) => {
    // Un seul enregistrement : thème puis ambiance, pour que le thème n’écrase pas murs, sol et mobilier.
    const applied = applyAmbienceWithTheme(blueprint, preset, scope);
    const next = recordAmbienceHistory(applied, preset);
    const blocked = describeAmbienceRules(blueprint, scope ?? undefined).filter((r) => r.level === 'blocked').length;
    updateBlueprint(next, {
      message: blocked
        ? `Ambiance : ${preset.label} (${blocked} élément${blocked > 1 ? 's' : ''} sans effet visible, voir les règles)`
        : `Ambiance : ${preset.label}`,
      kind: 'settings',
    });
    setAmbiencePreviewPreset(null);
  };

  const syncCloudLibrary = useCallback(async () => {
    if (!user) return;
    setAmbienceCloudSyncing(true);
    try {
      const merged = await syncAmbienceLibraryWithCloud();
      setAmbienceLibrary(merged);
      updateBlueprint(blueprint, { message: 'Bibliothèque synchronisée avec le cloud', kind: 'settings' });
    } catch {
      updateBlueprint(blueprint, { message: 'Synchronisation cloud indisponible', kind: 'settings' });
    } finally {
      setAmbienceCloudSyncing(false);
    }
  }, [user, blueprint, updateBlueprint]);

  const captureAmbienceForLibrary = useCallback(async (name: string) => {
    const trimmed = name.trim() || 'Ambiance capturée';
    let local = captureAmbienceToLibrary(blueprint, trimmed);
    setAmbienceLibrary(local);
    if (!user) return;
    const latest = local[0];
    if (!latest) return;
    try {
      const cloud = await pushCloudAmbience(latest);
      if (cloud) {
        local = replaceAmbienceLibrary([cloud, ...local.filter((row) => row.id !== latest.id)]);
        setAmbienceLibrary(local);
      }
    } catch {
      // conserve la copie locale
    }
  }, [blueprint, user]);

  useEffect(() => {
    setAmbienceLibrary(loadAmbienceLibrary());
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    setAmbienceCloudSyncing(true);
    void syncAmbienceLibraryWithCloud()
      .then(setAmbienceLibrary)
      .catch(() => {})
      .finally(() => setAmbienceCloudSyncing(false));
  }, [user?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('ambience');
    if (!token) return;
    const item = decodeAmbienceShareToken(token);
    params.delete('ambience');
    const qs = params.toString();
    window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    if (item) setAmbiencePreviewPreset(item.preset);
  }, []);

  useEffect(() => {
    if (!tenant?.id) {
      setOrgAmbiences([]);
      return;
    }
    void fetchOrgAmbiences()
      .then(setOrgAmbiences)
      .catch(() => setOrgAmbiences([]));
  }, [tenant?.id]);

  const filteredAmbiencePresets = useMemo(() => {
    const q = ambiencePresetQuery.trim().toLowerCase();
    if (!q) return ROOM_AMBIENCE_PRESETS;
    return ROOM_AMBIENCE_PRESETS.filter((preset) =>
      preset.label.toLowerCase().includes(q)
      || preset.description.toLowerCase().includes(q)
      || (preset.tableSurface && preset.tableSurface.includes(q as TableSurfaceStyle)),
    );
  }, [ambiencePresetQuery]);

  const activeAmbienceId = useMemo(() => {
    const builtin = ROOM_AMBIENCE_PRESETS.find((preset) => roomAmbienceMatchesBlueprint(blueprint, preset));
    if (builtin) return builtin.id;
    const custom = blueprint.metadata.customAmbiences?.find((saved) => roomAmbienceMatchesBlueprint(blueprint, saved.preset));
    if (custom) return custom.id;
    const library = ambienceLibrary.find((saved) => roomAmbienceMatchesBlueprint(blueprint, saved.preset));
    if (library) return library.id;
    const org = orgAmbiences.find((saved) => roomAmbienceMatchesBlueprint(blueprint, saved.preset));
    return org?.id ?? null;
  }, [blueprint, ambienceLibrary, orgAmbiences]);

  const [ambienceImportTarget, setAmbienceImportTarget] = useState<'room' | 'library'>('library');

  const handleAmbienceFileImport = async (file: File) => {
    try {
      const text = await file.text();
      if (ambienceImportTarget === 'library') {
        const next = mergeAmbienceLibraryImport(text);
        setAmbienceLibrary(next);
        return;
      }
      const items = parseAmbienceImport(text);
      if (!items.length) return;
      const next = importCustomAmbiencesToBlueprint(blueprint, items, 'merge');
      updateBlueprint(next, {
        message: `${items.length} ambiance(s) importée(s) dans cette salle`,
        kind: 'settings',
      });
    } catch {
      updateBlueprint(blueprint, { message: 'Fichier d’ambiance invalide', kind: 'settings' });
    }
  };

  const canvasInventory = (() => {
    const kindLabel: Record<LayoutSelectionItem['kind'], string> = {
      table: 'Table',
      row: 'Rangée',
      zone: 'Zone',
      chair: 'Chaise',
      fixture: 'Élément',
      wall: 'Mur',
    };
    const items: Array<{
      kind: LayoutSelectionItem['kind'];
      id: string;
      title: string;
      subtitle: string;
    }> = [];

    for (const f of blueprint.furniture) {
      if (!belongsToActiveStory(blueprint, f.storyId)) continue;
      if (f.kind === 'table') {
        items.push({
          kind: 'table',
          id: f.id,
          title: f.name || `Table`,
          subtitle: `${tableShapeLabels[f.shape] ?? f.shape} · ${f.capacity} places`,
        });
      } else if (f.kind === 'row') {
        items.push({
          kind: 'row',
          id: f.id,
          title: f.label || 'Rangée',
          subtitle: `${f.seatCount} sièges`,
        });
      } else if (f.kind === 'zone') {
        items.push({
          kind: 'zone',
          id: f.id,
          title: f.label || 'Zone',
          subtitle: f.space ? 'Salle du bâtiment' : (f.zoneKind && zoneKindLabels[f.zoneKind]) || f.zoneKind || 'Zone',
        });
      } else if (f.kind === 'chair') {
        items.push({
          kind: 'chair',
          id: f.id,
          title: f.label || (f.chairType === 'ARMCHAIR' ? 'Fauteuil' : 'Chaise'),
          subtitle: chairTypeLabels[f.chairType] ?? f.chairType,
        });
      }
    }

    for (const fx of blueprint.fixtures) {
      if (!belongsToActiveStory(blueprint, fx.storyId)) continue;
      items.push({
        kind: 'fixture',
        id: fx.id,
        title: fx.label || kindLabel.fixture,
        subtitle: fx.kind,
      });
    }

    for (const [i, wall] of (blueprint.walls ?? []).entries()) {
      if (!belongsToActiveStory(blueprint, wall.storyId)) continue;
      items.push({
        kind: 'wall',
        id: wall.id,
        title: `Mur ${i + 1}`,
        subtitle: `${wall.texture} · ${wall.heightM.toFixed(1)} m`,
      });
    }

    const q = elementsQuery.trim().toLowerCase();
    // Les rangs d’un gradin se règlent par bloc : ils n’apparaissent qu’au filtre « Rangées » ou à la recherche.
    const bolted = new Set(blueprint.furniture.filter((f) => f.kind === 'row' && f.onStand).map((f) => f.id));
    return items.filter((it) => {
      if (!q && elementsFilter === 'all' && bolted.has(it.id)) return false;
      if (elementsFilter !== 'all' && it.kind !== elementsFilter) return false;
      if (!q) return true;
      return `${it.title} ${it.subtitle} ${it.kind}`.toLowerCase().includes(q);
    });
  })();

  const renderCanvasInventory = () => {
    if (readOnly) return null;
    const counts = {
      all: blueprint.furniture.filter((f) => !(f.kind === 'row' && f.onStand)).length + blueprint.fixtures.length + (blueprint.walls?.length ?? 0),
      table: blueprint.furniture.filter((f) => f.kind === 'table').length,
      row: blueprint.furniture.filter((f) => f.kind === 'row').length,
      zone: blueprint.furniture.filter((f) => f.kind === 'zone').length,
      chair: blueprint.furniture.filter((f) => f.kind === 'chair').length,
      fixture: blueprint.fixtures.length,
      wall: blueprint.walls?.length ?? 0,
    };
    const filters: Array<{ id: typeof elementsFilter; label: string; n: number }> = [
      { id: 'all', label: 'Tous', n: counts.all },
      { id: 'table', label: 'Tables', n: counts.table },
      { id: 'row', label: 'Rangées', n: counts.row },
      { id: 'zone', label: 'Zones', n: counts.zone },
      { id: 'chair', label: 'Chaises', n: counts.chair },
      { id: 'fixture', label: 'Fixtures', n: counts.fixture },
      ...(openSpace ? [] : [{ id: 'wall' as const, label: 'Murs', n: counts.wall }]),
    ];

    return (
      <div className="border border-border rounded-[var(--radius-card)] bg-surface overflow-hidden shadow-sm">
        <button
          type="button"
          className={cn(
            'w-full flex items-center justify-between p-3 text-left text-sm font-semibold transition-colors',
            elementsOpen ? 'bg-surface-muted text-foreground' : 'bg-surface text-muted hover:bg-surface-muted/50',
          )}
          onClick={() => setElementsOpen((v) => !v)}
          data-tour="inventory"
          aria-expanded={elementsOpen}
        >
          <span className="flex items-center gap-2">
            <ListTree className="w-4 h-4" />
            Éléments du plan
            <span className="text-sm font-medium text-muted tabular-nums">({counts.all})</span>
          </span>
          <span className="text-sm text-muted">{elementsOpen ? 'Masquer' : 'Afficher'}</span>
        </button>
        {elementsOpen ? (
          <div className="border-t border-border p-2.5 space-y-2">
            <Input
              type="search"
              label="Rechercher un élément"
              value={elementsQuery}
              onChange={(e) => setElementsQuery(e.target.value)}
              placeholder="Nom, table, rangée…"
            />
            <div className="flex flex-wrap gap-1.5">
              {filters.filter((f) => f.id === 'all' || f.n > 0).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setElementsFilter(f.id)}
                  className={cn(
                    EDITOR_CHIP,
                    elementsFilter === f.id
                      ? 'bg-primary/10 border-primary/40 text-primary'
                      : 'bg-surface-muted border-border text-muted',
                  )}
                >
                  {f.label} {f.n}
                </button>
              ))}
            </div>
            <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
              {canvasInventory.length === 0 ? (
                <p className="text-sm text-muted px-1 py-3 text-center">Aucun élément</p>
              ) : (
                canvasInventory.map((it) => {
                  const active = selection.some((s) => s.kind === it.kind && s.id === it.id);
                  return (
                    <button
                      key={`${it.kind}:${it.id}`}
                      type="button"
                      onClick={(e) => {
                        if (it.kind === 'wall') setWallEditMode(true);
                        handleCanvasSelect({ kind: it.kind, id: it.id }, { additive: e.shiftKey || e.metaKey || e.ctrlKey });
                      }}
                      className={cn(
                        'w-full min-h-11 text-left px-2.5 py-2 rounded-[var(--radius-button)] border transition-colors',
                        active
                          ? 'bg-primary/10 border-primary/40 text-primary'
                          : 'bg-background border-transparent hover:border-border hover:bg-surface-muted',
                      )}
                      title="Clic = sélectionner · Shift/Cmd = multi"
                    >
                      <span className="block text-sm font-semibold truncate">{it.title}</span>
                      <span className="block text-xs text-muted truncate capitalize">{it.subtitle}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const exportShowcasePng = () => {
    const scale = exportPixelRatio(renderQuality === 'draft' ? 'standard' : renderQuality);
    const url = webglRef.current?.capturePng(scale);
    if (!url) {
      log('Capture indisponible — réessayez dans une seconde', 'info');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    downloadDataUrl(url, `salle-${blueprint.roomType.toLowerCase()}-${stamp}.png`);
    log('Export PNG HD téléchargé', 'info');
  };

  const exportInventoryCsv = () => {
    const blob = new Blob([inventoryReport.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    link.download = `inventaire-materiel-salle-${stamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    log('Inventaire exporté en CSV', 'info');
  };

  // L'éditeur a son propre bouton « Studio IA » : le bouton flottant des studios recouvrait
  // le bas du plan (et le panneau de réglages sur ordinateur). Il s'efface tant que le plan est à l'écran.
  const [canvasHost, setCanvasHost] = useState<HTMLDivElement | null>(null);
  useHideAiFabWhileVisible(canvasHost);

  const copyInventoryText = async () => {
    try {
      await navigator.clipboard.writeText(inventoryReport.textSummary);
      setCopiedInventory(true);
      setTimeout(() => setCopiedInventory(false), 2500);
      log('Fiche récapitulative copiée dans le presse-papier', 'info');
    } catch {
      log('Impossible de copier dans le presse-papier', 'info');
    }
  };

  const renderCanvas = (className: string) => (
    <div ref={setCanvasHost} className={cn('relative w-full h-full min-h-0', className)} data-tour="canvas">
      <RoomWebGLViewer
        ref={webglRef}
        blueprint={blueprint}
        selected={selection}
        introFlyIn
        // À l’ouverture, l’éditeur garde le survol ; l’aperçu rejoue la perspective choisie pour les visiteurs.
        introView={introReplayKey > 0 ? undefined : 'arc'}
        introReplayKey={introReplayKey}
        guestSimulation={guestSim}
        allowMusicDancers={allowGuestAvatars}
        onSelect={handleCanvasSelect}
        onMoveItem={handleWebGLMove}
        onMoveEnd={handleWebGLMoveEnd}
        onResizeItem={handleWebGLResize}
        onResizeEnd={handleWebGLResizeEnd}
        readOnly={readOnly}
        wallEditMode={wallEditMode}
        lockOrbit={lockOrbit}
        onTiltChange={setViewTilted}
        renderQuality={renderQuality}
        lightingPreset={lightingPreset}
        presentationMode={blueprint.metadata.presentationMode === true}
        walkthroughActive={walkthroughActive}
        onWalkthroughProgress={handleWalkthroughProgress}
        onWalkthroughComplete={handleWalkthroughComplete}
        paused={paused}
        className="w-full h-full"
      />
      {flatView && (
        <Room2DScaleCompass
          floorM2={buildingAreaM2(blueprint)}
          widthM={blueprint.canvas.widthM}
          heightM={blueprint.canvas.heightM}
          showGrid={false}
          placement="grouped"
          className="z-10"
        />
      )}
      {!readOnly && !walkthroughActive ? (
        <div data-scene-aside="" className="absolute right-2.5 top-2.5 z-20 hidden lg:block">
        <Toolbar
          label="Vue du plan"
          tourId="view-toggle"
          className={cn('flex items-center gap-1 rounded-2xl p-1', SCENE_BAR_SURFACE)}
        >
          <div role="group" aria-label="Mode d’affichage" className="flex items-center gap-0.5">
            <IconButton
              label="Afficher le plan 2D"
              caption="2D"
              className={cn(SCENE_TOOL, flatView && SCENE_TOOL_ON)}
              icon={LayoutGrid}
              shortcut={['V']}
              tooltipSide="bottom"
              active={flatView}
              aria-pressed={flatView}
              onClick={showFlatView}
            />
            <IconButton
              label="Afficher la perspective 3D"
              caption="3D"
              className={cn(SCENE_TOOL, !flatView && SCENE_TOOL_ON)}
              icon={Box}
              shortcut={['V']}
              tooltipSide="bottom"
              active={!flatView}
              aria-pressed={!flatView}
              onClick={() => {
                if (depthAmount === 0) setDepthAmount(60);
              }}
            />
          </div>
          <span aria-hidden className="h-6 w-px bg-stage-foreground/20" />
          <div role="group" aria-label="Effet du glisser sur le plan" className="flex items-center gap-0.5">
            <IconButton
              label="Déplacer les objets"
              caption="Déplacer"
              captionClassName="hidden min-[1100px]:inline"
              className={cn(SCENE_TOOL, lockOrbit && SCENE_TOOL_ON)}
              icon={Move}
              shortcut={['L']}
              tooltipSide="bottom"
              active={lockOrbit}
              aria-pressed={lockOrbit}
              onClick={() => setLockOrbit(true)}
            />
            <IconButton
              label="Tourner la vue"
              caption="Tourner"
              captionClassName="hidden min-[1100px]:inline"
              className={cn(SCENE_TOOL, !lockOrbit && SCENE_TOOL_ON)}
              icon={Rotate3d}
              shortcut={['L']}
              tooltipSide="bottom"
              active={!lockOrbit}
              aria-pressed={!lockOrbit}
              onClick={() => setLockOrbit(false)}
            />
          </div>
          <IconButton
            label="Recentrer la vue"
            className={SCENE_TOOL}
            icon={Crosshair}
            shortcut={['C']}
            tooltipSide="bottom"
            onClick={() => {
              webglRef.current?.resetCamera?.();
            }}
          />
        </Toolbar>
        </div>
      ) : null}
      {selection.length > 0 && !readOnly && (
        <Toolbar
          label="Actions sur la sélection"
          tourId="selection-bar"
          className="absolute bottom-12 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1 rounded-full bg-surface/95 dark:bg-surface-elevated/95 border border-border shadow-xl text-foreground animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="px-3 min-h-11 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center gap-1.5 select-none">
            <BoxSelect className="w-4 h-4" aria-hidden />
            <span>{selection.length}</span>
          </div>

          <div className="h-5 w-px bg-border my-auto mx-0.5" />

          <Gate allowed={caps.canDuplicate} need={{ feature: 'canDuplicate' }}>
            <IconButton label="Dupliquer la sélection" icon={Copy} shortcut={['Mod', 'D']} onClick={duplicateSelection} />
          </Gate>

          {/* Menu Rotation & Orientation Rapide */}
          <div className="relative">
            <IconButton
              label="Rotation et orientation"
              icon={RotateCw}
              aria-expanded={hudRotateOpen}
              className={hudRotateOpen ? 'bg-surface-muted' : undefined}
              onClick={() => {
                setHudRotateOpen((v) => !v);
                setHudAlignOpen(false);
                setHudColorOpen(false);
              }}
            />

            {hudRotateOpen && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-2.5 rounded-xl bg-surface dark:bg-surface-elevated border border-border shadow-2xl z-40 w-64 space-y-2 animate-in fade-in slide-in-from-bottom-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-muted">
                    Rotation & Angle
                  </span>
                  <span className="text-xs text-muted">Raccourci : R</span>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(rotateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection), -90), {
                        message: 'Rotation -90°',
                        kind: 'edit',
                      });
                      setHudRotateOpen(false);
                    }}
                    className="min-h-11 rounded-lg hover:bg-surface-muted border border-border flex flex-col items-center justify-center text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title="Pivoter -90° (anti-horaire)"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mb-0.5" />
                    <span>-90°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(rotateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection), -15), {
                        message: 'Rotation -15°',
                        kind: 'edit',
                      });
                      setHudRotateOpen(false);
                    }}
                    className="min-h-11 rounded-lg hover:bg-surface-muted border border-border flex flex-col items-center justify-center text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title="Pas fin -15°"
                  >
                    <span>-15°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(rotateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection), 15), {
                        message: 'Rotation +15°',
                        kind: 'edit',
                      });
                      setHudRotateOpen(false);
                    }}
                    className="min-h-11 rounded-lg hover:bg-surface-muted border border-border flex flex-col items-center justify-center text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title="Pas fin +15°"
                  >
                    <span>+15°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      rotateSelection();
                      setHudRotateOpen(false);
                    }}
                    className="min-h-11 rounded-lg hover:bg-surface-muted border border-border flex flex-col items-center justify-center text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title="Pivoter +90° (horaire)"
                  >
                    <RotateCw className="w-3.5 h-3.5 mb-0.5" />
                    <span>+90°</span>
                  </button>
                </div>

                <div className="pt-1.5 border-t border-border flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(orientSelectionTowards(blueprint, expandSelectionWithGroups(blueprint, selection), 'stage'), {
                        message: 'Orientation face à la scène',
                        kind: 'edit',
                      });
                      setHudRotateOpen(false);
                    }}
                    className="w-full text-left min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-surface-muted flex items-center gap-2 text-foreground"
                  >
                    <Presentation className="w-4 h-4 text-primary shrink-0" />
                    <div>
                      <span className="block font-semibold">Face à la scène</span>
                      <span className="block text-xs text-muted font-normal">Oriente vers l'estrade / podium</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(orientSelectionTowards(blueprint, expandSelectionWithGroups(blueprint, selection), 'center'), {
                        message: 'Orientation face au centre',
                        kind: 'edit',
                      });
                      setHudRotateOpen(false);
                    }}
                    className="w-full text-left min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-surface-muted flex items-center gap-2 text-foreground"
                  >
                    <Crosshair className="w-4 h-4 text-primary shrink-0" />
                    <div>
                      <span className="block font-semibold">Face au centre</span>
                      <span className="block text-xs text-muted font-normal">Milieu de la pièce</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(applyStyleToSelection(blueprint, selection, { rotation: 0 }), {
                        message: 'Rotation réinitialisée à 0°',
                        kind: 'edit',
                      });
                      setHudRotateOpen(false);
                    }}
                    className="w-full text-left min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-surface-muted flex items-center gap-2 text-muted hover:text-foreground"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>Réinitialiser à 0° (Face avant)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {selection.length >= 2 && (caps.canAlign ? (<div className="relative">
              <IconButton
                label="Aligner la sélection"
                icon={AlignCenter}
                aria-expanded={hudAlignOpen}
                className={hudAlignOpen ? 'bg-surface-muted' : undefined}
                onClick={() => {
                  setHudAlignOpen((v) => !v);
                  setHudColorOpen(false);
                }}
              />

              {hudAlignOpen && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-2.5 rounded-xl bg-surface dark:bg-surface-elevated border border-border shadow-2xl z-40 w-60 space-y-2 animate-in fade-in slide-in-from-bottom-1">
                  <span className="text-xs font-bold text-muted px-1 block">
                    Aligner & répartir
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([
                      ['left', AlignLeft, 'Gauche'],
                      ['centerX', AlignCenter, 'Centre X'],
                      ['right', AlignRight, 'Droite'],
                      ['distributeX', BetweenHorizontalStart, 'Rép. X'],
                      ['top', AlignStartVertical, 'Haut'],
                      ['centerY', AlignCenterVertical, 'Centre Y'],
                      ['bottom', AlignEndVertical, 'Bas'],
                      ['distributeY', BetweenVerticalStart, 'Rép. Y'],
                    ] as const).map(([mode, Icon, lbl]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          applyAlign(mode);
                          setHudAlignOpen(false);
                        }}
                        title={alignModeLabels[mode]}
                        aria-label={alignModeLabels[mode]}
                        className="min-h-11 p-1 rounded-lg hover:bg-surface-muted flex flex-col items-center justify-center text-foreground gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Icon className="w-4 h-4" />
                        <span className="text-xs font-medium text-muted">{lbl}</span>
                      </button>
                    ))}
                  </div>
                  <div className="pt-1.5 border-t border-border flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        applyAlign('centerRoomX');
                        setHudAlignOpen(false);
                      }}
                      className="w-full text-left min-h-11 px-3 py-2 rounded-lg text-xs font-semibold hover:bg-surface-muted flex items-center gap-2 text-foreground"
                    >
                      <Crosshair className="w-4 h-4 text-primary shrink-0" /> Centrer dans la salle H
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyAlign('gridTidy');
                        setHudAlignOpen(false);
                      }}
                      className="w-full text-left min-h-11 px-3 py-2 rounded-lg text-xs font-semibold hover:bg-surface-muted flex items-center gap-2 text-foreground"
                    >
                      <LayoutGrid className="w-4 h-4 text-primary shrink-0" /> Ranger en grille propre
                    </button>
                  </div>
                </div>
              )}
            </div>) : (
            <Gate allowed={false} need={{ feature: 'canAlign' }}>
              <button
                type="button"
                aria-label="Aligner les éléments sélectionnés"
                className="min-h-11 min-w-11 rounded-full text-foreground flex items-center justify-center"
              >
                <AlignCenter className="w-4 h-4" />
              </button>
            </Gate>
          ))}

          {/* Quick Color Picker */}
          <div className="relative">
            <IconButton
              label="Teinter la sélection"
              icon={Palette}
              aria-expanded={hudColorOpen}
              className={hudColorOpen ? 'bg-surface-muted' : undefined}
              onClick={() => {
                setHudColorOpen((v) => !v);
                setHudAlignOpen(false);
              }}
            />

            {hudColorOpen && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-3 rounded-xl bg-surface dark:bg-surface-elevated border border-border shadow-2xl z-40 w-52 space-y-2.5 animate-in fade-in slide-in-from-bottom-1">
                <span className="text-xs font-bold text-muted px-1 block">
                  Palette rapide
                </span>
                <div className="grid grid-cols-4 gap-2 p-1">
                  {[
                    { hex: '#ffffff', label: 'Blanc immaculé' },
                    { hex: '#d4a373', label: 'Chêne clair' },
                    { hex: '#451a03', label: 'Noyer foncé' },
                    { hex: '#d4af37', label: 'Or champagne' },
                    { hex: '#275a3d', label: 'Vert émeraude' },
                    { hex: '#1e3a8a', label: 'Bleu nuit' },
                    { hex: '#475569', label: 'Gris ardoise' },
                    { hex: '#09090b', label: 'Noir mat' },
                  ].map(({ hex, label }) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        updateBlueprint(
                          applyStyleToSelection(blueprint, selection, {
                            tableColor: hex,
                            color: hex,
                          }),
                          { message: `Couleur ${label} appliquée`, kind: 'edit' },
                        );
                        setHudColorOpen(false);
                      }}
                      className="min-h-11 min-w-11 rounded-full flex items-center justify-center hover:scale-105 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label={`Appliquer couleur ${label} (${hex})`}
                      title={`${label} (${hex})`}
                    >
                      <span
                        className="size-7 rounded-full border border-black/20 shadow-xs"
                        style={{ backgroundColor: hex }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="h-5 w-px bg-border my-auto mx-0.5" />

          <IconButton label="Supprimer la sélection" icon={Trash2} shortcut={['Delete']} tone="danger" onClick={deleteSelected} />

          <IconButton label="Désélectionner" icon={X} shortcut={['Escape']} onClick={() => setSelection([])} />
        </Toolbar>
      )}
    </div>
  );

  const selectWall = useCallback((id: string | null) => {
    setSelection(id ? [{ kind: 'wall', id }] : []);
  }, []);

  /** Décor mural : sélectionne le plus long mur de l’étage affiché pour ouvrir son panneau « Images et graffitis ». */
  const selectWallForArt = () => {
    const activeStory = resolveActiveStoryId(blueprint);
    const candidates = (blueprint.walls ?? []).filter((w) => !w.storyId || w.storyId === activeStory);
    const longest = candidates.reduce<RoomWallSegment | null>(
      (best, w) => (!best || wallLengthMeters(w, blueprint.canvas) > wallLengthMeters(best, blueprint.canvas) ? w : best),
      null,
    );
    if (!longest) {
      log('Ajoutez d’abord des murs à la salle', 'info');
      return;
    }
    selectWall(longest.id);
    setMobilePane('edit');
    log('Mur sélectionné : ajoutez une image ou un graffiti dans le panneau', 'info');
  };

  const renderChairImageUpload = (id: string, currentUrl?: string) => (
    <div className="space-y-1.5">
      <span className="text-sm font-semibold text-foreground flex items-center gap-1"><ImagePlus className="w-3.5 h-3.5" /> Image de chaise (optionnel)</span>
      <EditorImagePicker
        label="Image de chaise"
        hasImage={Boolean(currentUrl)}
        onFile={async (file) => {
          const url = await readImageFile(file);
          updateFurniture(id, { chairImageUrl: url }, 'Image de chaise personnalisée');
        }}
      />
      {currentUrl && (
        <button type="button" className={EDITOR_REMOVE} onClick={() => updateFurniture(id, { chairImageUrl: undefined }, 'Image de chaise retirée')}>
          Retirer l&apos;image
        </button>
      )}
    </div>
  );

  const renderTableImageUpload = (id: string, currentUrl?: string) => (
    <div className="space-y-1.5">
      <span className="text-sm font-semibold text-foreground flex items-center gap-1"><ImagePlus className="w-3.5 h-3.5" /> Image de table (nappage, bois…)</span>
      <EditorImagePicker
        label="Image de table"
        hasImage={Boolean(currentUrl)}
        onFile={async (file) => {
          const url = await readImageFile(file);
          updateFurniture(id, { tableImageUrl: url }, 'Image de table importée');
        }}
      />
      {currentUrl && (
        <button type="button" className={EDITOR_REMOVE} onClick={() => updateFurniture(id, { tableImageUrl: undefined }, 'Image de table retirée')}>
          Retirer l&apos;image
        </button>
      )}
    </div>
  );

  const renderEditPanel = () => {
    if (readOnly) return null;

    if (multiSelection) {
      const selTables = selection.filter((s) => s.kind === 'table').length;
      const selChairs = selection.filter((s) => s.kind === 'chair').length;
      const selRows = selection.filter((s) => s.kind === 'row').length;
      // Gradin entier sélectionné (clic sur un rang groupé) : réglages du bloc de rangées.
      const blockSeedId = selection.length > 1 && selection.every((s) => s.kind === 'row') ? selection[0].id : null;
      const blockIds = blockSeedId ? new Set(rowBlockRows(blueprint.furniture, blockSeedId).map((r) => r.id)) : null;
      // Tribune et ses rangées : réglages du bloc de places entier.
      const standZone = standZones(blueprint).find((z) => selection.some((s) => s.id === z.id));
      const standIds = standZone ? new Set([standZone.id, ...standRowsOf(blueprint, standZone).map((r) => r.id)]) : null;
      if (standZone && standIds && selection.every((s) => standIds.has(s.id))) {
        return (
          <div className="space-y-3">
            <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
              <StandPanel
                key={standZone.id}
                blueprint={blueprint}
                zoneId={standZone.id}
                readOnly={readOnly || !caps.canZones}
                onChange={(next, message) => { updateBlueprint(next, { message, kind: 'edit' }); selectStand(standZone.id, next); }}
                onSelectStand={(id) => selectStand(id)}
              />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button type="button" onClick={duplicateSelection} className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}>
                  <Copy className="w-3 h-3" /> Dupliquer
                </button>
                <button type="button" onClick={deleteSelected} className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}>
                  <Trash2 className="w-3 h-3" /> Supprimer le bloc
                </button>
              </div>
            </div>
            <LayoutActionPanel actions={actionLog} />
          </div>
        );
      }
      const showRowBlock = Boolean(blockSeedId && blockIds && selection.every((s) => blockIds.has(s.id)));
      const selScreens = selection.filter((s) => s.kind === 'fixture' && blueprint.fixtures.some((f) => f.id === s.id && f.kind === 'screen')).length;
      const selOtherFix = selection.filter((s) => s.kind === 'fixture' && !blueprint.fixtures.some((f) => f.id === s.id && f.kind === 'screen')).length;
      const selZones = selection.filter((s) => s.kind === 'zone').length;

      const QUICK_PALETTE = [
        { name: 'Blanc Banquet', hex: '#ffffff' },
        { name: 'Chêne clair', hex: '#d4a373' },
        { name: 'Noyer noble', hex: '#451a03' },
        { name: 'Or champagne', hex: '#d4af37' },
        { name: 'Vert émeraude', hex: '#275a3d' },
        { name: 'Bleu nuit', hex: '#1e3a8a' },
        { name: 'Gris ardoise', hex: '#475569' },
        { name: 'Noir gala', hex: '#09090b' },
      ];

      return (
        <div className="space-y-4">
          <div className="p-4 border border-border rounded-[var(--radius-card)] bg-surface space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <BoxSelect className="w-4 h-4 text-primary" />
                {selection.length} éléments sélectionnés
              </p>
              <button
                type="button"
                onClick={() => setSelection([])}
                className="text-xs text-muted hover:text-foreground font-medium underline"
              >
                Tout désélectionner
              </button>
            </div>

            {showRowBlock && blockSeedId && (
              <RowBlockPanel
                blueprint={blueprint}
                rowId={blockSeedId}
                maxRows={caps.maxRows}
                readOnly={readOnly || !caps.canAddRows}
                onChange={(next, message, kind) => updateBlueprint(next, { message, kind: kind ?? 'edit' })}
                onSelectRow={(id) => setSelection([{ kind: 'row', id }])}
                onRowAdded={(id) => setSelection((prev) => [...prev, { kind: 'row', id }])}
                onRowRemoved={(id) => setSelection((prev) => prev.filter((s) => s.id !== id))}
                onLimit={(message) => log(message, 'info')}
              />
            )}

            {/* Badges récapitulatifs du lot */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {selTables > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                  {selTables} table{selTables > 1 ? 's' : ''}
                </span>
              )}
              {selRows > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                  {selRows} rangée{selRows > 1 ? 's' : ''}
                </span>
              )}
              {selChairs > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  {selChairs} chaise{selChairs > 1 ? 's' : ''}
                </span>
              )}
              {selScreens > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-700 dark:text-cyan-300">
                  {selScreens} écran{selScreens > 1 ? 's' : ''}
                </span>
              )}
              {selOtherFix > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300">
                  {selOtherFix} équipement{selOtherFix > 1 ? 's' : ''}
                </span>
              )}
              {selZones > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-300">
                  {selZones} zone{selZones > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {/* Filtres de sélection rapide */}
            <div className="pt-2 border-t border-border flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelection(selectAllItems(blueprint))}
                className="min-h-11 px-3 py-2 rounded-lg text-xs font-semibold border border-border bg-surface hover:bg-surface-muted transition flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                title="Tout sélectionner sur le plan (Ctrl+A)"
              >
                Tout ({selectAllItems(blueprint).length})
              </button>
              <button
                type="button"
                onClick={() => setSelection(selectItemsByKind(blueprint, 'table'))}
                className="min-h-11 px-3 py-2 rounded-lg text-xs font-semibold border border-border bg-surface hover:bg-surface-muted transition flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Toutes les tables
              </button>
              <button
                type="button"
                onClick={() => setSelection(selectItemsByKind(blueprint, 'chair'))}
                className="min-h-11 px-3 py-2 rounded-lg text-xs font-semibold border border-border bg-surface hover:bg-surface-muted transition flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Toutes les chaises
              </button>
              <button
                type="button"
                onClick={() => setSelection(selectItemsByKind(blueprint, 'screen'))}
                className="min-h-11 px-3 py-2 rounded-lg text-xs font-semibold border border-border bg-surface hover:bg-surface-muted transition flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Tous les écrans
              </button>
              <button
                type="button"
                onClick={() => setSelection(invertSelection(blueprint, selection))}
                className="min-h-11 px-3 py-2 rounded-lg text-xs font-semibold border border-border bg-surface hover:bg-surface-muted transition flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                title="Inverser la sélection"
              >
                Inverser
              </button>
            </div>

            <p className="text-xs text-muted">
              <span className="lg:hidden">Appui long ou onglet Régler pour les propriétés · tap pour sélectionner</span>
              <span className="hidden lg:inline">
                Shift+clic pour ajouter / retirer · Échap pour désélectionner
                {caps.canDuplicate ? ' · Cmd/Ctrl+D pour dupliquer' : ''}
                {caps.canAlign ? ' · Cmd/Ctrl+G pour grouper' : ''}
              </span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Gate allowed={caps.canDuplicate} need={{ feature: 'canDuplicate' }}><button type="button" onClick={duplicateSelection} className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}>
                  <Copy className="w-3.5 h-3.5" aria-hidden /> Dupliquer
                </button></Gate>
              <button type="button" onClick={rotateSelection} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
                <RotateCw className="w-3.5 h-3.5" aria-hidden /> Tourner 90°
              </button>
              <button type="button" onClick={deleteSelected} className={cn(EDITOR_TOOL, 'border-border bg-surface-muted text-foreground hover:bg-surface')}>
                <Trash2 className="w-3.5 h-3.5" aria-hidden /> Supprimer
              </button>
            </div>

            <details open className="rounded-[var(--radius-card)] border border-border bg-surface-muted/40">
              <summary className="min-h-11 px-3 flex items-center justify-between gap-2 text-sm font-semibold text-foreground cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                Aligner, ranger & grouper
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-muted" aria-hidden />
              </summary>
              <div className="px-3 pb-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => flipSelection('horizontal')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
                    <FlipHorizontal2 className="w-3.5 h-3.5" aria-hidden /> Miroir H
                  </button>
                  <button type="button" onClick={() => flipSelection('vertical')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
                    <FlipVertical2 className="w-3.5 h-3.5" aria-hidden /> Miroir V
                  </button>
                </div>

                {caps.canAlign ? (<>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([
                        ['left', AlignLeft],
                        ['centerX', AlignCenter],
                        ['right', AlignRight],
                        ['distributeX', BetweenHorizontalStart],
                        ['top', AlignStartVertical],
                        ['centerY', AlignCenterVertical],
                        ['bottom', AlignEndVertical],
                        ['distributeY', BetweenVerticalStart],
                      ] as const).map(([mode, Icon]) => (
                        <button
                          key={mode}
                          type="button"
                          title={alignModeLabels[mode]}
                          aria-label={alignModeLabels[mode]}
                          onClick={() => applyAlign(mode)}
                          className={cn(EDITOR_TOOL_ICON, 'w-full')}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      ))}
                    </div>

                    {/* Actions d'alignement avancées */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => applyAlign('centerRoomX')}
                        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'text-xs')}
                        title="Centrer horizontalement dans la pièce (axe central)"
                      >
                        <Crosshair className="w-3.5 h-3.5" aria-hidden /> Centrer X
                      </button>
                      <button
                        type="button"
                        onClick={() => applyAlign('centerRoomY')}
                        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'text-xs')}
                        title="Centrer verticalement dans la pièce"
                      >
                        <Crosshair className="w-3.5 h-3.5" aria-hidden /> Centrer Y
                      </button>
                      <button
                        type="button"
                        onClick={() => applyAlign('gridTidy')}
                        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'text-xs')}
                        title="Organiser automatiquement en grille rectangulaire ordonnée"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" aria-hidden /> En grille
                      </button>
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={groupSelection} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'flex-1')}>
                        <Group className="w-3.5 h-3.5" aria-hidden /> Grouper
                      </button>
                      <button type="button" onClick={ungroupSelection} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'flex-1')}>
                        <Ungroup className="w-3.5 h-3.5" aria-hidden /> Dégrouper
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => optimizeClearances()}
                      className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'w-full mt-1.5')}
                      title="Optimiser les espacements réels et séparer le mobilier trop proche"
                    >
                      <MoveHorizontal className="w-3.5 h-3.5" aria-hidden /> Optimiser les espacements
                    </button>
                  </>) : (
                  <Gate allowed={false} need={{ feature: 'canAlign' }}>
                    <button type="button" className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
                      Aligner & répartir
                    </button>
                  </Gate>
                )}
              </div>
            </details>

            <details open className="rounded-[var(--radius-card)] border border-border bg-surface-muted/40">
              <summary className="min-h-11 px-3 flex items-center justify-between gap-2 text-sm font-semibold text-foreground cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                Style, échelle & rotation par lot
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-muted" aria-hidden />
              </summary>
              <div className="px-3 pb-3 space-y-3">
                {/* Nuancier rapide d'harmonies événementielles */}
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-muted">Palette rapide</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {QUICK_PALETTE.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() => {
                          setGroupStyleColor(p.hex);
                          updateBlueprint(
                            applyStyleToSelection(blueprint, selection, {
                              tableColor: p.hex,
                              color: p.hex,
                            }),
                            { message: `Couleur ${p.name} appliquée`, kind: 'edit' },
                          );
                        }}
                        className="flex items-center gap-1.5 min-h-11 px-2.5 py-1.5 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-xs font-semibold truncate transition"
                        title={p.name}
                      >
                        <span
                          className="size-4 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: p.hex }}
                        />
                        <span className="truncate text-xs">{p.name.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Couleur personnalisée */}
                <label className="flex items-center gap-2 text-xs">
                  <span className="text-muted font-semibold">Couleur personnalisée</span>
                  <input
                    type="color"
                    value={groupStyleColor}
                    onChange={(e) => setGroupStyleColor(e.target.value)}
                    className="min-h-11 min-w-11 rounded border border-border cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      updateBlueprint(
                        applyStyleToSelection(blueprint, selection, {
                          tableColor: groupStyleColor,
                          color: groupStyleColor,
                        }),
                        { message: 'Style appliqué à la sélection', kind: 'edit' },
                      );
                    }}
                    className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY, 'flex-1')}
                  >
                    Appliquer
                  </button>
                </label>

                {/* Ajustement groupé d'échelle et de rotation fine */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-muted">Échelle par lot</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateBlueprint(
                            applyStyleToSelection(blueprint, selection, { scaleDelta: 1.1 }),
                            { message: 'Échelle +10%', kind: 'edit' },
                          )
                        }
                        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'flex-1 text-xs')}
                      >
                        +10%
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateBlueprint(
                            applyStyleToSelection(blueprint, selection, { scaleDelta: 0.9 }),
                            { message: 'Échelle -10%', kind: 'edit' },
                          )
                        }
                        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'flex-1 text-xs')}
                      >
                        -10%
                      </button>
                    </div>
                  </div>

                </div>

                {/* Rotation groupée & Orientation intelligente du lot */}
                <div className="pt-2 border-t border-border">
                  <ElementRotationControls
                    rotation={0}
                    onChange={(rot, msg) =>
                      updateBlueprint(
                        applyStyleToSelection(blueprint, selection, { rotation: rot }),
                        { message: msg || `Lot orienté à ${rot}°`, kind: 'edit' },
                      )
                    }
                    onDelta={(delta, msg) =>
                      updateBlueprint(
                        rotateLayoutSelection(blueprint, expandSelectionWithGroups(blueprint, selection), delta),
                        { message: msg || `Lot tourné de ${delta}°`, kind: 'edit' },
                      )
                    }
                    onSmartOrient={(target, msg) =>
                      updateBlueprint(
                        orientSelectionTowards(blueprint, expandSelectionWithGroups(blueprint, selection), target),
                        { message: msg, kind: 'edit' },
                      )
                    }
                    isMulti={true}
                    title="Rotation groupée du lot"
                  />
                </div>

                {/* Déplacer le groupe avec les touches fléchées */}
                <div className="pt-2 border-t border-border">
                  <p className={EDITOR_HEADING}>Déplacer le groupe</p>
                  <div className="grid grid-cols-3 gap-1 place-items-center max-w-[140px] mx-auto">
                    <span />
                    <button type="button" aria-label="Déplacer le groupe vers le haut" onClick={() => updateBlueprint(moveLayoutSelectionByDelta(blueprint, selection, 0, -3), { message: 'Groupe déplacé ↑', kind: 'edit' })} className={EDITOR_TOOL_ICON}><ArrowUp className="w-4 h-4" aria-hidden /></button>
                    <span />
                    <button type="button" aria-label="Déplacer le groupe vers la gauche" onClick={() => updateBlueprint(moveLayoutSelectionByDelta(blueprint, selection, -3, 0), { message: 'Groupe déplacé ←', kind: 'edit' })} className={EDITOR_TOOL_ICON}><ArrowLeft className="w-4 h-4" aria-hidden /></button>
                    <button type="button" aria-label="Déplacer le groupe vers le bas" onClick={() => updateBlueprint(moveLayoutSelectionByDelta(blueprint, selection, 0, 3), { message: 'Groupe déplacé ↓', kind: 'edit' })} className={EDITOR_TOOL_ICON}><ArrowDown className="w-4 h-4" aria-hidden /></button>
                    <button type="button" aria-label="Déplacer le groupe vers la droite" onClick={() => updateBlueprint(moveLayoutSelectionByDelta(blueprint, selection, 3, 0), { message: 'Groupe déplacé →', kind: 'edit' })} className={EDITOR_TOOL_ICON}><ArrowRight className="w-4 h-4" aria-hidden /></button>
                  </div>
                </div>

                <div className="flex gap-2 pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={() => updateBlueprint(applyStyleToSelection(blueprint, selection, { locked: true }), { message: 'Groupe verrouillé', kind: 'edit' })}
                    className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'flex-1')}
                  >
                    <Lock className="w-3.5 h-3.5" aria-hidden /> Verrouiller
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBlueprint(applyStyleToSelection(blueprint, selection, { locked: false }), { message: 'Groupe déverrouillé', kind: 'edit' })}
                    className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'flex-1')}
                  >
                    <Unlock className="w-3.5 h-3.5" aria-hidden /> Déverrouiller
                  </button>
                </div>
              </div>
            </details>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (!selected) {
      return (
        <div className="space-y-4">
          <section aria-labelledby="editor-create-heading" className="rounded-[var(--radius-card)] border border-border bg-surface p-3 space-y-2.5 shadow-sm">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="editor-create-heading" className="text-sm font-semibold text-foreground">Créer le plan</h3>
              <span className="text-xs text-muted">Annulable<span className="pointer-coarse:hidden"> (Ctrl+Z)</span></span>
            </div>
            {canOpenStudio ? (
              <button
                type="button"
                disabled={aiPlanReading}
                onClick={() => setStudioOpen(true)}
                className="w-full flex items-start gap-3 text-left p-3 rounded-[var(--radius-card)] border border-primary/50 bg-primary/10 hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
              >
                <span className="w-9 h-9 rounded-[var(--radius-button)] bg-primary-solid text-primary-foreground flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-foreground">Composer avec l’IA</span>
                  <span className="block text-sm text-muted leading-snug mt-0.5">
                    Décrivez l’événement ou ajoutez une photo : l’IA pose tables, scène et décor.
                  </span>
                </span>
              </button>
            ) : null}
            <div className="grid grid-cols-3 gap-2">
              {!isRoomBlocked ? <Gate allowed={caps.canPlanFromPhoto} need={{ feature: 'canPlanFromPhoto' }}><button
                  type="button"
                  aria-pressed={planPath === 'photo'}
                  disabled={aiPlanReading}
                  onClick={() => {
                    setPlanPath('photo');
                    setSelection([]);
                    if (!lastPlanPhotoUrl) aiPlanFileRef.current?.click();
                  }}
                  className={cn(EDITOR_PICK, 'items-center justify-center gap-1 text-center', planPath === 'photo' && 'border-primary/50 bg-primary/5')}
                >
                  <ImagePlus className="w-4 h-4 text-primary-solid" aria-hidden />
                  <span className="text-xs font-semibold text-foreground leading-tight">Depuis une photo</span>
                </button></Gate> : null}
              <Gate allowed={caps.canTemplates} need={{ feature: 'canTemplates' }}><button
                  type="button"
                  onClick={() => {
                    setTemplatesOpen(true);
                    setMobilePane('tools');
                    window.requestAnimationFrame(() => scrollToElementId('editor-templates'));
                  }}
                  className={cn(EDITOR_PICK, 'items-center justify-center gap-1 text-center')}
                >
                  <LayoutTemplate className="w-4 h-4 text-primary-solid" aria-hidden />
                  <span className="text-xs font-semibold text-foreground leading-tight">Un modèle</span>
                </button></Gate>
              <button
                type="button"
                aria-pressed={planPath === 'manual' && toolbarGroup === 'furniture'}
                onClick={() => {
                  setPlanPath('manual');
                  setSelection([]);
                  setToolbarGroup('furniture');
                  setMobilePane('tools');
                }}
                className={cn(EDITOR_PICK, 'items-center justify-center gap-1 text-center')}
              >
                <Pencil className="w-4 h-4 text-primary-solid" aria-hidden />
                <span className="text-xs font-semibold text-foreground leading-tight">À la main</span>
              </button>
            </div>
            {planPath === 'photo' && caps.canPlanFromPhoto && !isRoomBlocked ? (
            <div
              id="plan-import-ia"
              aria-busy={aiPlanReading || undefined}
              className="space-y-2 rounded-[var(--radius-card)] border border-primary/40 bg-primary/5 p-3"
            >
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden />
                Reproduire la salle depuis une photo
              </p>
              <p className="text-sm leading-snug text-muted">
                L’IA relève le mobilier visible et le pose sur le plan. JPEG, PNG ou WebP, 8 Mo max, {AI_ROOM_PLAN_TOKEN_COST} jetons. Vérifiez les positions ensuite.
              </p>
              <label className="block space-y-1">
                <span className="text-sm font-medium text-foreground">Contexte (optionnel)</span>
                <textarea
                  value={aiPlanBrief}
                  onChange={(event) => setAiPlanBrief(event.target.value)}
                  disabled={readOnly || aiPlanReading}
                  rows={2}
                  maxLength={400}
                  placeholder="Mariage, 80 convives, piste au centre…"
                  className={cn(EDITOR_FIELD, 'resize-y')}
                />
              </label>
              {aiPlanReading ? (
                <p role="status" aria-live="polite" className="text-sm text-foreground">
                  Lecture du plan en cours…
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={readOnly || aiPlanReading}
                  aria-busy={aiPlanReading || undefined}
                  onClick={() => {
                    if (lastPlanPhotoUrl) {
                      void readRoomPlanWithAi();
                      return;
                    }
                    aiPlanFileRef.current?.click();
                  }}
                  className={cn(EDITOR_PANEL_BTN, 'bg-primary-solid text-primary-foreground border-transparent hover:bg-primary-solid-hover')}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden />
                  {aiPlanReading
                    ? 'Lecture en cours…'
                    : lastPlanPhotoUrl
                      ? 'Relire la dernière photo'
                      : 'Choisir une photo de la salle'}
                </button>
                {retryPlanPhoto && aiPlanError ? (
                  <button
                    type="button"
                    disabled={readOnly || aiPlanReading}
                    onClick={() => void readRoomPlanWithAi(retryPlanPhoto)}
                    className={cn(EDITOR_PANEL_BTN, 'bg-surface border-border text-foreground')}
                  >
                    Réessayer
                  </button>
                ) : null}
                {lastPlanPhotoUrl ? (
                  <button
                    type="button"
                    disabled={readOnly || aiPlanReading}
                    onClick={() => aiPlanFileRef.current?.click()}
                    className={cn(EDITOR_PANEL_BTN, 'bg-surface border-border text-foreground')}
                  >
                    Autre photo
                  </button>
                ) : null}
              </div>
              {aiPlanError ? <Alert variant="error">{aiPlanError}</Alert> : null}
              {videoImport ? (
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => setVideoReviewOpen(true)}
                  className={cn(EDITOR_PANEL_BTN, 'bg-surface border-border text-foreground')}
                >
                  Revoir ce que l’IA a vu
                </button>
              ) : null}
              {aiPlanWarnings.length > 0 ? (
                <Alert variant="warning" title="À vérifier">
                  <ul className="list-disc pl-4 space-y-1 text-sm">
                    {aiPlanWarnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </Alert>
              ) : null}
            </div>
            ) : null}
            {!caps.canPlanFromPhoto ? (
              <p className="text-xs text-muted">
                L’IA n’est pas incluse dans ce forfait.{' '}
                <a href="/dashboard/billing" className="font-semibold text-primary-solid hover:underline">Voir les forfaits</a>
              </p>
            ) : null}
          </section>
          {!caps.canThemes ? (
            <LockedSectionCard
              title="Thèmes, murs & sols"
              planLabel={describeEditorUpsell('Thèmes', { feature: 'canThemes' }, parsedEditorLevel).planLabel}
              description={`Ambiances complètes, matières des murs et du sol, éclairage. Votre forfait actuel (${caps.label}) : ${caps.description}`}
            />
          ) : (
            <div className="border border-border rounded-[var(--radius-card)] bg-surface overflow-hidden shadow-sm">
              <button
                type="button"
                aria-expanded={accordion === 'murs-sols'}
                aria-controls="editor-panel-murs-sols"
                data-tour="acc-ambience"
                className={cn("w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition-colors", accordion === 'murs-sols' ? 'bg-surface-muted text-foreground' : 'bg-surface text-muted hover:bg-surface-muted/50 hover:text-foreground')}
                onClick={() => setAccordion(accordion === 'murs-sols' ? '' : 'murs-sols')}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4" aria-hidden /> Environnement & Thèmes
                </span>
                <DiscloseChevron open={accordion === 'murs-sols'} />
              </button>
              
              {accordion === 'murs-sols' && (
                <div id="editor-panel-murs-sols" className="p-4 bg-surface space-y-5 border-t border-border">
                  <div className="space-y-3">
                    <p className="text-sm font-semibold text-foreground flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Thème de la salle</p>
                <label className="flex items-center gap-2 min-h-11 text-sm text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepThemeFloor}
                    onChange={(e) => setKeepThemeFloor(e.target.checked)}
                    className="rounded border-border size-4"
                  />
                  Conserver le sol actuel en changeant de thème
                </label>
                <div className="space-y-4">
                  {themesByCategory.map(({ category, label, themes }) => (
                    <div key={category} className="space-y-2">
                      <p className="text-sm font-semibold text-foreground">{label}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {themes.map((theme) => (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => applyTheme(theme.id)}
                            className={cn(
                              'text-left min-h-11 py-2.5 px-2.5 rounded-[var(--radius-button)] border text-sm font-medium transition-colors overflow-hidden',
                              blueprint.metadata.roomThemeId === theme.id || (!blueprint.metadata.roomThemeId && theme.id === 'classic')
                                ? 'bg-primary/10 border-primary/50 text-primary ring-1 ring-primary/20'
                                : 'border-border text-muted hover:bg-surface-muted',
                            )}
                          >
                            <span
                              className="block h-8 rounded-[var(--radius-button)] mb-1.5 border border-black/5"
                              style={{
                                background: `${theme.canvasPattern ? `${theme.canvasPattern}, ` : ''}${theme.canvasBackground}`,
                              }}
                            />
                            <span className="flex items-center gap-1.5">
                              <span className="w-3 h-3 rounded-full border shrink-0" style={{ background: theme.accentColor, borderColor: theme.roomOutline.stroke }} />
                              {theme.name}
                              {theme.isCustom && <span className="text-xs text-primary font-normal">perso.</span>}
                            </span>
                            <span className="font-normal text-muted block mt-0.5 line-clamp-1">{theme.description}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <Gate allowed={caps.canCustomTheme} need={{ feature: 'canCustomTheme' }}><CustomRoomThemePanel
                    blueprint={blueprint}
                    onChange={(next) => updateBlueprint(next)}
                    onApplyTheme={(id) => applyTheme(id as RoomThemeId)}
                    activeThemeId={blueprint.metadata.roomThemeId}
                  /></Gate>
                  </div>
                  <div className="space-y-3 pt-4 border-t border-border/50">
                    <p className="text-sm font-semibold text-foreground flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> Ambiances complètes
                    </p>
                    <p className="text-sm text-muted leading-snug">
                      Applique murs, sol, thème et style de chaises / tables en un clic.
                    </p>
                    <AmbienceRulesList rules={describeAmbienceRules(blueprint)} />
                    <Input
                      type="search"
                      label="Rechercher une ambiance"
                      value={ambiencePresetQuery}
                      onChange={(e) => setAmbiencePresetQuery(e.target.value)}
                      placeholder="Mariage, industriel…"
                      leftIcon={<Search className="w-4 h-4" />}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
                      {filteredAmbiencePresets.map((preset) => (
                        <RoomAmbienceCard
                          key={preset.id}
                          preset={preset}
                          active={activeAmbienceId === preset.id}
                          onClick={() => applyAmbience(preset)}
                          onPreview={() => setAmbiencePreviewPreset(preset)}
                        />
                      ))}
                      {filteredAmbiencePresets.length === 0 ? (
                        <p className="text-sm text-muted col-span-full py-2">Aucun preset ne correspond à votre recherche.</p>
                      ) : null}
                    </div>
                    <div className="rounded-[var(--radius-button)] border border-dashed border-border p-2.5 space-y-2">
                      <p className="text-sm font-semibold text-foreground flex items-center gap-1">
                        <BookmarkPlus className="w-3.5 h-3.5" /> Mes ambiances
                      </p>
                      <div className="flex gap-1.5 flex-wrap items-end">
                        <div className="flex-1 min-w-[10rem]">
                          <Input
                            label="Nom de l’ambiance"
                            value={customAmbienceName}
                            onChange={(e) => setCustomAmbienceName(e.target.value)}
                            placeholder="Nom de l’ambiance…"
                            maxLength={48}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!customAmbienceName.trim()}
                          onClick={() => {
                            const trimmed = customAmbienceName.trim();
                            if (!trimmed) return;
                            const next = saveCustomAmbienceToBlueprint(blueprint, trimmed);
                            updateBlueprint(next, { message: `Ambiance enregistrée : ${trimmed}`, kind: 'settings' });
                            setCustomAmbienceName('');
                          }}
                          className={cn(EDITOR_PANEL_BTN, 'border-primary/30 bg-primary/5 text-primary')}
                        >
                          Enregistrer
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadAmbienceExport(blueprint.metadata.customAmbiences ?? [], 'ambiances-salle.json')}
                          disabled={(blueprint.metadata.customAmbiences?.length ?? 0) === 0}
                          className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
                        >
                          <Download className="w-3.5 h-3.5" /> Export
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAmbienceImportTarget('room');
                            ambienceImportRef.current?.click();
                          }}
                          className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
                        >
                          <Upload className="w-3.5 h-3.5" /> Import
                        </button>
                      </div>
                      {(blueprint.metadata.customAmbiences?.length ?? 0) > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-0.5">
                          {blueprint.metadata.customAmbiences!.map((saved) => (
                            <div key={saved.id} className="min-w-0 space-y-1.5">
                              <RoomAmbienceCard
                                preset={saved.preset}
                                active={activeAmbienceId === saved.id}
                                onClick={() => applyAmbience(saved.preset)}
                                onPreview={() => setAmbiencePreviewPreset(saved.preset)}
                              />
                              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Actions pour ${saved.name}`}>
                              {tenant?.id ? (
                                <button
                                  type="button"
                                  title="Publier pour l’équipe"
                                  aria-label="Publier pour l’équipe"
                                  onClick={() => {
                                    void publishOrgAmbience(saved).then((row) => {
                                      if (!row) return;
                                      setOrgAmbiences((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
                                      updateBlueprint(blueprint, { message: `Publié pour l’équipe : ${saved.name}`, kind: 'settings' });
                                    });
                                  }}
                                  className={EDITOR_CARD_ACTION}
                                >
                                  <Building2 className="w-3.5 h-3.5" aria-hidden />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                title="Copier le lien de partage"
                                aria-label="Copier le lien de partage"
                                onClick={() => {
                                  void copyAmbienceShareLink(saved).then((ok) => {
                                    updateBlueprint(blueprint, {
                                      message: ok ? `Lien copié : ${saved.name}` : 'Impossible de copier le lien',
                                      kind: 'settings',
                                    });
                                  });
                                }}
                                className={EDITOR_CARD_ACTION}
                              >
                                <Link2 className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                title="Ajouter à la bibliothèque globale"
                                aria-label="Ajouter à la bibliothèque globale"
                                onClick={() => {
                                  setAmbienceLibrary(addAmbienceToLibrary(saved));
                                }}
                                className={EDITOR_CARD_ACTION}
                              >
                                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                title="Supprimer"
                                aria-label={`Supprimer ${saved.name}`}
                                onClick={() => {
                                  const next = deleteCustomAmbienceFromBlueprint(blueprint, saved.id);
                                  updateBlueprint(next, { message: `Ambiance supprimée : ${saved.name}`, kind: 'settings' });
                                }}
                                className={cn(EDITOR_CARD_ACTION, 'hover:text-rose-700')}
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={EDITOR_HINT}>Enregistrez la configuration actuelle (murs, sol, chaises, éclairage).</p>
                      )}
                    </div>
                    <div className="rounded-[var(--radius-button)] border border-border bg-surface-muted/40 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className={EDITOR_HEADING}>
                          <Layers className="w-3.5 h-3.5" /> Bibliothèque globale
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            void captureAmbienceForLibrary(customAmbienceName);
                            if (!customAmbienceName.trim()) setCustomAmbienceName('');
                          }}
                          className={cn(EDITOR_PANEL_BTN, 'border-primary/30 bg-primary/5 text-primary')}
                        >
                          <Copy className="w-3 h-3" /> Capturer la salle
                        </button>
                        {user ? (
                          <button
                            type="button"
                            disabled={ambienceCloudSyncing}
                            onClick={() => void syncCloudLibrary()}
                            className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
                          >
                            <Cloud className={`w-3 h-3 ${ambienceCloudSyncing ? 'animate-pulse' : ''}`} />
                            {ambienceCloudSyncing ? 'Sync…' : 'Sync cloud'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => downloadAmbienceExport(ambienceLibrary)}
                          disabled={ambienceLibrary.length === 0}
                          className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
                        >
                          <Download className="w-3 h-3" /> Export
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAmbienceImportTarget('library');
                            ambienceImportRef.current?.click();
                          }}
                          className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
                        >
                          <Upload className="w-3 h-3" /> Import
                        </button>
                      </div>
                      <p className={EDITOR_HINT}>
                        {user
                          ? 'Synchronisée avec votre compte et disponible sur tous vos appareils.'
                          : 'Stockage local navigateur — connectez-vous pour la sync cloud.'}
                      </p>
                      {ambienceLibrary.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                          {ambienceLibrary.map((saved) => (
                            <div key={saved.id} className="min-w-0 space-y-1.5">
                              <RoomAmbienceCard
                                preset={saved.preset}
                                active={activeAmbienceId === saved.id}
                                onClick={() => applyAmbience(saved.preset)}
                                onPreview={() => setAmbiencePreviewPreset(saved.preset)}
                              />
                              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Actions pour ${saved.name}`}>
                              <button
                                type="button"
                                title="Copier le lien de partage"
                                aria-label="Copier le lien de partage"
                                onClick={() => {
                                  void copyAmbienceShareLink(saved).then((ok) => {
                                    updateBlueprint(blueprint, {
                                      message: ok ? `Lien copié : ${saved.name}` : 'Impossible de copier le lien',
                                      kind: 'settings',
                                    });
                                  });
                                }}
                                className={EDITOR_CARD_ACTION}
                              >
                                <Link2 className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                title="Importer dans cette salle"
                                aria-label="Importer dans cette salle"
                                onClick={() => {
                                  const next = importCustomAmbiencesToBlueprint(blueprint, [saved], 'merge');
                                  updateBlueprint(next, { message: `Ambiance ajoutée à la salle : ${saved.name}`, kind: 'settings' });
                                }}
                                className={EDITOR_CARD_ACTION}
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                title="Supprimer de la bibliothèque"
                                aria-label={`Supprimer ${saved.name} de la bibliothèque`}
                                onClick={() => {
                                  void (async () => {
                                    if (isCloudAmbienceId(saved.id)) {
                                      try { await deleteCloudAmbience(saved.id); } catch { /* ignore */ }
                                    }
                                    setAmbienceLibrary(removeAmbienceFromLibrary(saved.id));
                                  })();
                                }}
                                className={cn(EDITOR_CARD_ACTION, 'hover:text-rose-700')}
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={EDITOR_HINT}>Aucune ambiance globale pour l’instant.</p>
                      )}
                      <input
                        ref={ambienceImportRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void handleAmbienceFileImport(file);
                        }}
                      />
                    </div>
                    {tenant?.id ? (
                      <div className="rounded-[var(--radius-button)] border border-border bg-surface-muted/40 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-foreground flex items-center gap-1">
                            <Building2 className="w-3 h-3" /> Bibliothèque organisation
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const name = customAmbienceName.trim() || 'Ambiance équipe';
                              const preset = captureRoomAmbienceFromBlueprint(blueprint, `org-${Date.now().toString(36)}`, name);
                              void publishBlueprintAmbienceToOrg(name, preset).then((row) => {
                                if (!row) return;
                                setOrgAmbiences((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
                                updateBlueprint(blueprint, { message: `Ambiance publiée pour l’équipe : ${name}`, kind: 'settings' });
                                if (!customAmbienceName.trim()) setCustomAmbienceName('');
                              });
                            }}
                            className={cn(EDITOR_PANEL_BTN, 'border-primary/30 bg-surface text-primary')}
                          >
                            <Building2 className="w-3 h-3" /> Publier pour l’équipe
                          </button>
                        </div>
                        <p className={EDITOR_HINT}>
                          Partagée avec tous les membres de votre organisation.
                        </p>
                        {orgAmbiences.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                            {orgAmbiences.map((saved) => (
                              <div key={saved.id} className="min-w-0 space-y-1.5">
                                <RoomAmbienceCard
                                  preset={saved.preset}
                                  active={activeAmbienceId === saved.id}
                                  authorName={saved.authorName}
                                  onClick={() => applyAmbience(saved.preset)}
                                  onPreview={() => setAmbiencePreviewPreset(saved.preset)}
                                />
                                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Actions pour ${saved.name}`}>
                                <button
                                  type="button"
                                  title="Supprimer (équipe)"
                                  aria-label={`Supprimer ${saved.name} (équipe)`}
                                  onClick={() => {
                                    void deleteOrgAmbience(saved.id)
                                      .then(() => setOrgAmbiences((prev) => prev.filter((item) => item.id !== saved.id)))
                                      .catch(() => updateBlueprint(blueprint, { message: 'Suppression non autorisée', kind: 'settings' }));
                                  }}
                                  className={cn(EDITOR_CARD_ACTION, 'hover:text-rose-700')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden />
                                </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className={EDITOR_HINT}>Aucune ambiance partagée par l’équipe.</p>
                        )}
                      </div>
                    ) : null}
                    {(blueprint.metadata.ambienceHistory?.length ?? 0) > 0 ? (
                      <div className="rounded-[var(--radius-button)] border border-border/70 p-2.5 space-y-2">
                        <p className={EDITOR_HEADING}>
                          <History className="w-3.5 h-3.5" /> Historique récent
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {blueprint.metadata.ambienceHistory!.map((entry) => (
                            <button
                              key={entry.id}
                              type="button"
                              disabled={!entry.preset}
                              onClick={() => entry.preset && applyAmbience(entry.preset)}
                              className={cn(EDITOR_CHIP, 'border-border bg-surface text-foreground hover:border-primary/40 disabled:opacity-40')}
                              title={new Date(entry.appliedAt).toLocaleString('fr-FR')}
                            >
                              {entry.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <div className="space-y-3 pt-4 border-t border-border/50">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-foreground flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5" /> Sol de la salle
                      </p>
                      <span className="text-xs text-muted">
                        {displayedFloors.length} sol{displayedFloors.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <SurfaceRulesNotice
                      rules={floorSurfaceRules}
                      title="À savoir pour le sol"
                      onAction={handleSurfaceRuleAction}
                    />

                    {/* Filtres par catégories de sols */}
                    <div className="flex flex-wrap gap-1">
                      {FLOOR_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setFloorCategory(cat.id)}
                          className={cn(
                            'min-h-11 px-2.5 py-1 text-xs rounded-full border font-medium transition-colors',
                            floorCategory === cat.id
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-surface-muted/60 text-muted border-border hover:bg-surface-muted hover:text-foreground',
                          )}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    {/* Champ de recherche de sol */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Rechercher un sol (bois, marbre, led, travertin...)"
                        value={floorSearch}
                        onChange={(e) => setFloorSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-[var(--radius-button)] border border-border bg-background text-foreground placeholder:text-muted/60 focus:outline-none focus:ring-1 focus:ring-primary min-h-11"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[380px] overflow-y-auto pr-1">
                      {displayedFloors.map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setFloorType(type)}
                          className={cn(
                            'min-h-11 py-2 px-2 rounded-[var(--radius-button)] border text-sm font-medium transition-colors overflow-hidden text-left',
                            effectiveFloorType === type && !blueprint.metadata.floorImageUrl
                              ? 'bg-primary/10 border-primary/50 text-primary ring-1 ring-primary/20'
                              : 'border-border text-muted hover:bg-surface-muted',
                          )}
                        >
                          <span
                            className="block h-9 rounded mb-1 border border-black/10 shadow-inner"
                            style={resolveFloorStyle(type, undefined, activeTheme.accentColor)}
                          />
                          <span className="line-clamp-1 text-xs font-semibold">{floorTypeLabels[type]}</span>
                        </button>
                      ))}
                    </div>
                <div className="space-y-2 pt-2" data-tour="floor-tint">
                  <p className="text-sm font-semibold text-foreground flex items-center gap-1"><Palette className="w-3.5 h-3.5" /> Teinte / couleur du sol</p>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {['#ffffff', '#f5f0e8', '#e8d5a3', '#d4a574', '#a16207', '#78716c', '#1e3a5f', '#166534', '#7f1d1d', '#312e81'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        title={c}
                        onClick={() => updateBlueprint({
                          ...blueprint,
                          metadata: { ...blueprint.metadata, floorColor: c === '#ffffff' ? undefined : c },
                        }, { message: 'Teinte de sol', kind: 'settings' })}
                        className={`min-h-11 min-w-11 rounded-full border-2 shrink-0 ${(blueprint.metadata.floorColor ?? '#ffffff') === c ? 'border-primary ring-2 ring-primary/30' : 'border-border'}`}
                        style={{ background: c }}
                      />
                    ))}
                    <input
                      type="color"
                      value={blueprint.metadata.floorColor ?? '#f5f0e8'}
                      onChange={(e) => updateBlueprint({
                        ...blueprint,
                        metadata: { ...blueprint.metadata, floorColor: e.target.value },
                      }, { message: 'Couleur de sol personnalisée', kind: 'settings' })}
                      aria-label="Couleur de sol personnalisée"
                      className="min-h-11 min-w-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                    />
                  </div>
                </div>
                <div className="space-y-2 pt-3 border-t border-border/50" data-tour="wall-paint">
                  <p className={EDITOR_HEADING}><BrickWall className="w-3 h-3" /> Peinture murs (globale)</p>
                  <SurfaceRulesNotice
                    rules={wallSurfaceRules}
                    title="À savoir pour les murs"
                    onAction={handleSurfaceRuleAction}
                  />
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {['#e8e4df', '#f8fafc', '#d6d3d1', '#b4533c', '#8b6914', '#78716c', '#1e3a5f', '#fef3c7'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateBlueprint({
                          ...blueprint,
                          metadata: { ...blueprint.metadata, wallPaintColor: c },
                          walls: (blueprint.walls ?? []).map((w) => ({ ...w, color: c })),
                        }, { message: 'Peinture des murs', kind: 'settings' })}
                        className={`min-h-11 min-w-11 rounded-full border-2 ${(blueprint.metadata.wallPaintColor ?? '') === c ? 'border-primary ring-2 ring-primary/30' : 'border-border'}`}
                        style={{ background: c }}
                      />
                    ))}
                    <input
                      type="color"
                      value={blueprint.metadata.wallPaintColor ?? '#e8e4df'}
                      onChange={(e) => updateBlueprint({
                        ...blueprint,
                        metadata: { ...blueprint.metadata, wallPaintColor: e.target.value },
                        walls: (blueprint.walls ?? []).map((w) => ({ ...w, color: e.target.value })),
                      }, { message: 'Couleur mur personnalisée', kind: 'settings' })}
                      aria-label="Couleur des murs personnalisée"
                      className="min-h-11 min-w-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                    />
                  </div>
                </div>
                <div className="space-y-3 pt-3 border-t border-border/50">
                  {openSpace ? (
                    <div>
                      <p className={EDITOR_HEADING}>Plein air & éclairage</p>
                      <p className={EDITOR_HINT}>
                        Espace ouvert : pas de murs ni de toit, les réglages portent sur les éléments posés dans la salle.
                        Pour ajouter des murs, utilisez « Plein air · ajouter des murs » dans Affichage.
                      </p>
                    </div>
                  ) : (
                    <>
                  <div>
                    <p className={EDITOR_HEADING}>Toit, murs & éclairage</p>
                    <p className={EDITOR_HINT}>Masquez l’enveloppe pour placer le mobilier ; les murs restent enregistrés.</p>
                  </div>
                  <label className="flex items-center gap-2 min-h-11 text-sm font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={roofVisible}
                      onChange={() => toggleRoofVisible()}
                      className="rounded border-border size-4"
                    />
                    Afficher le toit / plafond
                  </label>
                  <label className="flex items-center gap-2 min-h-11 text-sm font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wallsVisible}
                      onChange={() => toggleWallsVisible()}
                      className="rounded border-border size-4"
                    />
                    Afficher les murs
                  </label>
                  {wallsVisible && !roofVisible ? (
                    <label className="flex items-center gap-2 min-h-11 text-sm font-semibold text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={blueprint.metadata.openSky === true}
                        onChange={(e) => updateBlueprint({
                          ...blueprint,
                          metadata: { ...blueprint.metadata, openSky: e.target.checked || undefined },
                        }, { message: e.target.checked ? 'Cour à ciel ouvert' : 'Salle fermée par un plafond', kind: 'settings' })}
                        className="rounded border-border size-4"
                      />
                      À ciel ouvert (cour, terrasse)
                    </label>
                  ) : null}
                  {roofVisible && (
                    <div className="grid grid-cols-2 gap-3 pl-1">
                      <div className="col-span-2 space-y-1.5">
                        <span className="text-xs font-semibold text-foreground">Style de toit</span>
                        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Style de toit">
                          {(Object.keys(roofStyleLabels) as RoofStyle[]).map((style) => {
                            const active = (blueprint.metadata.roofStyle ?? 'flat') === style;
                            return (
                              <button
                                key={style}
                                type="button"
                                aria-pressed={active}
                                onClick={() => updateBlueprint({
                                  ...blueprint,
                                  metadata: { ...blueprint.metadata, roofStyle: style },
                                }, { message: `Toit : ${roofStyleLabels[style]}`, kind: 'settings' })}
                                className={cn(
                                  'min-h-11 rounded-[var(--radius-button)] border px-2 py-1.5 text-left text-xs font-semibold leading-snug transition-colors',
                                  active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-foreground hover:border-primary/40',
                                )}
                              >
                                {roofStyleLabels[style]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="col-span-2 space-y-1.5">
                        <span className="text-xs font-semibold text-foreground">Matière et teinte</span>
                        <div className="flex flex-wrap gap-1.5">
                          {ROOF_COLOR_PRESETS.map((p) => {
                            const active = (blueprint.metadata.roofColor ?? '#d6d3d1').toLowerCase() === p.color;
                            return (
                              <button
                                key={p.color}
                                type="button"
                                title={p.label}
                                aria-label={p.label}
                                aria-pressed={active}
                                onClick={() => updateBlueprint({
                                  ...blueprint,
                                  metadata: { ...blueprint.metadata, roofColor: p.color },
                                }, { message: `Toit : ${p.label}`, kind: 'settings' })}
                                className={cn('inline-flex h-11 w-11 items-center justify-center rounded-full border-2', active ? 'border-primary' : 'border-transparent')}
                              >
                                <span className="h-7 w-7 rounded-full border border-black/10" style={{ background: p.color }} />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-foreground">Autre teinte</span>
                        <input
                          type="color"
                          value={blueprint.metadata.roofColor ?? '#d6d3d1'}
                          onChange={(e) => updateBlueprint({
                            ...blueprint,
                            metadata: { ...blueprint.metadata, roofColor: e.target.value },
                          }, { message: 'Couleur du toit', kind: 'settings' })}
                          className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-foreground">Opacité {(Math.round((blueprint.metadata.roofOpacity ?? 0.45) * 100))}%</span>
                        <input
                          type="range"
                          min={0.15}
                          max={0.95}
                          step={0.05}
                          value={blueprint.metadata.roofOpacity ?? 0.45}
                          onChange={(e) => updateBlueprint({
                            ...blueprint,
                            metadata: { ...blueprint.metadata, roofOpacity: parseFloat(e.target.value) },
                          })}
                          className="w-full accent-primary"
                        />
                      </label>
                    </div>
                  )}
                    </>
                  )}

{!openSpace ? (
                  <div className="space-y-2 rounded-[var(--radius-button)] border border-border bg-surface-muted/40 p-2.5">
                    <label className="flex items-center gap-2 min-h-11 text-sm font-semibold text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={blueprint.metadata.showChandeliers === true}
                        onChange={(e) => updateBlueprint({
                          ...blueprint,
                          metadata: {
                            ...blueprint.metadata,
                            showChandeliers: e.target.checked,
                            ...(e.target.checked && !blueprint.metadata.showRoof ? { showRoof: true } : {}),
                          },
                        }, { message: e.target.checked ? 'Lustres activés' : 'Lustres masqués', kind: 'settings' })}
                        className="rounded border-border size-4"
                      />
                      Lustres au plafond
                    </label>
                    {placedChandelierCount > 0 ? (
                      <p className={EDITOR_HINT} role="note">
                        {placedChandelierCount === 1 ? 'Un lustre est posé' : `${placedChandelierCount} lustres sont posés`} sur le plan : ce sont eux qui sont affichés.
                        {blueprint.metadata.showChandeliers === true ? ' Les lustres automatiques ci-dessous ne s’ajoutent pas.' : ''}
                      </p>
                    ) : null}
                    {blueprint.metadata.showChandeliers === true ? (
                      <div className="space-y-2">
                        <p className={EDITOR_HEADING}>Type de lustre</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {CHANDELIER_TYPE_ORDER.map((type) => {
                            const active = resolveChandelierType(blueprint.metadata.chandelierType) === type;
                            return (
                              <button
                                key={type}
                                type="button"
                                onClick={() => updateBlueprint({
                                  ...blueprint,
                                  metadata: {
                                    ...blueprint.metadata,
                                    showChandeliers: true,
                                    chandelierType: type,
                                    showRoof: blueprint.metadata.showRoof ?? true,
                                  },
                                }, { message: `Lustre : ${chandelierTypeLabels[type]}`, kind: 'settings' })}
                                className={cn(
                                  'text-left min-h-11 px-3 py-2.5 rounded-[var(--radius-button)] border text-sm font-medium transition-colors',
                                  active
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-border bg-surface text-muted hover:bg-surface-muted',
                                )}
                              >
                                <span className="block font-semibold">{chandelierTypeLabels[type]}</span>
                                <span className="block text-xs opacity-80 font-normal mt-0.5">{chandelierTypeHints[type]}</span>
                              </button>
                            );
                          })}
                        </div>
                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            Nombre : {resolveChandelierCount(blueprint.metadata.chandelierCount, 5)}
                          </span>
                          <input
                            type="range"
                            min={1}
                            max={5}
                            step={1}
                            value={resolveChandelierCount(blueprint.metadata.chandelierCount, 5)}
                            onChange={(e) => updateBlueprint({
                              ...blueprint,
                              metadata: {
                                ...blueprint.metadata,
                                chandelierCount: parseInt(e.target.value, 10) || 3,
                              },
                            }, { message: 'Nombre de lustres', kind: 'settings' })}
                            className="w-full accent-primary"
                          />
                        </label>
                      </div>
                    ) : (
                      <p className={EDITOR_HINT}>Activez pour choisir le style (classique, cristal, moderne…).</p>
                    )}
                  </div>
                  ) : null}

                  <LedShowControls
                    value={blueprint.metadata.ledShow}
                    onChange={(next, message) => updateBlueprint({ ...blueprint, metadata: { ...blueprint.metadata, ledShow: next } }, { message, kind: 'settings' })}
                  />

                  <details className="group rounded-[var(--radius-button)] border border-border bg-surface-muted/30 px-2.5 py-2">
                    <summary className="text-sm font-semibold text-foreground cursor-pointer select-none min-h-11 flex items-center justify-between gap-2 list-none [&::-webkit-details-marker]:hidden">
                      Autre décor (uplights, rideaux…)
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="mt-2 space-y-1.5">
                      {([
                        ['showUplights', 'Uplights muraux'],
                        ['showCurtains', 'Rideaux'],
                        ['showDecorPlants', 'Plantes d’angle'],
                      ] as const).map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={blueprint.metadata[key] === true}
                            onChange={(e) => updateBlueprint({
                              ...blueprint,
                              metadata: { ...blueprint.metadata, [key]: e.target.checked },
                            }, { message: e.target.checked ? `${label} activés` : `${label} masqués`, kind: 'settings' })}
                            className="rounded border-border size-4"
                          />
                          {label}
                        </label>
                      ))}
                      {blueprint.metadata.showCurtains === true ? (
                        <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground">
                          <span className="shrink-0">Teinte</span>
                          <input
                            type="color"
                            value={blueprint.metadata.curtainColor ?? '#7f1d1d'}
                            onChange={(e) => updateBlueprint({
                              ...blueprint,
                              metadata: { ...blueprint.metadata, curtainColor: e.target.value },
                            }, { message: 'Couleur des rideaux', kind: 'settings' })}
                            aria-label="Couleur des rideaux"
                            className="w-14 min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                          />
                        </label>
                      ) : null}
                    </div>
                  </details>
                </div>
                <Gate allowed={caps.canCustomImages} need={{ feature: 'canCustomImages' }}><div className="space-y-3">
                    <div className="text-xs space-y-1">
                      <span className="font-semibold text-muted flex items-center gap-1">
                        <ImagePlus className="w-3.5 h-3.5" /> Repère photo (sol)
                      </span>
                      <p className={EDITOR_HINT}>
                        Affiche le scan sous le mobilier, sans le lire. Pour détecter tables et décor, utilisez « Lire le plan avec l’IA ».
                      </p>
                      <EditorImagePicker
                        label="Repère photo au sol"
                        hasImage={Boolean(blueprint.metadata.floorImageUrl) && blueprint.metadata.floorImageFit === 'cover'}
                        onFile={importRoomPlanImage}
                      />
                    </div>
                    <div className="text-xs space-y-1">
                      <span className="font-semibold text-muted flex items-center gap-1">
                        <ImagePlus className="w-3.5 h-3.5" /> Texture de sol (mosaïque)
                      </span>
                      <EditorImagePicker
                        label="Texture de sol"
                        hasImage={Boolean(blueprint.metadata.floorImageUrl) && blueprint.metadata.floorImageFit !== 'cover'}
                        onFile={setFloorImage}
                      />
                    </div>
                    {blueprint.metadata.floorImageUrl && (
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="text-sm font-medium text-primary">
                          {blueprint.metadata.floorImageFit === 'cover' ? 'Repère photo au sol' : 'Texture tuilée'}
                        </span>
                        <button
                          type="button"
                          className={EDITOR_REMOVE}
                          onClick={() => updateBlueprint({
                            ...blueprint,
                            metadata: {
                              ...blueprint.metadata,
                              floorImageUrl: undefined,
                              floorImageFit: undefined,
                              floorType: activeTheme.defaultFloorType,
                            },
                          }, { message: 'Image de plan / sol retirée', kind: 'settings' })}
                        >
                          Retirer l&apos;image
                        </button>
                      </div>
                    )}
                    {blueprint.metadata.floorImageUrl && blueprint.metadata.floorImageFit !== 'cover' && (
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-foreground">
                          Taille du motif : {(blueprint.metadata.floorImageTileM ?? 3.5).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m
                        </span>
                        <input
                          type="range"
                          min={0.3}
                          max={8}
                          step={0.1}
                          value={blueprint.metadata.floorImageTileM ?? 3.5}
                          onChange={(e) => updateBlueprint({
                            ...blueprint,
                            metadata: { ...blueprint.metadata, floorImageTileM: parseFloat(e.target.value) },
                          })}
                          className="w-full accent-primary"
                          aria-label="Taille réelle d’une répétition de l’image de sol"
                        />
                        <span className={EDITOR_HINT}>
                          Largeur réelle couverte par l’image : 0,6 m pour un carreau de 60 cm, 2 à 3 m pour un parquet.
                        </span>
                      </label>
                    )}
                  </div></Gate>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Accordion bâtiment */}
          <div className="border border-border rounded-[var(--radius-card)] bg-surface overflow-hidden shadow-sm">
            <button
              type="button"
              aria-expanded={accordion === 'batiment'}
              aria-controls="editor-panel-batiment"
                data-tour="acc-building"
              className={cn("w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition-colors", accordion === 'batiment' ? 'bg-surface-muted text-foreground' : 'bg-surface text-muted hover:bg-surface-muted/50 hover:text-foreground')}
              onClick={() => setAccordion(accordion === 'batiment' ? '' : 'batiment')}
            >
              <span className="flex items-center gap-2">
                <Layers className="w-4 h-4" aria-hidden /> Étages & vues
              </span>
              <DiscloseChevron open={accordion === 'batiment'} />
            </button>
            {accordion === 'batiment' && (
              <div id="editor-panel-batiment" className="p-4 bg-surface space-y-4 border-t border-border">
                <div className="space-y-2">
                  <p className={EDITOR_HEADING}>Modèle prêt à l’emploi</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {BUILDING_STORY_PRESETS.map((preset) => {
                      const active = resolveBuildingPresetId(blueprint) === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            updateBlueprint(
                              applyBuildingStoryPreset(blueprint, preset.id),
                              { message: `Structure « ${preset.label} » appliquée`, kind: 'settings' },
                            );
                            setSelection([]);
                          }}
                          className={cn(
                            'text-left min-h-11 px-3 py-2.5 rounded-[var(--radius-button)] border text-sm',
                            active
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border text-muted hover:bg-surface-muted',
                          )}
                        >
                          <span className="font-bold block">{preset.label}</span>
                          <span className="opacity-80">{preset.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-[var(--radius-button)] border border-primary/20 bg-primary/5 px-3 py-2 space-y-1">
                  <p className="text-sm font-semibold text-foreground">En 3 gestes</p>
                  <ol className="text-sm text-muted leading-relaxed list-decimal pl-3.5 space-y-0.5">
                    <li>Choisissez un modèle (ci-dessus) ou créez les étages</li>
                    <li>Ajustez escaliers / balcons si besoin</li>
                    <li>Activez « Empiler » pour voir le bâtiment</li>
                  </ol>
                </div>

                <div className="space-y-2">
                  <p className={EDITOR_HEADING}>Étages</p>
                  <div className="flex flex-wrap gap-1.5">
                    {resolveStories(blueprint).map((story) => (
                      <div
                        key={story.id}
                        className={cn(
                          'inline-flex items-center rounded-[var(--radius-button)] border text-sm font-medium overflow-hidden',
                          resolveActiveStoryId(blueprint) === story.id && !blueprint.metadata.stackView
                            ? 'border-primary/40 bg-primary/10 text-primary'
                            : 'border-border text-muted',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            updateBlueprint(
                              setStackView(setActiveStory(blueprint, story.id), false),
                              {
                                message: `Édition : ${story.label}`,
                                kind: 'settings',
                              },
                            );
                            setSelection([]);
                          }}
                          className="min-h-11 px-3 hover:bg-surface-muted"
                        >
                          {story.label}
                        </button>
                        {resolveStories(blueprint).length > 1 ? (
                          <button
                            type="button"
                            title={`Supprimer ${story.label}`}
                            onClick={() => removeActiveOrStory(story.id)}
                            className={cn(EDITOR_TOOL_ICON, 'border-l-0 rounded-l-none')}
                            aria-label={`Supprimer ${story.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          </button>
                        ) : null}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const next = addStory(blueprint);
                        updateBlueprint(setStackView(next, true), {
                          message: 'Nouvel étage — vue empilée',
                          kind: 'add',
                        });
                        setSelection([]);
                      }}
                      className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED, 'border-dashed')}
                    >
                      + Étage
                    </button>
                  </div>
                  <p className={EDITOR_HINT}>
                    Vous éditez : <span className="font-semibold text-foreground">{resolveStories(blueprint).find((s) => s.id === resolveActiveStoryId(blueprint))?.label ?? 'RDC'}</span>
                    {' '}— supprimer un étage retire aussi son mobilier.
                  </p>
                </div>

                <Gate allowed={caps.fixtureKinds.includes('stairs')} need={{ fixture: 'stairs' }}><div className="space-y-2">
                    <p className={EDITOR_HEADING}>Escalier vers…</p>
                    {resolveStories(blueprint).length < 2 ? (
                      <p className={EDITOR_HINT}>Ajoutez un 2ᵉ étage (ou un modèle Duplex) pour créer un escalier.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {resolveStories(blueprint)
                          .filter((s) => s.id !== resolveActiveStoryId(blueprint))
                          .map((story) => (
                            <button
                              key={story.id}
                              type="button"
                              onClick={() => addStairsToStory(story.id)}
                              className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
                            >
                              <StepForward className="w-3 h-3" />
                              Vers {story.label}
                            </button>
                          ))}
                      </div>
                    )}
                    <StairsUserGuide compact defaultOpen={false} />
                  </div></Gate>

                <Gate allowed={caps.fixtureKinds.includes('balcony')} need={{ fixture: 'balcony' }}><div className="space-y-2">
                    <p className={EDITOR_HEADING}>Balcons</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(balconySideLabels) as BalconySide[]).map((side) => (
                        <button
                          key={side}
                          type="button"
                          onClick={() => addBalconyOnSide(side)}
                          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
                        >
                          + {balconySideLabels[side]}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={addAllFacadesBalconies}
                      className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'w-full')}
                    >
                      Ajouter les 4 façades
                    </button>
                    <p className={EDITOR_HINT}>Les balcons se placent sur l’étage actif. Déplacez-les ensuite sur le plan.</p>
                  </div></Gate>

                <div className="space-y-2">
                  <p className={EDITOR_HEADING}>Vue</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        updateBlueprint(setStackView(blueprint, false), {
                          message: 'Vue étage unique',
                          kind: 'settings',
                        });
                      }}
                      className={cn(
                        EDITOR_PANEL_BTN,
                        !blueprint.metadata.stackView
                          ? 'bg-primary/10 border-primary/40 text-primary'
                          : 'border-border text-muted hover:bg-surface-muted',
                      )}
                    >
                      Éditer un étage
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (resolveStories(blueprint).length < 2) {
                          const next = addStory(blueprint);
                          updateBlueprint(setStackView(next, true), {
                            message: 'Étage ajouté — vue empilée',
                            kind: 'add',
                          });
                          return;
                        }
                        updateBlueprint(setStackView(blueprint, true), {
                          message: 'Étages empilés affichés',
                          kind: 'settings',
                        });
                      }}
                      className={cn(
                        EDITOR_PANEL_BTN,
                        blueprint.metadata.stackView
                          ? 'bg-primary/10 border-primary/40 text-primary'
                          : 'border-border text-muted hover:bg-surface-muted',
                      )}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Empiler les étages
                    </button>
                  </div>
                  <p className={EDITOR_HINT}>
                    {blueprint.metadata.stackView
                      ? 'Tous les niveaux sont empilés en 3D (RDC en bas, étages au-dessus). Tournez la caméra pour voir la coupe.'
                      : 'Seul l’étage actif est affiché — idéal pour placer tables et murs.'}
                  </p>
                </div>

                <details className="group rounded-[var(--radius-button)] border border-border bg-surface-muted/40 px-3 py-2">
                  <summary className="text-sm font-semibold text-foreground cursor-pointer select-none min-h-11 flex items-center justify-between gap-2 list-none [&::-webkit-details-marker]:hidden">
                    Options avancées (fondation, couloirs)
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="space-y-2">
                      <p className={EDITOR_HEADING}>Fondation</p>
                      <select
                        value={resolveFoundation(blueprint).kind}
                        onChange={(e) => {
                          const kind = e.target.value as FoundationKind;
                          updateBlueprint(
                            updateFoundation(blueprint, {
                              kind,
                              heightM: kind === 'none' ? 0 : kind === 'basement' ? 2.4 : kind === 'crawlspace' ? 0.9 : 0.35,
                            }),
                            { message: `Fondation : ${foundationKindLabels[kind]}`, kind: 'settings' },
                          );
                        }}
                        className={EDITOR_FIELD}
                      >
                        {(Object.keys(foundationKindLabels) as FoundationKind[]).map((k) => (
                          <option key={k} value={k}>{foundationKindLabels[k]}</option>
                        ))}
                      </select>
                      {resolveFoundation(blueprint).kind !== 'none' ? (
                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-foreground">Hauteur (m)</span>
                          <input
                            type="number"
                            min={0.1}
                            max={4}
                            step={0.05}
                            value={resolveFoundation(blueprint).heightM}
                            onChange={(e) => updateBlueprint(
                              updateFoundation(blueprint, { heightM: parseFloat(e.target.value) || 0.35 }),
                              { message: 'Hauteur fondation mise à jour', kind: 'settings' },
                            )}
                            className={EDITOR_FIELD}
                          />
                        </label>
                      ) : null}
                    </div>
                    <Gate allowed={caps.fixtureKinds.includes('corridor')} need={{ fixture: 'corridor' }}><div className="space-y-2">
                        <p className={EDITOR_HEADING}>Couloir</p>
                        <button
                          type="button"
                          onClick={addCorridor}
                          className={cn(EDITOR_PANEL_BTN, 'w-full border-border text-muted hover:bg-surface-muted')}
                        >
                          + Couloir sur l’étage actif
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const { blueprint: next, added } = punchCorridorOpenings(blueprint);
                            updateBlueprint(next, {
                              message: added > 0 ? `${added} ouverture(s) dans les murs` : 'Aucune ouverture ajoutée',
                              kind: 'edit',
                            });
                          }}
                          className={cn(EDITOR_PANEL_BTN, 'w-full border-dashed border-border text-muted hover:bg-surface-muted')}
                        >
                          Percer les portes (couloirs → murs)
                        </button>
                      </div></Gate>
                  </div>
                </details>
              </div>
            )}
          </div>
          <div className="border border-border rounded-[var(--radius-card)] bg-surface overflow-hidden shadow-sm">
            <button
              type="button"
              aria-expanded={accordion === 'outils'}
              aria-controls="editor-panel-outils"
                data-tour="acc-arrange"
              className={cn("w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition-colors", accordion === 'outils' ? 'bg-surface-muted text-foreground' : 'bg-surface text-muted hover:bg-surface-muted/50 hover:text-foreground')}
              onClick={() => setAccordion(accordion === 'outils' ? '' : 'outils')}
            >
              <span className="flex items-center gap-2">
                <LayoutGrid className="w-4 h-4" aria-hidden /> Agencement automatique
              </span>
              <DiscloseChevron open={accordion === 'outils'} />
            </button>
            
            {accordion === 'outils' && (
              <div id="editor-panel-outils" className="p-4 bg-surface space-y-4 border-t border-border">
                <p className="text-sm text-muted leading-relaxed">
                  Répartit les tables déverrouillées dans la salle, en évitant la scène.
                </p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(arrangeDensityLabels) as ArrangeDensity[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setArrangeDensity(id)}
                  className={cn(
                    EDITOR_CHIP,
                    arrangeDensity === id
                      ? 'bg-primary/10 border-primary/40 text-primary'
                      : 'border-border text-muted hover:bg-surface-muted',
                  )}
                >
                  {arrangeDensityLabels[id]}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([
                ['grid', LayoutGrid, tableArrangeLabels.grid],
                ['banquet', Columns2, tableArrangeLabels.banquet],
                ['ushape', BoxSelect, tableArrangeLabels.ushape],
                ['circle', Circle, tableArrangeLabels.circle],
              ] as Array<[TableArrangePreset, typeof LayoutGrid, string]>).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyArrange(id)}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted hover:text-foreground')}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between gap-2 min-h-11 text-sm font-semibold text-foreground">
                <span className="inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" aria-hidden /> Perspective 3D</span>
                <span className="tabular-nums text-muted">{depthAmount}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={depthAmount}
                onChange={(e) => setDepthAmount(Number(e.target.value))}
                aria-label="Perspective 3D"
                className="w-full accent-primary"
              />
              <p className={EDITOR_HINT}>
                0 = vue du dessus · 100 = vue 3D en perspective immersive.
              </p>
            </div>
            </div>
          )}
          </div>

          {/* Accordion murs : sans objet pour un espace ouvert (plein air). */}
          {!openSpace ? (
          <div className="border border-border rounded-[var(--radius-card)] bg-surface overflow-hidden shadow-sm">
            <button
              type="button"
              data-tour="walls"
              aria-expanded={accordion === 'murs'}
              aria-controls="editor-panel-murs"
              className={cn("w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition-colors", accordion === 'murs' ? 'bg-surface-muted text-foreground' : 'bg-surface text-muted hover:bg-surface-muted/50 hover:text-foreground')}
              onClick={() => {
                const next = accordion === 'murs' ? '' : 'murs';
                setAccordion(next);
                setWallEditMode(next === 'murs');
              }}
            >
              <span className="flex items-center gap-2">
                <BrickWall className="w-4 h-4" aria-hidden /> Murs, portes & fenêtres
              </span>
              <DiscloseChevron open={accordion === 'murs'} />
            </button>
            {accordion === 'murs' && (
              <div id="editor-panel-murs" className="p-4 bg-surface space-y-3 border-t border-border">
                <p className={EDITOR_HINT}>
                  Configurez la hauteur, l&apos;épaisseur, la texture des murs et le style des ouvertures. Cliquez un mur dans la vue 3D pour le sélectionner. Pour seulement les cacher, utilisez « Murs » dans la barre d’outils.
                </p>
                <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wallsVisible}
                    onChange={() => toggleWallsVisible()}
                    className="rounded border-border size-4"
                  />
                  Afficher les murs dans la vue
                </label>
                <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wallEditMode}
                    onChange={(e) => setWallEditMode(e.target.checked)}
                    className="rounded border-border size-4"
                  />
                  Mode édition murs (orbit désactivé)
                </label>
                <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lockOrbit}
                    onChange={(e) => setLockOrbit(e.target.checked)}
                    className="rounded border-border size-4"
                  />
                  Mode placement : glisser un objet le déplace, le sol ne tourne pas.
                </label>
                <RoomWallEditorPanel
                  blueprint={blueprint}
                  selectedWallId={null}
                  onSelectWall={selectWall}
                  onChange={(next, action) => updateBlueprint(next, action)}
                />
              </div>
            )}
          </div>
          ) : null}
          
          {/* Accordion 3 : Configuration Globale */}
          <div className="border border-border rounded-[var(--radius-card)] bg-surface overflow-hidden shadow-sm">
            <button
              type="button"
              aria-expanded={accordion === 'config'}
              aria-controls="editor-panel-config"
                data-tour="acc-config"
              className={cn("w-full flex items-center justify-between p-3.5 text-left text-sm font-semibold transition-colors", accordion === 'config' ? 'bg-surface-muted text-foreground' : 'bg-surface text-muted hover:bg-surface-muted/50 hover:text-foreground')}
              onClick={() => setAccordion(accordion === 'config' ? '' : 'config')}
            >
              <span className="flex items-center gap-2">
                <Ruler className="w-4 h-4" aria-hidden /> Configuration Globale
              </span>
              <DiscloseChevron open={accordion === 'config'} />
            </button>
            
            {accordion === 'config' && (
              <div id="editor-panel-config" className="p-4 bg-surface space-y-4 border-t border-border">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">Dimensions de la zone</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs space-y-1">
                      <span className="font-semibold text-muted">Largeur (m)</span>
                      <input
                        type="number"
                        min={ROOM_SIZE_MIN_M}
                        max={VENUE_SIDE_MAX_M}
                        value={blueprint.canvas.widthM}
                        onChange={(e) => updateBlueprint(resizeVenueCanvas(blueprint, { ...blueprint.canvas, widthM: Math.min(VENUE_SIDE_MAX_M, parseFloat(e.target.value) || 5) }), { message: 'Largeur de salle modifiée', kind: 'settings' })}
                        className={EDITOR_FIELD}
                      />
                    </label>
                    <label className="text-xs space-y-1">
                      <span className="font-semibold text-muted">Longueur (m)</span>
                <input
                  type="number"
                  min={ROOM_SIZE_MIN_M}
                  max={VENUE_SIDE_MAX_M}
                  value={blueprint.canvas.heightM}
                  onChange={(e) => updateBlueprint(resizeVenueCanvas(blueprint, { ...blueprint.canvas, heightM: Math.min(VENUE_SIDE_MAX_M, parseFloat(e.target.value) || 5) }), { message: 'Longueur de salle modifiée', kind: 'settings' })}
                  className={EDITOR_FIELD}
                />
              </label>
            </div>
          </div>
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className={EDITOR_HEADING}><Palette className="w-3.5 h-3.5" /> Couleur des tables</p>
            <div className="flex gap-2 items-center">
              <input
                type="color"
                value={blueprint.metadata.defaultTableColor ?? '#ffffff'}
                onChange={(e) => setDefaultTableColor(e.target.value)}
                aria-label="Couleur des tables"
                className="min-h-11 min-w-11 rounded-[var(--radius-button)] border border-border cursor-pointer shrink-0"
              />
              <button
                type="button"
                onClick={() => applyTableColorToAll(blueprint.metadata.defaultTableColor ?? '#ffffff')}
                className={cn(EDITOR_PANEL_BTN, 'flex-1 border-primary/30 bg-primary/10 text-primary')}
              >
                Appliquer à toutes les tables
              </button>
            </div>
          </div>
          
          <Gate allowed={caps.canChangeOutline} need={{ feature: 'canChangeOutline' }}><div className="space-y-3 pt-4 border-t border-border/50">
              <p className="text-sm font-semibold text-foreground flex items-center gap-1"><Shapes className="w-3.5 h-3.5" /> Forme de la salle</p>
              <p className="text-sm text-muted leading-relaxed">
                Met à jour le sol découpé et les murs 3D (L, U, hexagone, cercle…). Annulable avec Ctrl+Z.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {ROOM_OUTLINE_CHOICES.map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setRoomOutlineShape(shape)}
                    className={cn(
                      'min-h-11 py-2.5 px-1.5 rounded-[var(--radius-button)] border text-sm font-medium transition-colors',
                      outline.shape === shape
                        ? 'bg-primary/10 border-primary/50 text-primary'
                        : 'border-border text-muted hover:bg-surface-muted',
                    )}
                  >
                    <span
                      className="block h-7 mx-auto mb-1 bg-primary/25 border border-primary/20"
                      style={{
                        width: '70%',
                        clipPath: getRoomOutlineClipPath(shape) ?? 'none',
                        background: outline.shape === shape ? 'var(--color-primary, #6366f1)' : undefined,
                      }}
                    />
                    {roomOutlineLabels[shape]}
                  </button>
                ))}
              </div>
            </div></Gate>
              </div>
            )}
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selected?.kind === 'wall') {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="text-xs font-semibold text-foreground flex items-center gap-1">
              <BrickWall className="w-3.5 h-3.5" /> Mur sélectionné
            </p>
            <RoomWallEditorPanel
              blueprint={blueprint}
              selectedWallId={selected.id}
              onSelectWall={selectWall}
              onChange={(next, action) => updateBlueprint(next, action)}
            />
            <WallElevationEditor
              blueprint={blueprint}
              wallId={selected.id}
              onChange={(next, action) => updateBlueprint(next, action)}
              readOnly={readOnly}
            />
            {!readOnly ? <WallBandsPanel blueprint={blueprint} wallId={selected.id} onChange={(next, action) => updateBlueprint(next, action)} /> : null}
            {!readOnly ? (
              <WallArtPanel
                blueprint={blueprint}
                wallId={selected.id}
                onChange={(next, action) => updateBlueprint(next, action)}
                uploadImage={uploadElementImage}
                canUploadImages={caps.canCustomImages}
                imagesPlanLabel={describeEditorUpsell('Images sur les murs', { feature: 'canCustomImages' }, parsedEditorLevel).planLabel}
                onLockedImages={() => setUpsell({ ...describeEditorUpsell('Images sur les murs', { feature: 'canCustomImages' }, parsedEditorLevel), label: 'Images sur les murs' })}
              />
            ) : null}
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFixture) {
      const isColumn = selectedFixture.kind === 'pillar' || selectedFixture.kind === 'column';
      const isPodium = selectedFixture.kind === 'podium';
      const isInstrument = selectedFixture.kind === 'instrument';
      const isBar = selectedFixture.kind === 'bar';
      const isLandscape = selectedFixture.kind === 'landscape';
      const isHomeFurniture = selectedFixture.kind === 'homeFurniture';
      const isStage = selectedFixture.kind === 'stage' || isPodium;
      const isFlower = selectedFixture.kind === 'flower';
      const isArch = selectedFixture.kind === 'arch';
      const isPartition = selectedFixture.kind === 'partition';
      const isDecal = selectedFixture.kind === 'decal';
      const isPedestal = selectedFixture.kind === 'pedestal';
      const isBuffet = selectedFixture.kind === 'buffet';
      const isStairs = selectedFixture.kind === 'stairs';
      const isBalcony = selectedFixture.kind === 'balcony';
      const isScreen = selectedFixture.kind === 'screen';
      const isTabletopScreen = isScreen && isTabletopScreenKind(selectedFixture.screenKind);
      const raisedSurface = (isInstrument || isBar || isScreen)
        ? resolveFurnitureSurfaceAt(
            blueprint,
            selectedFixture.x + selectedFixture.w / 2,
            selectedFixture.y + selectedFixture.h / 2,
            { allowTable: isTabletopScreen, ignoreId: selectedFixture.id },
          )
        : null;
      const isDoor = selectedFixture.kind === 'door' || selectedFixture.kind === 'entrance';
      const isAisle = selectedFixture.kind === 'aisle' || selectedFixture.kind === 'carpet';
      const isChandelier = selectedFixture.kind === 'chandelier';
      const isCorridor = selectedFixture.kind === 'corridor';
      const canHaveImage = isColumn || isStage || isFlower || isBuffet || isStairs || isAisle || isDecal || isCorridor || isScreen;

      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="text-xs font-semibold text-foreground">
              {isDoor
                ? 'Porte & Entrée'
                : isAisle
                  ? 'Allée & Tapis'
                  : isChandelier
                    ? 'Lustre & Éclairage'
                    : isScreen
                      ? 'Écran, TV & Multimédia'
                    : isBalcony
                      ? 'Balcon'
                      : isStairs
                        ? 'Escalier'
                        : isBuffet
                          ? 'Buffet'
                          : isPodium
                            ? 'Podium'
                            : isInstrument
                              ? 'Instrument'
                              : isBar
                                ? 'Bar'
                            : isArch
                              ? 'Arche florale'
                              : isPartition
                                ? 'Cloison basse'
                                : isDecal
                                  ? 'Motif au sol'
                                  : isPedestal
                                    ? 'Piédestal floral'
                                : isFlower
                                  ? 'Décoration florale'
                                  : isColumn
                                    ? 'Colonne / Poteau'
                                    : isStage
                                      ? 'Scène'
                                      : selectedFixture.kind === 'customElement'
                                        ? 'Élément personnalisé'
                                        : `Fixe — ${selectedFixture.kind}`}
            </p>
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Libellé</span>
              <input value={selectedFixture.label ?? ''} onChange={(e) => updateFixture(selectedFixture.id, { label: e.target.value })} className="w-full px-3 py-2 rounded-[var(--radius-button)] border text-sm" />
            </label>
            <ItemPlacementFields
              canvas={blueprint.canvas}
              x={selectedFixture.x}
              y={selectedFixture.y}
              w={selectedFixture.w}
              h={selectedFixture.h}
              anchor="topLeft"
              minSizeM={0.1}
              disabled={readOnly}
              onChange={(patch, msg) => updateFixture(selectedFixture.id, patch, msg)}
            />
            {raisedSurface && (raisedSurface.kind === 'podium' || raisedSurface.kind === 'stage') ? (
              <p className="text-xs text-muted">
                Posé sur « {raisedSurface.label} » ({raisedSurface.elevationM.toFixed(2)} m)
              </p>
            ) : isInstrument ? (
              <p className="text-xs text-muted">Glissez-le sur un podium ou une scène pour le surélever.</p>
            ) : null}

            {/* ───────── GUIRLANDES ───────── */}
            {selectedFixture.kind === 'stringLight' && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className={EDITOR_HEADING}>Guirlande lumineuse</p>
                {([
                  ['stringLightStyle', 'Ampoules', STRING_LIGHT_STYLE_LABELS, 'edison'],
                  ['stringLightLayout', 'Tracé', STRING_LIGHT_LAYOUT_LABELS, 'canopy'],
                  ['stringLightMount', 'Accroche', STRING_LIGHT_MOUNT_LABELS, 'poles'],
                ] as const).map(([key, label, labels, fallback]) => (
                  <label key={key} className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">{label}</span>
                    <select
                      className={EDITOR_FIELD}
                      value={(selectedFixture[key] as string | undefined) ?? fallback}
                      onChange={(e) => updateFixture(selectedFixture.id, { [key]: e.target.value } as Partial<typeof selectedFixture>)}
                    >
                      {Object.entries(labels).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <p className={EDITOR_HINT}>« Accrochées au plafond » supprime les poteaux : idéal en intérieur.</p>
              </div>
            )}

            {/* ───────── PORTES & ENTRÉES D’ACCUEIL ───────── */}
            {isDoor && (
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <p className={EDITOR_HEADING}>
                    <DoorOpen className="w-3.5 h-3.5 text-primary" /> Orientation & Dégagement
                  </p>
                  {(selectedFixture.rotation ?? 0) % 90 !== 0 ? (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/15 px-2 py-0.5 rounded-full">
                      Angle oblique
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Check className="w-3 h-3" /> Droit
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Alignement orthogonal strict :</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { deg: 0, label: '0° Sud' },
                      { deg: 90, label: '90° Est' },
                      { deg: 180, label: '180° Nord' },
                      { deg: 270, label: '270° Ouest' },
                    ].map(({ deg, label }) => {
                      const isSelected = (selectedFixture.rotation ?? 0) === deg;
                      return (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => updateFixture(selectedFixture.id, { rotation: deg }, `Porte orientée ${label}`)}
                          className={cn(
                            'min-h-11 px-1.5 py-1 text-xs font-semibold rounded-[var(--radius-button)] border transition-all text-center',
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                              : 'bg-surface hover:bg-surface-muted border-border text-foreground',
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {(selectedFixture.rotation ?? 0) % 90 !== 0 && (
                    <button
                      type="button"
                      onClick={() => updateFixture(
                        selectedFixture.id,
                        { rotation: normalizeDoorOrthogonal(selectedFixture.rotation ?? 0) },
                        'Porte redressée à angle droit',
                      )}
                      className="w-full min-h-11 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-[var(--radius-button)] flex items-center justify-center gap-1.5 transition-colors mt-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Redresser la porte à 90° (alignement droit)
                    </button>
                  )}
                </div>

                <p className={EDITOR_HEADING}>
                  <DoorOpen className="w-3.5 h-3.5 text-primary" /> Style de porte
                </p>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Modèle architectural</span>
                  <select
                    value={selectedFixture.doorStyle ?? (selectedFixture.kind === 'entrance' ? 'grandPortal' : 'frenchDoor')}
                    onChange={(e) => updateFixture(selectedFixture.id, { doorStyle: e.target.value as DoorStyle }, `Style porte : ${doorStyleLabels[e.target.value as DoorStyle]}`)}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(doorStyleLabels) as DoorStyle[]).map((st) => (
                      <option key={st} value={st}>
                        {doorStyleLabels[st]}
                      </option>
                    ))}
                  </select>
                  {selectedFixture.doorStyle && doorStyleHints[selectedFixture.doorStyle] && (
                    <p className={EDITOR_HINT}>{doorStyleHints[selectedFixture.doorStyle]}</p>
                  )}
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-foreground">Sens battant</span>
                    <select
                      value={selectedFixture.doorSwing ?? 'double'}
                      onChange={(e) => updateFixture(selectedFixture.id, { doorSwing: e.target.value as any }, 'Sens ouverture porte')}
                      className={EDITOR_FIELD}
                    >
                      <option value="double">Double battant</option>
                      <option value="left">Gauche (tirant)</option>
                      <option value="right">Droite (tirant)</option>
                      <option value="sliding">Coulissant</option>
                      <option value="arch">Cintré / Arche</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-foreground">Couleur porte</span>
                    <input
                      type="color"
                      value={selectedFixture.color ?? '#78350f'}
                      onChange={(e) => updateFixture(selectedFixture.id, { color: e.target.value })}
                      className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                    />
                  </label>
                </div>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Poignées et paumelles</span>
                  <select
                    value={selectedFixture.hardwareFinish ?? ''}
                    onChange={(e) => updateFixture(selectedFixture.id, { hardwareFinish: (e.target.value || undefined) as HomeMetalFinish | undefined }, 'Finition des poignées')}
                    className={EDITOR_FIELD}
                  >
                    <option value="">Selon le modèle</option>
                    {(Object.keys(HOME_METAL_FINISH_LABELS) as HomeMetalFinish[]).map((id) => (
                      <option key={id} value={id}>{HOME_METAL_FINISH_LABELS[id]}</option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-foreground">Finition vantail</span>
                    <select
                      value={selectedFixture.openingMaterial ?? 'wood'}
                      onChange={(e) => updateFixture(selectedFixture.id, { openingMaterial: e.target.value as OpeningMaterial }, 'Finition porte')}
                      className={EDITOR_FIELD}
                    >
                      {(Object.keys(openingMaterialLabels) as OpeningMaterial[]).map((mat) => (
                        <option key={mat} value={mat}>{openingMaterialLabels[mat]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-foreground">Couleur huisserie</span>
                    <input
                      type="color"
                      value={selectedFixture.frameColor ?? '#3f2a1a'}
                      onChange={(e) => updateFixture(selectedFixture.id, { frameColor: e.target.value })}
                      className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 p-2 rounded bg-surface border border-border">
                  <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedFixture.hasMat !== false}
                      onChange={(e) => updateFixture(selectedFixture.id, { hasMat: e.target.checked }, e.target.checked ? 'Paillasson ajouté' : 'Paillasson masqué')}
                      className="rounded border-border size-4"
                    />
                    <span>Paillasson d’accueil VIP</span>
                  </label>
                  {selectedFixture.hasMat !== false && (
                    <input
                      type="color"
                      value={selectedFixture.matColor ?? '#451a03'}
                      onChange={(e) => updateFixture(selectedFixture.id, { matColor: e.target.value })}
                      aria-label="Couleur paillasson"
                      title="Couleur paillasson"
                      className="min-h-11 min-w-11 shrink-0 rounded-[var(--radius-button)] border border-border cursor-pointer"
                    />
                  )}
                </div>
              </div>
            )}

            {/* ───────── ALLÉES & TAPIS DE PRESTIGE ───────── */}
            {isAisle && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className={EDITOR_HEADING}>
                  <Sparkles className="w-3.5 h-3.5 text-primary" /> Style de l’allée d’honneur
                </p>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Thème de tapis</span>
                  <select
                    value={selectedFixture.aisleStyle ?? 'royalRed'}
                    onChange={(e) => updateFixture(selectedFixture.id, { aisleStyle: e.target.value as AisleStyle }, `Allée : ${aisleStyleLabels[e.target.value as AisleStyle]}`)}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(aisleStyleLabels) as AisleStyle[]).map((st) => (
                      <option key={st} value={st}>
                        {aisleStyleLabels[st]}
                      </option>
                    ))}
                  </select>
                  {selectedFixture.aisleStyle && aisleStyleHints[selectedFixture.aisleStyle] && (
                    <p className={EDITOR_HINT}>{aisleStyleHints[selectedFixture.aisleStyle]}</p>
                  )}
                </label>

                <div className="space-y-1 p-2 rounded bg-surface border border-border">
                  <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedFixture.hasGoldBorder !== false}
                      onChange={(e) => updateFixture(selectedFixture.id, { hasGoldBorder: e.target.checked }, 'Bordure dorée')}
                      className="rounded border-border size-4"
                    />
                    <span>Ganse / liseré doré sur les bords</span>
                  </label>
                  <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedFixture.hasSideLanterns === true}
                      onChange={(e) => updateFixture(selectedFixture.id, { hasSideLanterns: e.target.checked }, 'Lanternes latérales')}
                      className="rounded border-border size-4"
                    />
                    <span>Lanternes & bougies latérales</span>
                  </label>
                  <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedFixture.hasPetals === true}
                      onChange={(e) => updateFixture(selectedFixture.id, { hasPetals: e.target.checked }, 'Pétales de fleurs')}
                      className="rounded border-border size-4"
                    />
                    <span>Pétales de roses parsemés</span>
                  </label>
                </div>

                {selectedFixture.kind === 'aisle' && (
                  <div className="space-y-2 p-2 rounded bg-surface border border-border">
                    <p className="text-xs font-semibold text-muted">Personnaliser</p>
                    <DecorColorField
                      label="Couleur du tapis"
                      value={selectedFixture.aisleColor}
                      fallback="#881337"
                      onChange={(next) => updateFixture(selectedFixture.id, { aisleColor: next })}
                    />
                    {selectedFixture.hasGoldBorder !== false && (
                      <DecorColorField
                        label="Couleur de la ganse"
                        value={selectedFixture.aisleBorderColor}
                        fallback="#d4af37"
                        onChange={(next) => updateFixture(selectedFixture.id, { aisleBorderColor: next })}
                      />
                    )}
                    {selectedFixture.hasPetals === true && (
                      <>
                        <DecorColorField
                          label="Couleur des pétales"
                          value={selectedFixture.petalColor}
                          fallback="#f43f5e"
                          onChange={(next) => updateFixture(selectedFixture.id, { petalColor: next })}
                        />
                        <DecorRangeField
                          label="Quantité de pétales"
                          value={selectedFixture.petalDensity ?? 0.35}
                          min={0.05}
                          max={1}
                          step={0.05}
                          format={(v) => `${Math.round(v * 100)} %`}
                          onChange={(v) => updateFixture(selectedFixture.id, { petalDensity: v })}
                        />
                      </>
                    )}
                    {selectedFixture.hasSideLanterns === true && (
                      <DecorRangeField
                        label="Écart entre lanternes"
                        value={selectedFixture.lanternSpacingM ?? 2}
                        min={0.8}
                        max={4}
                        step={0.1}
                        format={fmtM}
                        onChange={(v) => updateFixture(selectedFixture.id, { lanternSpacingM: v })}
                      />
                    )}
                    {selectedFixture.imageUrl && (
                      <DecorRangeField
                        label="Taille du motif importé"
                        value={selectedFixture.surfaceImageTileM ?? 1.2}
                        min={0.3}
                        max={6}
                        step={0.1}
                        format={fmtM}
                        onChange={(v) => updateFixture(selectedFixture.id, { surfaceImageTileM: v })}
                      />
                    )}
                    <p className={EDITOR_HINT}>Une photo de tapis ou de tissu se pose sur l’allée avec « Image personnalisée » plus bas.</p>
                  </div>
                )}
              </div>
            )}

            {/* ───────── COULOIR ───────── */}
            {isCorridor && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className={EDITOR_HEADING}>Couloir</p>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Sol</span>
                  <select
                    value={selectedFixture.material ?? 'wood'}
                    onChange={(e) => updateFixture(selectedFixture.id, { material: e.target.value as ZoneMaterial }, 'Sol du couloir')}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(zoneMaterialLabels) as ZoneMaterial[]).map((m) => (
                      <option key={m} value={m}>{zoneMaterialLabels[m]}</option>
                    ))}
                  </select>
                </label>
                <DecorColorField
                  label="Teinte du sol"
                  value={selectedFixture.color && selectedFixture.color.toLowerCase() !== LEGACY_CORRIDOR_GREY ? selectedFixture.color : undefined}
                  fallback="#c9a273"
                  onChange={(next) => updateFixture(selectedFixture.id, { color: next ?? LEGACY_CORRIDOR_GREY })}
                />
                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFixture.corridorWalls !== false}
                    onChange={(e) => updateFixture(selectedFixture.id, { corridorWalls: e.target.checked }, e.target.checked ? 'Murs du couloir' : 'Couloir sans murs')}
                    className="rounded border-border size-4"
                  />
                  <span>Murs de chaque côté</span>
                </label>
                {selectedFixture.corridorWalls !== false && (
                  <>
                    <DecorRangeField
                      label="Hauteur des murs"
                      value={selectedFixture.corridorWallHeightM ?? 2.2}
                      min={0.8}
                      max={4}
                      step={0.1}
                      format={fmtM}
                      onChange={(v) => updateFixture(selectedFixture.id, { corridorWallHeightM: v })}
                    />
                    <DecorColorField
                      label="Couleur des murs"
                      value={selectedFixture.corridorWallColor}
                      fallback="#ece8e1"
                      onChange={(next) => updateFixture(selectedFixture.id, { corridorWallColor: next })}
                    />
                    <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedFixture.corridorSconces === true}
                        onChange={(e) => updateFixture(selectedFixture.id, { corridorSconces: e.target.checked }, 'Appliques murales')}
                        className="rounded border-border size-4"
                      />
                      <span>Appliques murales</span>
                    </label>
                    {selectedFixture.corridorSconces === true && (
                      <DecorRangeField
                        label="Écart entre appliques"
                        value={selectedFixture.corridorSconceSpacingM ?? 3}
                        min={1}
                        max={8}
                        step={0.5}
                        format={fmtM}
                        onChange={(v) => updateFixture(selectedFixture.id, { corridorSconceSpacingM: v })}
                      />
                    )}
                  </>
                )}
                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFixture.corridorPlinths !== false}
                    onChange={(e) => updateFixture(selectedFixture.id, { corridorPlinths: e.target.checked }, 'Plinthes')}
                    className="rounded border-border size-4"
                  />
                  <span>{selectedFixture.corridorWalls !== false ? 'Plinthes' : 'Bordures au sol'}</span>
                </label>
                {selectedFixture.imageUrl && (
                  <DecorRangeField
                    label="Taille du motif importé"
                    value={selectedFixture.surfaceImageTileM ?? 1.2}
                    min={0.3}
                    max={6}
                    step={0.1}
                    format={fmtM}
                    onChange={(v) => updateFixture(selectedFixture.id, { surfaceImageTileM: v })}
                  />
                )}
              </div>
            )}

            {/* ───────── LUSTRES & SUSPENSIONS DE CRISTAL ───────── */}
            {isChandelier && (
              <div className="space-y-2.5 pt-2 border-t border-border">
                <p className={EDITOR_HEADING}>
                  <Sparkles className="w-3.5 h-3.5 text-primary" /> Suspension & éclairage
                </p>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Type de lustre</span>
                  <select
                    value={selectedFixture.chandelierStyle ?? 'crystalCascade'}
                    onChange={(e) => updateFixture(selectedFixture.id, { chandelierStyle: e.target.value as ChandelierFixtureStyle }, `Lustre : ${chandelierFixtureStyleLabels[e.target.value as ChandelierFixtureStyle]}`)}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(chandelierFixtureStyleLabels) as ChandelierFixtureStyle[]).map((st) => (
                      <option key={st} value={st}>
                        {chandelierFixtureStyleLabels[st]}
                      </option>
                    ))}
                  </select>
                  {selectedFixture.chandelierStyle && chandelierFixtureStyleHints[selectedFixture.chandelierStyle] && (
                    <p className={EDITOR_HINT}>{chandelierFixtureStyleHints[selectedFixture.chandelierStyle]}</p>
                  )}
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-foreground">Ambiance lumineuse</span>
                    <select
                      value={selectedFixture.lightWarmth ?? 'gold'}
                      onChange={(e) => updateFixture(selectedFixture.id, { lightWarmth: e.target.value as any }, 'Teinte lumière')}
                      className={EDITOR_FIELD}
                    >
                      <option value="gold">Or & Ambre (2700K)</option>
                      <option value="candle">Flamme bougie chaleureuse</option>
                      <option value="neutral">Blanc pur (4000K)</option>
                      <option value="rose">Rose poudré romantique</option>
                      <option value="night">Nocturne & tamisé</option>
                    </select>
                  </label>

                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Intensité ({selectedFixture.lightIntensity ?? 85}%)</span>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={selectedFixture.lightIntensity ?? 85}
                      onChange={(e) => updateFixture(selectedFixture.id, { lightIntensity: parseInt(e.target.value, 10) }, 'Intensité lustre')}
                      className="w-full mt-2"
                    />
                  </label>
                </div>
              </div>
            )}

            {(isStage || isBuffet || isStairs) && (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-muted">Matériau</span>
                <ZoneMaterialPicker
                  value={(selectedFixture.material ?? 'wood') as ZoneMaterial}
                  onChange={(material) => updateFixture(selectedFixture.id, { material }, 'Matériau modifié')}
                />
              </div>
            )}

            {isStairs && (() => {
              const def = resolveStairDefinition(blueprint, selectedFixture as Extract<typeof selectedFixture, { kind: 'stairs' }>);
              return (
              <>
                <div className="rounded-[var(--radius-button)] border border-border bg-surface-muted/40 px-3 py-2.5 space-y-3">
                  <div>
                    <p className={EDITOR_HEADING}>Définition de l’escalier</p>
                    <p className="text-xs font-semibold text-foreground mt-1">{formatStairSummary(def)}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded border border-border bg-surface px-2 py-1.5">
                      <p className="font-bold uppercase text-muted">Départ</p>
                      <p className="font-semibold text-foreground mt-0.5">{def.fromLabel}</p>
                    </div>
                    <div className="rounded border border-border bg-surface px-2 py-1.5">
                      <p className="font-bold uppercase text-muted">Arrivée</p>
                      <p className="font-semibold text-foreground mt-0.5">{def.toLabel ?? '—'}</p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className={EDITOR_HEADING}>Étage d’arrivée</p>
                    <div className="flex flex-wrap gap-1.5">
                      {resolveStories(blueprint)
                        .filter((s) => s.id !== def.fromStoryId)
                        .map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => updateBlueprint(
                              linkStairsToStory(blueprint, selectedFixture.id, s.id, {
                                style: def.style,
                                keepPosition: true,
                              }),
                              { message: `Escalier : ${def.fromLabel} → ${s.label}`, kind: 'edit' },
                            )}
                            className={cn(
                              EDITOR_CHIP,
                              def.toStoryId === s.id
                                ? 'bg-primary/10 border-primary/40 text-primary'
                                : 'border-border bg-surface text-muted hover:bg-surface-muted',
                            )}
                          >
                            {s.label}
                          </button>
                        ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className={EDITOR_HEADING}>Style</p>
                    <div className="grid grid-cols-1 gap-1">
                      {(Object.keys(stairStyleLabels) as StairStyle[]).map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => {
                            if (def.toStoryId) {
                              updateBlueprint(
                                linkStairsToStory(blueprint, selectedFixture.id, def.toStoryId, {
                                  style,
                                  keepPosition: true,
                                }),
                                { message: `Style : ${stairStyleLabels[style]}`, kind: 'edit' },
                              );
                            } else {
                              updateFixture(selectedFixture.id, { stairStyle: style }, `Style ${stairStyleLabels[style]}`);
                            }
                          }}
                          className={cn(
                            'text-left min-h-11 px-3 py-2.5 rounded-[var(--radius-button)] border text-sm',
                            def.style === style
                              ? 'bg-primary-solid text-primary-foreground border-transparent'
                              : 'border-border bg-surface text-muted hover:bg-surface-muted',
                          )}
                        >
                          <span className="font-bold">{stairStyleLabels[style]}</span>
                          <span className={cn('block mt-0.5', def.style === style ? 'text-primary-foreground/80' : 'opacity-80')}>
                            {stairStyleHints[style]}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className={EDITOR_HEADING}>Orientation (montée)</p>
                    <div className="grid grid-cols-4 gap-1">
                      {STAIR_DIRECTION_ORDER.map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => updateFixture(selectedFixture.id, { stairDirection: deg }, `Orientation ${stairDirectionLabels[deg]}`)}
                          className={cn(
                            'min-h-11 rounded-[var(--radius-button)] border text-sm font-medium',
                            def.direction === deg ? 'bg-primary/10 border-primary/40 text-primary' : 'bg-surface text-muted',
                          )}
                        >
                          {stairDirectionLabels[deg]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {def.linked && def.toStoryId ? (
                    <button
                      type="button"
                      onClick={() => updateBlueprint(
                        linkStairsToStory(blueprint, selectedFixture.id, def.toStoryId!, {
                          style: def.style,
                          keepPosition: true,
                        }),
                        { message: 'Escalier recalibré', kind: 'edit' },
                      )}
                      className={cn(EDITOR_PANEL_BTN, 'w-full border-border bg-surface text-foreground hover:bg-surface-muted')}
                    >
                      Recalibrer hauteur &amp; course
                    </button>
                  ) : (
                    <p className={EDITOR_HINT}>Choisissez l’étage d’arrivée pour figer la définition.</p>
                  )}
                </div>

                <StairsUserGuide defaultOpen={!def.linked} />

                <details className="group text-xs">
                  <summary className="font-semibold text-muted cursor-pointer min-h-11 flex items-center justify-between gap-2 list-none [&::-webkit-details-marker]:hidden">
                    Réglages fins
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="mt-2 space-y-2">
                    <label className="block space-y-1">
                      <span className="font-semibold text-muted">Hauteur (m)</span>
                      <input
                        type="number"
                        min={0.4}
                        max={6}
                        step={0.1}
                        value={selectedFixture.heightM ?? 1.2}
                        onChange={(e) => updateFixture(selectedFixture.id, { heightM: parseFloat(e.target.value) || 1.2 }, 'Hauteur escalier')}
                        className={EDITOR_FIELD}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold text-muted">Marches</span>
                      <input
                        type="number"
                        min={4}
                        max={24}
                        value={selectedFixture.steps ?? 6}
                        onChange={(e) => updateFixture(selectedFixture.id, { steps: Math.max(4, Math.min(24, parseInt(e.target.value, 10) || 6)) }, 'Marches escalier')}
                        className={EDITOR_FIELD}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold text-muted">Couleur</span>
                      <input type="color" value={selectedFixture.color ?? '#a8a29e'} onChange={(e) => updateFixture(selectedFixture.id, { color: e.target.value })} aria-label="Couleur de l’escalier" className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer" />
                    </label>
                  </div>
                </details>
              </>
              );
            })()}

            {isBalcony && (
              <div className="space-y-2">
                <p className={EDITOR_HEADING}>Façade</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(balconySideLabels) as BalconySide[]).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, { balconySide: side }, `Balcon ${balconySideLabels[side]}`)}
                      className={cn(
                        EDITOR_PANEL_BTN,
                        (selectedFixture.balconySide ?? 'south') === side
                          ? 'bg-primary/10 border-primary/40 text-primary'
                          : 'border-border text-muted hover:bg-surface-muted',
                      )}
                    >
                      {balconySideLabels[side]}
                    </button>
                  ))}
                </div>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Couleur dalle</span>
                  <input
                    type="color"
                    value={selectedFixture.color ?? '#d6d3d1'}
                    onChange={(e) => updateFixture(selectedFixture.id, { color: e.target.value })}
                    aria-label="Couleur dalle du balcon"
                    className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                  />
                </label>
              </div>
            )}

            {selectedFixture.kind === 'stage' ? (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Forme de scène</span>
                <select
                  value={selectedFixture.stageShape ?? 'rect'}
                  onChange={(e) => updateFixture(selectedFixture.id, { stageShape: e.target.value as StageShape }, `Scène : ${stageShapeLabels[e.target.value as StageShape]}`)}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(stageShapeLabels) as StageShape[]).map((shape) => (
                    <option key={shape} value={shape}>{stageShapeLabels[shape]}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {selectedFixture.kind === 'stage' ? (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Toit de scène</span>
                <select
                  value={selectedFixture.stageRoof ?? 'none'}
                  onChange={(e) => updateFixture(selectedFixture.id, { stageRoof: e.target.value as StageRoofStyle }, 'Toit de scène')}
                  className={EDITOR_FIELD}
                >
                  <option value="none">Aucun</option>
                  <option value="gabled">Pignon (jardin)</option>
                </select>
              </label>
            ) : null}
            {selectedFixture.kind === 'stage' ? (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-muted">Habillage de scène</span>
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Habillage de scène">
                  {(Object.keys(stageRigLabels) as StageRig[]).map((rig) => {
                    const active = (selectedFixture.stageRig ?? 'none') === rig;
                    return (
                      <button
                        key={rig}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateFixture(selectedFixture.id, { stageRig: rig }, `Scène : ${stageRigLabels[rig]}`)}
                        className={cn(
                          'min-h-11 rounded-[var(--radius-button)] border px-2 py-1.5 text-left text-xs font-semibold leading-snug transition-colors',
                          active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-foreground hover:border-primary/40',
                        )}
                      >
                        {stageRigLabels[rig]}
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFixture.stageStairs !== false}
                    onChange={(e) => updateFixture(selectedFixture.id, { stageStairs: e.target.checked }, e.target.checked ? 'Escalier de scène ajouté' : 'Escalier de scène retiré')}
                    className="rounded border-border size-4"
                  />
                  <span>Escalier d’accès (dès 30 cm de haut)</span>
                </label>
              </div>
            ) : null}

            {isPodium && (
              <>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Type de podium</span>
                  <select
                    value={selectedFixture.podiumStyle ?? 'speaker'}
                    onChange={(e) => {
                      const style = e.target.value as PodiumStyle;
                      const prev = selectedFixture.podiumStyle ?? 'speaker';
                      const preset = podiumStylePresets[style];
                      updateFixture(selectedFixture.id, {
                        podiumStyle: style,
                        ...preset,
                        ...realFixtureFootprintPct('podium', blueprint.canvas, { podiumStyle: style }),
                        label: nextOwnedLabel(selectedFixture.label, podiumStyleLabels[prev], podiumStyleLabels[style]),
                      }, `Podium : ${podiumStyleLabels[style]}`);
                    }}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(podiumStyleLabels) as PodiumStyle[]).map((style) => (
                      <option key={style} value={style}>{podiumStyleLabels[style]}</option>
                    ))}
                  </select>
                  <span className="text-xs text-muted">{podiumStyleHints[(selectedFixture.podiumStyle ?? 'speaker') as PodiumStyle]}</span>
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Hauteur podium (m)</span>
                  <input
                    type="number"
                    min={0.2}
                    max={2}
                    step={0.05}
                    value={selectedFixture.heightM ?? 0.6}
                    onChange={(e) => updateFixture(selectedFixture.id, { heightM: parseFloat(e.target.value) || 0.6 }, 'Hauteur podium')}
                    className={EDITOR_FIELD}
                  />
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Nombre de marches</span>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={selectedFixture.steps ?? 2}
                    onChange={(e) => updateFixture(selectedFixture.id, { steps: Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 2)) }, 'Marches podium')}
                    className={EDITOR_FIELD}
                  />
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Couleur</span>
                  <input type="color" value={selectedFixture.color ?? '#b45309'} onChange={(e) => updateFixture(selectedFixture.id, { color: e.target.value })} aria-label="Couleur de l’élément" className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer" />
                </label>
              </>
            )}

            {selectedFixture.kind === 'speaker' && (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Type d’enceinte</span>
                <select
                  value={resolveSpeakerStyle(selectedFixture.speakerStyle)}
                  onChange={(e) => {
                    const style = resolveSpeakerStyle(e.target.value);
                    const prev = resolveSpeakerStyle(selectedFixture.speakerStyle);
                    const size = realFixtureFootprintPct('speaker', blueprint.canvas, { speakerStyle: style });
                    updateFixture(selectedFixture.id, {
                      speakerStyle: style,
                      heightM: SPEAKER_STYLE_SPECS[style].heightM,
                      ...(size ? { w: size.w, h: size.h } : {}),
                      label: nextOwnedLabel(selectedFixture.label, speakerStyleLabels[prev], speakerStyleLabels[style]),
                    }, speakerStyleLabels[style]);
                  }}
                  className={EDITOR_FIELD}
                >
                  {SPEAKER_STYLES.map((style) => (
                    <option key={style.id} value={style.id}>{style.label}</option>
                  ))}
                </select>
                <span className="text-xs text-muted">
                  {SPEAKER_STYLES.find((st) => st.id === resolveSpeakerStyle(selectedFixture.speakerStyle))?.hint}. Dans la vue 3D, « Musique » fait jouer le son depuis vos enceintes et danser la piste.
                </span>
              </label>
            )}

            {isInstrument && (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Instrument</span>
                <select
                  value={selectedFixture.instrumentStyle ?? 'piano'}
                  onChange={(e) => {
                    const style = e.target.value as InstrumentStyle;
                    const prev = selectedFixture.instrumentStyle ?? 'piano';
                    const preset = instrumentStylePresets[style];
                    const size = realFixtureFootprintPct('instrument', blueprint.canvas, { instrumentStyle: style }) ?? preset;
                    updateFixture(selectedFixture.id, {
                      instrumentStyle: style,
                      w: size.w,
                      h: size.h,
                      label: nextOwnedLabel(selectedFixture.label, instrumentStylePresets[prev].label, preset.label),
                    }, instrumentStyleLabels[style]);
                  }}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(instrumentStyleLabels) as InstrumentStyle[]).map((style) => (
                    <option key={style} value={style}>{instrumentStyleLabels[style]}</option>
                  ))}
                </select>
                <span className="text-xs text-muted">
                  {instrumentStyleHints[(selectedFixture.instrumentStyle ?? 'piano') as InstrumentStyle]} — posez-le sur un podium pour le surélever.
                </span>
              </label>
            )}
            {isInstrument && (() => {
              const presets = instrumentFinishPresets((selectedFixture.instrumentStyle ?? 'piano') as InstrumentStyle);
              if (presets.length === 0) return null;
              const current = selectedFixture.instrumentFinish;
              return (
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-muted">Finition</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, { instrumentFinish: undefined }, 'Finition d’origine')}
                      aria-pressed={!current}
                      className={cn(EDITOR_CHIP, !current && 'border-primary bg-primary/10 text-primary')}
                    >
                      D’origine
                    </button>
                    {presets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => updateFixture(selectedFixture.id, { instrumentFinish: p.color }, `Finition : ${p.label}`)}
                        aria-pressed={current === p.color}
                        className={cn(EDITOR_CHIP, 'gap-1.5', current === p.color && 'border-primary bg-primary/10 text-primary')}
                      >
                        <span className="size-3.5 rounded-full border border-border" style={{ background: p.color }} />
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <DecorColorField
                    label="Autre teinte"
                    value={current && !presets.some((p) => p.color === current) ? current : undefined}
                    fallback={current ?? presets[0].color}
                    onChange={(next) => updateFixture(selectedFixture.id, { instrumentFinish: next })}
                  />
                </div>
              );
            })()}

            {isBar && (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Type de bar</span>
                <select
                  value={selectedFixture.barStyle ?? 'cocktail'}
                  onChange={(e) => {
                    const style = e.target.value as BarStyle;
                    const prev = selectedFixture.barStyle ?? 'cocktail';
                    const preset = barStylePresets[style];
                    const prevPreset = barStylePresets[prev];
                    const keepColor = selectedFixture.color && selectedFixture.color !== prevPreset.color;
                    const size = realFixtureFootprintPct('bar', blueprint.canvas, { barStyle: style }) ?? preset;
                    updateFixture(selectedFixture.id, {
                      barStyle: style,
                      w: size.w,
                      h: size.h,
                      label: nextOwnedLabel(selectedFixture.label, prevPreset.label, preset.label),
                      color: keepColor ? selectedFixture.color : preset.color,
                    }, barStyleLabels[style]);
                  }}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(barStyleLabels) as BarStyle[]).map((style) => (
                    <option key={style} value={style}>{barStyleLabels[style]}</option>
                  ))}
                </select>
                <span className="text-xs text-muted">{barStyleHints[(selectedFixture.barStyle ?? 'cocktail') as BarStyle]}</span>
              </label>
            )}
            {isBar && (() => {
              const style = (selectedFixture.barStyle ?? 'cocktail') as BarStyle;
              const auto = BAR_STYLE_DESIGN[style];
              const parts = [
                { key: 'barFront', label: 'Façade', labels: BAR_FRONT_LABELS as Record<string, string>, value: selectedFixture.barFront, fallback: auto.front },
                { key: 'barTop', label: 'Plateau', labels: BAR_TOP_LABELS as Record<string, string>, value: selectedFixture.barTop, fallback: auto.top },
                ...(style === 'island' ? [] : [{ key: 'barBack', label: 'Arrière-bar', labels: BAR_BACK_LABELS as Record<string, string>, value: selectedFixture.barBack, fallback: auto.back }]),
                { key: 'barStool', label: 'Tabourets', labels: BAR_STOOL_LABELS as Record<string, string>, value: selectedFixture.barStool, fallback: auto.stool },
                { key: 'barMetal', label: 'Métal', labels: BAR_METAL_LABELS as Record<string, string>, value: selectedFixture.barMetal, fallback: auto.metal },
              ] as const;
              const customised = parts.some((part) => part.value);
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className={EDITOR_HEADING}>Habillage du bar</p>
                    {customised ? (
                      <button
                        type="button"
                        className="text-xs font-semibold text-primary hover:underline min-h-11 px-1"
                        onClick={() => updateFixture(selectedFixture.id, { barFront: undefined, barTop: undefined, barBack: undefined, barStool: undefined, barMetal: undefined }, 'Habillage du bar par défaut')}
                      >
                        Par défaut
                      </button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {parts.map((part) => (
                      <label key={part.key} className="block text-xs space-y-1">
                        <span className="font-semibold text-muted">{part.label}</span>
                        <select
                          value={part.value ?? ''}
                          onChange={(e) => updateFixture(selectedFixture.id, { [part.key]: e.target.value || undefined }, `${part.label} du bar`)}
                          className={EDITOR_FIELD}
                        >
                          <option value="">Auto · {part.labels[part.fallback]}</option>
                          {Object.entries(part.labels).map(([id, label]) => (
                            <option key={id} value={id}>{label}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}

            {selectedFixture.kind === 'customElement' && selectedFixture.customElement ? (() => {
              const def = selectedFixture.customElement;
              const patchDef = (patch: Partial<CustomElementDefinition>, label: string) => {
                const nextDef = { ...def, ...patch };
                const fp = customElementFootprintM(nextDef);
                const widthM = blueprint.canvas?.widthM ?? 20;
                const depthM = blueprint.canvas?.heightM ?? 16;
                const w = Math.max(0.4, Math.min(95, (fp.w / widthM) * 100));
                const h = Math.max(0.4, Math.min(95, (fp.d / depthM) * 100));
                updateFixture(
                  selectedFixture.id,
                  {
                    customElement: nextDef,
                    heightM: nextDef.heightM,
                    w,
                    h,
                    x: selectedFixture.x + selectedFixture.w / 2 - w / 2,
                    y: selectedFixture.y + selectedFixture.h / 2 - h / 2,
                  },
                  label,
                );
              };
              const num = (label: string, value: number, key: 'widthM' | 'heightM' | 'depthM' | 'elevationM', min: number, max: number) => (
                <label className="text-xs space-y-1">
                  <span className="font-semibold text-muted">{label}</span>
                  <input
                    type="number"
                    min={min}
                    max={max}
                    step={0.05}
                    value={Math.round(value * 100) / 100}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      const clamped = Math.max(min, Math.min(max, v));
                      // Largeur et hauteur restent proportionnelles à l’image.
                      if (key === 'heightM') patchDef({ heightM: clamped, widthM: Math.round(clamped * def.aspect * 100) / 100 }, 'Hauteur de l’élément');
                      else if (key === 'widthM') patchDef({ widthM: clamped, heightM: Math.round((clamped / def.aspect) * 100) / 100 }, 'Largeur de l’élément');
                      else patchDef({ [key]: clamped }, label);
                    }}
                    className={EDITOR_FIELD}
                  />
                </label>
              );
              return (
                <div className="space-y-3 pt-2 border-t border-border">
                  <p className={EDITOR_HEADING}>
                    <ImagePlus className="w-3.5 h-3.5 text-primary" /> Taille réelle & rendu
                  </p>
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Rendu 3D</span>
                    <select
                      value={def.mode}
                      onChange={(e) => {
                        const mode = e.target.value as CustomElementDefinition['mode'];
                        patchDef({ mode, depthM: mode === 'cylinder' ? def.widthM : CUSTOM_ELEMENT_MODE_META[mode].defaultDepthM }, `Rendu : ${CUSTOM_ELEMENT_MODE_META[mode].label}`);
                      }}
                      className={EDITOR_FIELD}
                    >
                      {CUSTOM_ELEMENT_MODES.filter((m) => m !== 'video' || !!def.videoUrl).map((m) => (
                        <option key={m} value={m}>{CUSTOM_ELEMENT_MODE_META[m].label}</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {num('Hauteur (m)', def.heightM, 'heightM', 0.05, 20)}
                    {num('Largeur (m)', def.widthM, 'widthM', 0.05, 40)}
                    {def.mode !== 'cylinder' ? num(def.mode === 'box' ? 'Profondeur (m)' : 'Épaisseur (m)', def.depthM, 'depthM', 0.005, 20) : null}
                    {num('Hauteur de pose (m)', def.elevationM ?? 0, 'elevationM', 0, 15)}
                  </div>
                  {canCustomElements ? (
                    <button
                      type="button"
                      className={cn(EDITOR_PANEL_BTN, 'border-border bg-surface text-foreground hover:bg-surface-muted')}
                      onClick={() => {
                        void saveElementToLibrary(def).then((saved) => {
                          setElementLibrary((prev) => [saved, ...(prev ?? []).filter((d) => d.id !== saved.id)]);
                          log(`${def.name} enregistré dans « Mes éléments »`, 'info');
                        });
                      }}
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" aria-hidden /> Enregistrer dans « Mes éléments »
                    </button>
                  ) : null}
                </div>
              );
            })() : null}

            {isHomeFurniture && (() => {
              const style = (selectedFixture.homeStyle ?? 'bed') as HomeFurnitureStyle;
              const meta = HOME_FURNITURE_META[style];
              return (
                <>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Meuble</span>
                  <select
                    value={style}
                    onChange={(e) => {
                      const next = e.target.value as HomeFurnitureStyle;
                      const nextMeta = HOME_FURNITURE_META[next];
                      const size = homeFurnitureFootprintPct(next, blueprint.canvas?.widthM ?? 20, blueprint.canvas?.heightM ?? 16);
                      updateFixture(selectedFixture.id, {
                        homeStyle: next,
                        ...size,
                        heightM: nextMeta.heightM,
                        color: nextMeta.color,
                        label: nextOwnedLabel(selectedFixture.label, meta.label, nextMeta.label),
                      }, nextMeta.label);
                    }}
                    className={EDITOR_FIELD}
                  >
                    {HOME_FURNITURE_ORDER.map((id) => (
                      <option key={id} value={id}>{HOME_FURNITURE_GROUP_LABELS[HOME_FURNITURE_META[id].group]} · {HOME_FURNITURE_META[id].label}</option>
                    ))}
                  </select>
                  <span className="text-xs text-muted">{meta.hint}</span>
                </label>
                {meta.group === 'bathroom' ? (
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Robinetterie et métaux</span>
                      <select
                        value={selectedFixture.homeMetalFinish ?? 'chrome'}
                        onChange={(e) => updateFixture(selectedFixture.id, { homeMetalFinish: e.target.value as HomeMetalFinish }, 'Finition')}
                        className={EDITOR_FIELD}
                      >
                        {(Object.keys(HOME_METAL_FINISH_LABELS) as HomeMetalFinish[]).map((id) => (
                          <option key={id} value={id}>{HOME_METAL_FINISH_LABELS[id]}</option>
                        ))}
                      </select>
                  </label>
                ) : null}
                </>
              );
            })()}

            {selectedFixture.kind === 'partition' ? (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Forme de la cloison</span>
                <select
                  value={selectedFixture.partitionStyle ?? 'curved'}
                  onChange={(e) => updateFixture(selectedFixture.id, { partitionStyle: e.target.value as PartitionStyle }, 'Forme de la cloison')}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(partitionStyleLabels) as PartitionStyle[]).map((id) => (
                    <option key={id} value={id}>{partitionStyleLabels[id]}</option>
                  ))}
                </select>
              </label>
            ) : null}

            {selectedFixture.kind === 'loungeSofa' ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Structure</span>
                  <select
                    value={selectedFixture.sofaStyle ?? 'upholstered'}
                    onChange={(e) => updateFixture(selectedFixture.id, { sofaStyle: e.target.value as SofaStyle }, 'Structure du canapé')}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(sofaStyleLabels) as SofaStyle[]).map((id) => (
                      <option key={id} value={id}>{sofaStyleLabels[id]}</option>
                    ))}
                  </select>
                </label>
                {selectedFixture.sofaStyle === 'metalFrame' ? (
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Couleur du dossier</span>
                    <input
                      type="color"
                      value={selectedFixture.backColor ?? selectedFixture.color ?? '#475569'}
                      onChange={(e) => updateFixture(selectedFixture.id, { backColor: e.target.value }, 'Couleur du dossier')}
                      className="w-full h-9 rounded border border-border"
                    />
                  </label>
                ) : null}
              </div>
            ) : null}

            {isLandscape && (() => {
              const style = (selectedFixture.landscapeStyle ?? 'oak') as LandscapeStyle;
              const meta = LANDSCAPE_STYLE_META[style];
              return (
                <>
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Élément extérieur</span>
                    <select
                      value={style}
                      onChange={(e) => {
                        const next = e.target.value as LandscapeStyle;
                        const nextMeta = LANDSCAPE_STYLE_META[next];
                        const size = landscapeFootprintPct(next, blueprint.canvas?.widthM ?? 20, blueprint.canvas?.heightM ?? 16);
                        updateFixture(selectedFixture.id, {
                          landscapeStyle: next,
                          ...size,
                          heightM: nextMeta.heightM,
                          color: nextMeta.color,
                          label: nextOwnedLabel(selectedFixture.label, meta.label, nextMeta.label),
                        }, nextMeta.label);
                      }}
                      className={EDITOR_FIELD}
                    >
                      {LANDSCAPE_STYLE_ORDER.map((id) => (
                        <option key={id} value={id}>{LANDSCAPE_STYLE_META[id].label}</option>
                      ))}
                    </select>
                    <span className="text-xs text-muted">{meta.hint}</span>
                  </label>
                  {style === 'pool' ? (() => {
                    const po = resolvePoolOptions(selectedFixture.pool);
                    const typeMeta = POOL_TYPE_META[po.type];
                    const shapeNow = resolvePoolShape(po.type, selectedFixture.poolShape);
                    const depthRange = poolDepthRange(po.type);
                    const depthNow = resolvePoolDepth(po.type, selectedFixture.heightM);
                    const setPool = (patch: Partial<PoolOptions>, message?: string) =>
                      updateFixture(selectedFixture.id, { pool: { ...(selectedFixture.pool ?? {}), type: po.type, ...patch } }, message);
                    const waterPreset = Object.entries(POOL_WATER_PRESETS).find(([, v]) => v.color.toLowerCase() === po.water.toLowerCase())?.[0] ?? 'custom';
                    const lightPreset = Object.entries(POOL_LIGHT_PRESETS).find(([, v]) => v.color.toLowerCase() === po.lightColor.toLowerCase())?.[0] ?? 'custom';
                    return (
                      <div className="space-y-2 p-2 rounded bg-surface border border-border">
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Type de piscine</span>
                          <select
                            value={po.type}
                            onChange={(e) => {
                              const next = e.target.value as PoolType;
                              const meta = POOL_TYPE_META[next];
                              const cw = blueprint.canvas?.widthM ?? 20;
                              const ch = blueprint.canvas?.heightM ?? 16;
                              const nw = Math.min(90, (meta.widthM / cw) * 100);
                              const nh = Math.min(90, (meta.depthM / ch) * 100);
                              const cx = selectedFixture.x + selectedFixture.w / 2;
                              const cy = selectedFixture.y + selectedFixture.h / 2;
                              updateFixture(selectedFixture.id, {
                                pool: { type: next },
                                poolShape: meta.shape,
                                heightM: meta.waterDepthM,
                                w: nw,
                                h: nh,
                                x: Math.max(0, Math.min(100 - nw, cx - nw / 2)),
                                y: Math.max(0, Math.min(100 - nh, cy - nh / 2)),
                                label: nextOwnedLabel(selectedFixture.label, typeMeta.label, meta.label),
                              }, meta.label);
                            }}
                            className={EDITOR_FIELD}
                          >
                            {POOL_TYPE_ORDER.map((id) => <option key={id} value={id}>{POOL_TYPE_META[id].label}</option>)}
                          </select>
                          <span className="text-xs text-muted">{typeMeta.hint}</span>
                        </label>
                        {typeMeta.shapes.length > 1 ? (
                          <label className="block text-xs space-y-1">
                            <span className="font-semibold text-muted">Forme du bassin</span>
                            <select
                              value={shapeNow}
                              onChange={(e) => {
                                const next = e.target.value as PoolShape;
                                updateFixture(selectedFixture.id, { poolShape: next }, `Piscine : ${POOL_SHAPE_LABELS[next]}`);
                              }}
                              className={EDITOR_FIELD}
                            >
                              {POOL_SHAPE_ORDER.filter((id) => typeMeta.shapes.includes(id)).map((id) => (
                                <option key={id} value={id}>{POOL_SHAPE_LABELS[id]}</option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                        <DecorRangeField
                          label={po.type === 'mirror' ? 'Hauteur d’eau' : 'Profondeur'}
                          value={depthNow}
                          min={depthRange.min}
                          max={depthRange.max}
                          step={depthRange.max <= 0.3 ? 0.01 : 0.05}
                          format={(v) => (v < 1 ? `${Math.round(v * 100)} cm` : fmtM(v))}
                          onChange={(v) => updateFixture(selectedFixture.id, { heightM: v })}
                        />
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Couleur de l’eau</span>
                          <select
                            value={waterPreset}
                            onChange={(e) => {
                              const preset = POOL_WATER_PRESETS[e.target.value];
                              if (preset) setPool({ water: preset.color }, `Eau : ${preset.label}`);
                            }}
                            className={EDITOR_FIELD}
                          >
                            {Object.entries(POOL_WATER_PRESETS).map(([id, v]) => <option key={id} value={id}>{v.label}</option>)}
                            {waterPreset === 'custom' ? <option value="custom">Couleur choisie</option> : null}
                          </select>
                          <span className="flex items-center gap-2 pt-1">
                            <input
                              type="color"
                              value={po.water}
                              onChange={(e) => setPool({ water: e.target.value })}
                              aria-label="Couleur de l’eau sur mesure"
                              title="Couleur de l’eau sur mesure"
                              className={EDITOR_SWATCH}
                            />
                            <span className="text-sm text-foreground">Ou une teinte sur mesure</span>
                          </span>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Revêtement du bassin</span>
                          <select value={po.liner} onChange={(e) => setPool({ liner: e.target.value as PoolLiner }, 'Revêtement du bassin')} className={EDITOR_FIELD}>
                            {(Object.keys(POOL_LINER_META) as PoolLiner[]).map((id) => <option key={id} value={id}>{POOL_LINER_META[id].label}</option>)}
                          </select>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">{po.type === 'raised' ? 'Rebord' : 'Margelles'}</span>
                          <select value={po.coping} onChange={(e) => setPool({ coping: e.target.value as PoolCoping }, 'Margelles')} className={EDITOR_FIELD}>
                            {(Object.keys(POOL_COPING_META) as PoolCoping[]).map((id) => <option key={id} value={id}>{POOL_COPING_META[id].label}</option>)}
                          </select>
                        </label>
                        <DecorRangeField label="Largeur des margelles" value={po.copingM} min={0.15} max={1.5} step={0.05} format={(v) => `${Math.round(v * 100)} cm`} onChange={(v) => setPool({ copingM: v })} />
                        {po.type === 'infinity' ? (
                          <label className="block text-xs space-y-1">
                            <span className="font-semibold text-muted">Côté qui déborde</span>
                            <select value={po.infinityEdge} onChange={(e) => setPool({ infinityEdge: e.target.value as PoolEdge }, 'Côté du débordement')} className={EDITOR_FIELD}>
                              {(Object.keys(POOL_EDGE_LABELS) as PoolEdge[]).map((id) => <option key={id} value={id}>{POOL_EDGE_LABELS[id]}</option>)}
                            </select>
                          </label>
                        ) : null}
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Accès au bassin</span>
                          <select value={po.access} onChange={(e) => setPool({ access: e.target.value as PoolAccess }, 'Accès au bassin')} className={EDITOR_FIELD}>
                            {(Object.keys(POOL_ACCESS_LABELS) as PoolAccess[]).map((id) => <option key={id} value={id}>{POOL_ACCESS_LABELS[id]}</option>)}
                          </select>
                          {po.access === 'roman' && !['rectangle', 'rounded'].includes(shapeNow) && po.type !== 'infinity' ? (
                            <span className="text-xs text-muted">Sur une forme courbe, les marches sont remplacées par une échelle.</span>
                          ) : null}
                        </label>
                        <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                          <input type="checkbox" checked={po.lights} onChange={(e) => setPool({ lights: e.target.checked }, e.target.checked ? 'Projecteurs allumés' : 'Projecteurs éteints')} className="rounded border-border size-4" />
                          Projecteurs immergés
                        </label>
                        {po.lights ? (
                          <label className="block text-xs space-y-1">
                            <span className="font-semibold text-muted">Couleur des projecteurs</span>
                            <select
                              value={lightPreset}
                              onChange={(e) => {
                                const preset = POOL_LIGHT_PRESETS[e.target.value];
                                if (preset) setPool({ lightColor: preset.color }, `Projecteurs : ${preset.label}`);
                              }}
                              className={EDITOR_FIELD}
                            >
                              {Object.entries(POOL_LIGHT_PRESETS).map(([id, v]) => <option key={id} value={id}>{v.label}</option>)}
                              {lightPreset === 'custom' ? <option value="custom">Couleur choisie</option> : null}
                            </select>
                          </label>
                        ) : null}
                        {po.type !== 'spa' && po.type !== 'mirror' ? (
                          <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                            <input type="checkbox" checked={po.waterfall} onChange={(e) => setPool({ waterfall: e.target.checked }, e.target.checked ? 'Cascade ajoutée' : 'Cascade retirée')} className="rounded border-border size-4" />
                            Cascade (lame d’eau)
                          </label>
                        ) : null}
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Sur l’eau</span>
                          <select value={po.floating} onChange={(e) => setPool({ floating: e.target.value as PoolFloating }, POOL_FLOATING_LABELS[e.target.value as PoolFloating])} className={EDITOR_FIELD}>
                            {(Object.keys(POOL_FLOATING_LABELS) as PoolFloating[]).map((id) => <option key={id} value={id}>{POOL_FLOATING_LABELS[id]}</option>)}
                          </select>
                        </label>
                        <p className={EDITOR_HINT}>Le bassin est creusé dans le sol : la vue 3D montre les parois, le fond et la profondeur.</p>
                      </div>
                    );
                  })() : null}
                  {style === 'garden' ? (() => {
                    const g = resolveGardenOptions(selectedFixture.garden);
                    const setGarden = (patch: Partial<GardenOptions>, message?: string) =>
                      updateFixture(selectedFixture.id, { garden: { ...g, ...patch } }, message);
                    const paletteId = Object.entries(GARDEN_FLOWER_PALETTES).find(([, pal]) => pal.colors.join() === g.flowerColors.join())?.[0] ?? 'custom';
                    return (
                      <div className="space-y-2 p-2 rounded bg-surface border border-border">
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Gazon</span>
                          <select value={g.lawn} onChange={(e) => setGarden({ lawn: e.target.value as GardenLawn }, 'Type de gazon')} className={EDITOR_FIELD}>
                            {(Object.keys(GARDEN_LAWN_LABELS) as GardenLawn[]).map((id) => <option key={id} value={id}>{GARDEN_LAWN_LABELS[id]}</option>)}
                          </select>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Bordure</span>
                          <select value={g.border} onChange={(e) => setGarden({ border: e.target.value as GardenBorder }, 'Bordure du jardin')} className={EDITOR_FIELD}>
                            {(Object.keys(GARDEN_BORDER_LABELS) as GardenBorder[]).map((id) => <option key={id} value={id}>{GARDEN_BORDER_LABELS[id]}</option>)}
                          </select>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Chemin</span>
                          <select value={g.path} onChange={(e) => setGarden({ path: e.target.value as GardenPath }, 'Chemin du jardin')} className={EDITOR_FIELD}>
                            {(Object.keys(GARDEN_PATH_LABELS) as GardenPath[]).map((id) => <option key={id} value={id}>{GARDEN_PATH_LABELS[id]}</option>)}
                          </select>
                        </label>
                        <DecorRangeField
                          label="Fleurs"
                          value={g.flowerDensity}
                          min={0}
                          max={1}
                          step={0.05}
                          format={(v) => (v === 0 ? 'aucune' : `${Math.round(v * 100)} %`)}
                          onChange={(v) => setGarden({ flowerDensity: v })}
                        />
                        {(g.flowerDensity > 0 || g.border === 'flowers') && (
                          <label className="block text-xs space-y-1">
                            <span className="font-semibold text-muted">Couleurs des fleurs</span>
                            <select
                              value={paletteId}
                              onChange={(e) => {
                                const pal = GARDEN_FLOWER_PALETTES[e.target.value];
                                if (pal) setGarden({ flowerColors: pal.colors }, `Fleurs : ${pal.label}`);
                              }}
                              className={EDITOR_FIELD}
                            >
                              {Object.entries(GARDEN_FLOWER_PALETTES).map(([id, pal]) => <option key={id} value={id}>{pal.label}</option>)}
                              {paletteId === 'custom' ? <option value="custom">Couleur choisie</option> : null}
                            </select>
                            <span className="flex items-center gap-2 pt-1">
                              <input
                                type="color"
                                value={g.flowerColors[0]}
                                onChange={(e) => setGarden({ flowerColors: [e.target.value] })}
                                aria-label="Une seule couleur de fleurs"
                                title="Une seule couleur de fleurs"
                                className={EDITOR_SWATCH}
                              />
                              <span className="text-sm text-foreground">Ou une seule couleur</span>
                            </span>
                          </label>
                        )}
                        <DecorRangeField label="Arbustes" value={g.shrubs} min={0} max={16} step={1} format={(v) => String(v)} onChange={(v) => setGarden({ shrubs: v })} />
                        <DecorRangeField label="Arbres" value={g.trees} min={0} max={6} step={1} format={(v) => String(v)} onChange={(v) => setGarden({ trees: v })} />
                        <p className={EDITOR_HINT}>Les plantes évitent le chemin et restent au même endroit à chaque ouverture.</p>
                      </div>
                    );
                  })() : null}
                  {style !== 'pool' && style !== 'pond' && style !== 'firePit' && style !== 'garden' ? (
                    <label className="block text-xs space-y-1">
                      <span className="font-semibold text-muted">Hauteur (m)</span>
                      <input
                        type="number"
                        min={0.3}
                        max={15}
                        step={0.1}
                        value={selectedFixture.heightM ?? meta.heightM}
                        onChange={(e) => updateFixture(selectedFixture.id, { heightM: parseFloat(e.target.value) || meta.heightM }, 'Hauteur')}
                        className={EDITOR_FIELD}
                      />
                    </label>
                  ) : null}
                </>
              );
            })()}

            {isBuffet && (
              <>
                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFixture.hasCouverts !== false}
                    onChange={(e) => updateFixture(selectedFixture.id, { hasCouverts: e.target.checked }, e.target.checked ? 'Couverts affichés' : 'Couverts masqués')}
                    className="rounded border-border size-4"
                  />
                  Afficher assiettes & couverts
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Style buffet</span>
                  <select
                    value={selectedFixture.buffetStyle ?? 'straight'}
                    onChange={(e) => updateFixture(selectedFixture.id, { buffetStyle: e.target.value as 'straight' | 'corner' | 'island' })}
                    className={EDITOR_FIELD}
                  >
                    <option value="straight">Linéaire</option>
                    <option value="corner">En L / angle</option>
                    <option value="island">Îlot central</option>
                  </select>
                </label>
              </>
            )}

            {isScreen ? (
              <div className="space-y-3 pt-1 border-t border-border">
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-foreground">Type d’appareil & écran</span>
                  <select
                    value={selectedFixture.screenKind ?? 'stageLedWall'}
                    onChange={(e) => {
                      const nextKind = e.target.value as ScreenKind;
                      const surfElev = raisedSurface?.elevationM ?? 0.76;
                      const def = screenKindDefaults[nextKind];
                      const size = realFixtureFootprintPct('screen', blueprint.canvas, { screenKind: nextKind }) ?? { w: 10, h: 3 };
                      updateFixture(
                        selectedFixture.id,
                        {
                          screenKind: nextKind,
                          w: size.w,
                          h: size.h,
                          screenElevationM: def.tabletop ? surfElev : def.elevationM,
                          screenTiltDeg: def.tiltDeg,
                          screenRatio: screenKindDefaultRatio[nextKind] ?? (selectedFixture.screenRatio === '9:16' || selectedFixture.screenRatio === '1.43:1' ? '16:9' : selectedFixture.screenRatio),
                          label: nextOwnedLabel(
                            selectedFixture.label,
                            screenKindLabels[selectedFixture.screenKind ?? 'stageLedWall'],
                            screenKindLabels[nextKind],
                          ),
                        },
                        `Écran : ${screenKindLabels[nextKind]}`,
                      );
                    }}
                    className={EDITOR_FIELD}
                  >
                    {(Object.keys(screenKindLabels) as ScreenKind[]).map((k) => (
                      <option key={k} value={k}>
                        {screenKindLabels[k]}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Format / Ratio</span>
                    <select
                      value={selectedFixture.screenRatio ?? '16:9'}
                      onChange={(e) =>
                        updateFixture(
                          selectedFixture.id,
                          { screenRatio: e.target.value as ScreenRatio },
                          `Ratio : ${e.target.value}`,
                        )
                      }
                      className={EDITOR_FIELD}
                    >
                      {(Object.keys(screenRatioLabels) as ScreenRatio[]).map((r) => (
                        <option key={r} value={r}>
                          {screenRatioLabels[r as ScreenRatio]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Hauteur (m)</span>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      step={0.05}
                      value={selectedFixture.screenElevationM ?? (isTabletopScreenKind(selectedFixture.screenKind) ? (raisedSurface?.elevationM ?? 0) : screenKindDefaults[selectedFixture.screenKind ?? 'stageLedWall'].elevationM)}
                      onChange={(e) =>
                        updateFixture(
                          selectedFixture.id,
                          { screenElevationM: parseFloat(e.target.value) || 0 },
                          'Hauteur d’écran modifiée',
                        )
                      }
                      className={EDITOR_FIELD}
                    />
                  </label>
                </div>

                {raisedSurface && (
                  <div className="rounded-[var(--radius-button)] bg-primary/10 border border-primary/20 px-2.5 py-1.5 text-xs text-primary font-medium flex items-center justify-between">
                    <span>Posé sur : <strong>{raisedSurface.label}</strong></span>
                    <span className="font-mono text-xs">{raisedSurface.elevationM.toFixed(2)}m</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Inclinaison tilt (°)</span>
                    <input
                      type="number"
                      min={-15}
                      max={35}
                      step={1}
                      value={selectedFixture.screenTiltDeg ?? 0}
                      onChange={(e) =>
                        updateFixture(
                          selectedFixture.id,
                          { screenTiltDeg: parseFloat(e.target.value) || 0 },
                          'Inclinaison modifiée',
                        )
                      }
                      className={EDITOR_FIELD}
                    />
                  </label>

                  <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedFixture.screenPowered !== false}
                      onChange={(e) =>
                        updateFixture(
                          selectedFixture.id,
                          { screenPowered: e.target.checked },
                          e.target.checked ? 'Écran allumé' : 'Écran éteint',
                        )
                      }
                      className="rounded border-border size-4"
                    />
                    Écran allumé
                  </label>
                </div>

                {selectedFixture.screenKind === 'wallTv' && (
                  <button
                    type="button"
                    onClick={() => {
                      // Accrocher au mur périphérique le plus proche
                      const fx = selectedFixture.x;
                      const fy = selectedFixture.y;
                      const distLeft = fx;
                      const distRight = 100 - (fx + selectedFixture.w);
                      const distTop = fy;
                      const distBottom = 100 - (fy + selectedFixture.h);
                      const minDist = Math.min(distLeft, distRight, distTop, distBottom);

                      if (minDist === distTop) {
                        updateFixture(selectedFixture.id, { y: 1.5, rotation: 0 }, 'Accroché au mur nord');
                      } else if (minDist === distBottom) {
                        updateFixture(selectedFixture.id, { y: 98.5 - selectedFixture.h, rotation: 180 }, 'Accroché au mur sud');
                      } else if (minDist === distLeft) {
                        updateFixture(selectedFixture.id, { x: 1.5, rotation: 90 }, 'Accroché au mur ouest');
                      } else {
                        updateFixture(selectedFixture.id, { x: 98.5 - selectedFixture.w, rotation: 270 }, 'Accroché au mur est');
                      }
                    }}
                    className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'w-full text-xs font-semibold')}
                  >
                    Accrocher au mur le plus proche
                  </button>
                )}

                <div className="pt-2">
                  <ElementRotationControls
                    rotation={selectedFixture.rotation ?? 0}
                    onChange={(rot, msg) => updateFixture(selectedFixture.id, { rotation: rot }, msg || 'Orientation écran')}
                    onDelta={(delta, msg) => updateFixture(selectedFixture.id, { rotation: ((selectedFixture.rotation ?? 0) + delta + 360) % 360 }, msg)}
                    onSmartOrient={(target, msg) => updateBlueprint(orientSelectionTowards(blueprint, [{ kind: 'fixture', id: selectedFixture.id }], target), { message: msg, kind: 'edit' })}
                    isScreen={true}
                    title="Orientation de l'écran / télé"
                  />
                </div>
              </div>
            ) : null}

            {isDecal ? (
              <>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Motif</span>
                  <select
                    value={selectedFixture.decalKind ?? 'rose'}
                    onChange={(e) => updateFixture(selectedFixture.id, { decalKind: e.target.value as FloorDecalKind }, 'Motif au sol')}
                    className={EDITOR_FIELD}
                  >
                    <option value="rose">Roses</option>
                    <option value="butterfly">Papillons</option>
                    <option value="path">Chemin / allée au sol</option>
                    <option value="custom">Image (importer ci-dessous)</option>
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Couleur</span>
                  <input type="color" value={selectedFixture.color ?? '#dcaeae'} onChange={(e) => updateFixture(selectedFixture.id, { color: e.target.value }, 'Couleur du motif')} aria-label="Couleur du motif" className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer" />
                </label>
              </>
            ) : null}

            {isPedestal ? (
              <>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Style</span>
                  <select
                    value={selectedFixture.pedestalStyle ?? 'squareWhite'}
                    onChange={(e) => updateFixture(selectedFixture.id, { pedestalStyle: e.target.value as PedestalStyle }, 'Style de piédestal')}
                    className={EDITOR_FIELD}
                  >
                    <option value="squareWhite">Colonne blanche</option>
                    <option value="columnGold">Colonne or</option>
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Hauteur (m)</span>
                  <input
                    type="number"
                    min={0.7}
                    max={2}
                    step={0.05}
                    value={selectedFixture.heightM ?? 1.15}
                    onChange={(e) => updateFixture(selectedFixture.id, { heightM: parseFloat(e.target.value) || 1.15 }, 'Hauteur piédestal')}
                    className={EDITOR_FIELD}
                  />
                </label>
              </>
            ) : null}

            {isFlower && (
              <>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Type de fleurs</span>
                  <select
                    value={selectedFixture.flowerType ?? 'boquet'}
                    onChange={(e) => updateFixture(selectedFixture.id, { flowerType: e.target.value as FlowerType }, 'Type de fleurs modifié')}
                    className={EDITOR_FIELD}
                  >
                    {Object.entries(flowerTypeLabels).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Couleur des fleurs</span>
                  <input type="color" value={selectedFixture.flowerColor ?? '#e11d48'} onChange={(e) => updateFixture(selectedFixture.id, { flowerColor: e.target.value }, 'Couleur florale modifiée')} aria-label="Couleur des fleurs" className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer" />
                </label>
              </>
            )}

            {isColumn && (
              <>
                {(() => {
                  const activePreset = matchColumnStylePreset(selectedFixture);
                  const material = selectedFixture.columnMaterial;
                  const textured = isTexturedColumnMaterial(material);
                  const setColumn = (patch: Partial<typeof selectedFixture>, msg: string) => updateFixture(selectedFixture.id, patch, msg);
                  return (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <p className={EDITOR_HEADING}>Styles rapides</p>
                        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Styles de colonne">
                          {COLUMN_STYLE_PRESETS.map((preset) => {
                            const on = activePreset?.id === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                aria-pressed={on}
                                title={preset.description}
                                onClick={() => setColumn(columnPresetPatch(preset), `Colonne : style ${preset.label}`)}
                                className={cn(
                                  'flex items-center gap-2 min-h-11 px-2.5 py-1.5 rounded-[var(--radius-button)] border text-left text-sm transition-colors',
                                  on ? EDITOR_TOOL_ON : 'border-border bg-surface text-foreground hover:bg-surface-muted',
                                )}
                              >
                                <span
                                  aria-hidden
                                  className="h-6 w-3 shrink-0 rounded-sm border border-black/10"
                                  style={{ background: preset.fields.columnTrimColor
                                    ? `linear-gradient(${preset.fields.columnTrimColor} 0 18%, ${preset.fields.color} 18% 82%, ${preset.fields.columnTrimColor} 82%)`
                                    : preset.fields.color }}
                                />
                                <span className="min-w-0 leading-tight">{preset.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Forme du fût</span>
                          <select value={selectedFixture.columnShape ?? 'round'} onChange={(e) => setColumn({ columnShape: e.target.value as ColumnShape }, 'Forme colonne modifiée')} className={EDITOR_FIELD}>
                            {(Object.keys(columnShapeLabels) as ColumnShape[]).map((k) => (
                              <option key={k} value={k}>{columnShapeLabels[k]}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Matière</span>
                          <select
                            value={material ?? 'stone'}
                            onChange={(e) => setColumn({ columnMaterial: e.target.value as ColumnMaterial }, `Colonne : ${columnMaterialLabels[e.target.value as ColumnMaterial]}`)}
                            className={EDITOR_FIELD}
                          >
                            {(Object.keys(columnMaterialLabels) as ColumnMaterial[]).map((k) => (
                              <option key={k} value={k}>{columnMaterialLabels[k]}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Base</span>
                          <select value={selectedFixture.columnBase ?? 'classic'} onChange={(e) => setColumn({ columnBase: e.target.value as ColumnBase }, 'Base de colonne modifiée')} className={EDITOR_FIELD}>
                            {(Object.keys(columnBaseLabels) as ColumnBase[]).map((k) => (
                              <option key={k} value={k}>{columnBaseLabels[k]}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs space-y-1">
                          <span className="font-semibold text-muted">Chapiteau</span>
                          <select value={selectedFixture.columnCapital ?? 'classic'} onChange={(e) => setColumn({ columnCapital: e.target.value as ColumnCapital }, 'Chapiteau modifié')} className={EDITOR_FIELD}>
                            {(Object.keys(columnCapitalLabels) as ColumnCapital[]).map((k) => (
                              <option key={k} value={k}>{columnCapitalLabels[k]}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="space-y-1.5">
                        <DecorColorField
                          label={textured ? 'Teinte de la matière' : 'Couleur du fût'}
                          value={selectedFixture.color}
                          fallback="#e7e5e4"
                          onChange={(next) => setColumn(
                            // Une colonne sans matière choisie garde la pierre d’origine : on la fixe pour que la teinte se voie.
                            { color: next, ...(material ? {} : { columnMaterial: 'stone' as ColumnMaterial }) },
                            'Couleur de colonne modifiée',
                          )}
                        />
                        <DecorColorField
                          label="Teinte des moulures (base, chapiteau)"
                          value={selectedFixture.columnTrimColor}
                          fallback={selectedFixture.color ?? '#e7e5e4'}
                          onChange={(next) => setColumn({ columnTrimColor: next }, next ? 'Moulures teintées' : 'Moulures comme le fût')}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedFixture.columnToCeiling === true}
                            onChange={(e) => setColumn({ columnToCeiling: e.target.checked }, e.target.checked ? 'Colonne jusqu’au plafond' : 'Hauteur de colonne libre')}
                            className="rounded border-border size-4"
                          />
                          Monter jusqu’au plafond
                        </label>
                        {selectedFixture.columnToCeiling ? (
                          <p className={EDITOR_HINT}>
                            Hauteur : {fmtM(resolveColumnHeightM(selectedFixture, resolveBlueprintWalls(blueprint)[0]?.heightM))}, comme les murs. Elle suit la hauteur des murs si vous la changez.
                          </p>
                        ) : (
                          <DecorRangeField
                            label="Hauteur"
                            value={resolveColumnHeightM(selectedFixture)}
                            min={MIN_COLUMN_HEIGHT_M}
                            max={MAX_COLUMN_HEIGHT_M}
                            step={0.1}
                            format={fmtM}
                            onChange={(v) => setColumn({ columnHeightM: v }, `Hauteur de colonne : ${fmtM(v)}`)}
                          />
                        )}
                      </div>
                      <ul className="space-y-1 rounded-[var(--radius-button)] border border-border bg-surface px-3 py-2 text-xs text-muted leading-snug" aria-label="Règles de rendu des colonnes">
                        {selectedFixture.imageUrl ? (
                          <li className="text-amber-700 dark:text-amber-400 font-semibold">Une image est posée : elle remplace la matière et la teinte. Retirez-la pour les voir.</li>
                        ) : null}
                        <li>{textured
                          ? 'Pierre, marbre, bois… : la teinte se mélange à la texture. Choisissez « Peinte » pour une couleur unie.'
                          : 'Couleur unie, sans texture.'}</li>
                        <li>« Appliquer aux autres colonnes » recopie forme, matière, moulures et hauteur.</li>
                      </ul>
                    </div>
                  );
                })()}
                <div className="space-y-1.5">
                  <p className={EDITOR_HEADING}>Position</p>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, { y: Math.max(1, selectedFixture.y - 2) }, 'Colonne déplacée ↑')}
                      className={EDITOR_TOOL_ICON}
                      aria-label="Déplacer la colonne vers le haut"
                    >
                      <ArrowUp className="w-4 h-4" aria-hidden />
                    </button>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, { x: Math.max(1, selectedFixture.x - 2) }, 'Colonne déplacée ←')}
                      className={EDITOR_TOOL_ICON}
                      aria-label="Déplacer la colonne vers la gauche"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, {
                        x: Math.max(1, Math.min(99 - selectedFixture.w, 50 - selectedFixture.w / 2)),
                        y: Math.max(1, Math.min(99 - selectedFixture.h, 50 - selectedFixture.h / 2)),
                      }, 'Colonne centrée')}
                      className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
                      aria-label="Centrer la colonne"
                    >
                      <Home className="w-3.5 h-3.5" aria-hidden /> Centre
                    </button>
                    <button
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, { x: Math.min(99 - selectedFixture.w, selectedFixture.x + 2) }, 'Colonne déplacée →')}
                      className={EDITOR_TOOL_ICON}
                      aria-label="Déplacer la colonne vers la droite"
                    >
                      <ArrowRight className="w-4 h-4" aria-hidden />
                    </button>
                  </div>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => updateFixture(selectedFixture.id, { y: Math.min(99 - selectedFixture.h, selectedFixture.y + 2) }, 'Colonne déplacée ↓')}
                      className={EDITOR_TOOL_ICON}
                      aria-label="Déplacer la colonne vers le bas"
                    >
                      <ArrowDown className="w-4 h-4" aria-hidden />
                    </button>
                  </div>
                  <p className={cn(EDITOR_HINT, 'text-center')}>Ou glissez la colonne dans la vue 3D</p>
                </div>
              </>
            )}

            {!isScreen && selectedFixture.kind !== 'door' && selectedFixture.kind !== 'stairs' && (
              <div className="pt-2">
                <ElementRotationControls
                  rotation={selectedFixture.rotation ?? 0}
                  onChange={(rot, msg) => updateFixture(selectedFixture.id, { rotation: rot }, msg || 'Orientation équipement')}
                  onDelta={(delta, msg) => updateFixture(selectedFixture.id, { rotation: ((selectedFixture.rotation ?? 0) + delta + 360) % 360 }, msg)}
                  onSmartOrient={(target, msg) => updateBlueprint(orientSelectionTowards(blueprint, [{ kind: 'fixture', id: selectedFixture.id }], target), { message: msg, kind: 'edit' })}
                  title="Rotation & Orientation de l'équipement"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-border">
              <button
                type="button"
                onClick={duplicateSelection}
                className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
              >
                <Copy className="w-3 h-3" /> Dupliquer
              </button>
              <button
                type="button"
                onClick={rotateSelection}
                className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
              >
                <RotateCw className="w-3 h-3" /> Tourner 90°
              </button>
              <button
                type="button"
                onClick={() => updateBlueprint(
                  applyFixtureStyleToSameKind(blueprint, selectedFixture.id),
                  { message: `Style appliqué aux autres ${fixtureStyleFamilyLabel(selectedFixture.kind)}`, kind: 'edit' },
                )}
                className={cn(EDITOR_PANEL_BTN, 'col-span-2 border-primary/30 bg-primary/10 text-primary')}
              >
                Appliquer aux autres {fixtureStyleFamilyLabel(selectedFixture.kind)}
              </button>
            </div>

            {canHaveImage && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className="text-xs font-semibold text-muted flex items-center gap-1">
                  <ImagePlus className="w-3.5 h-3.5" /> {isScreen ? 'Image affichée sur l’écran' : 'Image personnalisée'}
                </p>
                {isScreen ? (
                  <p className="text-xs text-muted leading-relaxed">
                    {selectedFixture.imageUrl
                      ? 'L’image remplit l’écran sans être déformée. Rognez-la pour choisir la partie visible.'
                      : 'Affiche, logo, bande-annonce ou photo des mariés : elle s’affiche sur l’écran en 3D.'}
                  </p>
                ) : null}
                {isScreen && selectedFixture.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- aperçu d'une image déjà importée (URL externe ou intégrée)
                  <img
                    src={selectedFixture.imageUrl}
                    alt="Image affichée sur l’écran"
                    className="w-full aspect-video rounded-[var(--radius-button)] border border-border object-cover bg-black"
                  />
                ) : null}
                {isScreen && selectedFixture.imageUrl && selectedFixture.screenPowered === false ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">L’écran est éteint : allumez-le pour voir l’image en 3D.</p>
                ) : null}
                <button
                  type="button"
                  onClick={() => setCropTarget({ kind: 'fixture', id: selectedFixture.id })}
                  className="w-full py-2 rounded-[var(--radius-button)] border border-primary/30 bg-primary/10 text-primary text-xs font-bold hover:bg-primary/15"
                >
                  {selectedFixture.imageUrl
                    ? 'Modifier / rogner l\'image'
                    : isScreen
                      ? 'Choisir l’image de l’écran'
                      : 'Importer et rogner une image'}
                </button>
                {selectedFixture.imageUrl && (
                  <button
                    type="button"
                    onClick={() => updateFixture(selectedFixture.id, { imageUrl: undefined, imageCrop: undefined }, 'Image retirée')}
                    className={EDITOR_REMOVE}
                  >
                    Retirer l&apos;image
                  </button>
                )}
              </div>
            )}
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFurniture?.kind === 'table') {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="text-sm font-semibold text-foreground">
              {typeof selected?.seatIndex === 'number'
                ? `${selectedFurniture.name} · chaise ${selected.seatIndex + 1}`
                : 'Table'}
            </p>
            {typeof selected?.seatIndex === 'number' ? (
              <p className="text-xs text-muted">
                Siège n°{selected.seatIndex + 1} — cliquez le plateau pour toute la table. Maj+clic pour plusieurs chaises.
              </p>
            ) : null}
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Nom</span>
              <input
                value={selectedFurniture.name}
                onChange={(e) => updateFurniture(selectedFurniture.id, { name: e.target.value })}
                aria-label="Nom de la table"
                className="w-full px-3 py-2 rounded-[var(--radius-button)] border text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs space-y-1">
                <span className="font-semibold text-muted">Forme</span>
                <select
                  value={selectedFurniture.shape}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { shape: e.target.value as TableShape })}
                  aria-label="Forme de la table"
                  className={EDITOR_FIELD}
                >
                  {TABLE_SHAPE_OPTIONS.map(([shape, label]) => (
                    <option key={shape} value={shape} disabled={!caps.tableShapes.includes(shape)}>
                      {tableShapeOptionLabel(shape, label)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs space-y-1">
                <span className="font-semibold text-muted">Places</span>
                <input
                  type="number"
                  min={2}
                  max={40}
                  value={selectedFurniture.capacity}
                  onChange={(e) => {
                    const next = parseInt(e.target.value, 10);
                    if (Number.isFinite(next)) updateFurniture(selectedFurniture.id, { capacity: Math.max(1, Math.min(40, next)) });
                  }}
                  aria-label="Nombre de places de la table"
                  className={EDITOR_FIELD}
                />
              </label>
            </div>
            {supportsOneSideSeating(selectedFurniture.shape) ? (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-muted">Disposition des chaises</span>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Disposition des chaises">
                  {([
                    ['around', 'Tout autour'],
                    ['oneSide', 'Un seul côté'],
                  ] as const).map(([value, text]) => {
                    const active = (selectedFurniture.seatingSide ?? 'around') === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => updateFurniture(
                          selectedFurniture.id,
                          { seatingSide: value === 'around' ? undefined : value, hiddenSeatIndices: [] },
                          value === 'oneSide' ? 'Chaises alignées d’un seul côté, face à la salle' : 'Chaises réparties tout autour',
                        )}
                        className={cn(
                          EDITOR_PANEL_BTN,
                          active ? 'border-primary/40 bg-primary/10 text-primary font-semibold' : 'border-border text-muted hover:bg-surface-muted',
                        )}
                      >
                        {text}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {(() => {
              const [autoW, autoD] = tablePlateSizeMeters(selectedFurniture.shape, selectedFurniture.capacity, undefined, selectedFurniture.seatingSide);
              const fmt = (v: number) => v.toFixed(2).replace('.', ',');
              const round = selectedFurniture.shape === 'round' || selectedFurniture.shape === 'cocktail' || selectedFurniture.shape === 'highTop';
              return (
                <p className="text-xs text-muted">
                  Taille auto pour {selectedFurniture.capacity} places : {round ? `Ø ${fmt(autoW)} m` : `${fmt(autoW)} × ${fmt(autoD)} m`}
                  {selectedFurniture.shape === 'arc' ? '' : ' (≈ 60 cm par convive)'}
                </p>
              );
            })()}

            {/* Dimensions & Radius personnalisés de la table */}
            <div className="p-3 rounded-[var(--radius-card)] bg-surface-muted border border-border/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-primary" />
                  Dimensions & Rayon (m)
                </span>
                {(selectedFurniture.customWidthM || selectedFurniture.customDepthM || selectedFurniture.customRadiusM || selectedFurniture.cornerRadiusM) && (
                  <button
                    type="button"
                    onClick={() => updateFurniture(selectedFurniture.id, {
                      customWidthM: undefined,
                      customDepthM: undefined,
                      customRadiusM: undefined,
                      cornerRadiusM: undefined,
                    }, 'Dimensions réinitialisées en mode auto')}
                    className="text-xs font-semibold px-2 py-0.5 rounded bg-surface hover:bg-surface-muted border border-border text-foreground transition active:scale-[0.98] motion-reduce:active:scale-100"
                    title="Rétablir les dimensions standards automatiques selon le nombre de places"
                  >
                    Auto
                  </button>
                )}
              </div>

              {/* Cas 1 : Table Ronde / Mange-debout / Cocktail */}
              {(selectedFurniture.shape === 'round' || selectedFurniture.shape === 'cocktail' || selectedFurniture.shape === 'highTop') && (() => {
                const [defW] = tablePlateSizeMeters(selectedFurniture.shape, selectedFurniture.capacity, undefined, selectedFurniture.seatingSide);
                const curDiam = selectedFurniture.customWidthM ?? (selectedFurniture.customRadiusM ? selectedFurniture.customRadiusM * 2 : defW);
                const curRadius = selectedFurniture.customRadiusM ?? Math.round((curDiam / 2) * 100) / 100;
                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs space-y-1">
                        <span className="font-medium text-muted">Diamètre (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.5}
                          max={4.5}
                          aria-label="Diamètre de la table en mètres"
                          value={Math.round(curDiam * 100) / 100}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (val && val > 0) {
                              updateFurniture(selectedFurniture.id, {
                                customWidthM: val,
                                customRadiusM: Math.round((val / 2) * 100) / 100,
                              }, 'Diamètre table modifié');
                            }
                          }}
                          className={EDITOR_FIELD}
                        />
                      </label>
                      <label className="text-xs space-y-1">
                        <span className="font-medium text-muted">Rayon / Radius (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.25}
                          max={2.25}
                          aria-label="Rayon de la table en mètres"
                          value={curRadius}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (val && val > 0) {
                              updateFurniture(selectedFurniture.id, {
                                customRadiusM: val,
                                customWidthM: Math.round(val * 2 * 100) / 100,
                              }, 'Rayon table modifié');
                            }
                          }}
                          className={EDITOR_FIELD}
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0.6}
                        max={3.5}
                        step={0.05}
                        value={curDiam}
                        aria-label="Ajuster le diamètre de la table ronde"
                        aria-valuemin={0.6}
                        aria-valuemax={3.5}
                        aria-valuenow={curDiam}
                        aria-valuetext={`${curDiam.toFixed(2)} mètres`}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          updateFurniture(selectedFurniture.id, {
                            customWidthM: val,
                            customRadiusM: Math.round((val / 2) * 100) / 100,
                          }, 'Diamètre table ajusté');
                        }}
                        className="w-full accent-primary cursor-pointer"
                      />
                      <span className="text-xs font-mono text-muted shrink-0 w-14 text-right">
                        Ø {curDiam.toFixed(2)}m
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Cas 2 : Table Ovale */}
              {selectedFurniture.shape === 'oval' && (() => {
                const [defW, defD] = tablePlateSizeMeters(selectedFurniture.shape, selectedFurniture.capacity, undefined, selectedFurniture.seatingSide);
                const curW = selectedFurniture.customWidthM ?? defW;
                const curD = selectedFurniture.customDepthM ?? defD;
                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs space-y-1">
                        <span className="font-medium text-muted">Longueur (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.8}
                          max={6.0}
                          aria-label="Longueur de la table ovale en mètres"
                          value={Math.round(curW * 100) / 100}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (val && val > 0) {
                              updateFurniture(selectedFurniture.id, { customWidthM: val }, 'Longueur table ovale modifiée');
                            }
                          }}
                          className={EDITOR_FIELD}
                        />
                      </label>
                      <label className="text-xs space-y-1">
                        <span className="font-medium text-muted">Élargir / Largeur (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.6}
                          max={3.5}
                          aria-label="Largeur de la table ovale en mètres"
                          value={Math.round(curD * 100) / 100}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (val && val > 0) {
                              updateFurniture(selectedFurniture.id, { customDepthM: val }, 'Largeur table ovale modifiée');
                            }
                          }}
                          className={EDITOR_FIELD}
                        />
                      </label>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted">
                        <span>Élargissement</span>
                        <span className="font-mono">{curW.toFixed(2)}m × {curD.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={3.0}
                        step={0.05}
                        value={curD}
                        aria-label="Élargir le plateau de la table ovale"
                        aria-valuemin={0.6}
                        aria-valuemax={3.0}
                        aria-valuenow={curD}
                        aria-valuetext={`${curD.toFixed(2)} mètres`}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          updateFurniture(selectedFurniture.id, { customDepthM: val }, 'Largeur table ajustée');
                        }}
                        className="w-full accent-primary cursor-pointer"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Cas 3 : Table Rectangulaire, Carrée, ou en Arc */}
              {(selectedFurniture.shape === 'rectangular' || selectedFurniture.shape === 'square' || selectedFurniture.shape === 'arc') && (() => {
                const [defW, defD] = tablePlateSizeMeters(selectedFurniture.shape, selectedFurniture.capacity, undefined, selectedFurniture.seatingSide);
                const curW = selectedFurniture.customWidthM ?? defW;
                const curD = selectedFurniture.customDepthM ?? defD;
                const curCornerR = selectedFurniture.cornerRadiusM ?? 0;
                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs space-y-1">
                        <span className="font-medium text-muted">Longueur (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.6}
                          max={7.0}
                          aria-label="Longueur de la table en mètres"
                          value={Math.round(curW * 100) / 100}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (val && val > 0) {
                              updateFurniture(selectedFurniture.id, {
                                customWidthM: val,
                                ...(selectedFurniture.shape === 'square' ? { customDepthM: val } : {}),
                              }, 'Longueur table modifiée');
                            }
                          }}
                          className={EDITOR_FIELD}
                        />
                      </label>
                      <label className="text-xs space-y-1">
                        <span className="font-medium text-muted">Élargir / Profondeur (m)</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.5}
                          max={3.0}
                          aria-label="Largeur ou profondeur de la table en mètres"
                          value={Math.round(curD * 100) / 100}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (val && val > 0) {
                              updateFurniture(selectedFurniture.id, {
                                customDepthM: val,
                                ...(selectedFurniture.shape === 'square' ? { customWidthM: val } : {}),
                              }, 'Largeur table modifiée');
                            }
                          }}
                          className={EDITOR_FIELD}
                        />
                      </label>
                    </div>

                    {/* Curseur pour élargir la table */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted">
                        <span>Élargir le plateau</span>
                        <span className="font-mono">{curW.toFixed(2)}m × {curD.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={2.5}
                        step={0.05}
                        value={curD}
                        aria-label="Élargir le plateau de la table"
                        aria-valuemin={0.6}
                        aria-valuemax={2.5}
                        aria-valuenow={curD}
                        aria-valuetext={`${curD.toFixed(2)} mètres`}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          updateFurniture(selectedFurniture.id, {
                            customDepthM: val,
                            ...(selectedFurniture.shape === 'square' ? { customWidthM: val } : {}),
                          }, 'Élargissement table');
                        }}
                        className="w-full accent-primary cursor-pointer"
                      />
                    </div>

                    {/* Curseur Rayon des angles / Coins arrondis */}
                    {selectedFurniture.shape !== 'arc' && (
                      <div className="space-y-1 pt-1.5 border-t border-border/50">
                        <div className="flex justify-between text-xs text-muted">
                          <span>Rayon d'angle (Arrondi des coins)</span>
                          <span className="font-mono">{curCornerR > 0 ? `${(curCornerR * 100).toFixed(0)} cm` : 'Angle vif'}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={0.35}
                            step={0.01}
                            value={curCornerR}
                            aria-label="Arrondi des angles de la table en mètres"
                            aria-valuemin={0}
                            aria-valuemax={0.35}
                            aria-valuenow={curCornerR}
                            aria-valuetext={curCornerR > 0 ? `${(curCornerR * 100).toFixed(0)} centimètres` : 'Angle vif'}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              updateFurniture(selectedFurniture.id, { cornerRadiusM: val }, 'Arrondi d’angle table');
                            }}
                            className="w-full accent-primary cursor-pointer"
                          />
                          <span className="text-xs font-mono text-muted shrink-0 w-12 text-right">
                            {curCornerR > 0 ? `${(curCornerR * 100).toFixed(0)}cm` : '0cm'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1"><Palette className="w-3 h-3" /> Couleur de cette table</span>
              <div className="flex gap-2 items-center">
                <input
                  type="color"
                  value={selectedFurniture.tableColor ?? blueprint.metadata.defaultTableColor ?? '#ffffff'}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { tableColor: e.target.value }, 'Couleur de table modifiée')}
                  aria-label="Couleur de cette table"
                  className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => updateFurniture(selectedFurniture.id, { tableColor: undefined }, 'Couleur table réinitialisée')}
                  className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED, 'shrink-0')}
                >
                  Défaut
                </button>
              </div>
            </label>
            <div className="block text-xs space-y-1.5">
              <span className="font-semibold text-muted">Plateau / finition</span>
              <TableSurfacePicker
                value={selectedFurniture.tableSurface ?? blueprint.metadata.defaultTableSurface ?? 'linen'}
                onChange={(tableSurface) => updateFurniture(selectedFurniture.id, { tableSurface }, 'Finition de table')}
              />
            </div>
            {tableAcceptsBase(selectedFurniture.shape) ? (
              <div className="space-y-1.5">
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Piètement</span>
                  <select
                    value={selectedFurniture.tableBase ?? ''}
                    onChange={(e) => updateFurniture(
                      selectedFurniture.id,
                      { tableBase: e.target.value ? (e.target.value as TableBaseStyle) : undefined },
                      e.target.value ? `Piètement : ${tableBaseLabels[e.target.value as TableBaseStyle]}` : 'Piètement d’origine',
                    )}
                    className={EDITOR_FIELD}
                  >
                    <option value="">D’origine ({selectedFurniture.shape === 'round' || selectedFurniture.shape === 'oval' ? 'pied central' : '4 pieds métal'})</option>
                    {(Object.keys(tableBaseLabels) as TableBaseStyle[]).map((id) => (
                      <option key={id} value={id}>{tableBaseLabels[id]}</option>
                    ))}
                  </select>
                </label>
                {selectedFurniture.tableBase ? (
                  <DecorColorField
                    label="Teinte du piètement"
                    value={selectedFurniture.tableBaseColor}
                    fallback={tableBaseDefaultColor[selectedFurniture.tableBase]}
                    onChange={(next) => updateFurniture(selectedFurniture.id, { tableBaseColor: next })}
                  />
                ) : null}
              </div>
            ) : null}
            <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={selectedFurniture.hasCouverts === true}
                onChange={(e) => updateFurniture(selectedFurniture.id, { hasCouverts: e.target.checked }, e.target.checked ? 'Couverts affichés' : 'Couverts masqués')}
                className="rounded border-border size-4"
              />
              Afficher assiettes & couverts
            </label>
            {selectedFurniture.shape !== 'cocktail' && selectedFurniture.shape !== 'highTop' ? (
              <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedFurniture.hasCenterpiece === true}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { hasCenterpiece: e.target.checked }, e.target.checked ? 'Centre de table affiché' : 'Centre de table masqué')}
                  className="rounded border-border size-4"
                />
                Centre de table (bouquet, bougies, décor…)
              </label>
            ) : null}
            {selectedFurniture.hasCenterpiece && selectedFurniture.shape !== 'cocktail' && selectedFurniture.shape !== 'highTop' ? (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Style de centre</span>
                <select
                  value={selectedFurniture.centerpieceStyle ?? 'floral'}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { centerpieceStyle: e.target.value as CenterpieceStyle }, 'Style de centre')}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(centerpieceStyleLabels) as CenterpieceStyle[]).map((style) => (
                    <option key={style} value={style}>{centerpieceStyleLabels[style]}</option>
                  ))}
                </select>
                <span className="block text-muted">{centerpieceStyleHints[selectedFurniture.centerpieceStyle ?? 'floral']}</span>
              </label>
            ) : null}
            {selectedFurniture.hasCouverts === true && (
              <label className="block text-xs space-y-1">
                <span className="font-semibold text-muted">Style de service</span>
                <select
                  value={selectedFurniture.couvertStyle ?? 'classic'}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { couvertStyle: e.target.value as CouvertStyle }, `Service : ${couvertStyleLabels[e.target.value as CouvertStyle]}`)}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(couvertStyleLabels) as CouvertStyle[]).map((style) => (
                    <option key={style} value={style}>{couvertStyleLabels[style]}</option>
                  ))}
                </select>
                <span className="block text-muted">{couvertStyleHints[selectedFurniture.couvertStyle ?? 'classic']}</span>
              </label>
            )}
            {(() => {
              const surface = resolveFurnitureSurfaceAt(blueprint, selectedFurniture.x, selectedFurniture.y, {
                allowTable: false,
                ignoreId: selectedFurniture.id,
              });
              if (!surface) {
                return (
                  <p className={EDITOR_HINT}>
                    Glissez la table sur une moquette, piste ou podium : elle se pose automatiquement dessus (caméra bloquée recommandée).
                  </p>
                );
              }
              return (
                <Alert variant="info">
                  Posée sur « {surface.label} » ({surface.elevationM.toFixed(2)} m)
                </Alert>
              );
            })()}
            <div className="block text-xs space-y-1.5">
              <span className="font-semibold text-muted">Type de chaise</span>
              <ChairTypePicker
                value={selectedFurniture.chairType}
                onChange={(chairType) => updateFurniture(selectedFurniture.id, { chairType }, 'Type de chaise')}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs space-y-1">
                <span className="font-semibold text-muted">Style</span>
                <select
                  value={selectedFurniture.chairStyle ?? 'classic'}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { chairStyle: e.target.value as ChairStyle }, 'Style chaise')}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(chairStyleLabels) as ChairStyle[]).map((k) => (
                    <option key={k} value={k}>{chairStyleLabels[k]}</option>
                  ))}
                </select>
              </label>
              <div className="text-xs space-y-1">
                <span className="font-semibold text-muted">Matériau</span>
                <SeatMaterialPicker
                  value={selectedFurniture.seatMaterial ?? 'fabric'}
                  onChange={(seatMaterial) => updateFurniture(selectedFurniture.id, { seatMaterial }, 'Matériau chaise')}
                />
              </div>
            </div>
            <ChairColorFields
              chairType={selectedFurniture.chairType}
              chairStyle={selectedFurniture.chairStyle}
              seatMaterial={selectedFurniture.seatMaterial}
              seatColor={selectedFurniture.chairSeatColor}
              frameColor={selectedFurniture.chairFrameColor}
              onChange={(patch, message) => updateFurniture(selectedFurniture.id, patch, message)}
            />
            <Gate allowed={caps.canCustomImages} need={{ feature: 'canCustomImages' }}>{renderChairImageUpload(selectedFurniture.id, selectedFurniture.chairImageUrl)}</Gate>
            <Gate allowed={caps.canCustomImages} need={{ feature: 'canCustomImages' }}>{renderTableImageUpload(selectedFurniture.id, selectedFurniture.tableImageUrl)}</Gate>
            <ItemPlacementFields
              canvas={blueprint.canvas}
              x={selectedFurniture.x}
              y={selectedFurniture.y}
              anchor="center"
              showSize={false}
              disabled={readOnly}
              onChange={(patch, msg) => updateFurniture(selectedFurniture.id, patch, msg)}
            />
            <Gate allowed={caps.canRotate} need={{ feature: 'canRotate' }}><ElementRotationControls
                rotation={selectedFurniture.rotation ?? 0}
                onChange={(rot, msg) => updateFurniture(selectedFurniture.id, { rotation: rot }, msg || 'Rotation de table')}
                onDelta={(delta, msg) => updateFurniture(selectedFurniture.id, { rotation: ((selectedFurniture.rotation ?? 0) + delta + 360) % 360 }, msg)}
                onSmartOrient={(target, msg) => updateBlueprint(orientSelectionTowards(blueprint, [{ kind: 'table', id: selectedFurniture.id }], target), { message: msg, kind: 'edit' })}
                title="Rotation & Orientation de la table"
              /></Gate>
            <div className="flex gap-2">
              <Gate allowed={caps.canLock} need={{ feature: 'canLock' }}><button
                  type="button"
                  onClick={() => updateFurniture(selectedFurniture.id, { locked: !selectedFurniture.locked }, selectedFurniture.locked ? 'Table déverrouillée' : 'Table verrouillée')}
                  className={cn(EDITOR_PANEL_BTN, 'flex-1 border-border')}
                >
                  {selectedFurniture.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {selectedFurniture.locked ? 'Déverrouiller' : 'Verrouiller'}
                </button></Gate>
              <Gate allowed={caps.canDuplicate} need={{ feature: 'canDuplicate' }}><button
                  type="button"
                  onClick={duplicateSelectedTable}
                  className={cn(EDITOR_PANEL_BTN, 'flex-1 border-primary/30 bg-primary/10 text-primary')}
                >
                  <Copy className="w-3 h-3" /> Dupliquer
                </button></Gate>
            </div>
            {selectedFurniture.attachedChairs !== false ? (
              <div className="space-y-1.5">
                {typeof selected?.seatIndex === 'number' ? (
                  <div className="space-y-1.5">
                    {(() => {
                      const idx = selected.seatIndex as number;
                      const isPmr = selectedFurniture.pmrSeatIndices?.includes(idx);
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            const currentPmr = selectedFurniture.pmrSeatIndices ?? [];
                            const nextPmr = isPmr
                              ? currentPmr.filter((i) => i !== idx)
                              : [...currentPmr, idx];
                            updateFurniture(
                              selectedFurniture.id,
                              {
                                pmrSeatIndices: nextPmr.length > 0 ? nextPmr : undefined,
                                hasPmrAccess: nextPmr.length > 0 ? true : selectedFurniture.hasPmrAccess,
                              },
                              isPmr ? `Siège ${idx + 1} redevenu standard` : `Siège ${idx + 1} adapté en place PMR`,
                            );
                          }}
                          className={cn(
                            EDITOR_PANEL_BTN,
                            'w-full',
                            isPmr
                              ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold'
                              : 'border-border text-foreground hover:bg-surface-muted',
                          )}
                        >
                          <span aria-hidden>♿</span>
                          {isPmr ? `Siège ${idx + 1} : Place PMR (Active)` : `Adapter siège ${idx + 1} en Place PMR`}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        const next = detachOneTableChair(blueprint, selectedFurniture.id, selected.seatIndex as number);
                        updateBlueprint(next, {
                          message: `Chaise ${selected.seatIndex! + 1} détachée`,
                          kind: 'edit',
                        });
                        const created = next.furniture.filter((f) => f.kind === 'chair' && !blueprint.furniture.some((p) => p.id === f.id));
                        const last = created[created.length - 1];
                        if (last) setSelection([{ kind: 'chair', id: last.id }]);
                      }}
                      className={cn(EDITOR_PANEL_BTN, 'w-full border-primary/30 bg-primary/10 text-primary')}
                    >
                      Détacher cette chaise
                    </button>
                  </div>
                ) : null}
                {/* Option table PMR globale */}
                <div className="p-2.5 rounded-xl border border-border bg-surface flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <span aria-hidden>♿</span> Accès prioritaire PMR
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={selectedFurniture.hasPmrAccess === true}
                      onChange={(e) => {
                        updateFurniture(
                          selectedFurniture.id,
                          { hasPmrAccess: e.target.checked },
                          e.target.checked ? 'Table déclarée accessible PMR' : 'Accès PMR retiré',
                        );
                      }}
                      className="sr-only peer"
                      aria-label="Table accessible PMR avec dégagement adapté"
                    />
                    <div className="w-9 h-5 bg-border peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary-solid"></div>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updateBlueprint(detachTableChairs(blueprint, selectedFurniture.id), {
                      message: 'Chaises détachées — déplacez-les librement',
                      kind: 'edit',
                    });
                  }}
                  className={cn(EDITOR_PANEL_BTN, 'w-full border-border bg-surface text-foreground hover:bg-surface-muted')}
                >
                  Détacher toutes les chaises
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => updateFurniture(selectedFurniture.id, { attachedChairs: true, hiddenSeatIndices: [] }, 'Chaises rattachées à la table')}
                className={cn(EDITOR_PANEL_BTN, 'w-full border-border text-muted')}
              >
                Réafficher chaises autour de la table
              </button>
            )}
            <div className="pt-2 border-t border-border space-y-1.5">
              <p className={EDITOR_HEADING}>Appliquer à toutes les tables</p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['shape']), { message: 'Forme appliquée à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Forme
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['chairType']), { message: 'Chaises appliquées à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Chaises
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['tableColor']), { message: 'Couleur appliquée à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Couleur
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['tableSurface']), { message: 'Finition appliquée à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Plateau
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['capacity']), { message: 'Places appliquées à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Places
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['hasCouverts', 'couvertStyle']), { message: 'Couverts appliqués à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Couverts
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['hasCenterpiece']), { message: 'Centres de table appliqués à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Centres
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['dimensions']), { message: 'Dimensions & rayon appliqués à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  Dimensions & Rayon
                </button>
                <button
                  type="button"
                  onClick={() => updateBlueprint(applyTableStyleToAll(blueprint, selectedFurniture.id, ['pmr']), { message: 'Configuration PMR appliquée à toutes les tables', kind: 'edit' })}
                  className={cn(EDITOR_PANEL_BTN, 'border-border text-muted hover:bg-surface-muted')}
                >
                  <span aria-hidden>♿</span> Config PMR
                </button>
              </div>
            </div>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFurniture?.kind === 'row') {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="flex items-center justify-between gap-2">
              <span className={EDITOR_HEADING}>
                {typeof selected?.seatIndex === 'number'
                  ? `${selectedFurniture.label || 'Rangée'} · siège ${selected.seatIndex + 1}`
                  : 'Rangée / Gradin'}
              </span>
              {selectedFurniture.elevationM ? (
                <span className="text-xs font-semibold tabular-nums text-primary px-2 py-1 rounded-[var(--radius-button)] bg-primary/10">
                  +{selectedFurniture.elevationM} m
                </span>
              ) : null}
            </p>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Libellé"
                value={selectedFurniture.label}
                onChange={(e) => updateFurniture(selectedFurniture.id, { label: e.target.value })}
              />
              <Input
                label="Nom de rang"
                value={selectedFurniture.rowName ?? ''}
                placeholder="ex: Rang A"
                onChange={(e) => updateFurniture(selectedFurniture.id, { rowName: e.target.value })}
              />
            </div>

            <Input
              type="number"
              inputMode="numeric"
              label="Nombre de sièges"
              min={2}
              max={60}
              value={selectedFurniture.seatCount}
              onChange={(e) => {
                // Champ vidé pendant la saisie : on attend un nombre plutôt que d’enregistrer NaN.
                const n = parseInt(e.target.value, 10);
                if (Number.isFinite(n)) updateFurniture(selectedFurniture.id, { seatCount: clampRowSeatCount(n) });
              }}
            />

            <RowBlockPanel
              key={selectedFurniture.groupId ?? selectedFurniture.id}
              blueprint={blueprint}
              rowId={selectedFurniture.id}
              maxRows={caps.maxRows}
              readOnly={readOnly || !caps.canAddRows}
              onChange={(next, message, kind) => updateBlueprint(next, { message, kind: kind ?? 'edit' })}
              onSelectRow={(id) => setSelection([{ kind: 'row', id }])}
              onLimit={(message) => log(message, 'info')}
            />

            {typeof selected?.seatIndex === 'number' && (
              <div className="pt-1">
                {(() => {
                  const idx = selected.seatIndex as number;
                  const isPmr = selectedFurniture.pmrSeatIndices?.includes(idx);
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const currentPmr = selectedFurniture.pmrSeatIndices ?? [];
                        const nextPmr = isPmr
                          ? currentPmr.filter((i) => i !== idx)
                          : [...currentPmr, idx];
                        updateFurniture(
                          selectedFurniture.id,
                          {
                            pmrSeatIndices: nextPmr.length > 0 ? nextPmr : undefined,
                          },
                          isPmr ? `Siège ${idx + 1} redevenu standard` : `Siège ${idx + 1} de la rangée adapté PMR`,
                        );
                      }}
                      className={cn(
                        EDITOR_PANEL_BTN,
                        'w-full',
                        isPmr
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold'
                          : 'border-border text-foreground hover:bg-surface-muted',
                      )}
                    >
                      <span aria-hidden>♿</span>
                      {isPmr ? `Siège ${idx + 1} : Place PMR (Active)` : `Adapter siège ${idx + 1} en Place PMR`}
                    </button>
                  );
                })()}
              </div>
            )}

            {/* Courbure & Gradin (Amphithéâtre Pinterest) */}
            <div className="space-y-2 p-2.5 rounded bg-surface border border-border">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-foreground">Courbure de rangée</span>
                <span className="text-xs font-medium tabular-nums text-muted">{selectedFurniture.curve ?? 0}%</span>
              </div>
              <input
                type="range"
                min={-80}
                max={100}
                value={selectedFurniture.curve ?? 0}
                onChange={(e) => updateFurniture(selectedFurniture.id, { curve: parseInt(e.target.value, 10) }, 'Courbure rangée')}
                className="w-full"
              />

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFurniture.aisleSplit === true}
                    onChange={(e) => updateFurniture(selectedFurniture.id, { aisleSplit: e.target.checked }, 'Allée de passage')}
                    className="rounded border-border size-4"
                  />
                  <span>Allée centrale de passage</span>
                </label>
              </div>
              {selectedFurniture.aisleSplit && (
                <DecorRangeField
                  label="Largeur de l’allée centrale"
                  value={selectedFurniture.aisleWidthPct ?? 14}
                  min={5}
                  max={30}
                  step={1}
                  format={(v) => `${(0.07 + 0.55 * (0.55 + v / 20)).toFixed(2).replace('.', ',')} m de passage`}
                  onChange={(v) => updateFurniture(selectedFurniture.id, { aisleWidthPct: v }, 'Largeur de l’allée centrale')}
                />
              )}
              <DecorRangeField
                label="Passage latéral (escaliers de chaque côté)"
                value={selectedFurniture.sideAisleM ?? 0}
                min={0}
                max={2}
                step={0.05}
                format={(v) => (v > 0 ? `${v.toFixed(2).replace('.', ',')} m` : 'aucun')}
                onChange={(v) => updateFurniture(selectedFurniture.id, { sideAisleM: v > 0 ? v : undefined }, 'Passage latéral')}
              />

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/60">
                <Input
                  type="number"
                  inputMode="decimal"
                  label="Élévation gradin (m)"
                  step={0.05}
                  min={0}
                  max={4}
                  value={selectedFurniture.elevationM ?? 0}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { elevationM: parseFloat(e.target.value) || 0 }, 'Élévation gradin')}
                />

                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFurniture.showSeatNumbers !== false}
                    onChange={(e) => updateFurniture(selectedFurniture.id, { showSeatNumbers: e.target.checked }, 'Numéros sièges')}
                    className="rounded border-border size-4"
                  />
                  <span>Numéros de siège</span>
                </label>
              </div>
            </div>

            <div className="block text-xs space-y-1.5">
              <span className="font-semibold text-muted">Type de siège</span>
              <ChairTypePicker
                value={selectedFurniture.chairType}
                onChange={(chairType) => updateFurniture(selectedFurniture.id, { chairType })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs space-y-1">
                <span className="font-semibold text-muted">Style</span>
                <select
                  value={selectedFurniture.chairStyle ?? 'classic'}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { chairStyle: e.target.value as ChairStyle })}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(chairStyleLabels) as ChairStyle[]).map((k) => (
                    <option key={k} value={k}>{chairStyleLabels[k]}</option>
                  ))}
                </select>
              </label>
              <div className="text-xs space-y-1">
                <span className="font-semibold text-muted">Matériau</span>
                <SeatMaterialPicker
                  value={selectedFurniture.seatMaterial ?? 'fabric'}
                  onChange={(seatMaterial) => updateFurniture(selectedFurniture.id, { seatMaterial })}
                />
              </div>
            </div>
            <ChairColorFields
              chairType={selectedFurniture.chairType}
              chairStyle={selectedFurniture.chairStyle}
              seatMaterial={selectedFurniture.seatMaterial}
              seatColor={selectedFurniture.chairSeatColor}
              frameColor={selectedFurniture.chairFrameColor}
              onChange={(patch, message) => updateFurniture(selectedFurniture.id, patch, message)}
            />
            <Gate allowed={caps.canCustomImages} need={{ feature: 'canCustomImages' }}>{renderChairImageUpload(selectedFurniture.id, selectedFurniture.chairImageUrl)}</Gate>
            <ItemPlacementFields
              canvas={blueprint.canvas}
              x={selectedFurniture.x}
              y={selectedFurniture.y}
              anchor="center"
              showSize={false}
              disabled={readOnly}
              onChange={(patch, msg) => updateFurniture(selectedFurniture.id, patch, msg)}
            />
            <Gate allowed={caps.canRotate} need={{ feature: 'canRotate' }}><div className="pt-2">
                <ElementRotationControls
                  rotation={selectedFurniture.rotation ?? 0}
                  onChange={(rot, msg) => updateFurniture(selectedFurniture.id, { rotation: rot }, msg || 'Orientation rangée')}
                  onDelta={(delta, msg) => updateFurniture(selectedFurniture.id, { rotation: ((selectedFurniture.rotation ?? 0) + delta + 360) % 360 }, msg)}
                  onSmartOrient={(target, msg) => updateBlueprint(orientSelectionTowards(blueprint, [{ kind: 'row', id: selectedFurniture.id }], target), { message: msg, kind: 'edit' })}
                  title="Orientation de la rangée"
                />
              </div></Gate>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={duplicateSelection}
                className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
              >
                <Copy className="w-3 h-3" /> Dupliquer
              </button>
              <button
                type="button"
                onClick={rotateSelection}
                className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
              >
                <RotateCw className="w-3 h-3" /> Tourner 90°
              </button>
            </div>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFurniture?.kind === 'zone' && selectedFurniture.stand) {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <StandPanel
              key={selectedFurniture.id}
              blueprint={blueprint}
              zoneId={selectedFurniture.id}
              readOnly={readOnly || !caps.canZones}
              onChange={(next, message) => { updateBlueprint(next, { message, kind: 'edit' }); selectStand(selectedFurniture.id, next); }}
              onSelectStand={(id) => selectStand(id)}
            />
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button type="button" onClick={duplicateSelection} className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}>
                <Copy className="w-3 h-3" /> Dupliquer
              </button>
              <button type="button" onClick={deleteSelected} className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}>
                <Trash2 className="w-3 h-3" /> Supprimer le bloc
              </button>
            </div>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFurniture?.kind === 'zone' && selectedFurniture.sportField) {
      const kind = selectedFurniture.sportField;
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="text-base font-semibold text-foreground">{selectedFurniture.label}</p>
            <p className={EDITOR_HINT}>
              {SPORT_FIELDS[kind].widthM.toLocaleString('fr-FR')} × {SPORT_FIELDS[kind].lengthM.toLocaleString('fr-FR')} m{isRoundField(kind) ? '.' : ', tracés officiels compris.'}
            </p>
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Terrain</span>
              <select
                value={kind}
                className={EDITOR_FIELD}
                onChange={(e) => {
                  const next = e.target.value as SportFieldKind;
                  const size = SPORT_FIELDS[next];
                  const w = (size.widthM / blueprint.canvas.widthM) * 100;
                  const h = (size.lengthM / blueprint.canvas.heightM) * 100;
                  const cx = selectedFurniture.x + selectedFurniture.w / 2;
                  const cy = selectedFurniture.y + selectedFurniture.h / 2;
                  updateFurniture(selectedFurniture.id, { sportField: next, label: SPORT_FIELD_LABELS[next], x: cx - w / 2, y: cy - h / 2, w, h }, `Terrain : ${SPORT_FIELD_LABELS[next]}`);
                }}
              >
                {(Object.keys(SPORT_FIELDS) as SportFieldKind[]).map((k) => <option key={k} value={k}>{SPORT_FIELD_LABELS[k]}</option>)}
              </select>
            </label>
            <button type="button" onClick={addStandRing} className={cn(EDITOR_PANEL_BTN, 'w-full border-primary/40 text-primary')}>
              <Plus className="w-3 h-3" /> Gradins tout autour
            </button>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button type="button" onClick={() => updateFurniture(selectedFurniture.id, { rotation: (selectedFurniture.rotation ?? 0) === 0 ? 90 : 0 }, 'Terrain tourné')} className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}>
                <RotateCw className="w-3 h-3" /> Tourner 90°
              </button>
              <button type="button" onClick={deleteSelected} className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}>
                <Trash2 className="w-3 h-3" /> Supprimer
              </button>
            </div>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFurniture?.kind === 'zone' && selectedFurniture.space) {
      const room = selectedFurniture;
      const space = selectedFurniture.space;
      const size = [(room.w / 100) * blueprint.canvas.widthM, (room.h / 100) * blueprint.canvas.heightM];
      const m = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
      return (
        <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
          <p className="text-xs font-bold uppercase text-muted">Salle du bâtiment</p>
          <p className="text-xs text-muted">{m(size[0])} × {m(size[1])} m · {m(size[0] * size[1])} m²{space.ceilingM ? ` · plafond à ${m(space.ceilingM)} m` : ''}</p>
          <label className="block text-xs space-y-1">
            <span className="font-semibold text-muted">Nom</span>
            <input value={room.label} maxLength={40} onChange={(e) => updateFurniture(room.id, { label: e.target.value })} className="w-full min-h-11 px-3 rounded-[var(--radius-button)] border text-base sm:text-sm" />
          </label>
          <label className="block text-xs space-y-1">
            <span className="font-semibold text-muted">Sol</span>
            <select
              value={space.floorType ?? ''}
              onChange={(e) => updateFurniture(room.id, { space: { ...space, floorType: (e.target.value || undefined) as FloorType | undefined, floorColor: undefined } }, `Sol de « ${room.label} » modifié`)}
              className={EDITOR_FIELD}
            >
              <option value="">Comme le reste du bâtiment</option>
              {FLOOR_TYPE_PICKER_ORDER.map((type) => <option key={type} value={type}>{floorTypeLabels[type]}</option>)}
            </select>
          </label>
        </div>
      );
    }
    if (selectedFurniture?.kind === 'zone') {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="text-xs font-bold uppercase text-muted">
              {selectedFurniture.zoneKind === 'dance' ? 'Piste de danse' : selectedFurniture.zoneKind === 'carpet' ? 'Moquette' : selectedFurniture.zoneKind === 'plot' ? 'Emplacement sans murs' : 'Zone'}
            </p>
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Libellé</span>
              <input value={selectedFurniture.label} onChange={(e) => updateFurniture(selectedFurniture.id, { label: e.target.value })} className="w-full px-3 py-2 rounded-[var(--radius-button)] border text-sm" />
            </label>
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Type de zone</span>
              <select
                value={selectedFurniture.zoneKind ?? 'custom'}
                onChange={(e) => updateFurniture(selectedFurniture.id, { zoneKind: e.target.value as ZoneKind }, 'Type de zone modifié')}
                className={EDITOR_FIELD}
              >
                {(Object.keys(zoneKindLabels) as ZoneKind[]).filter((k) => k !== 'stand' && k !== 'sport').map((k) => (
                  <option key={k} value={k}>{zoneKindLabels[k]}</option>
                ))}
              </select>
            </label>
            {selectedFurniture.zoneKind === 'plot' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Bordure de l’emplacement">
                  {(Object.keys(plotBorderLabels) as PlotBorderStyle[]).map((b) => {
                    const active = (selectedFurniture.plotBorder ?? 'paint') === b;
                    return (
                      <button
                        key={b}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateFurniture(selectedFurniture.id, { plotBorder: b }, `Bordure : ${plotBorderLabels[b]}`)}
                        className={cn(
                          'min-h-11 rounded-[var(--radius-button)] border px-2 py-1.5 text-xs font-semibold leading-snug transition-colors',
                          active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-foreground hover:border-primary/40',
                        )}
                      >
                        {plotBorderLabels[b]}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Couleur de l’emplacement">
                  <button
                    type="button"
                    onClick={() => updateFurniture(selectedFurniture.id, { color: undefined }, 'Couleur par défaut')}
                    aria-pressed={!selectedFurniture.color}
                    className={cn('size-8 rounded-full border-2 bg-surface text-xs font-bold', !selectedFurniture.color ? 'border-primary' : 'border-border')}
                    title="Blanc (par défaut)"
                  >
                    –
                  </button>
                  {PLOT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateFurniture(selectedFurniture.id, { color: c }, 'Couleur de l’emplacement')}
                      aria-pressed={selectedFurniture.color === c}
                      aria-label={`Couleur ${c}`}
                      className={cn('size-8 rounded-full border-2', selectedFurniture.color === c ? 'border-foreground' : 'border-transparent')}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                {!openSpace ? (
                  <button type="button" onClick={toggleOpenSpace} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'w-full justify-center')}>
                    <Fence className="w-3.5 h-3.5" aria-hidden /> Passer en espace ouvert (sans murs)
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Matériau / sol</span>
                  <ZoneMaterialPicker
                    value={selectedFurniture.material ?? 'vinyl'}
                    onChange={(material) => updateFurniture(selectedFurniture.id, { material }, 'Matériau de zone modifié')}
                  />
                </label>
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Teinte</span>
                  <input
                    type="color"
                    value={selectedFurniture.color ?? '#312e81'}
                    onChange={(e) => updateFurniture(selectedFurniture.id, { color: e.target.value }, 'Couleur de zone')}
                    aria-label="Teinte de la zone"
                    className="w-full min-h-11 rounded-[var(--radius-button)] border border-border cursor-pointer"
                  />
                </label>
              </>
            )}
            {selectedFurniture.zoneKind === 'dance' ? (
              <div className="space-y-2 rounded-[var(--radius-button)] border border-border bg-surface p-2.5">
                <p className="text-sm font-semibold text-foreground">Habillage de la piste</p>
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Style de piste">
                  {(Object.keys(DANCE_FLOOR_STYLE_LABELS) as DanceFloorStyle[]).map((style) => {
                    const active = (selectedFurniture.danceStyle ?? 'classic') === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateFurniture(selectedFurniture.id, { danceStyle: style }, `Piste : ${DANCE_FLOOR_STYLE_LABELS[style]}`)}
                        className={cn(
                          'min-h-11 rounded-[var(--radius-button)] border px-2 py-1.5 text-left text-xs font-semibold leading-snug transition-colors',
                          active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-foreground hover:border-primary/40',
                        )}
                      >
                        {DANCE_FLOOR_STYLE_LABELS[style]}
                      </button>
                    );
                  })}
                </div>
                {selectedFurniture.danceStyle === 'ledTiles' ? (
                  <label className="block text-xs space-y-1">
                    <span className="font-semibold text-muted">Animation des dalles</span>
                    <select
                      value={selectedFurniture.danceLedPattern ?? 'rainbow'}
                      onChange={(e) => updateFurniture(selectedFurniture.id, { danceLedPattern: e.target.value as DanceLedPattern }, 'Animation de la piste LED')}
                      className={EDITOR_FIELD}
                    >
                      {(Object.keys(DANCE_LED_PATTERN_LABELS) as DanceLedPattern[]).map((p) => (
                        <option key={p} value={p}>{DANCE_LED_PATTERN_LABELS[p]}</option>
                      ))}
                    </select>
                    <span className="block text-muted">La teinte ci-dessus colore la vague, le damier et l’onde.</span>
                  </label>
                ) : null}
                <label className="block text-xs space-y-1">
                  <span className="font-semibold text-muted">Monogramme au centre</span>
                  <input
                    value={selectedFurniture.danceMonogram ?? ''}
                    maxLength={12}
                    placeholder="Ex. A & J"
                    onChange={(e) => updateFurniture(selectedFurniture.id, { danceMonogram: e.target.value || undefined }, 'Monogramme de la piste')}
                    className={EDITOR_FIELD}
                  />
                </label>
                <label className="flex items-center gap-2 min-h-11 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedFurniture.danceMirrorBall === true}
                    onChange={(e) => updateFurniture(selectedFurniture.id, { danceMirrorBall: e.target.checked }, e.target.checked ? 'Boule à facettes ajoutée' : 'Boule à facettes retirée')}
                    className="rounded border-border size-4"
                  />
                  <span>Boule à facettes au-dessus</span>
                </label>
              </div>
            ) : null}
            <ItemPlacementFields
              canvas={blueprint.canvas}
              x={selectedFurniture.x}
              y={selectedFurniture.y}
              w={selectedFurniture.w}
              h={selectedFurniture.h}
              anchor="topLeft"
              minSizeM={0.5}
              disabled={readOnly}
              onChange={(patch, msg) => updateFurniture(selectedFurniture.id, patch, msg)}
            />
            <div className="space-y-2 pt-1 border-t border-border">
              <p className={EDITOR_HEADING}>Direction / placement</p>
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Déplacer la zone vers le haut"
                  onClick={() => updateFurniture(selectedFurniture.id, { y: Math.max(2, selectedFurniture.y - 3) }, 'Zone déplacée ↑')}
                  className={EDITOR_TOOL_ICON}
                >
                  <ArrowUp className="w-4 h-4" aria-hidden />
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Déplacer la zone vers la gauche"
                    onClick={() => updateFurniture(selectedFurniture.id, { x: Math.max(2, selectedFurniture.x - 3) }, 'Zone déplacée ←')}
                    className={EDITOR_TOOL_ICON}
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Centrer la zone"
                    onClick={() => updateFurniture(selectedFurniture.id, { x: 50 - selectedFurniture.w / 2, y: 50 - selectedFurniture.h / 2 }, 'Zone centrée')}
                    className={cn(EDITOR_TOOL_ICON, 'bg-primary/10 border-primary/40 text-primary')}
                  >
                    <Home className="w-4 h-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Déplacer la zone vers la droite"
                    onClick={() => updateFurniture(selectedFurniture.id, { x: Math.min(98 - selectedFurniture.w, selectedFurniture.x + 3) }, 'Zone déplacée →')}
                    className={EDITOR_TOOL_ICON}
                  >
                    <ArrowRight className="w-4 h-4" aria-hidden />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="Déplacer la zone vers le bas"
                  onClick={() => updateFurniture(selectedFurniture.id, { y: Math.min(98 - selectedFurniture.h, selectedFurniture.y + 3) }, 'Zone déplacée ↓')}
                  className={EDITOR_TOOL_ICON}
                >
                  <ArrowDown className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {([
                  { deg: 0, label: 'Haut' },
                  { deg: 90, label: 'Droite' },
                  { deg: 180, label: 'Bas' },
                  { deg: 270, label: 'Gauche' },
                ] as const).map(({ deg, label }) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => updateFurniture(selectedFurniture.id, { rotation: deg }, `Orientation ${label}`)}
                    className={cn(
                      'min-h-11 rounded-[var(--radius-button)] border text-sm font-medium',
                      (selectedFurniture.rotation ?? 0) === deg
                        ? 'bg-primary/10 border-primary/40 text-primary'
                        : 'bg-surface text-muted',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {selectedFurniture.zoneKind !== 'plot' ? (
                <p className={EDITOR_HINT}>La flèche jaune dans la vue 3D indique l’orientation de la zone.</p>
              ) : null}
            </div>
            <p className={EDITOR_HINT}>Glissez aussi la zone dans la vue 3D.</p>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={duplicateSelection}
                className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
              >
                <Copy className="w-3 h-3" /> Dupliquer
              </button>
              <button
                type="button"
                onClick={rotateSelection}
                className={cn(EDITOR_PANEL_BTN, 'border-border text-muted')}
              >
                <RotateCw className="w-3 h-3" /> Tourner 90°
              </button>
            </div>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    if (selectedFurniture?.kind === 'chair') {
      return (
        <div className="space-y-3">
          <div className="p-4 bg-surface-muted rounded-[var(--radius-card)] border space-y-3">
            <p className="text-xs font-bold uppercase text-muted">
              {selectedFurniture.chairType === 'ARMCHAIR' ? 'Fauteuil' : 'Chaise libre'}
            </p>
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Libellé</span>
              <input value={selectedFurniture.label ?? ''} onChange={(e) => updateFurniture(selectedFurniture.id, { label: e.target.value })} className="w-full px-3 py-2 rounded-[var(--radius-button)] border text-sm" />
            </label>
            <div className="block text-xs space-y-1.5">
              <span className="font-semibold text-muted">Type</span>
              <ChairTypePicker
                value={selectedFurniture.chairType}
                onChange={(chairType) => updateFurniture(selectedFurniture.id, { chairType })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs space-y-1">
                <span className="font-semibold text-muted">Style</span>
                <select
                  value={selectedFurniture.chairStyle ?? 'lounge'}
                  onChange={(e) => updateFurniture(selectedFurniture.id, { chairStyle: e.target.value as ChairStyle }, 'Style siège')}
                  className={EDITOR_FIELD}
                >
                  {(Object.keys(chairStyleLabels) as ChairStyle[]).map((k) => (
                    <option key={k} value={k}>{chairStyleLabels[k]}</option>
                  ))}
                </select>
              </label>
              <div className="text-xs space-y-1">
                <span className="font-semibold text-muted">Matériau</span>
                <SeatMaterialPicker
                  value={selectedFurniture.seatMaterial ?? 'velvet'}
                  onChange={(seatMaterial) => updateFurniture(selectedFurniture.id, { seatMaterial }, 'Matériau siège')}
                />
              </div>
            </div>
            <ChairColorFields
              chairType={selectedFurniture.chairType}
              chairStyle={selectedFurniture.chairStyle}
              seatMaterial={selectedFurniture.seatMaterial}
              seatColor={selectedFurniture.chairSeatColor}
              frameColor={selectedFurniture.chairFrameColor}
              onChange={(patch, message) => updateFurniture(selectedFurniture.id, patch, message)}
            />
            <ItemPlacementFields
              canvas={blueprint.canvas}
              x={selectedFurniture.x}
              y={selectedFurniture.y}
              anchor="center"
              showSize={false}
              disabled={readOnly}
              onChange={(patch, msg) => updateFurniture(selectedFurniture.id, patch, msg)}
            />
            <Gate allowed={caps.canRotate} need={{ feature: 'canRotate' }}><ElementRotationControls
                rotation={selectedFurniture.rotation ?? 0}
                onChange={(rot, msg) => updateFurniture(selectedFurniture.id, { rotation: rot }, msg || 'Orientation chaise')}
                onDelta={(delta, msg) => updateFurniture(selectedFurniture.id, { rotation: ((selectedFurniture.rotation ?? 0) + delta + 360) % 360 }, msg)}
                onSmartOrient={(target, msg) => updateBlueprint(orientSelectionTowards(blueprint, [{ kind: 'chair', id: selectedFurniture.id }], target), { message: msg, kind: 'edit' })}
                isChair={true}
                title="Orientation de la chaise"
              /></Gate>
            <Gate allowed={caps.canCustomImages} need={{ feature: 'canCustomImages' }}>{renderChairImageUpload(selectedFurniture.id, selectedFurniture.chairImageUrl)}</Gate>
            <div className="pt-1">
              <button
                type="button"
                onClick={duplicateSelectedChair}
                className={cn(EDITOR_PANEL_BTN, 'w-full border-border text-muted')}
              >
                <Copy className="w-3 h-3" /> Dupliquer la chaise
              </button>
            </div>
            {(() => {
              const surface = resolveFurnitureSurfaceAt(blueprint, selectedFurniture.x, selectedFurniture.y, {
                allowTable: false,
                ignoreId: selectedFurniture.id,
              });
              if (!surface) {
                return (
                  <p className="text-xs text-muted">Glissez le siège sur une moquette, piste ou podium pour le poser dessus.</p>
                );
              }
              return (
                <Alert variant="info">
                  Posé sur « {surface.label} » ({surface.elevationM.toFixed(2)} m)
                </Alert>
              );
            })()}
            <p className="text-xs text-muted">Glissez la chaise librement dans la vue 3D.</p>
          </div>
          <LayoutActionPanel actions={actionLog} />
        </div>
      );
    }

    return null;
  };

  const templateBar = !readOnly && caps.canTemplates && (
    <details
      id="editor-templates"
      open={templatesOpen}
      onToggle={(event) => setTemplatesOpen(event.currentTarget.open)}
      className="group rounded-[var(--radius-card)] border border-border bg-surface overflow-hidden scroll-mt-4"
    >
      <summary className="min-h-11 px-3 flex items-center justify-between gap-2 text-sm font-semibold text-foreground cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <LayoutTemplate className="w-3.5 h-3.5" aria-hidden /> Modèles de salle
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-3 pb-3 space-y-3 border-t border-border">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 min-h-11 text-sm text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={keepTemplateStyle}
            onChange={(e) => setKeepTemplateStyle(e.target.checked)}
            className="rounded border-border size-4"
          />
          Conserver thème et sol
        </label>
        <div className="w-[8.5rem]">
          <Input
            type="number"
            inputMode="numeric"
            label="Places au total"
            min={2}
            max={400}
            value={tplParams.totalSeats ?? 64}
            onChange={(e) => {
              const totalSeats = Math.max(2, parseInt(e.target.value, 10) || 2);
              const per = tplParams.seatsPerTable ?? 8;
              setTplParams((p) => ({
                ...p,
                totalSeats,
                tableCount: Math.max(1, Math.ceil(totalSeats / per)),
                rowCount: Math.max(1, Math.ceil(totalSeats / (p.seatsPerRow ?? per))),
              }));
            }}
            title="Cliquez ensuite un modèle pour générer ce nombre de places"
          />
        </div>
        <div className="w-[8.5rem]">
          <Input
            type="number"
            inputMode="numeric"
            label="Places / table"
            min={2}
            max={24}
            value={tplParams.seatsPerTable ?? 8}
            onChange={(e) => {
              const seatsPerTable = Math.max(2, parseInt(e.target.value, 10) || 2);
              const total = tplParams.totalSeats ?? 64;
              setTplParams((p) => ({
                ...p,
                seatsPerTable,
                seatsPerRow: seatsPerTable,
                tableCount: Math.max(1, Math.ceil(total / seatsPerTable)),
              }));
            }}
          />
        </div>
        <p className="text-sm text-muted pb-2">
          {Math.max(1, Math.ceil((tplParams.totalSeats ?? 64) / (tplParams.seatsPerTable ?? 8)))} tables · cliquez un modèle
        </p>
        <label className="block min-w-[8.5rem]">
          <span className="block text-xs font-semibold text-foreground mb-1.5">Forme</span>
          <select
            value={tplParams.tableShape ?? 'round'}
            onChange={(e) => setTplParams((p) => ({ ...p, tableShape: e.target.value as TableShape }))}
            className={EDITOR_FIELD}
          >
            {(Object.keys(tableShapeLabels) as TableShape[]).map((shape) => (
              <option key={shape} value={shape} disabled={!caps.tableShapes.includes(shape)}>
                {tableShapeOptionLabel(shape, tableShapeLabels[shape])}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-[8.5rem]">
          <span className="block text-xs font-semibold text-foreground mb-1.5">Chaises</span>
          <select
            value={tplParams.chairType ?? 'BANQUET'}
            onChange={(e) => setTplParams((p) => ({ ...p, chairType: e.target.value as ChairType }))}
            className={EDITOR_FIELD}
          >
            {Object.entries(chairTypeLabels).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 border-t border-border-subtle" role="tablist" aria-label="Catégories de modèles">
        {TEMPLATE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={templateCategory === cat.id}
            onClick={() => setTemplateCategory(cat.id)}
            className={cn(
              'px-3 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap transition border min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              templateCategory === cat.id
                ? 'bg-primary-solid text-primary-foreground border-transparent shadow-2xs font-bold'
                : 'bg-surface border-border text-muted hover:text-foreground hover:bg-surface-muted',
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {filteredTemplates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => applyTemplate(tpl.id)}
            className={cn(
              'shrink-0 text-left min-h-11 px-3.5 py-2.5 rounded-[var(--radius-card)] border text-sm font-medium transition min-w-[150px] max-w-[240px]',
              blueprint.templateId === tpl.id
                ? 'bg-primary/10 border-primary/50 text-primary font-bold shadow-2xs'
                : 'bg-surface border-border text-foreground hover:border-primary/40 hover:bg-surface-muted/50',
            )}
          >
            <span className="block truncate font-bold text-foreground">{tpl.name}</span>
            <span className="text-xs text-muted line-clamp-1 mt-0.5">{tpl.description}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border-subtle">
        <p className="text-sm font-semibold text-foreground shrink-0">Mes modèles</p>
        <div className="min-w-[140px] flex-1 max-w-[220px]">
          <Input
            label="Nom du modèle"
            value={customTplName}
            onChange={(e) => setCustomTplName(e.target.value)}
            placeholder="Nom du modèle"
          />
        </div>
        <button
          type="button"
          onClick={saveCurrentAsTemplate}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_ON)}
        >
          <BookmarkPlus className="w-3 h-3" />
          Enregistrer le plan
        </button>
        {(blueprint.metadata.customTemplates ?? []).map((tpl) => (
          <span key={tpl.id} className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => applyCustomTemplate(tpl.id)}
              className={cn(EDITOR_TOOL, blueprint.templateId === tpl.id ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
              title={tpl.description || tpl.name}
            >
              {tpl.name}
            </button>
            <button
              type="button"
              onClick={() => updateBlueprint(deleteCustomTemplateFromBlueprint(blueprint, tpl.id), { message: `Modèle « ${tpl.name} » supprimé`, kind: 'template' })}
              className={EDITOR_TOOL_ICON}
              aria-label={`Supprimer le modèle ${tpl.name}`}
              title="Supprimer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      </div>
    </details>
  );

  /** Contrôles d’analyse : dans l’en-tête sur desktop, dans l’onglet Ajouter sur mobile. */
  const verifyTools = !readOnly ? (
    <>
      <button
        type="button"
        onClick={() => setClearanceModalOpen(true)}
        data-tour="verify"
        title="Gérer et optimiser les espacements réels (Ctrl+Alt+O)"
        className={cn(
          EDITOR_TOOL,
          clearanceReport.conflicts.length > 0
            ? 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200 font-bold'
            : EDITOR_TOOL_IDLE,
        )}
      >
        <MoveHorizontal className="w-3.5 h-3.5" aria-hidden />
        Espacements
        {clearanceReport.conflicts.length > 0 ? (
          <span className="px-1.5 py-0.5 rounded-full bg-amber-500/25 text-xs font-bold">
            {clearanceReport.conflicts.length}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        onClick={() => setShortcutsModalOpen(true)}
        title="Consulter les raccourcis clavier"
        aria-label="Raccourcis clavier"
        data-tour="shortcuts"
        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'px-0 min-w-11 pointer-coarse:hidden')}
      >
        <Keyboard className="w-4 h-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => setInventoryModalOpen(true)}
        title="Consulter l'inventaire matériel et la nomenclature (BOM)"
        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
      >
        <ClipboardList className="w-3.5 h-3.5" aria-hidden /> Matériel
        {inventoryReport.items.length > 0 ? (
          <span className="px-1.5 py-0.5 rounded-full bg-primary/20 text-primary text-xs font-bold">
            {inventoryReport.items.length}
          </span>
        ) : null}
      </button>
      {onRegenerate && (
        <button type="button" onClick={() => { onRegenerate(); }} className={cn(EDITOR_TOOL, EDITOR_TOOL_ON)}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden /> Régénérer
        </button>
      )}
      {/* Toujours à sa place : apparu à la sélection, il poussait la barre à la ligne et le plan sautait sous la souris. */}
      <button
        type="button"
        onClick={deleteSelected}
        disabled={selection.length === 0}
        title={selection.length > 1 ? `Supprimer la sélection (${selection.length})` : 'Supprimer la sélection'}
        aria-label={selection.length > 1 ? `Supprimer (${selection.length})` : 'Supprimer'}
        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'px-0 min-w-11 disabled:opacity-40')}
      >
        <Trash2 className="w-4 h-4" aria-hidden />
      </button>
    </>
  ) : null;

  const runTourAction = (kind: EditorTourAction) => {
    if (kind === 'openQuickAdd') openQuickAdd();
    else if (kind === 'addTable') addTable();
    else if (kind === 'toggle3d') viewShortcutsRef.current.toggleView();
    else if (kind === 'openTemplates') setTemplatesOpen(true);
    else if (kind === 'openShortcuts') setShortcutsModalOpen(true);
    else if (kind === 'openStudio') setStudioOpen(true);
  };

  /** Tout ce que la barre « Ajouter » sait poser, pour la palette de recherche (Ctrl+K). */
  const buildQuickAddActions = (): QuickAddAction[] => {
    const out: QuickAddAction[] = [];
    const can = (kind: string) => caps.canFixtures && caps.fixtureKinds.includes(kind as (typeof caps.fixtureKinds)[number]);
    const push = (id: string, label: string, group: string, run: () => void, keywords?: string) => out.push({ id, label, group, run, keywords });
    push('table', 'Table', 'Mobilier', addTable, 'ronde banquet invités');
    push('free-chair', 'Fauteuil', 'Mobilier', addFreeChair, 'chaise siège');
    if (!openSpace) push('wall-art', 'Image ou graffiti sur un mur', 'Murs', selectWallForArt, 'photo affiche logo tableau tag graffiti mural décor');
    if (caps.tableShapes.includes('arc')) push('arc-ring', 'Anneau d’arcs', 'Mobilier', addArcRing, 'tables arc');
    if (caps.canAddRows) {
      push('row', 'Rangée de chaises', 'Mobilier', addRow, 'conférence théâtre');
      push('amphitheater', 'Amphithéâtre…', 'Mobilier', () => setQuickCreate('amphitheater'), 'gradins');
      push('chair-groups', 'Groupes de chaises…', 'Mobilier', () => setQuickCreate('chairs'), 'rangées');
    }
    if (caps.canZones) {
      (Object.keys(STAND_CHOICE_LABELS) as StandKindChoice[]).forEach((choice) => push(`stand-${choice}`, STAND_CHOICE_LABELS[choice], 'Gradins et terrains', () => addStand(choice), 'gradins tribune balcon amphithéâtre théâtre stade places marches escaliers pupitres université cours bancs antique'));
      push('stand-ring', 'Gradins tout autour', 'Gradins et terrains', addStandRing, 'gradins anneau arène amphithéâtre romain cirque stade scène centrale');
      (Object.keys(SPORT_FIELDS) as SportFieldKind[]).forEach((kind) => push(`sport-${kind}`, SPORT_FIELD_LABELS[kind], 'Gradins et terrains', () => addSportField(kind), 'terrain stade sport football basket handball volley piste arène cirque théâtre antique'));
      push('zone-dance', 'Piste de danse', 'Zones', () => addZone('Piste de danse', { zoneKind: 'dance', material: 'vinyl' }), 'dancefloor');
      push('zone-vip', 'Espace VIP', 'Zones', () => addZone('Espace VIP', { zoneKind: 'vip', material: 'marble' }));
      push('zone-buffet', 'Zone buffet', 'Zones', () => addZone('Zone buffet', { zoneKind: 'buffet', material: 'wood' }));
      push('carpet', 'Moquette', 'Zones', addCarpet, 'tapis sol');
      push('zone-plot', 'Emplacement sans murs', 'Zones', addPlot, 'stand lot espace ouvert marquage');
      push('zone-plots', 'Grille d’emplacements numérotés', 'Zones', () => setQuickCreate('plots'), 'stands lots marché exposants');
    }
    if (can('bar')) {
      (Object.keys(barStyleLabels) as BarStyle[]).forEach((style) => push(`bar-${style}`, barStyleLabels[style], 'Bars', () => addBarFixture(style), `bar comptoir ${barStyleHints[style]}`));
    }
    if (can('podium')) {
      (Object.keys(podiumStyleLabels) as PodiumStyle[]).forEach((style) => push(`podium-${style}`, podiumStyleLabels[style], 'Podiums', () => addPodiumFixture(style), 'podium estrade'));
    }
    if (can('instrument')) {
      (Object.keys(instrumentStyleLabels) as InstrumentStyle[]).forEach((style) => push(`instrument-${style}`, instrumentStyleLabels[style], 'Instruments', () => addInstrumentFixture(style), 'musique concert'));
    }
    if (can('chandelier')) {
      (Object.keys(chandelierFixtureStyleLabels) as ChandelierFixtureStyle[]).forEach((style) => push(`chandelier-${style}`, chandelierFixtureStyleLabels[style], 'Lustres', () => addChandelierFixture(style), 'lustre suspension lumière'));
    }
    if (can('door') && !openSpace) {
      (Object.keys(doorStyleLabels) as DoorStyle[]).forEach((style) => push(`door-${style}`, doorStyleLabels[style], 'Portes', () => addDoorFixture(style), 'porte entrée'));
    }
    if (can('aisle')) {
      (Object.keys(aisleStyleLabels) as AisleStyle[]).forEach((style) => push(`aisle-${style}`, aisleStyleLabels[style], 'Allées', () => addAisleCustomStyle(style), 'allée tapis cérémonie'));
    }
    if (can('speaker')) {
      SPEAKER_STYLES.forEach((style) => push(`speaker-${style.id}`, style.label, 'Sono', () => addSpeakerFixture(style.id), `musique enceinte baffle son danse ${style.hint}`));
    }
    if (can('screen')) {
      (Object.keys(screenKindLabels) as ScreenKind[]).forEach((kind) => push(`screen-${kind}`, screenKindLabels[kind], 'Écrans', () => addScreenFixture(kind), 'écran vidéo'));
    }
    if (can('homeFurniture')) {
      HOME_FURNITURE_ORDER.forEach((style) => push(`home-${style}`, HOME_FURNITURE_META[style].label, HOME_FURNITURE_GROUP_LABELS[HOME_FURNITURE_META[style].group], () => addHomeFurniture(style), `maison ${HOME_FURNITURE_META[style].hint}`));
    }
    if (can('landscape')) {
      LANDSCAPE_STYLE_ORDER.forEach((style) => push(`landscape-${style}`, LANDSCAPE_STYLE_META[style].label, 'Extérieur', () => addLandscapeFixture(style), `jardin ${LANDSCAPE_STYLE_META[style].hint}`));
      POOL_TYPE_ORDER.filter((type) => type !== 'classic').forEach((type) => push(`pool-${type}`, POOL_TYPE_META[type].label, 'Extérieur', () => addLandscapeFixture('pool', type), `piscine bassin ${POOL_TYPE_META[type].hint}`));
    }
    const simple: Array<[string, string, string, string?]> = [
      ['stage', 'Scène', 'Décor', 'estrade spectacle'],
      ['djBooth', 'Cabine DJ', 'Décor', 'musique platines'],
      ['buffet', 'Buffet + couverts', 'Décor', 'repas traiteur'],
      ['arch', 'Arche', 'Décor', 'cérémonie mariage fleurs'],
      ['flower', 'Fleurs', 'Décor', 'bouquet composition'],
      ['pedestal', 'Colonne fleurie', 'Décor', 'piédestal'],
      ['stringLight', 'Guirlande lumineuse', 'Décor', 'guinguette'],
      ['partition', 'Cloison', 'Décor', 'paravent séparation'],
      ['decal', 'Sticker de sol', 'Décor', 'logo monogramme'],
      ['fountain', 'Fontaine', 'Extérieur', 'eau'],
      ['gazebo', 'Tonnelle', 'Extérieur', 'pergola'],
      ['parasol', 'Parasol', 'Extérieur', 'ombre'],
      ['column', 'Colonne', 'Bâtiment', 'pilier poteau'],
      ['perimeter', 'Périmètre', 'Bâtiment', 'contour limite'],
      ['orderCounter', 'Caisse POS', 'Resto & Shop', 'comptoir commande'],
      ['pickupCounter', 'Comptoir de retrait', 'Resto & Shop', 'commande'],
      ['pizzaOven', 'Four à pizza', 'Resto & Shop', 'cuisine'],
      ['loungeSofa', 'Canapé lounge', 'Resto & Shop', 'sofa salon'],
    ];
    simple.forEach(([kind, label, group, keywords]) => {
      if (can(kind)) push(`fixture-${kind}`, label, group, () => addFixture(kind as RoomLayoutBlueprint['fixtures'][number]['kind']), keywords);
    });
    if (can('corridor')) push('corridor', 'Couloir', 'Bâtiment', addCorridor, 'circulation passage');
    push('booth', 'Cabine Booth', 'Resto & Shop', addBoothAssembly, 'banquette restaurant');
    push('parasol-table', 'Table parasol', 'Resto & Shop', addParasolTable, 'terrasse');
    return out;
  };

  useEffect(() => {
    buildQuickAddRef.current = buildQuickAddActions;
  });

  const toolbar = !readOnly && (
    <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-4 lg:gap-y-2" role="toolbar" aria-label="Outils du plan">
      <ToolbarCluster label="Ajouter">
      <button type="button" onClick={openQuickAdd} data-tour="quick-add" className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'lg:hidden')} title="Rechercher un élément à ajouter">
        <Search className="w-3.5 h-3.5" aria-hidden /> Rechercher
      </button>
      <button type="button" onClick={startTour} data-tour="tour" className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'lg:hidden')} title="Visite guidée de l’éditeur">
        <GraduationCap className="w-3.5 h-3.5" aria-hidden /> Guide
      </button>
      <button type="button" onClick={() => setAssistantOpen(true)} data-tour="assistant" className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'lg:hidden')} title="Poser une question sur l’éditeur">
        <MessageCircle className="w-3.5 h-3.5" aria-hidden /> Assistant
      </button>
      <EditorToolGroup
        id="furniture"
        closeOnPick
        label="Mobilier"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <button type="button" onClick={addTable} className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}>
        <Plus className="w-3.5 h-3.5" aria-hidden /> Table
      </button>
      <Gate allowed={caps.tableShapes.includes('arc')} need={{ shape: 'arc' }}><button
          type="button"
          onClick={addArcRing}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Six tables en arc autour d’un centre"
        >
          Anneau d’arcs
        </button></Gate>
      <Gate allowed={caps.canAddRows} need={{ feature: 'canAddRows' }}><>
          <button type="button" onClick={addRow} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
            <Plus className="w-3.5 h-3.5" aria-hidden /> Rangée
          </button>
          <button
            type="button"
            onClick={() => setQuickCreate(quickCreate === 'amphitheater' ? null : 'amphitheater')}
            className={cn(EDITOR_TOOL, quickCreate === 'amphitheater' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
            title="Générateur d’amphithéâtre et gradins en arc (Pinterest)"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden /> Amphithéâtre…
          </button>
          <button
            type="button"
            onClick={() => setQuickCreate(quickCreate === 'chairs' ? null : 'chairs')}
            className={cn(EDITOR_TOOL, quickCreate === 'chairs' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
            title="Créer plusieurs groupes de chaises en une fois"
          >
            Groupes chaises
          </button>
        </></Gate>
      <button type="button" onClick={addFreeChair} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Fauteuil</button>
      <button
        type="button"
        onClick={() => {
          const next = !blueprint.metadata.dressAllTables;
          updateBlueprint({
            ...blueprint,
            metadata: { ...blueprint.metadata, dressAllTables: next },
          }, { message: next ? 'Toutes les tables sont dressées (vaisselle d’apparat)' : 'Dressage standard des tables', kind: 'settings' });
        }}
        title="Dresser automatiquement toutes les tables de banquet (assiettes de porcelaine, verres à pied, serviettes et centres de table)"
        className={cn(EDITOR_TOOL, blueprint.metadata.dressAllTables ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
      >
        <Sparkles className="w-3.5 h-3.5" aria-hidden />
        {blueprint.metadata.dressAllTables ? 'Tables dressées ON' : 'Dresser tables'}
      </button>
      </EditorToolGroup>

      <EditorToolGroup
        id="hospitality"
        closeOnPick
        label="Resto & Shop"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
        <button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'hospitality' ? null : 'hospitality')}
          className={cn(EDITOR_TOOL, quickCreate === 'hospitality' ? EDITOR_TOOL_ON : EDITOR_TOOL_PRIMARY)}
          title="Comptoirs, four à pizza, banquettes, beauté & parasols"
          aria-expanded={quickCreate === 'hospitality'}
          aria-controls={QUICK_PANEL.hospitality.id}
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden /> Resto & Shop…
        </button>
        <Gate allowed={caps.fixtureKinds.includes('orderCounter')} need={{ fixture: 'orderCounter' }}><button
            type="button"
            onClick={() => addFixture('orderCounter')}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
            title="Comptoir de commande avec terminal POS"
          >
            Caisse POS
          </button></Gate>
        <Gate allowed={caps.fixtureKinds.includes('pickupCounter')} need={{ fixture: 'pickupCounter' }}><button
            type="button"
            onClick={() => addFixture('pickupCounter')}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
            title="Comptoir de retrait des commandes"
          >
            Retrait
          </button></Gate>
        <Gate allowed={caps.fixtureKinds.includes('pizzaOven')} need={{ fixture: 'pizzaOven' }}><button
            type="button"
            onClick={() => addFixture('pizzaOven')}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
            title="Four à pizza au feu de bois circulaire"
          >
            Four pizza
          </button></Gate>
        <button
          type="button"
          onClick={addBoothAssembly}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Cabine restaurant : banquette murale + table"
        >
          Cabine Booth
        </button>
        <button
          type="button"
          onClick={addParasolTable}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Table 4 places avec parasol d'ombrage"
        >
          Table Parasol
        </button>
        <Gate allowed={caps.fixtureKinds.includes('loungeSofa')} need={{ fixture: 'loungeSofa' }}><button
            type="button"
            onClick={() => addFixture('loungeSofa')}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
            title="Canapé lounge confortable"
          >
            Canapé Lounge
          </button></Gate>
      </EditorToolGroup>

      {caps.fixtureKinds.includes('homeFurniture') ? (
        <EditorToolGroup
          id="home"
          closeOnPick
          label="Maison"
          openId={toolbarGroup}
          onToggle={toggleToolbarGroup}
        >
          {(['bedroom', 'living', 'kitchen', 'bathroom'] as HomeFurnitureGroup[]).map((group) => (
            <React.Fragment key={group}>
              <span className="basis-full text-xs font-semibold text-muted pt-1">{HOME_FURNITURE_GROUP_LABELS[group]}</span>
              {HOME_FURNITURE_ORDER.filter((style) => HOME_FURNITURE_META[style].group === group).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => addHomeFurniture(style)}
                  className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
                  title={HOME_FURNITURE_META[style].hint}
                >
                  {HOME_FURNITURE_META[style].label}
                </button>
              ))}
            </React.Fragment>
          ))}
        </EditorToolGroup>
      ) : null}

      <EditorToolGroup
        id="zones"
        closeOnPick
        label="Zones"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <Gate allowed={caps.canZones} need={{ feature: 'canZones' }}><>
          <button type="button" onClick={() => addZone('Piste de danse', { zoneKind: 'dance', material: 'vinyl' })} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Piste</button>
          <button type="button" onClick={() => addZone('Espace VIP', { zoneKind: 'vip', material: 'marble' })} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>VIP</button>
          <button type="button" onClick={() => addZone('Zone buffet', { zoneKind: 'buffet', material: 'wood' })} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Zone buffet</button>
          <button type="button" onClick={addCarpet} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Moquette</button>
          <button type="button" onClick={addPlot} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Surface délimitée au sol, sans murs ni revêtement">
            <SquareDashed className="w-3.5 h-3.5" aria-hidden /> Emplacement
          </button>
          <button
            type="button"
            onClick={() => setQuickCreate(quickCreate === 'plots' ? null : 'plots')}
            className={cn(EDITOR_TOOL, quickCreate === 'plots' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
            aria-expanded={quickCreate === 'plots'}
            title="Plusieurs emplacements numérotés, avec allées"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden /> Emplacements…
          </button>
          <p className="basis-full pt-1 text-xs font-semibold text-muted">Gradins</p>
          {(Object.keys(STAND_CHOICE_LABELS) as StandKindChoice[]).map((choice) => (
            <button key={choice} type="button" onClick={() => addStand(choice)} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>{STAND_CHOICE_LABELS[choice]}</button>
          ))}
          <button type="button" onClick={addStandRing} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Autour de l’arène, du terrain ou de la scène centrale">Gradins tout autour</button>
          <p className="basis-full pt-1 text-xs font-semibold text-muted">Terrains et arènes</p>
          {(Object.keys(SPORT_FIELDS) as SportFieldKind[]).map((kind) => (
            <button key={kind} type="button" onClick={() => addSportField(kind)} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>{SPORT_FIELD_LABELS[kind]}</button>
          ))}
        </></Gate>
        <p className="basis-full pt-1 text-xs font-semibold text-muted">Murs et toit</p>
        <button
          type="button"
          onClick={toggleOpenSpace}
          aria-pressed={openSpace}
          className={cn(EDITOR_TOOL, openSpace ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title={openSpace ? 'Réafficher les murs et le toit' : 'Masquer murs et toit : espace ouvert (rien n’est supprimé)'}
        >
          <Fence className="w-3.5 h-3.5" aria-hidden /> {openSpace ? 'Espace ouvert ✓' : 'Espace ouvert'}
        </button>
      </EditorToolGroup>

      <EditorToolGroup
        id="building"
        closeOnPick
        label="Bâtiment"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      {!readOnly ? (
        <button type="button" onClick={() => addStoryFromHeader()} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Ajouter un étage au bâtiment">
          <Plus className="w-3.5 h-3.5" aria-hidden /> Étage
        </button>
      ) : null}
      <Gate allowed={caps.canCustomImages} need={{ feature: 'canCustomImages' }}><label className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'cursor-pointer')}>
          <ImagePlus className="w-3.5 h-3.5" aria-hidden />
          Repère photo (sol)
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Poser un repère photo au sol"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) await importRoomPlanImage(file);
              e.target.value = '';
            }}
          />
        </label></Gate>
      <Gate allowed={caps.canPlanFromPhoto} need={{ feature: 'canPlanFromPhoto' }}><button
          type="button"
          disabled={readOnly || aiPlanReading}
          aria-busy={aiPlanReading || undefined}
          onClick={() => {
            if (lastPlanPhotoUrl) {
              void readRoomPlanWithAi();
              return;
            }
            aiPlanFileRef.current?.click();
          }}
          className={cn(EDITOR_TOOL, aiPlanReading ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title={`Lire le plan visible avec l’IA (${AI_ROOM_PLAN_TOKEN_COST} jetons)`}
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden />
          {aiPlanReading ? 'Lecture IA…' : 'Lire avec l’IA'}
        </button></Gate>
      {/* Portes et balcons se posent sur les murs : rien à proposer pour un espace ouvert. */}
      {!openSpace ? <Gate allowed={caps.fixtureKinds.includes('door')} need={{ fixture: 'door' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'doors' ? null : 'doors')}
          className={cn(EDITOR_TOOL, quickCreate === 'doors' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Ajouter une porte ouvrante ou grand portail"
        >
          <DoorOpen className="w-3.5 h-3.5" aria-hidden /> Portes…
        </button></Gate> : null}
      <Gate allowed={caps.fixtureKinds.includes('stairs')} need={{ fixture: 'stairs' }}><button
          type="button"
          onClick={openStairsQuickCreate}
          className={cn(EDITOR_TOOL, quickCreate === 'stairs' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Escalier vers un autre étage"
        >
          <StepForward className="w-3.5 h-3.5" aria-hidden /> Escalier vers…
        </button></Gate>
      {!openSpace ? <Gate allowed={caps.fixtureKinds.includes('balcony')} need={{ fixture: 'balcony' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'balconies' ? null : 'balconies')}
          className={cn(EDITOR_TOOL, quickCreate === 'balconies' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
        >
          Balcons…
        </button></Gate> : null}
      <Gate allowed={caps.fixtureKinds.includes('column')} need={{ fixture: 'column' }}><button type="button" onClick={() => addFixture('column')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
          <Columns3 className="w-3.5 h-3.5" aria-hidden /> Colonne
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('corridor')} need={{ fixture: 'corridor' }}><button
          type="button"
          onClick={addCorridor}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Couloir structurant (circulation entre pièces)"
        >
          Couloir
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('perimeter')} need={{ fixture: 'perimeter' }}><button type="button" onClick={() => addFixture('perimeter')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Périmètre</button></Gate>
      </EditorToolGroup>

      <EditorToolMore open={toolbarMoreShown} onToggle={toggleToolbarMore} onClose={closeToolbarMore}>
      <EditorToolGroup
        id="scene"
        closeOnPick
        inline
        label="Décor"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <Gate allowed={caps.fixtureKinds.includes('stage')} need={{ fixture: 'stage' }}><button type="button" onClick={() => addFixture('stage')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Scène</button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('podium')} need={{ fixture: 'podium' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'podiums' ? null : 'podiums')}
          className={cn(EDITOR_TOOL, quickCreate === 'podiums' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Orateur, couple, passerelle, estrade groupe"
          aria-expanded={quickCreate === 'podiums'}
          aria-controls={QUICK_PANEL.podiums.id}
        >
          Podiums…
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('instrument')} need={{ fixture: 'instrument' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'instruments' ? null : 'instruments')}
          className={cn(EDITOR_TOOL, quickCreate === 'instruments' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Piano, batterie, micros — posables sur un podium"
          aria-expanded={quickCreate === 'instruments'}
          aria-controls={QUICK_PANEL.instruments.id}
        >
          <Music2 className="w-3.5 h-3.5" aria-hidden /> Instruments…
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('bar')} need={{ fixture: 'bar' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'bars' ? null : 'bars')}
          className={cn(EDITOR_TOOL, quickCreate === 'bars' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Bar cocktail, vins, champagne, bières"
          aria-expanded={quickCreate === 'bars'}
          aria-controls={QUICK_PANEL.bars.id}
        >
          <Wine className="w-3.5 h-3.5" aria-hidden /> Bars…
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('chandelier')} need={{ fixture: 'chandelier' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'chandeliers' ? null : 'chandeliers')}
          className={cn(EDITOR_TOOL, quickCreate === 'chandeliers' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Lustres de cristal, halos dorés, suspensions pampa"
          aria-expanded={quickCreate === 'chandeliers'}
          aria-controls={QUICK_PANEL.chandeliers.id}
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden /> Lustres…
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('aisle')} need={{ fixture: 'aisle' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'aisles' ? null : 'aisles')}
          className={cn(EDITOR_TOOL, quickCreate === 'aisles' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
          title="Tapis rouge royal, allée miroir blanc, lin & pétales"
          aria-expanded={quickCreate === 'aisles'}
          aria-controls={QUICK_PANEL.aisles.id}
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden /> Allées VIP…
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('buffet')} need={{ fixture: 'buffet' }}><button type="button" onClick={() => addFixture('buffet')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>Buffet + couverts</button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('flower')} need={{ fixture: 'flower' }}><button type="button" onClick={() => addFixture('flower')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
          <Flower2 className="w-3.5 h-3.5" aria-hidden /> Fleurs
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('arch')} need={{ fixture: 'arch' }}><button
          type="button"
          onClick={() => addFixture('arch')}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Arche florale (cérémonie, fond de salle)"
        >
          <Flower2 className="w-3.5 h-3.5" aria-hidden /> Arche
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('partition')} need={{ fixture: 'partition' }}><button
          type="button"
          onClick={() => addFixture('partition')}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Cloison basse courbe végétalisée"
        >
          Cloison
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('pedestal')} need={{ fixture: 'pedestal' }}><button
          type="button"
          onClick={() => addFixture('pedestal')}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Colonne carrée + bouquet (cérémonie)"
        >
          Piédestal
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('decal')} need={{ fixture: 'decal' }}><button
          type="button"
          onClick={() => addFixture('decal')}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
          title="Motif au sol : roses ou papillons"
        >
          Motif sol
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('stringLight')} need={{ fixture: 'stringLight' }}><button type="button" onClick={() => addFixture('stringLight')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Guirlandes Edison sur poteaux">
          Guirlandes
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('djBooth')} need={{ fixture: 'djBooth' }}><button type="button" onClick={() => addFixture('djBooth')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
          Régie DJ
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('speaker')} need={{ fixture: 'speaker' }}><>
          <button type="button" onClick={() => addSpeakerFixture('column')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Enceinte de sono sur trépied : la musique peut jouer depuis elle">
            Enceinte
          </button>
          <button type="button" onClick={() => addSpeakerFixture('baffle')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Gros baffle au sol : la musique peut jouer depuis lui">
            Baffle
          </button>
        </></Gate>
      <Gate allowed={caps.fixtureKinds.includes('screen')} need={{ fixture: 'screen' }}><>
          <button type="button" onClick={() => addScreenFixture('stageLedWall')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
            Mur LED
          </button>
          <button type="button" onClick={() => addScreenFixture('wallTv')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Télévision accrochée au mur">
            TV Murale
          </button>
          <button type="button" onClick={() => addScreenFixture('tableMonitor')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Moniteur de table / régie">
            Écran Table
          </button>
          <button type="button" onClick={() => addScreenFixture('laptop')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Ordinateur portable">
            PC Portable
          </button>
          <button type="button" onClick={() => addScreenFixture('desktopPc')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Ordinateur fixe tout-en-un">
            PC Fixe
          </button>
          <button type="button" onClick={() => addScreenFixture('cinemaScreen')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Grand écran de cinéma cintré, cache et rideaux">
            Écran cinéma
          </button>
          <button type="button" onClick={() => addScreenFixture('ledCurvedWall')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Mur LED incurvé posé au sol, pour une projection immersive">
            LED incurvé
          </button>
          <button type="button" onClick={() => addScreenFixture('videoWall')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Mur d’images de 9 dalles à bords fins sur pied">
            Mur d’images
          </button>
          <button type="button" onClick={() => addScreenFixture('motorizedScreen')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Toile qui descend du plafond et vidéoprojecteur suspendu">
            Toile + projecteur
          </button>
          <button type="button" onClick={() => addScreenFixture('tripodScreen')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Écran de projection portable sur trépied">
            Écran trépied
          </button>
          <button type="button" onClick={() => addScreenFixture('ledTotem')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Totem LED vertical pour l’accueil ou la signalétique">
            Totem LED
          </button>
          <button type="button" onClick={() => addScreenFixture('tvCart')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Télévision sur pied à roulettes, déplaçable">
            TV mobile
          </button>
          <button type="button" onClick={() => addScreenFixture('inflatableScreen')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Écran gonflable pour un cinéma en plein air">
            Écran gonflable
          </button>
        </></Gate>
      </EditorToolGroup>

      <EditorToolGroup
        id="outdoor"
        closeOnPick
        inline
        label="Extérieur"
        icon={<Trees className="w-3.5 h-3.5" aria-hidden />}
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <Gate allowed={caps.canFixtures} need={{ feature: 'canFixtures' }}><label className="flex items-center gap-1.5 text-xs font-bold text-foreground" title="Terrain et décor autour du plan en 3D">
          <span className="shrink-0">Abords</span>
          <select
            value={outdoorSurroundings}
            onChange={(e) => setOutdoorSurroundings(e.target.value as OutdoorSurroundings)}
            className={cn(EDITOR_FIELD, 'w-auto min-w-[11rem]')}
            aria-label="Abords extérieurs de la salle"
          >
            {OUTDOOR_SURROUNDINGS_ORDER.map((id) => (
              <option key={id} value={id}>{id === 'none' ? 'Aucun (salle seule)' : OUTDOOR_SURROUNDINGS_META[id].label}</option>
            ))}
          </select>
        </label></Gate>
      <Gate allowed={caps.canFixtures} need={{ feature: 'canFixtures' }}><button
          type="button"
          onClick={() => setQuickCreate(quickCreate === 'environment' ? null : 'environment')}
          className={cn(EDITOR_TOOL, quickCreate === 'environment' ? EDITOR_TOOL_ON : EDITOR_TOOL_PRIMARY)}
          aria-expanded={quickCreate === 'environment'}
          title="Terrain, végétation, soleil, ciel et brouillard"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden /> Environnement sur mesure
        </button></Gate>
      {caps.fixtureKinds.includes('landscape')
        ? (['vegetation', 'water', 'ambiance'] as LandscapeGroup[]).map((group) => (
          <React.Fragment key={group}>
            <span className="basis-full text-xs font-semibold text-muted pt-1">{LANDSCAPE_GROUP_LABELS[group]}</span>
            {LANDSCAPE_STYLE_ORDER.filter((style) => LANDSCAPE_STYLE_META[style].group === group).flatMap((style) => (
              style === 'pool'
                ? POOL_TYPE_ORDER.map((type) => (
                  <button
                    key={`pool-${type}`}
                    type="button"
                    onClick={() => addLandscapeFixture('pool', type)}
                    className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
                    title={POOL_TYPE_META[type].hint}
                  >
                    {POOL_TYPE_META[type].label}
                  </button>
                ))
                : [(
                  <button
                    key={style}
                    type="button"
                    onClick={() => addLandscapeFixture(style)}
                    className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
                    title={LANDSCAPE_STYLE_META[style].hint}
                  >
                    {LANDSCAPE_STYLE_META[style].label}
                  </button>
                )]
            ))}
          </React.Fragment>
        ))
        : null}
      <Gate allowed={caps.fixtureKinds.includes('fountain')} need={{ fixture: 'fountain' }}><button type="button" onClick={() => addFixture('fountain')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
          Fontaine
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('gazebo')} need={{ fixture: 'gazebo' }}><button type="button" onClick={() => addFixture('gazebo')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
          Gloriette
        </button></Gate>
      <Gate allowed={caps.fixtureKinds.includes('parasol')} need={{ fixture: 'parasol' }}><button type="button" onClick={() => addFixture('parasol')} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}>
          Parasol
        </button></Gate>
      </EditorToolGroup>
      {canCustomElements ? (
        <EditorToolGroup
          id="custom"
          closeOnPick
          inline
          label="Importer"
          icon={<ImagePlus className="w-3.5 h-3.5" aria-hidden />}
          openId={toolbarGroup}
          onToggle={toggleToolbarGroup}
        >
          <button
            type="button"
            onClick={() => setElementCreatorOpen(true)}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}
            title="Créer un élément 3D à partir d’une photo, d’un PNG détouré ou d’une vidéo"
          >
            <ImagePlus className="w-3.5 h-3.5" aria-hidden /> Depuis une image ou vidéo
          </button>
          <button
            type="button"
            onClick={openElementLibrary}
            className={cn(EDITOR_TOOL, quickCreate === 'elements' ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
            aria-expanded={quickCreate === 'elements'}
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden /> Mes éléments
          </button>
        </EditorToolGroup>
      ) : null}
      </EditorToolMore>
      </ToolbarCluster>
      <ToolbarCluster label="Vue" labelClassName="lg:sr-only">
      <EditorToolGroup
        id="display"
        label="Affichage"
        icon={<Eye className="w-3.5 h-3.5" aria-hidden />}
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <button
        type="button"
        onClick={toggleGuestSim}
        aria-pressed={Boolean(guestSim)}
        title={allowGuestAvatars
          ? 'Asseoir des invités sur les chaises et les faire danser sur la piste, pour se représenter la salle pleine (visible dans l’éditeur seulement)'
          : 'Invités simulés : option non incluse dans votre forfait'}
        className={cn(EDITOR_TOOL, guestSim ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED, !allowGuestAvatars && 'opacity-70')}
      >
        {allowGuestAvatars ? <Users className="w-3.5 h-3.5" aria-hidden /> : <Lock className="w-3.5 h-3.5" aria-hidden />}
        {guestSummary
          ? `Invités : ${guestSummary.seated + guestSummary.standing + guestSummary.dancing}`
          : 'Invités simulés'}
      </button>
      {guestSim ? (
        <GuestFillPicker compact value={guestSim.fill} onChange={(fill) => setGuestSim({ ...guestSim, fill }, `Remplissage : ${Math.round(fill * 100)} %`)} />
      ) : null}
      {guestSim ? (
        <GuestDressCodePicker value={guestDressCode} onChange={setGuestDressCode} disabled={readOnly} />
      ) : null}
      {guestSim && hasDanceFloor ? (
        <button
          type="button"
          onClick={() => setGuestSim({ ...guestSim, dancing: !guestSim.dancing }, guestSim.dancing ? 'Danse arrêtée' : 'Invités sur la piste de danse')}
          aria-pressed={guestSim.dancing}
          title="Des invités dansent sur la piste"
          className={cn(EDITOR_TOOL, guestSim.dancing ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
        >
          <Music2 className="w-3.5 h-3.5" aria-hidden />
          {guestSim.dancing ? `Danse : ${guestSummary?.dancing ?? 0}` : 'Danse'}
        </button>
      ) : null}
      {!readOnly ? (
        <button
          type="button"
          onClick={openGuestPortraits}
          title={allowGuestPhotos
            ? 'Mettre la photo d’une personne sur son avatar, à sa place (enregistré avec le plan)'
            : 'Invités avec photo : option des forfaits Premium, Enterprise, Particulier et Salle'}
          className={cn(EDITOR_TOOL, guestPortraits.length > 0 ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED, !(allowGuestPhotos && allowGuestAvatars) && 'opacity-70')}
        >
          {allowGuestPhotos && allowGuestAvatars ? <Camera className="w-3.5 h-3.5" aria-hidden /> : <Lock className="w-3.5 h-3.5" aria-hidden />}
          {guestPortraits.length > 0 ? `Photos : ${guestPortraits.length}` : 'Invités avec photo'}
        </button>
      ) : null}
      {openSpace ? (
        // Espace ouvert : pas de murs ni de toit à afficher ; un seul bouton pour en remettre.
        <button
          type="button"
          onClick={toggleOpenSpace}
          title="Espace ouvert (plein air) : réafficher les murs et le toit"
          className={cn(EDITOR_TOOL, EDITOR_TOOL_ON)}
        >
          <Fence className="w-3.5 h-3.5" aria-hidden />
          Plein air · ajouter des murs
        </button>
      ) : (
        <>
      <button
        type="button"
        onClick={toggleRoofVisible}
        aria-pressed={roofVisible}
        title={roofVisible ? 'Masquer le toit / plafond' : 'Afficher le toit / plafond'}
        className={cn(EDITOR_TOOL, roofVisible ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        {roofVisible ? <Eye className="w-3.5 h-3.5" aria-hidden /> : <EyeOff className="w-3.5 h-3.5" aria-hidden />}
        {roofVisible ? 'Toit' : 'Toit masqué'}
      </button>
      <button
        type="button"
        onClick={toggleWallsVisible}
        aria-pressed={wallsVisible}
        title={wallsVisible ? 'Masquer les murs (sans les supprimer)' : 'Réafficher les murs'}
        className={cn(EDITOR_TOOL, wallsVisible ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <BrickWall className="w-3.5 h-3.5" aria-hidden />
        {wallsVisible ? 'Murs' : 'Murs masqués'}
      </button>
        </>
      )}
      <button
        type="button"
        onClick={() => {
          if (walkthroughActive) {
            setWalkthroughActive(false);
            setWalkthroughLabel('');
            return;
          }
          setLockOrbit(false);
          if (blueprint.metadata.presentationMode) {
            updateBlueprint({
              ...blueprint,
              metadata: { ...blueprint.metadata, presentationMode: false },
            }, { message: 'Présentation désactivée pour la visite', kind: 'settings' });
          }
          setWalkthroughActive(true);
          setWalkthroughLabel('Approche de l’entrée');
          log('Visite guidée démarrée', 'info');
        }}
        title="Entre par la porte et visite la salle en 3D"
        className={cn(EDITOR_TOOL, walkthroughActive ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <DoorOpen className="w-3.5 h-3.5" aria-hidden />
        {walkthroughActive ? (walkthroughLabel || 'Visite…') : 'Faire le tour'}
      </button>
      <button
        type="button"
        onClick={() => {
          const next = !blueprint.metadata.showSightlines;
          updateBlueprint({
            ...blueprint,
            metadata: { ...blueprint.metadata, showSightlines: next },
          }, { message: next ? 'Lignes de visibilité scène activées' : 'Lignes de visibilité scène masquées', kind: 'settings' });
        }}
        title="Vérifier la visibilité directe des tables vers la scène ou l'écran géant (vert = dégagé, rouge = obstrué)"
        className={cn(EDITOR_TOOL, blueprint.metadata.showSightlines ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <Eye className="w-3.5 h-3.5" aria-hidden />
        {blueprint.metadata.showSightlines ? 'Visibilité scène ON' : 'Visibilité scène'}
      </button>
      <button
        type="button"
        onClick={() => {
          const next = !blueprint.metadata.showCirculationHeatmap;
          updateBlueprint({
            ...blueprint,
            metadata: { ...blueprint.metadata, showCirculationHeatmap: next },
          }, { message: next ? 'Carte des allées de sécurité activée' : 'Carte des allées masquée', kind: 'settings' });
        }}
        title="Afficher les allées de circulation et les gabarits de sécurité incendie / PMR (vert = conforme, orange/rouge = étroit)"
        className={cn(EDITOR_TOOL, blueprint.metadata.showCirculationHeatmap ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <ShieldCheck className="w-3.5 h-3.5" aria-hidden />
        {blueprint.metadata.showCirculationHeatmap ? 'Allées & Sécurité ON' : 'Allées & Sécurité'}
      </button>
      <button
        type="button"
        onClick={() => {
          const nextVal = !blueprint.metadata.showPmrClearanceOverlay;
          updateBlueprint(
            {
              ...blueprint,
              metadata: {
                ...blueprint.metadata,
                showPmrClearanceOverlay: nextVal,
              },
            },
            {
              message: nextVal ? 'Mode accessibilité PMR activé' : 'Mode accessibilité standard',
              kind: 'settings',
            },
          );
        }}
        title="Activer/désactiver l'affichage des repères d'accessibilité PMR et allées de circulation"
        className={cn(
          EDITOR_TOOL,
          blueprint.metadata.showPmrClearanceOverlay
            ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold'
            : (blueprint.metadata.totalPmrSeats ?? 0) > 0 || blueprint.metadata.hasPmrAccess
              ? 'border-sky-500/30 text-sky-600 dark:text-sky-400 bg-surface'
              : EDITOR_TOOL_IDLE,
        )}
      >
        <span aria-hidden>♿</span>
        <span>Normes PMR</span>
        {(blueprint.metadata.totalPmrSeats ?? 0) > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-bold">
            {blueprint.metadata.totalPmrSeats} pl.
          </span>
        )}
      </button>
      </EditorToolGroup>
      <EditorToolGroup
        id="view"
        label="Rendu"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <label className={cn(EDITOR_TOOL, 'bg-surface-muted border-border text-muted')}>
        <Aperture className="w-3.5 h-3.5" aria-hidden />
        <select
          value={renderQuality}
          onChange={(e) => setRenderQuality(e.target.value as RenderQuality)}
          className="bg-transparent text-xs font-bold text-foreground outline-none"
          title="Qualité de rendu"
        >
          {(Object.keys(renderQualityLabels) as RenderQuality[]).map((q) => {
            const locked = q === 'showcase' && !caps.canShowcaseRender;
            const plan = locked ? describeEditorUpsell(renderQualityLabels[q], { feature: 'canShowcaseRender' }, parsedEditorLevel).planLabel : null;
            return (
              <option key={q} value={q} disabled={locked}>
                {locked ? `${renderQualityLabels[q]} — ${plan ?? 'non inclus'}` : renderQualityLabels[q]}
              </option>
            );
          })}
        </select>
      </label>
      <label
        className={cn(EDITOR_TOOL, 'bg-surface-muted border-border text-muted')}
        title="Découverte du plan : la perspective par laquelle vos visiteurs arrivent sur la salle en 3D"
      >
        <Video className="w-3.5 h-3.5" aria-hidden />
        <span className="sr-only sm:not-sr-only">Découverte :</span>
        <select
          value={introViewValue}
          onChange={(e) => setIntroView(e.target.value as RoomIntroView)}
          className="bg-transparent text-xs font-bold text-foreground outline-none"
          aria-label="Découverte du plan : perspective d’arrivée"
        >
          {introViewsFor(tieredRoom, introViewValue).map((v) => (
            <option key={v.id} value={v.id}>{v.label}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={replayIntro}
        disabled={walkthroughActive || introViewValue === 'none'}
        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
        title="Rejouer l’arrivée telle que la verront vos visiteurs"
      >
        <RotateCcw className="w-3.5 h-3.5" aria-hidden /> Revoir l’arrivée
      </button>
      <Gate allowed={caps.canShowcaseRender} need={{ feature: 'canShowcaseRender' }}><button
        type="button"
        onClick={() => {
          const next = !blueprint.metadata.presentationMode;
          updateBlueprint({
            ...blueprint,
            metadata: {
              ...blueprint.metadata,
              presentationMode: next,
              // Les lustres restent ceux que l’on a choisis : la présentation n’en ajoute pas.
              ...(next ? {
                showUplights: true,
                renderQuality: 'showcase' as RenderQuality,
              } : {}),
            },
          }, { message: next ? 'Mode présentation activé' : 'Mode présentation désactivé', kind: 'settings' });
          if (next) {
            setLockOrbit(false);
            setWalkthroughActive(false);
          }
        }}
        title="Orbit automatique, ambiance, sans labels"
        className={cn(EDITOR_TOOL, blueprint.metadata.presentationMode ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <Presentation className="w-3.5 h-3.5" aria-hidden />
        {blueprint.metadata.presentationMode ? 'Présentation ON' : 'Présentation'}
      </button></Gate>
      <button
        type="button"
        onClick={exportShowcasePng}
        className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
        title="Exporter une capture PNG haute définition"
      >
        <Download className="w-3.5 h-3.5" aria-hidden /> Export PNG
      </button>
      </EditorToolGroup>

      <EditorToolGroup
        id="light"
        label="Lumière"
        openId={toolbarGroup}
        onToggle={toggleToolbarGroup}
      >
      <label className={cn(EDITOR_TOOL, 'bg-surface-muted border-border text-muted')}>
        <Sun className="w-3.5 h-3.5" aria-hidden />
        <select
          value={lightingPreset}
          onChange={(e) => setLightingPreset(e.target.value as LightingPreset)}
          className="bg-transparent text-xs font-bold text-foreground outline-none max-w-[140px]"
          title="Éclairage scénique"
        >
          {lightingPresetGroups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.presets.map((p) => (
                <option key={p} value={p}>{lightingPresetLabels[p]}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => setLightingPreset('day')}
        title="Soleil de midi — lumière haute, ombres franches"
        className={cn(EDITOR_TOOL, lightingPreset === 'day' ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <Sun className="w-3.5 h-3.5" aria-hidden />
        Midi
      </button>
      <button
        type="button"
        onClick={() => setLightingPreset('dusk')}
        title="Crépuscule — ciel orange / rose / violet, lumière latérale douce"
        className={cn(EDITOR_TOOL, lightingPreset === 'dusk' ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        Crépuscule
      </button>
      <button
        type="button"
        onClick={() => setLightingPreset('night')}
        title="Nuit — ciel étoilé + réglette LED sur le haut du plan"
        className={cn(EDITOR_TOOL, lightingPreset === 'night' ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
      >
        <Moon className="w-3.5 h-3.5" aria-hidden />
        Nuit LED
      </button>
      <button
        type="button"
        onClick={() => setQuickCreate(quickCreate === 'environment' ? null : 'environment')}
        title="Hauteur et orientation du soleil, température, luminosité, voile et brouillard"
        className={cn(EDITOR_TOOL, quickCreate === 'environment' ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED)}
        aria-expanded={quickCreate === 'environment'}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />
        Réglages fins
      </button>
      </EditorToolGroup>
      </ToolbarCluster>
      <div className="lg:hidden">
        <ToolbarCluster label="Vérifier">{verifyTools}</ToolbarCluster>
      </div>
    </div>
  );

  const quickCreatePanel = quickCreate ? (
    <div data-tour="quick-create" className="flex flex-wrap items-end gap-3 p-3 rounded-[var(--radius-card)] border border-border bg-surface-muted/60">
      {/* ───────── GÉNÉRATEUR D’AMPHITHÉÂTRE & GRADINS (PINTEREST) ───────── */}
      {quickCreate === 'amphitheater' && (
        <div className="w-full space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-primary" aria-hidden />
                Générateur d’Amphithéâtre & Gradins Étagés
              </h4>
              <p className="text-xs text-muted">
                {amphiStyle === 'cinemaStadium'
                  ? 'Gradins stadium de 45 cm, escaliers latéraux balisés et grand écran mural'
                  : 'Disposition fluide en arcs concentriques avec élévation et allée centrale de passage'}
              </p>
            </div>
            <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
              Design scénique
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="text-xs font-semibold text-foreground space-y-1">
              <span>Configuration d’arc</span>
              <select
                value={amphiStyle}
                onChange={(e) => setAmphiStyle(e.target.value as AmphitheaterStyle)}
                className={EDITOR_FIELD}
              >
                {(Object.keys(amphitheaterStyleLabels) as AmphitheaterStyle[]).map((st) => (
                  <option key={st} value={st}>
                    {amphitheaterStyleLabels[st]}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-foreground space-y-1">
              <span>Nombre de gradins</span>
              <input
                type="number"
                min={2}
                max={10}
                value={amphiTiers}
                onChange={(e) => setAmphiTiers(Math.max(2, Math.min(10, parseInt(e.target.value, 10) || 2)))}
                className={EDITOR_FIELD}
              />
            </label>

            <label className="text-xs font-semibold text-foreground space-y-1">
              <span>Sièges de base / rang</span>
              <input
                type="number"
                min={4}
                max={30}
                value={amphiSeatsPerRow}
                onChange={(e) => setAmphiSeatsPerRow(Math.max(4, Math.min(30, parseInt(e.target.value, 10) || 4)))}
                className={EDITOR_FIELD}
              />
            </label>

            <label className="text-xs font-semibold text-foreground space-y-1">
              <span>Type de siège</span>
              <select
                value={amphiChairType}
                onChange={(e) => setAmphiChairType(e.target.value as ChairType)}
                className={EDITOR_FIELD}
              >
                <option value="THEATER">Fauteuil Théâtre velours</option>
                <option value="ARMCHAIR">Fauteuil Club VIP</option>
                <option value="BANQUET">Chaise Banquet</option>
                <option value="CROSSBACK">Crossback Bois</option>
                <option value="GHOST">Ghost transparent</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-border">
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5 font-semibold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={amphiAisleSplit}
                  onChange={(e) => setAmphiAisleSplit(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                <span>{amphiStyle === 'cinemaStadium' ? 'Escaliers latéraux larges' : 'Allée centrale de passage'}</span>
              </label>

              <span className="text-xs text-muted">
                Capacité totale estimée : <strong className="text-foreground">{estimateAmphitheaterSeats(amphiStyle, amphiTiers, amphiSeatsPerRow)} places</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={addAmphitheaterQuick}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}
            >
              <Sparkles className="w-4 h-4" aria-hidden />
              {amphiStyle === 'cinemaStadium' ? 'Créer la salle de cinéma' : 'Générer l’amphithéâtre'}
            </button>
          </div>
        </div>
      )}

      {/* ───────── PORTES & ENTRÉES D’ACCUEIL (PINTEREST) ───────── */}
      {quickCreate === 'doors' && (
        <div className="w-full space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <DoorOpen className="w-4 h-4 text-primary" aria-hidden />
                Styles de Portes & Entrées (Inspiration Pinterest)
              </h4>
              <p className="text-xs text-muted">
                Portails royaux, doubles portes françaises à croisillons, portes de grange et sas VIP
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQuickCreate(null)}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}
            >
              Fermer
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {(
              [
                ['frenchDoor', 'Porte française', 'Croisillons chic'],
                ['grandPortal', 'Portail royal doré', 'Ornements or'],
                ['barnDoor', 'Bois de grange', 'Rail métal noir'],
                ['velvetCurtain', 'Sas velours VIP', 'Drapé théâtral'],
                ['double', 'Double battante', 'Classique mouluré'],
                ['fireExit', 'Sortie secours', 'Badge vert LED'],
              ] as const
            ).map(([style, label, hint]) => (
              <button
                key={style}
                type="button"
                onClick={() => addDoorFixture(style)}
                className={EDITOR_PICK}
              >
                <div>
                  <p className="text-xs font-bold text-foreground">{label}</p>
                  <p className="text-xs text-muted mt-0.5">{hint}</p>
                </div>
                <span className="text-xs font-bold text-primary mt-2">
                  + Placer
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ───────── LUSTRES & SUSPENSIONS (PINTEREST) ───────── */}
      {quickCreate === 'chandeliers' && (
        <div
          id={QUICK_PANEL.chandeliers.id}
          role="region"
          aria-labelledby={QUICK_PANEL.chandeliers.titleId}
          className="w-full space-y-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id={QUICK_PANEL.chandeliers.titleId} className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-primary" aria-hidden />
                Lustres & Suspensions Décoratives (Inspiration Pinterest)
              </h4>
              <p className="text-xs text-muted">
                Cascades de cristal scintillantes, suspensions rotin pampa, halos dorés et couronnes florales
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQuickCreate(null)}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}
            >
              Fermer
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-2">
            {(
              [
                ['crystalCascade', 'Cascade Cristal', 'Pampilles scintillantes'],
                ['brassRings', 'Halos Laiton', 'Anneaux d’or brossé'],
                ['bohoPampas', 'Rotin & Pampa', 'Bohème chic naturel'],
                ['botanicalHalo', 'Couronne Florale', 'Roses & feuillages'],
                ['fairyCanopy', 'Ciel Étoilé', 'Micro-LEDs féériques'],
                ['candleCandelabra', 'Candélabre Grand Siècle', 'Bougies château'],
                ['modernMinimal', 'Cylindres Épurés', 'Trio contemporain'],
                ['lantern', 'Lanterne Fer Forgé', 'Classique intemporel'],
                ['industrialDome', 'Dômes Industriels', 'Émail & filament'],
              ] as const
            ).map(([style, label, hint]) => (
              <button
                key={style}
                type="button"
                onClick={() => addChandelierFixture(style)}
                className={EDITOR_PICK}
              >
                <div>
                  <p className="text-xs font-bold text-foreground">{label}</p>
                  <p className="text-xs text-muted mt-0.5">{hint}</p>
                </div>
                <span className="text-xs font-bold text-primary mt-2">
                  + Suspendre
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ───────── ALLÉES & TAPIS DE PRESTIGE (PINTEREST) ───────── */}
      {quickCreate === 'aisles' && (
        <div
          id={QUICK_PANEL.aisles.id}
          role="region"
          aria-labelledby={QUICK_PANEL.aisles.titleId}
          className="w-full space-y-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id={QUICK_PANEL.aisles.titleId} className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden />
                Allées d’Honneur & Tapis de Cérémonie (Inspiration Pinterest)
              </h4>
              <p className="text-xs text-muted">
                Tapis rouge royal avec ganse or, allée miroir blanc, lin poudré & pétales, plancher chêne
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQuickCreate(null)}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}
            >
              Fermer
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {(
              [
                ['royalRed', 'Tapis Rouge Royal', 'Ganse or & velours'],
                ['whiteMirror', 'Miroir Blanc Laqué', 'Reflet haute couture'],
                ['botanicalRunner', 'Lin & Pétales', 'Bohème romantique'],
                ['rusticWood', 'Plancher Chêne', 'Lames de bois vintage'],
                ['damaskGold', 'Brocart Damas Or', 'Baroque prestigieux'],
                ['ledRunway', 'Catwalk LED', 'Bandes néon modernes'],
                ['blackVelvet', 'Velours Noir', 'Gala contrasté'],
              ] as const
            ).map(([style, label, hint]) => (
              <button
                key={style}
                type="button"
                onClick={() => addAisleCustomStyle(style)}
                className={EDITOR_PICK}
              >
                <div>
                  <p className="text-xs font-bold text-foreground">{label}</p>
                  <p className="text-xs text-muted mt-0.5">{hint}</p>
                </div>
                <span className="text-xs font-bold text-primary mt-1.5">
                  + Poser
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 pt-1 border-t border-border text-xs">
            <label className="text-xs font-semibold text-foreground flex items-center gap-2">
              <span>Nombre d’allées parallèles :</span>
              <input
                type="number"
                min={1}
                max={12}
                value={aisleCount}
                onChange={(e) => setAisleCount(Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 1)))}
                className="w-16 px-2 py-1 rounded border border-border text-xs font-bold text-foreground bg-surface"
              />
            </label>
            <button
              type="button"
              onClick={addAislesQuick}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
            >
              Générer {aisleCount} allée{aisleCount > 1 ? 's' : ''} standard
            </button>
          </div>
        </div>
      )}
      {quickCreate === 'podiums' && (
        <div
          id={QUICK_PANEL.podiums.id}
          role="region"
          aria-labelledby={QUICK_PANEL.podiums.titleId}
          className="w-full space-y-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id={QUICK_PANEL.podiums.titleId} className="text-xs font-bold text-foreground">Podiums événementiels</h4>
              <p className="text-xs text-muted">Orateur, couple, passerelle, estrade de groupe ou table d’honneur.</p>
            </div>
            <button type="button" onClick={() => setQuickCreate(null)} className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}>
              Fermer
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {(Object.keys(podiumStyleLabels) as PodiumStyle[]).map((style) => (
              <button key={style} type="button" onClick={() => addPodiumFixture(style)} className={EDITOR_PICK}>
                <div>
                  <p className="text-xs font-bold text-foreground">{podiumStyleLabels[style]}</p>
                  <p className="text-xs text-muted mt-0.5 line-clamp-2">{podiumStyleHints[style]}</p>
                </div>
                <span className="text-xs font-bold text-primary mt-2">+ Placer</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {quickCreate === 'instruments' && (
        <div
          id={QUICK_PANEL.instruments.id}
          role="region"
          aria-labelledby={QUICK_PANEL.instruments.titleId}
          className="w-full space-y-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id={QUICK_PANEL.instruments.titleId} className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Music2 className="w-4 h-4 text-primary" aria-hidden />
                Instruments de concert
              </h4>
              <p className="text-xs text-muted">Placez-les sur un podium ou une scène : ils se surélèvent automatiquement.</p>
            </div>
            <button type="button" onClick={() => setQuickCreate(null)} className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}>
              Fermer
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {(Object.keys(instrumentStyleLabels) as InstrumentStyle[]).map((style) => (
              <button key={style} type="button" onClick={() => addInstrumentFixture(style)} className={EDITOR_PICK}>
                <div>
                  <p className="text-xs font-bold text-foreground">{instrumentStyleLabels[style]}</p>
                  <p className="text-xs text-muted mt-0.5 line-clamp-2">{instrumentStyleHints[style]}</p>
                </div>
                <span className="text-xs font-bold text-primary mt-2">+ Poser</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {quickCreate === 'environment' && (
        <RoomEnvironmentPanel
          titleId="editor-quick-environment-title"
          surroundings={outdoorSurroundings}
          onSurroundingsChange={setOutdoorSurroundings}
          env={environmentSettings}
          onChange={setEnvironmentSettings}
          baseSun={sunAnglesFromPosition(resolveLightingPreset(lightingPreset, isTentVenue(blueprint) ? 'TENT' : blueprint.roomType).sunPosition)}
          onUploadGround={resolvePlanImageUrl}
          onClose={() => setQuickCreate(null)}
        />
      )}
      {quickCreate === 'elements' && (
        <div id="editor-quick-elements" role="region" aria-labelledby="editor-quick-elements-title" className="w-full space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id="editor-quick-elements-title" className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <ImagePlus className="w-4 h-4 text-primary" aria-hidden />
                Mes éléments
              </h4>
              <p className="text-xs text-muted">Vos éléments créés à partir d’images ou de vidéos, réutilisables dans toutes vos salles.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setElementCreatorOpen(true)} className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}>
                <Plus className="w-3.5 h-3.5" aria-hidden /> Créer
              </button>
              <button type="button" onClick={() => setQuickCreate(null)} className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}>
                Fermer
              </button>
            </div>
          </div>
          {elementLibrary === null ? (
            <p className="text-xs text-muted">Chargement…</p>
          ) : elementLibrary.length === 0 ? (
            <p className="text-xs text-muted">
              Aucun élément pour l’instant. Créez-en un depuis une photo (un objet sur fond uni), un PNG détouré ou une vidéo.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {elementLibrary.map((def) => (
                <div key={def.id ?? def.imageUrl} className={cn(EDITOR_PICK, 'gap-2')}>
                  <div className="h-20 rounded bg-surface-muted flex items-center justify-center overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={def.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground line-clamp-1">{def.name}</p>
                    <p className="text-xs text-muted">
                      {CUSTOM_ELEMENT_MODE_META[def.mode].label} · {def.widthM.toFixed(2)} × {def.heightM.toFixed(2)} m
                    </p>
                  </div>
                  <div className="flex items-center justify-between">
                    <button type="button" onClick={() => addCustomElementFixture(def)} className="text-xs font-bold text-primary hover:underline">
                      + Installer
                    </button>
                    {def.id ? (
                      <button
                        type="button"
                        aria-label={`Supprimer ${def.name}`}
                        onClick={() => {
                          const id = def.id!;
                          setElementLibrary((prev) => (prev ?? []).filter((d) => d.id !== id));
                          void removeElementFromLibrary(id).catch(() => log('Suppression impossible pour le moment', 'info'));
                        }}
                        className="text-muted hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {quickCreate === 'bars' && (
        <div
          id={QUICK_PANEL.bars.id}
          role="region"
          aria-labelledby={QUICK_PANEL.bars.titleId}
          className="w-full space-y-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id={QUICK_PANEL.bars.titleId} className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Wine className="w-4 h-4 text-primary" aria-hidden />
                Bars & verrerie
              </h4>
              <p className="text-xs text-muted">Cocktail, vin, champagne, bière, café, whisky, îlot, bar en L, jus, mocktails, tapas, thé.</p>
            </div>
            <button type="button" onClick={() => setQuickCreate(null)} className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}>
              Fermer
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-2">
            {(Object.keys(barStyleLabels) as BarStyle[]).map((style) => (
              <button key={style} type="button" onClick={() => addBarFixture(style)} className={EDITOR_PICK}>
                <div>
                  <p className="text-xs font-bold text-foreground">{barStyleLabels[style]}</p>
                  <p className="text-xs text-muted mt-0.5 line-clamp-2">{barStyleHints[style]}</p>
                </div>
                <span className="text-xs font-bold text-primary mt-2">+ Installer</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {quickCreate === 'hospitality' && (
        <div
          id={QUICK_PANEL.hospitality.id}
          role="region"
          aria-labelledby={QUICK_PANEL.hospitality.titleId}
          className="w-full space-y-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h4 id={QUICK_PANEL.hospitality.titleId} className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" aria-hidden />
                Mobilier & Équipements Resto, Commerce & Beauté
              </h4>
              <p className="text-xs text-muted">Éléments spécialisés inspirés des plans architecturaux réels : fast-casual, pizzerias, cafés, salons et terrasses.</p>
            </div>
            <button type="button" onClick={() => setQuickCreate(null)} className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}>
              Fermer
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            <button type="button" onClick={() => { addFixture('orderCounter'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🏪</span> Caisse & Commande POS
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Comptoir d’accueil et commande avec caisse enregistreuse.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Placer</span>
            </button>

            <button type="button" onClick={() => { addFixture('pickupCounter'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🛎️</span> Comptoir Retrait
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Zone de délivrance des plats préparés aux clients (Pick-Up).</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Placer</span>
            </button>

            <button type="button" onClick={() => { addFixture('pizzaOven'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🍕</span> Four à Pizza 6&apos;
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Four circulaire au feu de bois avec sole en pierre réfractaire.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Placer</span>
            </button>

            <button type="button" onClick={addBoothAssembly} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🛋️</span> Cabine Booth 4 pl.
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Ensemble coordonné : banquette murale + table rectangulaire.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Assembler</span>
            </button>

            <button type="button" onClick={addParasolTable} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>⛱️</span> Table Parasol Terrasse
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Table 4 places avec parasol d’ombrage pour terrasse extérieure.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Poser</span>
            </button>

            <button type="button" onClick={() => { addFixture('kitchenLine'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🍳</span> Cuisine Inox Pro
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Ligne de cuisson professionnelle : brûleurs, friteuse et plan inox.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Installer</span>
            </button>

            <button type="button" onClick={() => { addFixture('displayCase'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🍰</span> Vitrine Pâtisserie
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Vitrine réfrigérée rétro-éclairée pour desserts, tapas et salades.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Poser</span>
            </button>

            <button type="button" onClick={() => { addFixture('condimentStation'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🧂</span> Station Condiments
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Meuble de libre-service : sauces, couverts, serviettes et eau.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Poser</span>
            </button>

            <button type="button" onClick={() => { addFixture('loungeSofa'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🛋️</span> Canapé Lounge
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Canapé capitonné avec accoudoirs pour espace salon ou coin VIP.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Poser</span>
            </button>

            <button type="button" onClick={() => { addFixture('stylingStation'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>✂️</span> Poste Coiffure & Miroir
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Poste coiffeuse avec miroir vertical et fauteuil de coupe.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Installer</span>
            </button>

            <button type="button" onClick={() => { addFixture('washBasin'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🧴</span> Bac Shampoing
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Bac de lavage ergonomique en céramique avec fauteuil relax.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Installer</span>
            </button>

            <button type="button" onClick={() => { addFixture('car'); setQuickCreate(null); }} className={EDITOR_PICK}>
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1">
                  <span>🚗</span> Emplacement Véhicule
                </p>
                <p className="text-xs text-muted mt-0.5 line-clamp-2">Repère véhicule pour carport, garage ou entrée d’immeuble.</p>
              </div>
              <span className="text-xs font-bold text-primary mt-2">+ Stationner</span>
            </button>
          </div>
        </div>
      )}

      {quickCreate === 'chairs' && (
        <>
          <label className="text-xs font-semibold text-foreground space-y-1">
            <span>Groupes</span>
            <input
              type="number"
              min={1}
              max={8}
              value={chairGroups}
              onChange={(e) => setChairGroups(Math.max(1, Math.min(8, parseInt(e.target.value, 10) || 1)))}
              className="block w-20 px-2 py-1.5 rounded border border-border text-sm font-bold text-foreground bg-surface"
            />
          </label>
          <label className="text-xs font-semibold text-foreground space-y-1">
            <span>Rangées / groupe</span>
            <input
              type="number"
              min={1}
              max={20}
              value={rowsPerGroup}
              onChange={(e) => setRowsPerGroup(Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)))}
              className="block w-20 px-2 py-1.5 rounded border border-border text-sm font-bold text-foreground bg-surface"
            />
          </label>
          <label className="text-xs font-semibold text-foreground space-y-1">
            <span>Sièges / rangée</span>
            <input
              type="number"
              min={2}
              max={40}
              value={seatsPerRow}
              onChange={(e) => setSeatsPerRow(Math.max(2, Math.min(40, parseInt(e.target.value, 10) || 2)))}
              className="block w-20 px-2 py-1.5 rounded border border-border text-sm font-bold text-foreground bg-surface"
            />
          </label>
          <p className="text-xs text-muted self-center">
            = {chairGroups * rowsPerGroup} rangées · {chairGroups * rowsPerGroup * seatsPerRow} places
          </p>
          <button
            type="button"
            onClick={addChairGroupsQuick}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}
          >
            Créer les groupes
          </button>
        </>
      )}
      {quickCreate === 'stairs' && (
        <>
          <p className="text-xs text-muted self-center">
            Depuis <span className="font-semibold text-foreground">{resolveStories(blueprint).find((s) => s.id === resolveActiveStoryId(blueprint))?.label ?? 'RDC'}</span>, créer un escalier vers :
          </p>
          {resolveStories(blueprint)
            .filter((s) => s.id !== resolveActiveStoryId(blueprint))
            .map((story) => (
              <button
                key={story.id}
                type="button"
                onClick={() => addStairsToStory(story.id)}
                className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
              >
                <StepForward className="w-3.5 h-3.5" aria-hidden />
                {story.label}
              </button>
            ))}
          {resolveStories(blueprint).length < 2 ? (
            <button
              type="button"
              onClick={() => {
                const next = addStory(blueprint);
                updateBlueprint(setStackView(next, false), { message: 'Nouvel étage ajouté', kind: 'add' });
                setAccordion('batiment');
              }}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}
            >
              + Créer un étage d’abord
            </button>
          ) : null}
        </>
      )}
      {quickCreate === 'plots' && (
        <>
          {([
            ['count', 'Nombre', 1, 60, 1],
            ['columns', 'Par rangée', 1, 12, 1],
            ['widthM', 'Largeur (m)', 0.5, 50, 0.5],
            ['depthM', 'Profondeur (m)', 0.5, 50, 0.5],
            ['aisleM', 'Allée (m)', 0, 20, 0.5],
          ] as const).map(([key, label, min, max, step]) => (
            <label key={key} className="text-xs font-semibold text-foreground space-y-1">
              <span>{label}</span>
              <input
                type="number"
                min={min}
                max={max}
                step={step}
                value={plotGrid[key]}
                onChange={(e) => setPlotGrid((g) => normalizePlotGrid({ ...g, [key]: e.target.value === '' ? min : Number(e.target.value) }))}
                className="block w-20 px-2 py-1.5 rounded border border-border text-sm font-bold text-foreground bg-surface"
              />
            </label>
          ))}
          <label className="text-xs font-semibold text-foreground space-y-1">
            <span>Bordure</span>
            <select
              value={plotGrid.border ?? 'paint'}
              onChange={(e) => setPlotGrid((g) => ({ ...g, border: e.target.value as PlotBorderStyle }))}
              className="block px-2 py-1.5 rounded border border-border text-sm font-semibold text-foreground bg-surface"
            >
              {(Object.keys(plotBorderLabels) as PlotBorderStyle[]).map((b) => (
                <option key={b} value={b}>{plotBorderLabels[b]}</option>
              ))}
            </select>
          </label>
          {(() => {
            const foot = plotGridFootprint(plotGrid);
            const fits = foot.widthM <= blueprint.canvas.widthM && foot.depthM <= blueprint.canvas.heightM;
            return (
              <p className={cn('text-xs self-center', fits ? 'text-muted' : 'text-danger font-semibold')}>
                {foot.rows} rangée{foot.rows > 1 ? 's' : ''} · emprise {foot.widthM} × {foot.depthM} m
                {fits ? '' : ` : dépasse l’espace (${blueprint.canvas.widthM} × ${blueprint.canvas.heightM} m)`}
              </p>
            );
          })()}
          <button type="button" onClick={addPlotGridQuick} className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}>
            Créer {plotGrid.count} emplacement{plotGrid.count > 1 ? 's' : ''}
          </button>
          {!openSpace ? (
            <button type="button" onClick={toggleOpenSpace} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Masquer murs et toit">
              <Fence className="w-3.5 h-3.5" aria-hidden /> Sans murs
            </button>
          ) : null}
        </>
      )}
      {quickCreate === 'balconies' && (
        <>
          <p className="text-xs text-muted self-center">Balcon sur l’étage actif :</p>
          {(Object.keys(balconySideLabels) as BalconySide[]).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => {
                addBalconyOnSide(side);
                setQuickCreate(null);
              }}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)}
            >
              {balconySideLabels[side]}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              addAllFacadesBalconies();
              setQuickCreate(null);
            }}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_ON)}
          >
            4 façades
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => setQuickCreate(null)}
        className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED, 'ml-auto')}
      >
        Fermer
      </button>
    </div>
  ) : null;

  const stories = resolveStories(blueprint);
  const activeStory = stories.find((s) => s.id === resolveActiveStoryId(blueprint));
  // Un seul étage : sur grand écran, la barre d’étages laisse sa place au plan (bouton « + Étage » dans l’en-tête).
  const compactStories = stories.length < 2 && !blueprint.metadata.stackView;
  const storyBar = (
    // Un seul étage : la barre ne sert à rien et mange la hauteur du plan (surtout sur mobile).
    // « + Étage » reste dans l’en-tête (grand écran) et dans Ajouter › Bâtiment (partout).
    <div className={cn('flex flex-wrap items-center gap-2 px-2.5 py-2 rounded-[var(--radius-card)] border border-border bg-surface-muted/50', compactStories && 'hidden')}>
      <span className="text-xs font-bold text-muted shrink-0">Étage</span>
      <div className="flex flex-wrap gap-1">
        {stories.map((story) => (
          <button
            key={story.id}
            type="button"
            onClick={() => {
              updateBlueprint(
                setStackView(setActiveStory(blueprint, story.id), false),
                { message: `Édition : ${story.label}`, kind: 'settings' },
              );
              setSelection([]);
            }}
            className={cn(
              EDITOR_TOOL,
              !blueprint.metadata.stackView && resolveActiveStoryId(blueprint) === story.id
                ? EDITOR_TOOL_PRIMARY
                : EDITOR_TOOL_MUTED,
            )}
          >
            {story.label}
          </button>
        ))}
        {!readOnly ? (
          <button
            type="button"
            onClick={() => {
              const next = addStory(blueprint);
              updateBlueprint(setStackView(next, false), { message: 'Nouvel étage ajouté', kind: 'add' });
              setSelection([]);
              setAccordion('batiment');
            }}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED, 'border-dashed')}
            aria-label="Ajouter un étage"
          >
            +
          </button>
        ) : null}
      </div>
      <div className="h-4 w-px bg-border mx-0.5 hidden sm:block" />
      <button
        type="button"
        onClick={() => {
          if (!blueprint.metadata.stackView && resolveStories(blueprint).length < 2) {
            const next = addStory(blueprint);
            updateBlueprint(setStackView(next, true), {
              message: 'Étage ajouté — vue empilée',
              kind: 'add',
            });
            return;
          }
          const next = !blueprint.metadata.stackView;
          updateBlueprint(setStackView(blueprint, next), {
            message: next ? 'Étages empilés affichés' : 'Vue étage unique',
            kind: 'settings',
          });
        }}
        className={cn(
          EDITOR_TOOL,
          'ml-auto sm:ml-0',
          blueprint.metadata.stackView ? EDITOR_TOOL_ON : EDITOR_TOOL_MUTED,
        )}
        title="Afficher les étages empilés les uns sur les autres"
      >
        <Eye className="w-3.5 h-3.5" aria-hidden />
        {blueprint.metadata.stackView ? 'Empilés · ON' : 'Empiler'}
      </button>
      <p className="hidden sm:block text-xs text-muted sm:ml-1">
        {blueprint.metadata.stackView
          ? 'Étages empilés en 3D'
          : `Édition : ${activeStory?.label ?? 'RDC'}`}
      </p>
    </div>
  );

  const planElementCount = blueprint.furniture.length + blueprint.fixtures.length + (blueprint.walls?.length ?? 0);

  const header = (
    <div className="flex items-center justify-between gap-2 shrink-0 lg:flex-wrap">
      <div className="min-w-0 max-lg:flex-1">
        <p className="text-sm font-semibold text-foreground truncate">
          Plan · {roomTypeLabels[blueprint.roomType as RoomType]}
        </p>
        <p className="text-xs text-muted tabular-nums truncate">
          {blueprint.metadata.totalSeats} places · {blueprint.canvas.widthM} × {blueprint.canvas.heightM} m
          <span className="max-sm:hidden"> · {planElementCount} élément{planElementCount > 1 ? 's' : ''}</span>
        </p>
      </div>
      {/* Tablette en paysage (1024 px) : les boutons passent à la ligne au lieu de sortir de l’écran. */}
      <div className="flex items-center justify-end gap-1.5 ml-auto max-lg:shrink-0 lg:min-w-0 lg:flex-wrap">
        {!readOnly ? (
          <div className="hidden lg:flex lg:pointer-coarse:contents flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={startTour}
              data-tour="tour"
              className={cn(EDITOR_TOOL, tourOpen ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
              title="Visite guidée de l’éditeur, adaptée à votre forfait"
            >
              <GraduationCap className="w-3.5 h-3.5" aria-hidden /> Guide
            </button>
            <button
              type="button"
              onClick={() => setAssistantOpen((v) => !v)}
              aria-pressed={assistantOpen}
              data-tour="assistant"
              className={cn(EDITOR_TOOL, assistantOpen ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
              title="Poser une question sur l’éditeur : que faire, où cliquer"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden /> Assistant
            </button>
            <button
              type="button"
              onClick={openQuickAdd}
              className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'gap-2')}
              title="Rechercher un élément à ajouter (Ctrl+K ou /)"
              aria-keyshortcuts="Control+K /"
              data-tour="quick-add"
            >
              <Search className="w-3.5 h-3.5" aria-hidden />
              Ajouter…
              <kbd className="pointer-coarse:hidden px-1.5 py-0.5 rounded border border-border bg-surface-muted font-mono text-xs leading-none text-muted">Ctrl K</kbd>
            </button>
            {caps.canTemplates ? (
              <button
                type="button"
                onClick={() => setTemplatesOpen((v) => !v)}
                aria-expanded={templatesOpen}
                aria-controls="editor-templates"
                data-tour="templates"
                className={cn(EDITOR_TOOL, templatesOpen ? EDITOR_TOOL_ON : EDITOR_TOOL_IDLE)}
                title="Partir d’un modèle de salle (banquet, conférence, cocktail…)"
              >
                <LayoutTemplate className="w-3.5 h-3.5" aria-hidden /> Modèles
              </button>
            ) : null}
            {compactStories ? (
              <button type="button" onClick={addStoryFromHeader} className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE)} title="Ajouter un étage au bâtiment">
                <Plus className="w-3.5 h-3.5" aria-hidden /> Étage
              </button>
            ) : null}
            {verifyTools}
            <span className="h-6 w-px bg-border mx-0.5" aria-hidden />
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              className={cn(EDITOR_TOOL_ICON, 'disabled:opacity-40 disabled:cursor-not-allowed')}
              aria-label="Annuler"
              title="Annuler (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              className={cn(EDITOR_TOOL_ICON, 'disabled:opacity-40 disabled:cursor-not-allowed')}
              aria-label="Rétablir"
              title="Rétablir (Ctrl+Y)"
            >
              <Redo2 className="w-4 h-4" aria-hidden />
            </button>
          </div>
        ) : null}
        {/* Téléphone et tablette : Annuler / Rétablir restent sous la main dans les trois onglets. */}
        {!readOnly ? (
          <div className="flex items-center gap-1.5 lg:hidden">
            <button type="button" onClick={undo} disabled={!canUndo} className={cn(EDITOR_TOOL_ICON, 'disabled:opacity-40')} aria-label="Annuler" title="Annuler">
              <Undo2 className="w-4 h-4" aria-hidden />
            </button>
            <button type="button" onClick={redo} disabled={!canRedo} className={cn(EDITOR_TOOL_ICON, 'disabled:opacity-40')} aria-label="Rétablir" title="Rétablir">
              <Redo2 className="w-4 h-4" aria-hidden />
            </button>
          </div>
        ) : null}
        {canOpenStudio ? (
          <button
            type="button"
            disabled={aiPlanReading}
            onClick={() => setStudioOpen(true)}
            data-tour="studio-ai"
            className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY, 'px-3.5')}
            title="Décrire la salle ou importer une photo : l’IA compose le plan"
          >
            <Sparkles className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">Studio IA</span>
            <span className="sm:hidden">IA</span>
          </button>
        ) : null}
        {layout !== 'fill' ? (
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}
            aria-label={isExpanded ? 'Réduire l’éditeur' : 'Agrandir l’éditeur'}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isExpanded ? 'Réduire' : 'Agrandir'}</span>
          </button>
        ) : null}
      </div>
    </div>
  );

  /** Barre caméra / actions toujours visible sur l’onglet Plan (mobile). */
  const mobilePlanChrome = !readOnly ? (
    <div className="lg:hidden space-y-2">
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        role="toolbar"
        aria-label="Caméra et actions du plan"
        data-tour="view-toggle"
      >
        <div role="group" aria-label="Effet du glisser sur le plan" className="flex items-center gap-0.5 p-0.5 rounded-[var(--radius-button)] border border-border bg-surface-muted shrink-0">
          {([
            { move: true, label: 'Déplacer', title: 'Déplacer les objets', icon: MoveHorizontal },
            { move: false, label: 'Regarder', title: 'Tourner la vue', icon: Video },
          ] as const).map((mode) => {
            const active = lockOrbit === mode.move;
            const Icon = mode.icon;
            return (
              <button
                key={mode.label}
                type="button"
                title={mode.title}
                aria-pressed={active}
                onClick={() => setLockOrbit(mode.move)}
                className={cn(
                  'inline-flex items-center gap-1 min-h-11 px-2.5 rounded-[var(--radius-button)] text-xs font-bold transition-colors',
                  active ? 'bg-primary-solid text-primary-foreground' : 'text-muted',
                )}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden />
                {mode.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            webglRef.current?.resetCamera?.();
            log('Vue 3D recentrée au centre de la salle', 'info');
          }}
          className={cn(EDITOR_TOOL, EDITOR_TOOL_IDLE, 'shrink-0 max-sm:hidden')}
          title="Recentrer la caméra"
          aria-label="Recentrer la caméra"
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden />
          {/* Téléphone : « Recentrer » se trouve dans le menu « Vues » de la scène. */}
          Recentrer
        </button>
        <div role="group" aria-label="Mode d’affichage" className="flex items-center gap-0.5 p-0.5 rounded-[var(--radius-button)] border border-border bg-surface-muted shrink-0">
          {([
            { amount: 0, label: '2D', title: 'Afficher le plan 2D', icon: LayoutGrid },
            { amount: 60, label: '3D', title: 'Afficher la perspective 3D', icon: Box },
          ] as const).map((mode) => {
            const active = mode.amount === 0 ? flatView : !flatView;
            const Icon = mode.icon;
            return (
              <button
                key={mode.label}
                type="button"
                title={mode.title}
                aria-pressed={active}
                onClick={() => {
                  if (active) return;
                  if (mode.amount === 0) showFlatView();
                  else setDepthAmount(mode.amount);
                }}
                className={cn(
                  'inline-flex items-center gap-1 min-h-11 px-2.5 rounded-[var(--radius-button)] text-xs font-bold transition-colors',
                  active ? 'bg-primary-solid text-primary-foreground' : 'text-muted',
                )}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden />
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>
      {selection.length > 0 ? (
        <button
          type="button"
          onClick={() => setMobilePane('edit')}
          className={cn(
            EDITOR_TOOL,
            EDITOR_TOOL_PRIMARY,
            'w-full justify-between',
          )}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden />
            {selection.length === 1 ? 'Régler la sélection' : `Régler (${selection.length})`}
          </span>
          <ChevronDown className="w-3.5 h-3.5 -rotate-90 shrink-0" aria-hidden />
        </button>
      ) : null}
    </div>
  ) : null;

  const ambiencePreviewModal = (
    <>
    {!readOnly ? (
      <QuickAddPalette open={quickAddActions !== null} onClose={() => setQuickAddActions(null)} actions={quickAddActions ?? []} />
    ) : null}
    {!readOnly ? (
      <EditorTour
        open={tourOpen}
        steps={tourOpen ? buildEditorTour(caps) : []}
        summary={editorTourSummary(caps)}
        upgradeHref={user ? '/dashboard/billing' : '/tarifs'}
        onClose={() => {
          markTourSeen();
          setTourOpen(false);
          clearGuideParam();
        }}
        onAction={runTourAction}
      />
    ) : null}
    {!readOnly ? (
      <EditorAssistant open={assistantOpen} onClose={closeAssistant} caps={caps} upgradeHref={user ? '/dashboard/billing' : '/tarifs'} selection={guideSelection} />
    ) : null}
    {!readOnly && tourOffer && !tourOpen ? (
      <div
        role="status"
        className="fixed bottom-20 left-4 z-[11900] lg:bottom-4 w-[min(20rem,calc(100vw-2rem))] rounded-[var(--radius-card)] border border-border bg-surface p-3.5 shadow-xl animate-in fade-in slide-in-from-bottom-2"
      >
        <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
          <GraduationCap className="h-4 w-4 text-primary" aria-hidden /> Première fois dans l’éditeur ?
        </p>
        <p className="mt-1 text-xs text-muted">Une visite de 2 minutes, adaptée à votre forfait {caps.label}.</p>
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={startTour} className={cn(EDITOR_TOOL, EDITOR_TOOL_PRIMARY)}>
            Faire la visite
          </button>
          <button
            type="button"
            onClick={() => {
              markTourSeen();
              setTourOffer(false);
            }}
            className={cn(EDITOR_TOOL, EDITOR_TOOL_MUTED)}
          >
            Plus tard
          </button>
        </div>
      </div>
    ) : null}
    <Modal
      open={shortcutsModalOpen}
      onClose={() => setShortcutsModalOpen(false)}
      title="Raccourcis clavier du plan 2D / 3D"
      description="Concevez et modifiez vos plans d'événements plus rapidement."
      size="md"
    >
      <div className="space-y-4 py-1 text-sm text-foreground">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Annuler / Rétablir</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+Z</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+Y</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Déplacer les objets / Tourner la vue</span>
            <Kbd keys={['L']} className="text-foreground" />
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Plan 2D / Perspective 3D</span>
            <Kbd keys={['V']} className="text-foreground" />
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Recentrer la vue</span>
            <Kbd keys={['C']} className="text-foreground" />
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Dupliquer l’élément</span>
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold font-mono text-xs text-foreground">Ctrl+D</kbd>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Tout sélectionner</span>
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold font-mono text-xs text-foreground">Ctrl+A</kbd>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Grouper / Dégrouper</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+G</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+Maj+G</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Supprimer la sélection</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Suppr</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">⌫</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Déplacement précis</span>
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold font-mono text-xs text-foreground">Flèches · Maj ×2,5 · Alt fin</kbd>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Rechercher et ajouter un élément</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+K</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">/</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Copier / Couper / Coller</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+C</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+X</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+V</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Afficher cette aide</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">?</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Pivoter de 90° / −90°</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">R</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Maj+R</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Ajouter à la sélection</span>
            <div className="flex gap-1 font-mono text-xs">
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Maj+clic</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold text-foreground">Ctrl+clic</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Tout désélectionner</span>
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold font-mono text-xs text-foreground">Échap</kbd>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-muted/30">
            <span className="text-muted font-medium">Optimiser les espacements</span>
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border shadow-2xs font-bold font-mono text-xs text-foreground">Ctrl+Alt+O</kbd>
          </div>
        </div>
        <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-xs text-primary leading-relaxed font-medium">
          Glissez un objet dans la salle pour le poser. En mode Regarder, glissez le sol pour tourner la vue. Flèches du clavier : caler la sélection (Maj = plus grand pas).
        </div>
      </div>
    </Modal>
    <Modal
      open={clearanceModalOpen}
      onClose={() => setClearanceModalOpen(false)}
      title="Gestion des espacements & dégagements"
      description="Contrôlez et optimisez en temps réel les distances physiques réelles entre tables, chaises, passages, scènes et portes."
      size="md"
    >
      <div className="space-y-4">
        <div
          className={cn(
            'p-3.5 rounded-2xl border flex items-start gap-3',
            clearanceReport.isCompliant
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-950 dark:text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/25 text-amber-950 dark:text-amber-200',
          )}
        >
          <div
            className={cn(
              'p-2 rounded-xl shrink-0',
              clearanceReport.isCompliant ? 'bg-emerald-500/20 text-emerald-600' : 'bg-amber-500/20 text-amber-600',
            )}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-xs ">
                Score d'espacement : {clearanceReport.score}/100
              </p>
              <span
                className={cn(
                  'text-xs font-bold px-2.5 py-0.5 rounded-full border',
                  clearanceReport.isCompliant
                    ? 'bg-emerald-500/20 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/20 border-amber-500/30 text-amber-800 dark:text-amber-300',
                )}
              >
                {clearanceReport.isCompliant ? 'Conforme' : `${clearanceReport.conflicts.length} problème(s)`}
              </span>
            </div>
            <p className="text-xs mt-1 leading-relaxed opacity-90">{clearanceReport.summary}</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-foreground">Profil d'espacement souhaité :</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'standard' as const, label: 'Standard', desc: '1.40m tables · Réceptions' },
              { id: 'vip' as const, label: 'Confort VIP', desc: '1.80m tables · Galas' },
              { id: 'compact' as const, label: 'Bistrot', desc: '1.10m tables · Urbain' },
              { id: 'pmr' as const, label: 'Accessibilité PMR', desc: '1.50m fauteuil · Allées 1.40m' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setClearancePreset(p.id)}
                className={cn(
                  'p-2.5 rounded-xl border text-left transition',
                  clearancePreset === p.id
                    ? 'border-primary bg-primary/10 font-bold'
                    : 'border-border bg-surface hover:bg-surface-muted',
                )}
              >
                <span className="block text-xs text-foreground">{p.label}</span>
                <span className="block text-xs text-muted">{p.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {clearanceReport.conflicts.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-muted ">
              Anomalies physiques détectées ({clearanceReport.conflicts.length}) :
            </p>
            <ul className="max-h-48 overflow-y-auto space-y-1.5 rounded-xl border border-border p-2 bg-surface-muted/30 text-xs">
              {clearanceReport.conflicts.map((c) => (
                <li key={c.id} className="p-2 rounded-lg bg-surface border border-border-subtle flex items-start gap-2">
                  <span className={cn('shrink-0 mt-0.5 text-sm', c.severity === 'error' ? 'text-rose-600' : 'text-amber-600')}>
                    {c.severity === 'error' ? '🚫' : '⚠️'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-foreground leading-snug font-medium">{c.message}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="p-3 rounded-xl bg-surface-muted/60 border border-border text-xs text-muted space-y-1 leading-relaxed">
          <p className="font-bold text-foreground text-xs">Règles physiques & architecturales appliquées :</p>
          <p>• <strong>Anti-incorporation murs :</strong> Aucun meuble ne peut s&apos;incorporer ou chevaucher un mur ou une cloison intérieure (recul physique strict).</p>
          <p>• <strong>Portes orthogonales :</strong> Les portes sont rigoureusement droites (0°, 90°, 180° ou 270°) avec sas libre de 1.40m.</p>
          <p>• <strong>Zéro chevauchement :</strong> Chaque table et chaise a son emprise propre sans superposition ni encastrement.</p>
          <p>• <strong>Table à table :</strong> 1.40m min. (passage serveur 0.50m + 2x 0.45m recul chaise).</p>
          <p>• <strong>Circulation périphérique :</strong> 0.90m libre le long des parois extérieures.</p>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <Button type="button" variant="secondary" onClick={() => setClearanceModalOpen(false)} className="min-h-11">
            Fermer
          </Button>
          <Button
            type="button"
            onClick={() => {
              optimizeClearances(clearancePreset);
              setClearanceModalOpen(false);
            }}
            className="min-h-11"
            leftIcon={<MoveHorizontal className="w-4 h-4" />}
          >
            Optimiser en 1 clic
          </Button>
        </div>
      </div>
    </Modal>
    <Modal
      open={inventoryModalOpen}
      onClose={() => setInventoryModalOpen(false)}
      title="Nomenclature & Inventaire du matériel"
      description="Décompte exhaustif du mobilier, des assises, des équipements scéniques et métrages de sol pour les devis et fiches prestataires."
      size="lg"
    >
      <div className="space-y-4">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-surface-muted border border-border">
            <span className="text-xs text-muted block">Capacité assise</span>
            <span className="text-xl font-bold text-foreground">{inventoryReport.totalCapacity} pers.</span>
            <span className="text-xs text-muted block mt-0.5">
              {[
                [inventoryReport.tableSeats, 'à table'],
                [inventoryReport.rowSeats, 'en rangée'],
                [inventoryReport.individualSeats, 'hors table'],
                [inventoryReport.totalCapacity - inventoryReport.tableSeats - inventoryReport.rowSeats - inventoryReport.individualSeats, 'en tribune'],
              ].filter(([n]) => Number(n) > 0).map(([n, where]) => `${n} ${where}`).join(' · ') || 'Aucune place'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-surface-muted border border-border">
            <span className="text-xs text-muted block">Surface totale</span>
            <span className="text-xl font-bold text-foreground">{inventoryReport.totalAreaM2} m²</span>
            <span className="text-xs text-muted block mt-0.5">
              {blueprint.canvas?.widthM ?? 20}m × {blueprint.canvas?.heightM ?? 16}m
            </span>
          </div>
          <div className="p-3 rounded-xl bg-surface-muted border border-border">
            <span className="text-xs text-muted block">Ratio d'espace</span>
            <span className="text-xl font-bold text-foreground">
              {inventoryReport.ratioM2PerSeat > 0 ? `${inventoryReport.ratioM2PerSeat} m²` : '—'}
            </span>
            <span className="text-xs text-muted block mt-0.5">par personne assise</span>
          </div>
          <div className="p-3 rounded-xl bg-surface-muted border border-border">
            <span className="text-xs text-muted block">Total références</span>
            <span className="text-xl font-bold text-foreground">{inventoryReport.items.length}</span>
            <span className="text-xs text-muted block mt-0.5">équipements distincts</span>
          </div>
        </div>

        {/* Détails par catégorie */}
        <div className="max-h-[380px] overflow-y-auto space-y-3.5 pr-1">
          {Object.entries(inventoryReport.itemsByCategory).map(([category, catItems]) => (
            <div key={category} className="space-y-1.5">
              <h4 className="text-xs font-bold text-muted flex items-center justify-between">
                <span>{category}</span>
                <span className="text-xs font-semibold text-foreground bg-surface-muted px-2 py-0.5 rounded-full border border-border">
                  {catItems.reduce((sum, item) => sum + item.count, 0)} unité(s)
                </span>
              </h4>
              <div className="divide-y divide-border/60 border border-border rounded-xl overflow-hidden bg-background">
                {catItems.map((item) => (
                  <div key={item.id} className="p-2.5 flex items-center justify-between gap-3 text-xs hover:bg-surface-muted/40 transition-colors">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{item.name}</p>
                      {item.specs ? <p className="text-muted text-xs truncate">{item.specs}</p> : null}
                      {item.notes ? <p className="text-primary text-xs font-medium">{item.notes}</p> : null}
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-bold text-xs">
                        {item.count}×
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {inventoryReport.items.length === 0 ? (
            <div className="text-center py-8 text-muted text-sm">
              Aucun meuble ou équipement dans cette salle pour le moment.
            </div>
          ) : null}
        </div>

        {/* Actions Export & Copie */}
        <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={copyInventoryText}
              className="min-h-11 text-xs"
              leftIcon={copiedInventory ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            >
              {copiedInventory ? 'Fiche copiée !' : 'Copier la fiche texte'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={exportInventoryCsv}
              className="min-h-11 text-xs"
              leftIcon={<Download className="w-4 h-4" />}
            >
              Exporter en CSV (Excel)
            </Button>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => setInventoryModalOpen(false)}
            className="min-h-11"
          >
            Fermer
          </Button>
        </div>
      </div>
    </Modal>
    {caps.canPlanFromPhoto && !readOnly ? (
      <RoomPlanAiStudioModal
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        current={blueprint}
        caps={caps}
        onApplied={(applied) => {
          const { draft } = applied;
          if (applied.join) {
            videoObjectCacheRef.current.clear();
            setVideoImport({
              draft, base: blueprint, reviewed: false, pending: true, imageUrl: applied.imageUrl,
              placement: { where: 'right', name: nextRoomName(blueprint, draft.room?.use) },
            });
            setVideoReviewOpen(true);
            return;
          }
          applyStudioPlan(applied);
          // Une photo de grande salle se relit aussi : rangs et places se corrigent sans relancer l’IA.
          if (draft.source === 'video' || draft.seating?.length) {
            videoObjectCacheRef.current.clear();
            setVideoImport({ draft, base: blueprint, reviewed: false, imageUrl: applied.imageUrl });
            setVideoReviewOpen(true);
          } else {
            setVideoImport(null);
          }
        }}
      />
    ) : null}
    {videoImport && videoReviewOpen && !readOnly ? (
      <RoomVideoReviewModal
        draft={videoImport.draft}
        roomType={videoImport.base.roomType}
        reopened={videoImport.reviewed}
        base={videoImport.base}
        placement={videoImport.placement}
        pending={videoImport.pending}
        onClose={() => {
          setVideoImport({ ...videoImport, reviewed: true });
          setVideoReviewOpen(false);
        }}
        onApply={(edited, placement) => {
          const { base, imageUrl } = videoImport;
          if (placement) {
            // La salle se lit seule, puis se pose contre les autres : le plan d’avant reste tel quel.
            const space = applyRoomPlanVisionDraft(emptyRoomPlanSeed(base.roomType, edited.canvas.widthM, edited.canvas.heightM), edited, caps, { imageUrl });
            const joined = joinImportedSpace(base, space.blueprint, placement, { murals: space.murals, customObjects: edited.customObjects });
            applyStudioPlan({
              blueprint: joined.blueprint,
              warnings: [...joined.warnings, ...space.warnings],
              selection: [],
              draft: { ...edited, customObjects: joined.customObjects },
              murals: joined.murals,
              roomName: placement.name,
            });
          } else {
            applyStudioPlan({ ...applyRoomPlanVisionDraft(base, edited, caps, { imageUrl }), draft: edited });
          }
          setVideoImport({ ...videoImport, draft: edited, reviewed: true, pending: false, placement });
          setVideoReviewOpen(false);
        }}
      />
    ) : null}
    <AiRoomPlanFullscreenLoader
      active={aiPlanReading}
      hasPhoto={Boolean(lastPlanPhotoUrl || retryPlanPhoto)}
    />
    <RoomAmbiencePreviewModal
      open={Boolean(ambiencePreviewPreset)}
      onClose={() => setAmbiencePreviewPreset(null)}
      blueprint={blueprint}
      preset={ambiencePreviewPreset ?? ROOM_AMBIENCE_PRESETS[0]}
      onApply={(scope) => {
        if (ambiencePreviewPreset) applyAmbience(ambiencePreviewPreset, scope);
      }}
    />
    </>
  );

  const aiPlanFileInput = caps.canPlanFromPhoto && !readOnly ? (
    <input
      ref={aiPlanFileRef}
      type="file"
      accept={ROOM_PLAN_PHOTO_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-label="Choisir une photo de la salle"
      onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) await readRoomPlanWithAi(file);
      }}
    />
  ) : null;

  const photoDock = planPath === 'photo' && caps.canPlanFromPhoto && !readOnly ? (
    <div className="lg:hidden rounded-[var(--radius-card)] border border-primary bg-primary/10 p-3 space-y-2">
      <p className="text-sm font-semibold text-foreground">Photo de la salle</p>
      {aiPlanReading ? (
        <p role="status" aria-live="polite" className="text-sm text-foreground">
          Lecture du plan en cours…
        </p>
      ) : (
        <p className="text-sm text-foreground leading-snug">
          {aiPlanError || 'JPEG, PNG ou WebP, 8 Mo max. L’IA analyse la photo et importe les éléments visibles.'}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={aiPlanReading}
          aria-busy={aiPlanReading || undefined}
          onClick={() => {
            if (retryPlanPhoto && aiPlanError) {
              void readRoomPlanWithAi(retryPlanPhoto);
              return;
            }
            if (lastPlanPhotoUrl && !aiPlanError) {
              void readRoomPlanWithAi();
              return;
            }
            aiPlanFileRef.current?.click();
          }}
          className={cn(EDITOR_PANEL_BTN, 'bg-primary-solid text-primary-foreground border-transparent hover:bg-primary-solid-hover')}
        >
          {aiPlanReading
            ? 'Lecture en cours…'
            : retryPlanPhoto && aiPlanError
              ? 'Réessayer'
              : lastPlanPhotoUrl
                ? 'Relire la dernière photo'
                : 'Choisir une photo de la salle'}
        </button>
        {lastPlanPhotoUrl || retryPlanPhoto ? (
          <button
            type="button"
            disabled={aiPlanReading}
            onClick={() => aiPlanFileRef.current?.click()}
            className={cn(EDITOR_PANEL_BTN, 'bg-surface border-border text-foreground')}
          >
            Autre photo
          </button>
        ) : null}
      </div>
    </div>
  ) : null;

  const elementCreatorModal = elementCreatorOpen ? (
    <CustomElementCreator
      open={elementCreatorOpen}
      onClose={() => setElementCreatorOpen(false)}
      uploadImage={uploadElementImage}
      uploadVideo={uploadElementVideo}
      onCreate={handleElementCreated}
    />
  ) : null;

  if (isExpanded || fillHost) {
    return (
      <>
        {aiPlanFileInput}
        {ambiencePreviewModal}
        {elementCreatorModal}
        {guestPortraitsModal}
        <EditorUpsellDialog upsell={upsell} onClose={() => setUpsell(null)} />
        <ImageCropModal
          open={Boolean(cropTarget)}
          onClose={() => setCropTarget(null)}
          onApply={handleCropApply}
          title={cropFixture?.kind === 'stage' ? 'Image de la scène' : cropFixture?.kind === 'flower' ? 'Image florale' : 'Image personnalisée'}
          initialImageUrl={cropFixture?.imageUrl}
          initialCrop={cropFixture?.imageCrop}
        />
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col',
            fillHost
              ? 'h-full w-full'
              : 'fixed inset-0 z-[1100] bg-background/70 p-1.5 sm:p-3',
          )}
        >
          <div
            className={cn(
              'flex min-h-0 flex-1 flex-col overflow-hidden',
              fillHost
                ? 'bg-background'
                : 'rounded-none bg-background shadow-2xl sm:rounded-2xl sm:bg-surface',
            )}
          >
            <div className="p-2.5 sm:p-4 space-y-2 sm:space-y-3 border-b border-border-subtle shrink-0">
              {header}
              <div className="hidden lg:block space-y-2">
                {templatesOpen ? templateBar : null}
                {toolbar}
                {/* Plein écran : le catalogue (bars, lustres…) défile au lieu d'écraser le plan et les réglages. */}
                {quickCreatePanel ? <div className="max-h-[38dvh] overflow-y-auto overscroll-contain rounded-[var(--radius-card)]">{quickCreatePanel}</div> : null}
              </div>
            </div>
            <div className="flex flex-col md:flex-row flex-1 min-h-0 gap-2 sm:gap-3 p-2 sm:p-3 overflow-hidden">
              {mobilePane === 'tools' ? (
                <div className="lg:hidden flex-1 min-h-0 overflow-y-auto space-y-2">
                  {templateBar}
                  {toolbar}
                  {quickCreatePanel}
                </div>
              ) : null}
              <div className={cn('flex-1 min-w-0 min-h-[42dvh] md:min-h-0 flex flex-col gap-2', mobilePane !== 'plan' && 'max-lg:hidden')}>
                {mobilePane === 'plan' ? mobilePlanChrome : null}
                {storyBar}
                {photoDock}
                {renderCanvas('flex-1 min-h-0 h-full')}
              </div>
              <div className={cn(
                'md:flex-1 md:min-w-[240px] md:max-w-[320px] overflow-y-auto shrink-0 space-y-3 contain-layout contain-paint',
                mobilePane === 'edit' ? 'flex-1 min-h-0 max-lg:max-h-none' : 'max-h-[34dvh] md:max-h-none',
                mobilePane !== 'edit' && 'max-lg:hidden',
              )} data-tour="sidebar">
                {renderCanvasInventory()}
                {renderEditPanel()}
              </div>
            </div>
            <StudioMobileDock
              className="lg:hidden shrink-0"
              safeArea
              value={mobilePane}
              onChange={setMobilePane}
              tourPrefix="pane-"
              panes={[
                { id: 'plan', label: 'Plan', icon: LayoutGrid, hint: 'Voir et déplacer le plan' },
                { id: 'tools', label: 'Ajouter', icon: Plus, hint: 'Modèles et outils' },
                { id: 'edit', label: 'Régler', icon: SlidersHorizontal, hint: 'Propriétés de la sélection' },
              ]}
            />
          </div>
        </div>
      </>
    );
  }

  const dockOffsetClass =
    mobileDockOffset === 'dashboard'
      ? 'sticky bottom-[var(--em-dash-bottom-nav)] z-20 -mx-1'
      : 'sticky bottom-0 z-20 -mx-1';

  return (
    <EditorGateProvider level={parsedEditorLevel} readOnly={readOnly} onUpsell={setUpsell}>
      {aiPlanFileInput}
      {ambiencePreviewModal}
      {elementCreatorModal}
      <EditorUpsellDialog upsell={upsell} onClose={() => setUpsell(null)} />
      {guestPortraitsModal}
      <ImageCropModal
        open={Boolean(cropTarget)}
        onClose={() => setCropTarget(null)}
        onApply={handleCropApply}
        title={cropFixture?.kind === 'stage' ? 'Image de la scène' : cropFixture?.kind === 'flower' ? 'Image florale' : cropFixture?.kind === 'screen' ? 'Image de l’écran' : 'Image de la colonne'}
        initialImageUrl={cropFixture?.imageUrl}
        initialCrop={cropFixture?.imageCrop}
      />
      <div className="space-y-3">
        <div className="sticky top-0 z-20 -mx-1 px-1 pb-2 space-y-2 bg-background/95 md:static md:bg-transparent md:mx-0 md:px-0 md:pb-0">
          {header}
          <div className="hidden lg:block space-y-2">
            {templatesOpen ? templateBar : null}
            {toolbar}
          </div>
        </div>
        {aiPlanSuccess ? (
          <div
            role="status"
            aria-live="polite"
            className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/40 text-emerald-900 dark:text-emerald-100 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm shadow-md ring-1 ring-emerald-500/20 animate-in fade-in"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="p-1 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Succès Studio 2D / 3D
                  </span>
                  <span className="font-bold text-foreground">Plan généré par l’IA</span>
                </div>
                <p className="text-xs text-muted-foreground dark:text-muted mt-1 leading-relaxed break-words">{aiPlanSuccess}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setDepthAmount(60)}
                className="min-h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition"
              >
                Explorer en 3D
              </button>
              <button
                type="button"
                onClick={() => setAiPlanSuccess('')}
                className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-emerald-500/10 transition-colors"
                aria-label="Fermer la notification de succès"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}
        {mobilePane === 'tools' ? (
          <div className="lg:hidden space-y-2">
            {templateBar}
            {toolbar}
            {quickCreatePanel}
          </div>
        ) : (
          <div className="hidden lg:block">{quickCreatePanel}</div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4">
          <div className={cn('lg:col-span-2 min-h-0 space-y-2', mobilePane !== 'plan' && 'max-lg:hidden')}>
            {mobilePane === 'plan' ? mobilePlanChrome : null}
            {storyBar}
            {photoDock}
            {renderCanvas('em-plan-stage lg:min-h-[min(64vh,40rem)]')}
          </div>
          <div className={cn(
            'max-lg:max-h-[min(70dvh,32rem)] lg:max-h-[min(72vh,42rem)] overflow-y-auto space-y-3 contain-layout contain-paint pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]',
            mobilePane !== 'edit' && 'max-lg:hidden',
          )} data-tour="sidebar">
            {renderCanvasInventory()}
            {renderEditPanel()}
          </div>
        </div>
        <StudioMobileDock
          className={cn('lg:hidden', dockOffsetClass)}
          safeArea={mobileDockOffset !== 'dashboard'}
          value={mobilePane}
          onChange={setMobilePane}
          tourPrefix="pane-"
          panes={[
            { id: 'plan', label: 'Plan', icon: LayoutGrid, hint: 'Voir et déplacer le plan' },
            { id: 'tools', label: 'Ajouter', icon: Plus, hint: 'Modèles et outils' },
            { id: 'edit', label: 'Régler', icon: SlidersHorizontal, hint: 'Propriétés de la sélection' },
          ]}
        />
      </div>
    </EditorGateProvider>
  );
}
