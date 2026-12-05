'use client';

import React, { useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatFc } from '@/config/landingPricing';
import { pricingZoneAvailability, type PricingZone } from '@/lib/ticketPricing';
import RoomLayoutPreview, { type RoomPreviewQuality } from '@/components/RoomLayoutPreview';
import { buildTablePlanPreviewBlueprint, type TablePlanPreviewTable } from '@/lib/tablePlanPreviewBlueprint';
import type { RoomLayoutBlueprint, TableShape } from '@/lib/roomLayoutUtils';
import {
  checkoutPlanShape,
  isStandaloneChairPlan,
  isTheaterRowPlan,
  type SeatChairMeta,
  type SeatRowMeta,
} from '@/lib/seatSelectionLayout';
import type { LightingPreset } from '@/lib/roomRenderQuality';
import {
  Users,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Eye,
  ChevronUp,
  ChevronDown,
  Film,
  Pause,
  Play,
  Volume2,
  VolumeX,
  RotateCcw,
  Moon,
  Lightbulb,
} from '@/components/icons';
import { CINEMA_DARK_LEVEL, ScreenTrailerContext, type ScreenTrailerState } from '@/components/room/ScreenTrailer';
import { pickTrailerScreen, trailerScreenSource } from '@/lib/screenTrailer';
import type { AvatarSeatAction, SeatViewRequest } from '@/components/RoomWebGLViewer';

export type SeatSelection3DRow = {
  tableId: string;
  tableName: string;
  seatIndex: number;
  available: boolean;
  x: number;
  y: number;
  shape: string;
  capacity: number;
  priceFc: number;
  pricingZoneId: string | null;
  pricingZoneName: string | null;
  rowMeta?: SeatRowMeta | null;
  chairMeta?: SeatChairMeta | null;
  isPmr?: boolean;
  seatCode?: string | null;
  rotation?: number | null;
};

export type SeatSelection3DMeta = {
  fixtures?: unknown[] | null;
  roomOutline?: unknown | null;
  roomThemeId?: string | null;
  floorType?: string | null;
  floorImageUrl?: string | null;
  roomLayoutBlueprint?: RoomLayoutBlueprint | null;
  roomType?: string | null;
};

export interface SeatSelection3DViewerProps {
  seats: SeatSelection3DRow[];
  selectedSeats: Array<{ tableId: string; seatIndex: number }>;
  onToggleSeat: (tableId: string, seatIndex: number) => void;
  pricingZones?: PricingZone[];
  zoneColorById?: Map<string, string>;
  planMeta?: SeatSelection3DMeta | null;
  lightingPreset?: LightingPreset;
  activeTableId?: string | null;
  onActiveTableChange?: (tableId: string | null) => void;
  /** Séance de cinéma : bande-annonce du film, lue sur l'écran de la salle. */
  trailerUrl?: string | null;
  /** Image de l'événement (affiche du film à défaut) : affichée par défaut sur l'écran de la salle. */
  screenImageUrl?: string | null;
  /** Séance de cinéma : les places déjà réservées disparaissent de la salle 3D et de la liste. */
  hideUnavailableSeats?: boolean;
  className?: string;
}

