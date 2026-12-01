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
      <div className="space-y-2">
        <div className="grid grid-cols-[12px_minmax(0,1fr)_5.5rem_2rem_2.5rem] sm:grid-cols-[14px_minmax(0,1fr)_8rem_4.5rem_2.5rem] items-center gap-2 text-xs font-semibold text-muted" aria-hidden>
          <span />
          <span>Zone</span>
          <span>Prix (FC)</span>
          <span>Places</span>
          <span />
        </div>
        <ul className="space-y-2" aria-label="Zones tarifaires">
          {zones.map((z) => (
            <li key={z.id} className="grid grid-cols-[12px_minmax(0,1fr)_5.5rem_2rem_2.5rem] sm:grid-cols-[14px_minmax(0,1fr)_8rem_4.5rem_2.5rem] items-center gap-2">
              <span aria-hidden className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: z.color }} />
              <input
                aria-label="Nom de la zone"
                value={z.name}
                onChange={(e) => updateZone(z.id, { name: e.target.value })}
                maxLength={40}
                className="min-h-[44px] w-full min-w-0 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm"
              />
              <input
                aria-label={`Prix de la zone ${z.name} (FC)`}
                type="number"
                min={0}
                step={500}
                inputMode="numeric"
                value={z.priceFc}
                onChange={(e) => updateZone(z.id, { priceFc: e.target.value })}
                className="min-h-[44px] w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm tabular-nums"
              />
              <span className="text-sm text-muted tabular-nums">{seats[z.id] || 0}</span>
              {zones.length > 2 ? (
                <button
                  type="button"
                  onClick={() => removeZone(z.id)}
                  aria-label={`Retirer la zone ${z.name}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-button)] text-muted hover:bg-surface-muted hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      </div>
      {zones.length < 6 ? (
        <button type="button" onClick={addZone} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          <Plus className="h-4 w-4" aria-hidden /> Ajouter une zone
        </button>
      ) : null}

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-muted">Plan de la salle · touchez une rangée pour changer sa zone</p>
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-muted p-3">
          <div className="mx-auto mb-3 h-1.5 w-3/4 rounded-full bg-foreground/30" aria-hidden />
          <p className="-mt-2 mb-3 text-center text-xs text-muted">Écran</p>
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
