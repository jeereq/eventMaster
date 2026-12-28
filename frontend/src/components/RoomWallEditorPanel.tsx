'use client';

import React, { useMemo } from 'react';
import { HOME_METAL_FINISH_LABELS, type HomeMetalFinish } from '@/lib/roomHomeFurniture';
import { DoorOpen, Plus, Trash2, BrickWall } from '@/components/icons';
import {
  DoorStyle,
  OpeningMaterial,
  RoomLayoutBlueprint,
  RoomWallOpening,
  RoomWallSegment,
  WallTextureStyle,
  WindowStyle,
  createWallOpening,
  createWallSegment,
  doorStyleLabels,
  openingMaterialLabels,
  wallLengthMeters,
  wallTextureLabels,
  resolveBlueprintWalls,
  wallsFromRoomOutline,
  windowStyleLabels,
  WALL_STYLE_PRESETS,
} from '@/lib/roomLayoutUtils';
import { WallTextureSwatch, OpeningMaterialSwatch } from '@/components/room/RoomMaterialPreviews';
import type { LayoutActionEntry } from '@/lib/layoutActionLog';
import { cn } from '@/lib/cn';
import { applySurfaceRuleAction, collectWallRules } from '@/lib/roomSurfaceRules';
import SurfaceRulesNotice from '@/components/room/SurfaceRulesNotice';
import { WALL_TRIM_DEFAULT_COLOR as TRIM_DEFAULT_COLOR, WALL_TRIM_HINTS, WALL_TRIM_LABELS, WALL_TRIM_STYLES, normalizeWallTrim, type WallTrimStyle } from '@/lib/roomWallTrim';

interface RoomWallEditorPanelProps {
  blueprint: RoomLayoutBlueprint;
  selectedWallId: string | null;
  onSelectWall: (id: string | null) => void;
  onChange: (next: RoomLayoutBlueprint, action?: { message: string; kind?: LayoutActionEntry['kind'] }) => void;
}