/** Lecteur de la bande-annonce qui passe sur l'écran : lecture, reprise au début, son et lumières de la salle. */
function TrailerControls({
  playing,
  muted,
  dimLights,
  onPlayingChange,
  onMutedChange,
  onRestart,
  onDimLightsChange,
}: {
  playing: boolean;
  muted: boolean;
  dimLights: boolean;
  onPlayingChange: (next: boolean) => void;
  onMutedChange: (next: boolean) => void;
  onRestart: () => void;
  onDimLightsChange: (next: boolean) => void;
}) {
  const btn = cn(
    'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition touch-manipulation',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
    'text-foreground hover:bg-surface-muted',
  );
  const icon = cn(btn, 'min-w-11 px-2.5');
  return (
    <div
      role="group"
      aria-label="Bande-annonce sur l’écran de la salle"
      className="inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5"
    >
      <button type="button" onClick={() => onPlayingChange(!playing)} aria-pressed={playing} className={btn}>
        {playing ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
        <Film className="h-3.5 w-3.5 max-[380px]:hidden" aria-hidden />
        <span className="whitespace-nowrap">{playing ? 'Bande-annonce' : 'Lire la bande-annonce'}</span>
      </button>
      {playing ? (
        <>
          <button type="button" onClick={onRestart} aria-label="Reprendre la bande-annonce au début" title="Reprendre au début" className={icon}>
            <RotateCcw className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onMutedChange(!muted)}
            aria-pressed={!muted}
            aria-label={muted ? 'Activer le son de la bande-annonce' : 'Couper le son de la bande-annonce'}
            title={muted ? 'Activer le son' : 'Couper le son'}
            className={icon}
          >
            {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => onDimLightsChange(!dimLights)}
            aria-pressed={dimLights}
            aria-label={dimLights ? 'Rallumer les lumières de la salle' : 'Baisser les lumières de la salle'}
            title={dimLights ? 'Lumières baissées, comme au cinéma' : 'Lumières de la salle allumées'}
            className={cn(icon, dimLights && 'bg-foreground text-background hover:bg-foreground/90')}
          >
            {dimLights ? <Moon className="h-4 w-4" aria-hidden /> : <Lightbulb className="h-4 w-4" aria-hidden />}
          </button>
        </>
      ) : null}
    </div>
  );
}

const QUALITY_OPTIONS = [
  { id: 'standard' as const, label: 'Standard' },
  { id: 'showcase' as const, label: 'Showcase 3D' },
];

