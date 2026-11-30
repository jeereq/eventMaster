'use client';

import React from 'react';
import { Plus, Trash2 } from '@/components/icons';
import { ZONE_COLORS, formatFc, seatsByZone, type SeatRow, type ZoneDraft } from '@/lib/cinema';

/**
 * Prix par zone pour une série de séances : les zones (nom, prix) puis le plan de la salle
 * rangée par rangée, de l'écran vers le fond. Toucher une rangée la fait passer à la zone suivante.
 */
export default function ZonePricingEditor({
  rows,
  zones,
  rowZones,
  onZones,
  onRowZones,
}: {
  rows: SeatRow[];
  zones: ZoneDraft[];
  rowZones: Record<string, string>;
  onZones: (zones: ZoneDraft[]) => void;
  onRowZones: (rowZones: Record<string, string>) => void;
}) {
  const seats = seatsByZone(rows, rowZones);
  const zoneById = new Map(zones.map((z) => [z.id, z]));

  const updateZone = (id: string, patch: Partial<ZoneDraft>) => onZones(zones.map((z) => (z.id === id ? { ...z, ...patch } : z)));

  const addZone = () => {
    const n = zones.length;
    const id = `zone-${Date.now().toString(36)}`;
    onZones([...zones, { id, name: n === 2 ? 'VIP' : `Zone ${n + 1}`, priceFc: '', color: ZONE_COLORS[n % ZONE_COLORS.length] }]);
  };

  const removeZone = (id: string) => {
    const rest = zones.filter((z) => z.id !== id);
    onZones(rest);
    // Les rangées de la zone retirée passent dans la première zone.
    onRowZones(Object.fromEntries(Object.entries(rowZones).map(([k, z]) => [k, z === id ? rest[0]?.id || '' : z])));
  };

  const cycleRow = (key: string) => {
    const i = zones.findIndex((z) => z.id === rowZones[key]);
    const next = zones[(i + 1) % zones.length];
    if (next) onRowZones({ ...rowZones, [key]: next.id });
  };

  return (
    <div className="space-y-4">
      <ul className="space-y-2" aria-label="Zones tarifaires">
        {zones.map((z, i) => (
          <li key={z.id} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
            <span aria-hidden className="mb-3 h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: z.color }} />
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-xs font-semibold text-muted">Zone {i + 1}</span>
              <input
                value={z.name}
                onChange={(e) => updateZone(z.id, { name: e.target.value })}
                maxLength={40}
                className="min-h-[44px] w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm"
              />
            </label>
            <label className="w-36">
              <span className="mb-1 block text-xs font-semibold text-muted">Prix (FC)</span>
              <input
                type="number"
                min={0}
                step={500}
                inputMode="numeric"
                value={z.priceFc}
                onChange={(e) => updateZone(z.id, { priceFc: e.target.value })}
                className="min-h-[44px] w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm tabular-nums"
              />
            </label>
            <span className="mb-3 w-20 shrink-0 text-xs text-muted tabular-nums">{seats[z.id] || 0} places</span>
            {zones.length > 2 ? (
              <button
                type="button"
                onClick={() => removeZone(z.id)}
                aria-label={`Retirer la zone ${z.name}`}
                className="mb-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-button)] text-muted hover:bg-surface-muted hover:text-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {zones.length < 6 ? (
        <button type="button" onClick={addZone} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          <Plus className="h-4 w-4" aria-hidden /> Ajouter une zone
        </button>
      ) : null}

      <div className="space-y-2">
        <p className="text-xs text-muted">Touchez une rangée pour changer sa zone.</p>
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-muted p-3">
          <div className="mx-auto mb-3 h-1.5 w-3/4 rounded-full bg-foreground/30" aria-hidden />
          <p className="-mt-2 mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Écran</p>
          {rows.length === 0 ? (
            <p className="text-center text-sm text-muted">Le plan de cette salle n’a pas encore de rangées.</p>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((row) => {
                const zone = zoneById.get(rowZones[row.key]);
                return (
                  <li key={row.key}>
                    <button
                      type="button"
                      onClick={() => cycleRow(row.key)}
                      aria-label={`${row.label}, ${row.seats} places : zone ${zone?.name || 'aucune'}. Changer de zone.`}
                      className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm transition hover:brightness-95"
                      style={{
                        borderColor: zone?.color || 'var(--border)',
                        backgroundColor: zone ? `${zone.color}1f` : undefined,
                      }}
                    >
                      <span className="font-semibold text-foreground">{row.label}</span>
                      <span className="flex items-center gap-2 text-xs text-muted">
                        <span className="tabular-nums">{row.seats} pl.</span>
                        <span className="rounded-full px-2 py-0.5 font-semibold text-white" style={{ backgroundColor: zone?.color || '#6b7280' }}>
                          {zone?.name || '—'}
                          {zone && Number(zone.priceFc) > 0 ? ` · ${formatFc(Number(zone.priceFc))}` : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
