'use client';

/** Panneau « Bandes peintes » du mur sélectionné : soubassement, filets et frise, du haut vers le bas. */

import React from 'react';
import { Plus, Trash2 } from '@/components/icons';
import type { LayoutActionEntry } from '@/lib/layoutActionLog';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { cleanWallBands, MAX_WALL_BANDS, nextWallBand, type RoomWallBand } from '@/lib/roomWallPaint';

const NUMBER = 'w-full min-h-11 px-2 rounded-[var(--radius-button)] border border-border bg-surface text-sm text-foreground tabular-nums';
const cmOf = (m: number) => Math.round(m * 100);

export default function WallBandsPanel({ blueprint, wallId, onChange }: {
  blueprint: RoomLayoutBlueprint;
  wallId: string;
  onChange: (next: RoomLayoutBlueprint, action: { message: string; kind: LayoutActionEntry['kind'] }) => void;
}) {
  const walls = blueprint.walls ?? [];
  const wall = walls.find((w) => w.id === wallId);
  if (!wall) return null;
  const heightM = wall.heightM;
  const bands = cleanWallBands(wall.bands, heightM);
  const added = nextWallBand(bands, heightM);

  const save = (next: RoomWallBand[], message: string) => {
    const clean = cleanWallBands(next, heightM);
    onChange(
      { ...blueprint, walls: walls.map((w) => (w.id === wallId ? { ...w, bands: clean.length ? clean : undefined } : w)) },
      { message, kind: 'settings' },
    );
  };
  const patch = (index: number, change: Partial<RoomWallBand>) =>
    save(bands.map((band, i) => (i === index ? { ...band, ...change } : band)), 'Bande peinte modifiée');
  const setEdge = (index: number, key: 'fromM' | 'toM', raw: string) => {
    const value = Number.parseFloat(raw) / 100;
    if (Number.isFinite(value)) patch(index, { [key]: value });
  };

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Bandes peintes">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">Bandes peintes</h4>
        {added && bands.length < MAX_WALL_BANDS ? (
          <button
            type="button"
            onClick={() => save([...bands, added], 'Bande peinte ajoutée')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-surface-muted"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> Ajouter
          </button>
        ) : null}
      </div>
      {bands.length ? (
        <ul className="space-y-2">
          {bands.map((band, index) => ({ band, index })).reverse().map(({ band, index }) => {
            const name = `Bande de ${cmOf(band.fromM)} à ${cmOf(band.toM)} cm`;
            return (
              // La clé suit la bande : un champ vidé puis quitté reprend sa vraie valeur.
              <li key={`${band.fromM}-${band.toM}`} className="flex items-end gap-2">
                <input
                  type="color"
                  value={band.color}
                  onChange={(e) => patch(index, { color: e.target.value })}
                  aria-label={`Couleur, ${name}`}
                  className="min-h-11 min-w-11 shrink-0 cursor-pointer rounded-[var(--radius-button)] border border-border"
                />
                {([['fromM', 'De (cm)'], ['toM', 'À (cm)']] as const).map(([key, label]) => (
                  <label key={key} className="min-w-0 flex-1 space-y-1 text-xs font-semibold text-muted">
                    {label}
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={cmOf(heightM)}
                      defaultValue={cmOf(band[key])}
                      onBlur={(e) => { if (e.target.value !== String(cmOf(band[key]))) setEdge(index, key, e.target.value); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      className={NUMBER}
                    />
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => save(bands.filter((_, i) => i !== index), 'Bande peinte supprimée')}
                  aria-label={`Supprimer, ${name}`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-button)] text-danger hover:bg-danger/10"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-muted">Soubassement, filet ou frise d’une autre couleur, sur toute la longueur du mur.</p>
      )}
    </section>
  );
}
