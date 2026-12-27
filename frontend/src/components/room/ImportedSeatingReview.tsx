'use client';

/** Gradins comptés par l’IA : la personne corrige rangs, places et blocs avant de garder le plan. */
import React from 'react';
import { AlertTriangle } from '@/components/icons';
import { Input } from '@/components/ui';
import { Stepper } from '@/components/room/StandPanel';
import { STAND_SEATING_LABELS, type StandSeating } from '@/lib/roomStands';
import { blockSeats, type RoomPlanSeatingBlock, type RoomPlanVenue } from '@/lib/roomImportedSeating';

const SIDE_LABEL: Record<RoomPlanSeatingBlock['side'], string> = {
  bottom: 'face à la scène', top: 'derrière la scène', left: 'côté gauche', right: 'côté droit', all: 'tout autour',
};
/** Autour d’un terrain ou d’une piste, il n’y a pas de scène à laquelle faire face. */
const FIELD_SIDE_LABEL: Record<RoomPlanSeatingBlock['side'], string> = { bottom: 'côté sud', top: 'côté nord', left: 'côté ouest', right: 'côté est', all: 'tout autour' };
const sideLabel = (block: RoomPlanSeatingBlock, venue?: RoomPlanVenue) => {
  if (venue?.field === 'orchestra' && block.side !== 'all') return 'autour de l’orchestre';
  return (venue?.field ? FIELD_SIDE_LABEL : SIDE_LABEL)[block.side];
};
const CAPACITY_SOURCE: Record<NonNullable<RoomPlanVenue['capacitySource']>, string> = {
  said: 'Capacité que vous avez donnée.',
  known: 'Capacité publique de ce lieu, à vérifier.',
  counted: 'Places comptées sur les images, à vérifier.',
};

const n = (v: number) => Math.round(v).toLocaleString('fr-FR');

export default function ImportedSeatingReview({ venue, blocks, capacity, onBlocks, onCapacity }: {
  venue?: RoomPlanVenue;
  blocks: readonly RoomPlanSeatingBlock[];
  /** Saisie en cours. */
  capacity: string;
  onBlocks: (next: RoomPlanSeatingBlock[]) => void;
  onCapacity: (next: string) => void;
}) {
  const edit = (index: number, patch: Partial<RoomPlanSeatingBlock>) => {
    onBlocks(blocks.map((b, i) => (i === index ? { ...b, ...patch, seats: undefined } : b)));
  };
  return (
    <section className="space-y-2" aria-labelledby="room-seating">
      <h3 id="room-seating" className="text-sm font-semibold text-foreground">
        Gradins{venue?.name ? ` · ${venue.name}` : ''}
      </h3>
      <Input label="Places dans tout le lieu" inputMode="numeric" value={capacity} onChange={(e) => onCapacity(e.target.value)} />
      <p className="text-xs text-muted leading-relaxed">
        {venue?.capacitySource ? `${CAPACITY_SOURCE[venue.capacitySource]} ` : ''}Les rangs se répartissent pour atteindre ce nombre.
      </p>
      <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border">
        {blocks.map((block, index) => (
          <li key={index} className="space-y-2 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-semibold text-foreground">{block.name}</span>
              <span className="shrink-0 text-xs text-muted tabular-nums">{n(blockSeats(block))} places, {sideLabel(block, venue)}</span>
            </div>
            {block.doubt || (block.certainty ?? 1) < 0.6 ? (
              <p className="flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                À vérifier{block.doubt ? ` : ${block.doubt}` : ''}
              </p>
            ) : null}
            <Stepper label="Rangs" value={block.rows} step={1} min={1} max={90} onChange={(rows) => edit(index, { rows })} />
            <Stepper label="Places par rang, en moyenne" value={block.seatsPerRow} step={block.seatsPerRow > 200 ? 20 : 2} min={2} max={2500} onChange={(seatsPerRow) => edit(index, { seatsPerRow })} />
            <Stepper label="Blocs entre les escaliers" value={block.sections} step={1} min={1} max={40} onChange={(sections) => edit(index, { sections })} />
            <label className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-sm text-foreground leading-tight">Type de places</span>
              <select
                className="min-h-11 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25"
                value={block.seatType ?? 'seat'}
                onChange={(e) => edit(index, { seatType: e.target.value as StandSeating })}
              >
                {(Object.keys(STAND_SEATING_LABELS) as StandSeating[]).map((s) => <option key={s} value={s}>{STAND_SEATING_LABELS[s]}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