export default function RoomWallEditorPanel({
  blueprint,
  selectedWallId,
  onSelectWall,
  onChange,
}: RoomWallEditorPanelProps) {
  // Sans murs enregistrés, la 3D dessine ceux du contour : on les liste et on les
  // modifie ici (ils sont enregistrés au premier changement) au lieu d’agir sur une liste vide.
  const walls = useMemo(
    () => resolveBlueprintWalls(blueprint),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [blueprint.walls, blueprint.roomOutline],
  );
  const wallRules = collectWallRules({ ...blueprint, walls });
  const selected = walls.find((w) => w.id === selectedWallId) ?? null;

  const setWalls = (nextWalls: RoomWallSegment[], message: string) => {
    // Une liste vide redessine les murs du contour en 3D : retirer le dernier mur les masque.
    const metadata = nextWalls.length === 0 ? { ...blueprint.metadata, showWalls: false } : blueprint.metadata;
    onChange({ ...blueprint, walls: nextWalls, metadata }, { message, kind: 'settings' });
  };

  const updateWall = (id: string, patch: Partial<RoomWallSegment>) => {
    setWalls(
      walls.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      'Mur mis à jour',
    );
  };

  const updateOpening = (wallId: string, openingId: string, patch: Partial<RoomWallOpening>) => {
    setWalls(
      walls.map((w) => {
        if (w.id !== wallId) return w;
        return {
          ...w,
          openings: (w.openings ?? []).map((o) => (o.id === openingId ? { ...o, ...patch } : o)),
        };
      }),
      'Ouverture mise à jour',
    );
  };

  const addWall = () => {
    const outline = blueprint.roomOutline;
    const y = outline ? outline.y + outline.h / 2 : 50;
    const wall = createWallSegment({
      start: { x: 20, y },
      end: { x: 80, y },
      heightM: walls[0]?.heightM ?? 3,
      thicknessM: walls[0]?.thicknessM ?? 0.2,
      texture: walls[0]?.texture ?? 'plaster',
    });
    setWalls([...walls, wall], 'Mur ajouté');
    onSelectWall(wall.id);
  };

  const deleteWall = (id: string) => {
    setWalls(walls.filter((w) => w.id !== id), 'Mur supprimé');
    if (selectedWallId === id) onSelectWall(null);
  };

  const resetFromOutline = () => {
    const outline = blueprint.roomOutline;
    if (!outline) return;
    const next = wallsFromRoomOutline(outline, {
      heightM: walls[0]?.heightM ?? 3,
      thicknessM: walls[0]?.thicknessM ?? 0.2,
      texture: walls[0]?.texture ?? 'plaster',
      withEntrance: true,
    });
    setWalls(next, 'Murs régénérés depuis le contour');
    onSelectWall(null);
  };

  const applyHeightToAll = (heightM: number) => {
    setWalls(walls.map((w) => ({ ...w, heightM })), `Hauteur des murs : ${heightM.toFixed(1)} m`);
  };

  const applyTextureToAll = (texture: WallTextureStyle) => {
    setWalls(walls.map((w) => ({ ...w, texture, color: undefined })), `Texture : ${wallTextureLabels[texture]}`);
  };

  const applyThicknessToAll = (thicknessM: number) => {
    setWalls(walls.map((w) => ({ ...w, thicknessM })), `Épaisseur : ${thicknessM.toFixed(2)} m`);
  };

  const applyTrimToAll = (trim: WallTrimStyle) => {
    setWalls(walls.map((w) => ({ ...w, trim })), `Moulures : ${WALL_TRIM_LABELS[trim]}`);
  };

  const applyTrimColorToAll = (trimColor: string) => {
    setWalls(walls.map((w) => ({ ...w, trimColor })), 'Teinte des moulures');
  };

  const applyWallPreset = (texture: WallTextureStyle, color?: string) => {
    setWalls(
      walls.map((w) => ({ ...w, texture, color: color ?? undefined })),
      `Ambiance : ${wallTextureLabels[texture]}`,
    );
  };

  return (
    <div className="space-y-4">
      <SurfaceRulesNotice
        rules={wallRules}
        title="À savoir pour les murs"
        onAction={(action) => {
          const { blueprint: next, message } = applySurfaceRuleAction(blueprint, action);
          onChange(next, { message, kind: 'settings' });
        }}
      />
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={addWall}
          className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-[var(--radius-button)] bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground text-xs font-bold"
        >
          <Plus className="w-3.5 h-3.5" /> Mur
        </button>
        <button
          type="button"
          onClick={resetFromOutline}
          className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-[var(--radius-button)] border border-border text-xs font-bold text-muted hover:bg-surface-muted"
        >
          <BrickWall className="w-3.5 h-3.5" /> Contour → 4 murs
        </button>
        <button
          type="button"
          onClick={() => {
            setWalls([], 'Tous les murs retirés');
            onSelectWall(null);
          }}
          className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-[var(--radius-button)] border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold"
        >
          <Trash2 className="w-3.5 h-3.5" /> Enlever les murs
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted">Hauteur (m)</span>
          <input
            type="number"
            min={1.5}
            max={8}
            step={0.1}
            value={walls[0]?.heightM ?? 3}
            onChange={(e) => applyHeightToAll(Math.max(1.5, parseFloat(e.target.value) || 3))}
            className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted">Épaisseur (m)</span>
          <input
            type="number"
            min={0.08}
            max={0.8}
            step={0.02}
            value={walls[0]?.thicknessM ?? 0.2}
            onChange={(e) => applyThicknessToAll(Math.max(0.08, parseFloat(e.target.value) || 0.2))}
            className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted">Texture</span>
          <select
            value={walls[0]?.texture ?? 'plaster'}
            onChange={(e) => applyTextureToAll(e.target.value as WallTextureStyle)}
            className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
          >
            {(Object.keys(wallTextureLabels) as WallTextureStyle[]).map((k) => (
              <option key={k} value={k}>{wallTextureLabels[k]}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted">Moulures et boiseries (tous les murs)</span>
          <select
            value={normalizeWallTrim(walls[0]?.trim)}
            onChange={(e) => applyTrimToAll(e.target.value as WallTrimStyle)}
            className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
          >
            {WALL_TRIM_STYLES.map((k) => (
              <option key={k} value={k}>{WALL_TRIM_LABELS[k]}</option>
            ))}
          </select>
        </label>
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted">Teinte</span>
          <input
            type="color"
            value={walls[0]?.trimColor ?? TRIM_DEFAULT_COLOR}
            onChange={(e) => applyTrimColorToAll(e.target.value)}
            className="block h-11 w-14 cursor-pointer rounded-[var(--radius-button)] border border-border bg-surface p-1"
            aria-label="Teinte des moulures de tous les murs"
          />
        </label>
        <p className="col-span-2 text-xs text-muted">{WALL_TRIM_HINTS[normalizeWallTrim(walls[0]?.trim)]}</p>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-bold uppercase text-muted">Ambiances prêtes</p>
        <div className="flex flex-wrap gap-1.5">
          {WALL_STYLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyWallPreset(preset.texture, preset.color)}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-[var(--radius-button)] border border-border text-xs font-semibold hover:bg-surface-muted"
            >
              <WallTextureSwatch texture={preset.texture} className="h-5 w-5 shrink-0" />
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
        {(Object.keys(wallTextureLabels) as WallTextureStyle[]).map((tex) => (
          <button
            key={tex}
            type="button"
            onClick={() => applyTextureToAll(tex)}
            className={cn(
              'min-h-11 py-2 px-1 rounded-[var(--radius-button)] border text-xs font-bold transition text-center leading-tight',
              (walls[0]?.texture ?? 'plaster') === tex
                ? 'border-primary ring-1 ring-primary/30'
                : 'border-border hover:bg-surface-muted',
            )}
          >
            <WallTextureSwatch texture={tex} className="h-7 w-full mb-1" />
            {wallTextureLabels[tex]}
          </button>
        ))}
      </div>

      <div className="space-y-1.5 max-h-40 overflow-y-auto">
        <p className="text-xs font-bold uppercase text-muted">Segments ({walls.length})</p>
        {walls.map((w, i) => {
          const len = wallLengthMeters(w, blueprint.canvas);
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => onSelectWall(w.id)}
              className={cn(
                'w-full min-h-11 flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-button)] border text-left text-xs',
                selectedWallId === w.id
                  ? 'bg-primary/10 border-primary/40 text-primary'
                  : 'border-border text-muted hover:bg-surface-muted',
              )}
            >
              <span className="font-bold">Mur {i + 1}</span>
              <span className="tabular-nums opacity-80">{len.toFixed(1)} m · {w.heightM} m</span>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="p-3 rounded-[var(--radius-card)] border border-border bg-surface-muted/50 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-foreground">Mur sélectionné</p>
            <button
              type="button"
              onClick={() => deleteWall(selected.id)}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 text-xs font-bold text-rose-600"
            >
              <Trash2 className="w-3.5 h-3.5" /> Supprimer
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Départ X %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(selected.start.x)}
                onChange={(e) => updateWall(selected.id, { start: { ...selected.start, x: Number(e.target.value) } })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              />
            </label>
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Départ Y %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(selected.start.y)}
                onChange={(e) => updateWall(selected.id, { start: { ...selected.start, y: Number(e.target.value) } })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              />
            </label>
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Fin X %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(selected.end.x)}
                onChange={(e) => updateWall(selected.id, { end: { ...selected.end, x: Number(e.target.value) } })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              />
            </label>
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Fin Y %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(selected.end.y)}
                onChange={(e) => updateWall(selected.id, { end: { ...selected.end, y: Number(e.target.value) } })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Hauteur (m)</span>
              <input
                type="number"
                min={1.5}
                max={8}
                step={0.1}
                value={selected.heightM}
                onChange={(e) => updateWall(selected.id, { heightM: Math.max(1.5, parseFloat(e.target.value) || 3) })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              />
            </label>
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Épaisseur (m)</span>
              <input
                type="number"
                min={0.08}
                max={0.8}
                step={0.02}
                value={selected.thicknessM}
                onChange={(e) => updateWall(selected.id, { thicknessM: Math.max(0.08, parseFloat(e.target.value) || 0.2) })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Moulures de ce mur</span>
              <select
                value={normalizeWallTrim(selected.trim)}
                onChange={(e) => updateWall(selected.id, { trim: e.target.value as WallTrimStyle })}
                className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
              >
                {WALL_TRIM_STYLES.map((k) => (
                  <option key={k} value={k}>{WALL_TRIM_LABELS[k]}</option>
                ))}
              </select>
            </label>
            <label className="text-xs space-y-1">
              <span className="font-semibold text-muted">Teinte</span>
              <input
                type="color"
                value={selected.trimColor ?? TRIM_DEFAULT_COLOR}
                onChange={(e) => updateWall(selected.id, { trimColor: e.target.value })}
                className="block h-11 w-14 cursor-pointer rounded-[var(--radius-button)] border border-border bg-surface p-1"
                aria-label="Teinte des moulures de ce mur"
              />
            </label>
          </div>

          <label className="text-xs space-y-1 block">
            <span className="font-semibold text-muted">Texture</span>
            <select
              value={selected.texture}
              onChange={(e) => updateWall(selected.id, { texture: e.target.value as WallTextureStyle, color: undefined })}
              className="w-full min-h-11 px-2 py-2 rounded-[var(--radius-button)] border text-xs"
            >
              {(Object.keys(wallTextureLabels) as WallTextureStyle[]).map((k) => (
                <option key={k} value={k}>{wallTextureLabels[k]}</option>
              ))}
            </select>
          </label>

          <div className="space-y-2 pt-2 border-t border-border/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase text-muted flex items-center gap-1.5">
                <DoorOpen className="w-3.5 h-3.5" /> Portes & fenêtres
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const op = createWallOpening('door', { t: 0.5 });
                    updateWall(selected.id, { openings: [...(selected.openings ?? []), op] });
                  }}
                  className="min-h-11 px-3 py-2 rounded-[var(--radius-button)] border text-xs font-bold text-emerald-700 border-emerald-200 bg-emerald-50"
                >
                  + Porte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const op = createWallOpening('window', { t: 0.4 });
                    updateWall(selected.id, { openings: [...(selected.openings ?? []), op] });
                  }}
                  className="min-h-11 px-3 py-2 rounded-[var(--radius-button)] border text-xs font-bold text-sky-700 border-sky-200 bg-sky-50"
                >
                  + Fenêtre
                </button>
              </div>
            </div>

            {(selected.openings ?? []).length === 0 && (
              <p className="text-xs text-muted">Aucune ouverture sur ce mur.</p>
            )}

            {(selected.openings ?? []).map((op, opIndex, list) => (
              <div key={op.id} data-tour={opIndex === list.length - 1 ? 'opening-last' : undefined} className="p-3 rounded-[var(--radius-card)] border border-border bg-surface space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{op.bare ? 'Passage vers la salle voisine' : op.kind === 'door' ? 'Porte' : 'Fenêtre'}</span>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center min-h-11 min-w-11 text-rose-500"
                    aria-label={`Supprimer cette ${op.kind === 'door' ? 'porte' : 'fenêtre'}`}
                    onClick={() => {
                      updateWall(selected.id, {
                        openings: (selected.openings ?? []).filter((o) => o.id !== op.id),
                      });
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Position</span>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.02}
                      value={op.t}
                      onChange={(e) => updateOpening(selected.id, op.id, { t: parseFloat(e.target.value) })}
                      className="w-full min-h-11 accent-primary"
                    />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Largeur m</span>
                    <input
                      type="number"
                      min={0.4}
                      max={4}
                      step={0.05}
                      value={op.widthM}
                      onChange={(e) => updateOpening(selected.id, op.id, { widthM: parseFloat(e.target.value) || 0.9 })}
                      className="w-full min-h-11 px-2 py-2 rounded border text-xs"
                    />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Hauteur m</span>
                    <input
                      type="number"
                      min={0.4}
                      max={3.5}
                      step={0.05}
                      value={op.heightM}
                      onChange={(e) => updateOpening(selected.id, op.id, { heightM: parseFloat(e.target.value) || 2 })}
                      className="w-full min-h-11 px-2 py-2 rounded border text-xs"
                    />
                  </label>
                </div>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted">{op.kind === 'door' ? 'Seuil / bas (m)' : 'Allège bas (m)'}</span>
                  <input
                    type="number"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={op.sillM ?? (op.kind === 'door' ? 0 : 0.9)}
                    onChange={(e) => updateOpening(selected.id, op.id, { sillM: parseFloat(e.target.value) || 0 })}
                    className="w-full min-h-11 px-2 py-2 rounded border text-xs"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Style</span>
                    <select
                      value={op.style}
                      onChange={(e) => {
                        const style = e.target.value as DoorStyle | WindowStyle;
                        const patch: Partial<RoomWallOpening> = { style };
                        if (op.kind === 'door') {
                          if (style === 'double' || style === 'frenchDoor') patch.widthM = Math.max(op.widthM, 1.6);
                          if (style === 'folding') patch.widthM = Math.max(op.widthM, 2.2);
                          if (style === 'sliding') patch.widthM = Math.max(op.widthM, 1.2);
                          if (style === 'arch') patch.heightM = Math.max(op.heightM, 2.4);
                          if (style === 'fireExit') {
                            patch.widthM = Math.max(op.widthM, 1.1);
                            patch.material = 'blackSteel';
                          }
                          if (style === 'glass' || style === 'frenchDoor') patch.material = style === 'glass' ? 'glass' : 'wood';
                        }
                        if (op.kind === 'window' && style === 'bay') {
                          patch.widthM = Math.max(op.widthM, 1.8);
                        }
                        updateOpening(selected.id, op.id, patch);
                      }}
                      className="w-full min-h-11 px-2 py-2 rounded border text-xs"
                    >
                      {op.kind === 'door'
                        ? (Object.keys(doorStyleLabels) as DoorStyle[]).map((k) => (
                            <option key={k} value={k}>{doorStyleLabels[k]}</option>
                          ))
                        : (Object.keys(windowStyleLabels) as WindowStyle[]).map((k) => (
                            <option key={k} value={k}>{windowStyleLabels[k]}</option>
                          ))}
                    </select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Matériau</span>
                    <select
                      value={op.material ?? (op.kind === 'door' ? 'wood' : 'glass')}
                      onChange={(e) => updateOpening(selected.id, op.id, {
                        material: e.target.value as OpeningMaterial,
                      })}
                      className="w-full min-h-11 px-2 py-2 rounded border text-xs"
                    >
                      {(Object.keys(openingMaterialLabels) as OpeningMaterial[]).map((k) => (
                        <option key={k} value={k}>{openingMaterialLabels[k]}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {op.kind === 'door' && (
                  <label className="block text-xs space-y-1">
                    <span className="text-muted">Poignées et paumelles</span>
                    <select
                      value={op.hardwareFinish ?? ''}
                      onChange={(e) => updateOpening(selected.id, op.id, { hardwareFinish: (e.target.value || undefined) as HomeMetalFinish | undefined })}
                      className="w-full min-h-11 px-2 py-2 rounded border text-xs"
                    >
                      <option value="">Selon le modèle</option>
                      {(Object.keys(HOME_METAL_FINISH_LABELS) as HomeMetalFinish[]).map((k) => (
                        <option key={k} value={k}>{HOME_METAL_FINISH_LABELS[k]}</option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(openingMaterialLabels) as OpeningMaterial[]).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      title={openingMaterialLabels[mat]}
                      aria-label={openingMaterialLabels[mat]}
                      onClick={() => updateOpening(selected.id, op.id, { material: mat })}
                      className={cn(
                        'inline-flex items-center justify-center min-h-11 min-w-11 p-1.5 rounded border transition',
                        (op.material ?? (op.kind === 'door' ? 'wood' : 'glass')) === mat
                          ? 'border-primary ring-1 ring-primary/30'
                          : 'border-border hover:bg-surface-muted',
                      )}
                    >
                      <OpeningMaterialSwatch material={mat} className="h-5 w-5" />
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Couleur vantail</span>
                    <input
                      type="color"
                      value={op.color ?? '#6b4423'}
                      onChange={(e) => updateOpening(selected.id, op.id, { color: e.target.value })}
                      className="w-full min-h-11 rounded border cursor-pointer"
                    />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted">Couleur cadre</span>
                    <input
                      type="color"
                      value={op.frameColor ?? '#3f2a1a'}
                      onChange={(e) => updateOpening(selected.id, op.id, { frameColor: e.target.value })}
                      className="w-full min-h-11 rounded border cursor-pointer"
                    />
                  </label>
                </div>
                {op.kind === 'window' && (
                  <div className="space-y-2 pt-1 border-t border-border/60">
                    <label className="flex items-center gap-2 min-h-11 text-xs text-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={op.hasCurtains === true}
                        onChange={(e) => updateOpening(selected.id, op.id, { hasCurtains: e.target.checked })}
                        className="rounded border-border"
                      />
                      Rideaux
                    </label>
                    {op.hasCurtains && (
                      <label className="text-xs space-y-1 block">
                        <span className="text-muted">Couleur rideaux</span>
                        <input
                          type="color"
                          value={op.curtainColor ?? '#7f1d1d'}
                          onChange={(e) => updateOpening(selected.id, op.id, { curtainColor: e.target.value })}
                          className="w-full min-h-11 rounded border cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                )}
                {op.kind === 'door' && (
                  <div className="space-y-2 pt-1 border-t border-border/60">
                    <label className="flex items-center gap-2 min-h-11 text-xs text-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={op.hasMat !== false}
                        onChange={(e) => updateOpening(selected.id, op.id, { hasMat: e.target.checked })}
                        className="rounded border-border"
                      />
                      Paillasson / tapis d&apos;entrée
                    </label>
                    {op.hasMat !== false && (
                      <label className="text-xs space-y-1 block">
                        <span className="text-muted">Couleur tapis</span>
                        <input
                          type="color"
                          value={op.matColor ?? '#1e3a5f'}
                          onChange={(e) => updateOpening(selected.id, op.id, { matColor: e.target.value })}
                          className="w-full min-h-11 rounded border cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                )}
                <p className="text-xs text-muted leading-snug">
                  {op.kind === 'door'
                    ? 'Porte : largeur / hauteur / matériau (bois, vitre…) et tapis devant.'
                    : 'Fenêtre : allège, style, verre, et rideaux optionnels.'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
