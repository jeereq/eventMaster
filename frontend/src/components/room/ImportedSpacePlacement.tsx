'use client';

import React, { useMemo } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Building2, Layers, RotateCw } from '@/components/icons';
import RoomPlanTopView from '@/components/RoomPlanTopView';
import { Input } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  FIRST_ROOM_NAME,
  buildingRooms,
  joinImportedSpace,
  storyNameOf,
  type SpacePlacement,
  type SpaceSide,
} from '@/lib/roomBuildingImport';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50';

const SIDES: Array<{ id: SpaceSide; label: string; icon: typeof ArrowUp; cell: string }> = [
  { id: 'back', label: 'Derrière', icon: ArrowUp, cell: 'col-start-2 row-start-1' },
  { id: 'left', label: 'À gauche', icon: ArrowLeft, cell: 'col-start-1 row-start-2' },
  { id: 'right', label: 'À droite', icon: ArrowRight, cell: 'col-start-3 row-start-2' },
  { id: 'front', label: 'Devant', icon: ArrowDown, cell: 'col-start-2 row-start-3' },
];

/**
 * Grand bâtiment : on filme une salle par vidéo, puis on dit ici où la nouvelle se pose.
 * Le plan assemblé se redessine à chaque choix, avant d’être appliqué.
 */
export default function ImportedSpacePlacement({
  base,
  space,
  defaultName,
  value,
  onChange,
}: {
  /** Plan déjà en place. */
  base: RoomLayoutBlueprint;
  /** Espace filmé, lu comme une salle seule. */
  space: RoomLayoutBlueprint;
  defaultName: string;
  /** `null` : l’espace remplace le plan. */
  value: SpacePlacement | null;
  onChange: (next: SpacePlacement | null) => void;
}) {
  const rooms = useMemo(() => buildingRooms(base), [base]);
  const joined = useMemo(() => (value ? joinImportedSpace(base, space, { ...value, name: value.name.trim() || defaultName }) : null), [base, space, value, defaultName]);
  const beside = rooms.find((room) => room.id === value?.besideId) ?? rooms[rooms.length - 1];
  /** Salles des autres étages, en pointillés : on voit au-dessus de quoi la nouvelle se pose. */
  const under = joined && value?.where === 'story' ? buildingRooms(joined.blueprint).filter((room) => room.storyId !== joined.blueprint.metadata.activeStoryId) : [];
  const inPlan = (m: number, size: number) => `${(m / size) * 100}%`;
  const choice = (active: boolean) => cn(
    'min-h-11 rounded-[var(--radius-button)] px-2 text-sm font-semibold transition', FOCUS,
    active ? 'bg-surface text-foreground shadow-[var(--shadow-soft)]' : 'text-muted hover:text-foreground',
  );
  const spot = (active: boolean) => cn(
    'flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-button)] border px-1 text-xs font-semibold transition', FOCUS,
    active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground hover:border-primary/50',
  );

  return (
    <section className="space-y-3" aria-labelledby="space-place">
      <h3 id="space-place" className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Building2 className="h-4 w-4 text-primary-solid" aria-hidden />
        Où va cette salle ?
      </h3>
      <div role="radiogroup" aria-labelledby="space-place" className="grid grid-cols-2 gap-1 rounded-[var(--radius-card)] border border-border bg-surface-muted p-1">
        <button type="button" role="radio" aria-checked={value !== null} className={choice(value !== null)} onClick={() => { if (!value) onChange({ where: 'right', name: defaultName }); }}>
          Ajouter au bâtiment
        </button>
        <button type="button" role="radio" aria-checked={value === null} className={choice(value === null)} onClick={() => onChange(null)}>
          Remplacer le plan
        </button>
      </div>

      {value && joined ? (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-border p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input label="Nom de la nouvelle salle" value={value.name} maxLength={40} placeholder={defaultName} onChange={(e) => onChange({ ...value, name: e.target.value })} />
            {rooms.length === 0 ? (
              <Input label="Nom de la salle déjà en place" value={value.firstName ?? ''} maxLength={40} placeholder={FIRST_ROOM_NAME} onChange={(e) => onChange({ ...value, firstName: e.target.value })} />
            ) : (
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-muted">À côté de</span>
                <select
                  value={beside.id}
                  onChange={(e) => onChange({ ...value, besideId: e.target.value, turns: undefined })}
                  className="min-h-11 w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 sm:text-sm"
                >
                  {rooms.map((room) => {
                    const story = storyNameOf(base, room);
                    return <option key={room.id} value={room.id}>{story ? `${room.name} (${story})` : room.name}</option>;
                  })}
                </select>
              </label>
            )}
          </div>

          <div role="radiogroup" aria-label="Emplacement de la nouvelle salle" className="grid grid-cols-3 grid-rows-3 gap-1.5">
            {SIDES.map(({ id, label, icon: Icon, cell }) => (
              <button key={id} type="button" role="radio" aria-checked={value.where === id} className={cn(spot(value.where === id), cell)} onClick={() => onChange({ ...value, where: id, turns: undefined })}>
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </button>
            ))}
            <span className="col-start-2 row-start-2 flex min-h-12 min-w-0 items-center justify-center rounded-[var(--radius-button)] border border-dashed border-border bg-surface-muted px-1.5 text-center text-xs font-semibold leading-tight text-muted">
              <span className="line-clamp-2">{beside?.name ?? (value.firstName?.trim() || FIRST_ROOM_NAME)}</span>
            </span>
            <button type="button" role="radio" aria-checked={value.where === 'story'} className={cn(spot(value.where === 'story'), 'col-start-3 row-start-1')} onClick={() => onChange({ ...value, where: 'story', turns: undefined })}>
              <Layers className="h-4 w-4" aria-hidden />
              À l’étage
            </button>
          </div>

          <div className="rounded-[var(--radius-button)] border border-border bg-surface-muted/50 p-2">
            <div className="mx-auto max-h-64" style={{ aspectRatio: `${joined.blueprint.canvas.widthM} / ${joined.blueprint.canvas.heightM}`, maxWidth: '100%' }}>
              <RoomPlanTopView blueprint={joined.blueprint} showLabels="rooms" className="h-full w-full" overlay={under.map(({ id, name, rect }) => (
                <span
                  key={id}
                  className="pointer-events-none absolute flex items-end border border-dashed border-foreground/45 p-0.5 text-[10px] font-semibold leading-none text-muted"
                  style={{
                    left: inPlan(rect.x, joined.blueprint.canvas.widthM), top: inPlan(rect.y, joined.blueprint.canvas.heightM),
                    width: inPlan(rect.w, joined.blueprint.canvas.widthM), height: inPlan(rect.h, joined.blueprint.canvas.heightM),
                  }}
                >
                  <span className="truncate">{name}</span>
                </span>
              ))} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted" role="status" aria-live="polite">
              {joined.warnings.length
                ? joined.warnings.join(' ')
                : value.where === 'story' ? 'La salle est posée au-dessus.' : 'Les portes sont mises face à face.'}
            </p>
            <button
              type="button"
              onClick={() => onChange({ ...value, turns: (joined.turns + 1) % 4 })}
              className={cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm font-semibold text-foreground hover:bg-surface-muted', FOCUS)}
            >
              <RotateCw className="h-4 w-4" aria-hidden />
              Tourner la salle
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