function SeatPreviewQualityChips({
  quality,
  onChange,
  variant,
}: {
  quality: RoomPreviewQuality;
  onChange: (next: RoomPreviewQuality) => void;
  variant: 'overlay' | 'bar';
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 gap-1 rounded-full p-0.5',
        variant === 'overlay'
          ? 'border border-background/20 bg-foreground/80'
          : 'border border-border bg-surface',
      )}
      role="group"
      aria-label="Qualité de l’aperçu 3D"
    >
      {QUALITY_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-pressed={quality === opt.id}
          onClick={() => onChange(opt.id)}
          className={cn(
            'min-h-11 px-2.5 rounded-full text-xs font-semibold transition',
            variant === 'bar' && 'flex-1',
            quality === opt.id
              ? variant === 'overlay'
                ? 'bg-background text-foreground shadow-xs'
                : 'bg-foreground text-background shadow-xs'
              : variant === 'overlay'
                ? 'text-background/70 hover:text-background'
                : 'text-muted hover:text-foreground',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export default function SeatSelection3DViewer({
  seats,
  selectedSeats,
  onToggleSeat,
  pricingZones = [],
  zoneColorById,
  planMeta,
  lightingPreset = 'banquet',
  activeTableId,
  onActiveTableChange,
  trailerUrl = null,
  screenImageUrl = null,
  hideUnavailableSeats = false,
  className = '',
}: SeatSelection3DViewerProps) {
  const [internalFocusedTableId, setInternalFocusedTableId] = useState<string | null>(null);
  const [quality, setQuality] = useState<RoomPreviewQuality>('showcase');
  const [seatView, setSeatView] = useState<SeatViewRequest | null>(null);
  // La bande-annonce démarre muette sur l'écran (lecture automatique permise), le son à la demande.
  const [trailerPlaying, setTrailerPlaying] = useState(true);
  const [trailerMuted, setTrailerMuted] = useState(true);
  const [trailerRestart, setTrailerRestart] = useState(0);
  // Comme au cinéma : la salle s'assombrit pendant la bande-annonce.
  const [trailerDim, setTrailerDim] = useState(true);
  // Plein écran sur téléphone : liste des sièges repliée par défaut pour laisser la salle à l'écran.
  const [fullscreenListOpen, setFullscreenListOpen] = useState(false);
  const viewerRef = useRef<HTMLDivElement>(null);

  const focusedTableId = activeTableId !== undefined ? activeTableId : internalFocusedTableId;
  const setFocusedTableId = (id: string | null) => {
    setInternalFocusedTableId(id);
    onActiveTableChange?.(id);
  };

  // Regroupe les sièges par table
  const tablesMap = useMemo(() => {
    const map = new Map<string, {
      id: string;
      name: string;
      shape: TableShape;
      capacity: number;
      x: number;
      y: number;
      seats: SeatSelection3DRow[];
      pricingZoneId: string | null;
      pricingZoneName: string | null;
      rowMeta?: SeatRowMeta | null;
      chairMeta?: SeatChairMeta | null;
      rotation?: number | null;
    }>();

    for (const s of seats) {
      const shape = checkoutPlanShape(s.shape, s.rowMeta);
      const existing = map.get(s.tableId);
      if (existing) {
        existing.seats.push(s);
      } else {
        map.set(s.tableId, {
          id: s.tableId,
          name: s.tableName,
          shape,
          capacity: s.capacity,
          x: s.x,
          y: s.y,
          seats: [s],
          pricingZoneId: s.pricingZoneId,
          pricingZoneName: s.pricingZoneName,
          rowMeta: s.rowMeta ?? null,
          chairMeta: s.chairMeta ?? null,
          rotation: s.rotation ?? null,
        });
      }
    }
    return map;
  }, [seats]);

  const tablesList = useMemo(() => Array.from(tablesMap.values()), [tablesMap]);
  const zoneStats = useMemo(() => pricingZoneAvailability(pricingZones, seats), [pricingZones, seats]);

  // Si aucune table n'est sélectionnée, initialiser avec la première ayant des places disponibles
  const activeTable = useMemo(() => {
    if (focusedTableId && tablesMap.has(focusedTableId)) {
      return tablesMap.get(focusedTableId)!;
    }
    // Trouver la première table qui a des places sélectionnées ou disponibles
    const withSelected = tablesList.find((t) =>
      selectedSeats.some((s) => s.tableId === t.id)
    );
    if (withSelected) return withSelected;

    const withAvailable = tablesList.find((t) => t.seats.some((s) => s.available));
    return withAvailable || tablesList[0] || null;
  }, [focusedTableId, tablesMap, tablesList, selectedSeats]);

  // Tables converties pour le blueprint WebGL
  const previewTables = useMemo((): TablePlanPreviewTable[] => {
    return tablesList.map((t) => {
      const zoneColor = t.pricingZoneId ? zoneColorById?.get(t.pricingZoneId) : undefined;
      return {
        id: t.id,
        name: t.name,
        shape: t.shape,
        capacity: t.capacity,
        x: t.x,
        y: t.y,
        pricingZoneId: t.pricingZoneId || undefined,
        tableColor: zoneColor,
        rowMeta: t.rowMeta ?? undefined,
        chairMeta: t.chairMeta ?? undefined,
        rotation: t.rotation ?? undefined,
      };
    });
  }, [tablesList, zoneColorById]);

  // Blueprint 3D complet
  const roomBlueprint = useMemo(() => {
    const rawBlueprint = planMeta?.roomLayoutBlueprint;
    const tablePlanInput = {
      roomOutline: planMeta?.roomOutline as RoomLayoutBlueprint['roomOutline'],
      roomThemeId: planMeta?.roomThemeId,
      floorType: planMeta?.floorType,
      floorImageUrl: planMeta?.floorImageUrl,
      fixtures: planMeta?.fixtures,
      pricingZones,
      lightingPreset,
    };

    return buildTablePlanPreviewBlueprint(tablePlanInput, previewTables, rawBlueprint, pricingZones);
  }, [planMeta, previewTables, pricingZones, lightingPreset]);

  // L'écran principal affiche l'image de l'événement (avant la bande-annonce, ou en pause).
  const mainScreenId = useMemo(() => pickTrailerScreen(roomBlueprint?.fixtures), [roomBlueprint]);
  const eventScreenImage = useMemo(() => {
    if (!screenImageUrl) return null;
    try {
      const u = new URL(screenImageUrl, typeof window !== 'undefined' ? window.location.href : 'http://localhost');
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
    } catch {
      return null;
    }
  }, [screenImageUrl]);
  const previewBlueprint = useMemo(() => {
    if (!roomBlueprint || !mainScreenId || !eventScreenImage) return roomBlueprint;
    return {
      ...roomBlueprint,
      fixtures: roomBlueprint.fixtures.map((f) =>
        f.id === mainScreenId ? { ...f, imageUrl: eventScreenImage, imageCrop: undefined, screenPowered: true } : f,
      ),
    };
  }, [roomBlueprint, mainScreenId, eventScreenImage]);

  // Écran de la salle qui passe la bande-annonce (grand écran de cinéma de préférence).
  const trailerScreenId = useMemo(
    () => (trailerScreenSource(trailerUrl, true) ? pickTrailerScreen(previewBlueprint?.fixtures) : null),
    [trailerUrl, previewBlueprint],
  );
  const screenTrailer = useMemo<ScreenTrailerState | null>(
    () =>
      trailerUrl && trailerScreenId
        ? {
            url: trailerUrl,
            muted: trailerMuted,
            playing: trailerPlaying,
            targetFixtureIds: [trailerScreenId],
            restartKey: trailerRestart,
            dimHouseLights: trailerDim,
            // Cinéma : noir quasi complet pendant la bande-annonce, seul l'écran éclaire.
            dimLevel: CINEMA_DARK_LEVEL,
          }
        : null,
    [trailerUrl, trailerScreenId, trailerMuted, trailerPlaying, trailerRestart, trailerDim],
  );
  const trailerControls = () =>
    screenTrailer ? (
      <TrailerControls
        playing={trailerPlaying}
        muted={trailerMuted}
        dimLights={trailerDim}
        onPlayingChange={setTrailerPlaying}
        onMutedChange={setTrailerMuted}
        onRestart={() => setTrailerRestart((k) => k + 1)}
        onDimLightsChange={setTrailerDim}
      />
    ) : null;

  // Liste des IDs de tables ayant au moins un siège sélectionné
  const tablesWithSelection = useMemo(() => {
    const ids = new Set<string>();
    for (const sel of selectedSeats) {
      ids.add(sel.tableId);
    }
    return Array.from(ids);
  }, [selectedSeats]);

  const blockedSeats = useMemo(
    () => seats.filter((s) => !s.available).map((s) => ({ tableId: s.tableId, seatIndex: s.seatIndex })),
    [seats],
  );

  const seatByKey = useMemo(() => {
    const map = new Map<string, SeatSelection3DRow>();
    for (const seat of seats) map.set(`${seat.tableId}:${seat.seatIndex}`, seat);
    return map;
  }, [seats]);

  // Vue depuis la place, comme une billetterie de stade : on choisit (ou retire) la place sans quitter la vue.
  const seatActionFor: AvatarSeatAction = (tableId, seatIndex) => {
    const seat = seatByKey.get(`${tableId}:${seatIndex}`);
    if (!seat) return null;
    const isSelected = selectedSeats.some((s) => s.tableId === tableId && s.seatIndex === seatIndex);
    if (isSelected) {
      return { label: 'Place choisie · la retirer', active: true, onAction: () => onToggleSeat(tableId, seatIndex) };
    }
    if (!seat.available) return { label: 'Place déjà prise', disabled: true, onAction: () => {} };
    return {
      label: seat.priceFc > 0 ? `Choisir cette place · ${formatFc(seat.priceFc)}` : 'Choisir cette place',
      onAction: () => {
        onToggleSeat(tableId, seatIndex);
        setFocusedTableId(tableId);
      },
    };
  };

  const viewFromSeat = (tableId: string, seatIndex: number) => {
    setSeatView((prev) => ({ tableId, seatIndex, key: (prev?.key ?? 0) + 1 }));
    // En plein écran sur téléphone, on replie la liste pour voir le vol de la caméra.
    setFullscreenListOpen(false);
    // Sur téléphone le bouton est sous la 3D : on remonte pour voir le vol jusqu'au siège.
    viewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  /** Place à montrer pour la table active : la dernière choisie, sinon la première libre. */
  const seatToPreview = activeTable
    ? [...selectedSeats].reverse().find((s) => s.tableId === activeTable.id)
      ?? activeTable.seats.find((s) => s.available)
      ?? activeTable.seats[0]
    : null;

  // Navigation table précédente / suivante
  const currentTableIndex = activeTable ? tablesList.findIndex((t) => t.id === activeTable.id) : -1;
  const goToPrevTable = () => {
    if (currentTableIndex > 0) {
      setFocusedTableId(tablesList[currentTableIndex - 1].id);
    } else if (tablesList.length > 0) {
      setFocusedTableId(tablesList[tablesList.length - 1].id);
    }
  };
  const goToNextTable = () => {
    if (currentTableIndex >= 0 && currentTableIndex < tablesList.length - 1) {
      setFocusedTableId(tablesList[currentTableIndex + 1].id);
    } else if (tablesList.length > 0) {
      setFocusedTableId(tablesList[0].id);
    }
  };

  // Récapitulatif (page et plein écran) : nombre de places et total.
  const selectedTotalFc = selectedSeats.reduce(
    (sum, sel) => sum + (seatByKey.get(`${sel.tableId}:${sel.seatIndex}`)?.priceFc ?? 0),
    0,
  );

  const seatPanel = activeTable ? (
    <div className="@container rounded-2xl border border-primary/25 bg-surface p-3.5 sm:p-4 shadow-sm space-y-3 animate-in fade-in zoom-in-98">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold text-xs">
            <Users className="w-4 h-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-sm text-foreground">{activeTable.name}</h4>
              {activeTable.pricingZoneName && (
                <span
                  className="px-2 py-0.5 rounded-full text-xs font-bold text-white shadow-2xs"
                  style={{
                    backgroundColor:
                      (activeTable.pricingZoneId && zoneColorById?.get(activeTable.pricingZoneId)) ||
                      '#c4a35a',
                  }}
                >
                  {activeTable.pricingZoneName}
                </span>
              )}
            </div>
            <p className="text-xs text-muted">
              {activeTable.seats.filter((s) => s.available).length} place{activeTable.seats.filter((s) => s.available).length > 1 ? 's' : ''} libre{activeTable.seats.filter((s) => s.available).length > 1 ? 's' : ''} sur {activeTable.capacity}
              {activeTable.seats[0]?.priceFc > 0 && (
                <span className="ml-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  · {formatFc(activeTable.seats[0].priceFc)} / place
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Navigation entre tables */}
        {tablesList.length > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={goToPrevTable}
              className="p-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground transition min-w-11 min-h-11 flex items-center justify-center"
              title={isTheaterRowPlan(activeTable.shape, activeTable.rowMeta) ? 'Rangée précédente' : 'Emplacement précédent'}
              aria-label={isTheaterRowPlan(activeTable.shape, activeTable.rowMeta) ? 'Rangée précédente' : 'Emplacement précédent'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-muted px-1 tabular-nums">
              {currentTableIndex + 1}/{tablesList.length}
            </span>
            <button
              type="button"
              onClick={goToNextTable}
              className="p-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground transition min-w-11 min-h-11 flex items-center justify-center"
              title={isTheaterRowPlan(activeTable.shape, activeTable.rowMeta) ? 'Rangée suivante' : 'Emplacement suivant'}
              aria-label={isTheaterRowPlan(activeTable.shape, activeTable.rowMeta) ? 'Rangée suivante' : 'Emplacement suivant'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Grille de sièges de la table */}
      <div className="grid grid-cols-3 @md:grid-cols-4 @3xl:grid-cols-6 gap-2">
        {activeTable.seats.map((seat) => {
          if (hideUnavailableSeats && !seat.available) return null;
          const isSelected = selectedSeats.some(
            (s) => s.tableId === seat.tableId && s.seatIndex === seat.seatIndex
          );
          const selectionOrder = selectedSeats.findIndex(
            (s) => s.tableId === seat.tableId && s.seatIndex === seat.seatIndex
          );
          const zoneColor = seat.pricingZoneId ? zoneColorById?.get(seat.pricingZoneId) : undefined;

          return (
            <button
              key={seat.seatIndex}
              type="button"
              disabled={!seat.available}
              onClick={() => onToggleSeat(seat.tableId, seat.seatIndex)}
              className={cn(
                'relative p-2.5 rounded-xl border text-center transition flex flex-col items-center justify-center gap-1 min-h-[58px] touch-manipulation active:scale-95',
                !seat.available && 'opacity-40 cursor-not-allowed bg-muted/40 border-border text-muted',
                seat.available && !isSelected && 'bg-surface hover:bg-primary/10 hover:border-primary border-border text-foreground shadow-2xs min-h-11',
                isSelected && 'bg-primary-solid text-primary-foreground border-primary shadow-sm ring-2 ring-primary/40 font-bold min-h-11',
              )}
            >
              {/* Badge de numérotation de sélection */}
              {isSelected && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-primary-solid text-primary-foreground text-[9px] font-black flex items-center justify-center shadow-xs">
                  {selectionOrder + 1}
                </span>
              )}

              <span className="text-xs font-bold leading-none">
                {isStandaloneChairPlan(seat.chairMeta)
                  ? seat.tableName
                  : (seat.seatCode || `Siège ${seat.seatIndex + 1}`)}
                {seat.isPmr ? ' · PMR' : ''}
              </span>

              <span
                className={cn(
                  'text-xs leading-tight',
                  isSelected ? 'text-primary-foreground/90' : 'text-muted'
                )}
              >
                {!seat.available
                  ? 'Occupé'
                  : isSelected
                  ? 'Choisi'
                  : seat.priceFc > 0
                  ? formatFc(seat.priceFc)
                  : 'Libre'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Raccourci de sélection rapide */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border text-xs">
        <span className="text-xs text-muted">
          Touchez un siège libre pour l&apos;ajouter ou le retirer
        </span>
        <div className="flex items-center gap-2">
          {seatToPreview ? (
            <button
              type="button"
              onClick={() => viewFromSeat(seatToPreview.tableId, seatToPreview.seatIndex)}
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline min-h-11 px-2 rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <Eye className="w-3.5 h-3.5" />
              Voir depuis la place
            </button>
          ) : null}
          {activeTable.seats.some((s) => s.available && !selectedSeats.some((sel) => sel.tableId === s.tableId && sel.seatIndex === s.seatIndex)) && (
            <button
              type="button"
              onClick={() => {
                const firstFree = activeTable.seats.find(
                  (s) => s.available && !selectedSeats.some((sel) => sel.tableId === s.tableId && sel.seatIndex === s.seatIndex)
                );
                if (firstFree) onToggleSeat(firstFree.tableId, firstFree.seatIndex);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline min-h-11 px-2 rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <Plus className="w-3.5 h-3.5" />
              Prendre 1 place libre
            </button>
          )}
        </div>
      </div>
    </div>
  ) : null;

  /**
   * Plein écran : récapitulatif (places, total, « Continuer ») toujours visible, et le panneau de la table.
   * Sur téléphone la liste se replie derrière un bouton pour que la salle occupe l'écran.
   */
  const fullscreenPanel = (close: () => void) => (
    <div className="space-y-2.5 text-foreground sm:space-y-3">
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-2.5 shadow-sm sm:p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">
            {selectedSeats.length === 0
              ? 'Aucune place choisie'
              : `${selectedSeats.length} place${selectedSeats.length > 1 ? 's' : ''} choisie${selectedSeats.length > 1 ? 's' : ''}`}
          </p>
          {selectedTotalFc > 0 ? (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{formatFc(selectedTotalFc)}</p>
          ) : (
            <p className="truncate text-xs text-muted">
              <span className="sm:hidden">Touchez une chaise sur la salle</span>
              <span className="hidden sm:inline">Touchez une chaise ou un siège de la liste</span>
            </p>
          )}
        </div>
        {seatPanel ? (
          <button
            type="button"
            onClick={() => setFullscreenListOpen((open) => !open)}
            aria-expanded={fullscreenListOpen}
            aria-controls="fullscreen-seat-list"
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm font-semibold text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:hidden"
          >
            {fullscreenListOpen ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronUp className="h-4 w-4" aria-hidden />}
            {fullscreenListOpen ? 'Salle' : 'Sièges'}
          </button>
        ) : null}
        <button
          type="button"
          onClick={close}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] bg-primary-solid px-3.5 text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <Check className="h-4 w-4" />
          {selectedSeats.length > 0 ? 'Continuer' : 'Fermer'}
        </button>
      </div>
      {screenTrailer ? <div className="flex justify-center sm:justify-start">{trailerControls()}</div> : null}
      <div id="fullscreen-seat-list" className={cn(!fullscreenListOpen && 'max-sm:hidden')}>
        {seatPanel}
      </div>
    </div>
  );

  return (
    <div className={cn('space-y-3', className)}>
      {/* Zones tarifaires : prix et places libres ; toucher une zone amène à sa première table libre. */}
      {zoneStats.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Zones tarifaires">
          {zoneStats.map(({ zone, total, available }) => {
            const color = zone.color || '#c4a35a';
            const active = activeTable?.pricingZoneId === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                aria-pressed={active}
                disabled={available === 0}
                onClick={() => {
                  const target = tablesList.find((t) => t.pricingZoneId === zone.id && t.seats.some((st) => st.available));
                  if (target) setFocusedTableId(target.id);
                }}
                className={cn(
                  'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border bg-surface px-2.5 py-1.5 text-left transition touch-manipulation',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-50',
                  active ? 'shadow-sm' : 'border-border hover:bg-surface-muted',
                )}
                style={active ? { borderColor: color, boxShadow: `0 0 0 2px ${color}55` } : undefined}
                title={available > 0 ? `Aller à une table ${zone.name} avec des places libres` : `${zone.name} : complet`}
              >
                <span className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: color }} aria-hidden />
                <span className="flex flex-col leading-tight">
                  <span className="text-xs font-bold text-foreground">
                    {zone.name}
                    {zone.priceFc > 0 ? (
                      <span className="ml-1 font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">{formatFc(zone.priceFc)}</span>
                    ) : null}
                  </span>
                  {total > 0 ? (
                    <span className="text-[11px] text-muted tabular-nums">
                      {available === 0 ? 'Complet' : `${available} libre${available > 1 ? 's' : ''} sur ${total}`}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div ref={viewerRef} className="relative rounded-2xl overflow-hidden border border-border bg-foreground shadow-[var(--shadow-soft)]">
        <div className="absolute top-2 right-2 z-20 hidden sm:block">
          <SeatPreviewQualityChips quality={quality} onChange={setQuality} variant="overlay" />
        </div>

        <ScreenTrailerContext.Provider value={screenTrailer}>
        <RoomLayoutPreview
          blueprint={previewBlueprint}
          quality={quality}
          lightingPreset={lightingPreset}
          selectedTableId={activeTable?.id}
          selectedTableIds={tablesWithSelection}
          selectedSeats={selectedSeats}
          blockedSeats={blockedSeats}
          hideBlockedSeats={hideUnavailableSeats}
          onSelectTable={(tableId) => setFocusedTableId(tableId)}
          onSelectSeat={onToggleSeat}
          seatView={seatView}
          seatActionFor={seatActionFor}
          fullscreenPanel={fullscreenPanel}
          showMeta={false}
          className="[&_.em-floor-canvas]:min-h-[min(58dvh,440px)] sm:[&_.em-floor-canvas]:min-h-[360px]"
        />
        </ScreenTrailerContext.Provider>

        {tablesWithSelection.length > 0 && (
          <div className="absolute top-2 left-2 z-20 flex items-center gap-1.5 rounded-[var(--radius-button)] bg-primary-solid text-primary-foreground text-xs font-semibold px-2.5 py-1.5 shadow-sm">
            <Check className="w-3.5 h-3.5" aria-hidden />
            <span>{selectedSeats.length} place{selectedSeats.length > 1 ? 's' : ''} sélectionnée{selectedSeats.length > 1 ? 's' : ''}</span>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted leading-relaxed">
          Touchez une chaise, ou un siège dans la liste. « Voir depuis la place » vous assoit à ce siège pour juger la vue avant de le choisir
          {screenTrailer ? ', pendant que la bande-annonce passe sur l’écran.' : '.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {trailerControls()}
          <div className="sm:hidden">
            <SeatPreviewQualityChips quality={quality} onChange={setQuality} variant="bar" />
          </div>
        </div>
      </div>

      {/* Panneau de sélection de sièges sur la table active */}
      {seatPanel}
    </div>
  );
}
