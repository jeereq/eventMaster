'use client';

/**
 * Bloc de places (gradins, tribune, balcon) : emplacement, passages et fauteuils réglés ensemble.
 * Chaque réglage recalcule les rangées du bloc, qui restent sur leurs marches.
 */
import { useMemo, useState } from 'react';
import { Check, Minus, Plus, AlertTriangle } from '@/components/icons';
import { cn } from '@/lib/cn';
import { makeLayoutId, type RoomLayoutBlueprint, type SeatMaterial } from '@/lib/roomLayoutUtils';
import { STAND_ROWS_MAX, STAND_SEATING_LABELS, STAND_SECTIONS_MAX, normalizeStand, standCapacity, standDepthM, type StandFinish, type StandOutside, type StandSeating, type StandSpec } from '@/lib/roomStands';
import { fieldWords } from '@/lib/roomSportField';
import {
  STAND_BOOKABLE_MAX,
  editStand,
  standBlockSeats,
  standFrontDistanceM,
  standRowsOf,
  standZones,
  venueFocusRect,
  venueSpacing,
  type StandPatch,
} from '@/lib/roomStandEdit';

const FIELD =
  'w-full min-h-11 px-3 py-2 rounded-[var(--radius-button)] border border-border bg-surface text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary';
const STEP_BTN =
  'inline-flex items-center justify-center min-h-11 min-w-11 rounded-[var(--radius-button)] border border-border bg-surface text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-30 disabled:cursor-not-allowed';
const FINISHES: Record<StandFinish, string> = { concrete: 'Béton', wood: 'Bois', carpet: 'Moquette', stone: 'Pierre', grass: 'Herbe' };

const OUTSIDES: Record<StandOutside, string> = { wall: 'Mur plein', hill: 'Colline en herbe', arcade: 'Façade à arcades' };
const SEAT_MATERIALS: Partial<Record<SeatMaterial, string>> = { velvet: 'Velours', fabric: 'Tissu', leather: 'Cuir', wood: 'Bois', plastic: 'Plastique' };

const num = (v: number, digits = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });

export function Stepper({ label, value, unit, step, min, max, disabled, onChange, hint }: {
  label: string; value: number; unit?: string; step: number; min: number; max: number; disabled?: boolean; hint?: string;
  onChange: (next: number) => void;
}) {
  const to = (v: number) => Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-foreground leading-tight">{label}</p>
        {hint ? <p className="text-xs text-muted leading-tight">{hint}</p> : null}
      </div>
      <button type="button" className={STEP_BTN} disabled={disabled || value <= min + 1e-6} onClick={() => onChange(to(value - step))} aria-label={`${label} : moins`}>
        <Minus className="w-3.5 h-3.5" aria-hidden />
      </button>
      <span className="w-16 text-center text-sm font-semibold tabular-nums" aria-live="polite">{num(value)}{unit ? ` ${unit}` : ''}</span>
      <button type="button" className={STEP_BTN} disabled={disabled || value >= max - 1e-6} onClick={() => onChange(to(value + step))} aria-label={`${label} : plus`}>
        <Plus className="w-3.5 h-3.5" aria-hidden />
      </button>
    </div>
  );
}

export interface StandPanelProps {
  blueprint: RoomLayoutBlueprint;
  zoneId: string;
  readOnly?: boolean;
  onChange: (next: RoomLayoutBlueprint, message: string) => void;
  onSelectStand: (zoneId: string) => void;
}

export default function StandPanel({ blueprint, zoneId, readOnly, onChange, onSelectStand }: StandPanelProps) {
  const zones = useMemo(() => standZones(blueprint), [blueprint]);
  const zone = zones.find((z) => z.id === zoneId);
  const checks = useMemo(() => venueSpacing(blueprint), [blueprint]);
  const [name, setName] = useState(zone?.label ?? '');
  if (!zone) return null;
  const spec = normalizeStand(zone.stand);
  const seats = standBlockSeats(blueprint, zone);
  const seatRows = standRowsOf(blueprint, zone);
  const bookable = seatRows.length > 0;
  const seating = spec.seating ?? 'seat';
  const material = seatRows[0]?.seatMaterial ?? 'velvet';
  const distance = standFrontDistanceM(blueprint, zone);
  const focus = venueFocusRect(blueprint);
  const total = zones.reduce((n, z) => n + standBlockSeats(blueprint, z), 0);
  const disabled = Boolean(readOnly);
  const apply = (patch: StandPatch, message: string) => onChange(editStand(blueprint, zoneId, patch, () => makeLayoutId('row')), message);

  const setShape = (shape: StandSpec['shape']) => {
    if (shape === spec.shape) return;
    if (shape === 'arc') {
      const sweepDeg = 60;
      const radiusM = Math.max(2, (spec.lengthM ?? 12) / ((sweepDeg * Math.PI) / 180) - standDepthM(spec) / 2);
      apply({ shape, radiusM, sweepDeg }, 'Gradins courbés vers la scène');
    } else {
      apply({ shape, lengthM: Math.round(((spec.radiusM ?? 12) + standDepthM(spec) / 2) * ((spec.sweepDeg ?? 90) * Math.PI) / 18) / 10 }, 'Gradins droits');
    }
  };

  return (
    <section className="space-y-4" aria-label="Bloc de places">
      <div>
        <p className="text-base font-semibold text-foreground">{seats.toLocaleString('fr-FR')} places</p>
        <p className="text-xs text-muted">
          {spec.rows} rang{spec.rows > 1 ? 's' : ''} en {spec.sections} bloc{spec.sections > 1 ? 's' : ''}
          {zones.length > 1 ? ` · ${total.toLocaleString('fr-FR')} places dans tout le lieu` : ''}
        </p>
      </div>

      {zones.length > 1 && (
        <label className="block text-xs space-y-1">
          <span className="font-semibold text-muted">Bloc à régler</span>
          <select className={FIELD} value={zoneId} onChange={(e) => onSelectStand(e.target.value)}>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.label} ({standBlockSeats(blueprint, z).toLocaleString('fr-FR')} places)</option>)}
          </select>
        </label>
      )}

      <label className="block text-xs space-y-1">
        <span className="font-semibold text-muted">Nom du bloc</span>
        <input
          className={FIELD}
          value={name}
          disabled={disabled}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => { const next = name.trim(); if (next && next !== zone.label) apply({ label: next }, `Bloc renommé « ${next} »`); }}
        />
      </label>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted">Emplacement</p>
        {distance != null && (
          <Stepper label={`Distance ${focus?.kind === 'field' ? fieldWords(focus.field).to : 'à la scène'}`} value={distance} unit="m" step={0.5} min={0} max={150} disabled={disabled} onChange={(v) => apply({ distanceM: v }, `Premier rang à ${num(v)} m`)} />
        )}
        <Stepper label="Orientation" value={Math.round(zone.rotation ?? 0)} unit="°" step={5} min={-180} max={180} disabled={disabled} onChange={(v) => apply({ rotation: v }, `Bloc tourné à ${v}°`)} />
        <Stepper label="Hauteur du premier rang" value={spec.baseM} unit="m" step={0.1} min={0} max={50} disabled={disabled} onChange={(v) => apply({ baseM: v }, `Premier rang à ${num(v)} m du sol`)} />
        <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
          <input type="checkbox" className="rounded border-border size-4" checked={Boolean(spec.suspended)} disabled={disabled} onChange={(e) => apply({ suspended: e.target.checked, ...(e.target.checked && spec.baseM < 2.8 ? { baseM: 3.4 } : {}) }, e.target.checked ? 'Balcon : on passe dessous' : 'Gradins posés au sol')} />
          <span>Balcon : on passe dessous</span>
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted">Rangs et passages</p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Forme du bloc">
          {(['straight', 'arc'] as const).map((shape) => (
            <button key={shape} type="button" aria-pressed={spec.shape === shape} disabled={disabled} onClick={() => setShape(shape)} className={cn('min-h-11 rounded-[var(--radius-button)] border px-2 text-sm font-medium', spec.shape === shape ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-foreground hover:border-primary/40')}>
              {shape === 'straight' ? 'Droit' : 'Courbe'}
            </button>
          ))}
        </div>
        <Stepper label="Rangs" value={spec.rows} step={1} min={1} max={STAND_ROWS_MAX} disabled={disabled} onChange={(v) => apply({ rows: v }, `${v} rangs`)} />
        {spec.shape === 'straight' ? (
          <Stepper label="Largeur" value={spec.lengthM ?? 12} unit="m" step={0.5} min={2} max={300} disabled={disabled} onChange={(v) => apply({ lengthM: v }, `Bloc large de ${num(v)} m`)} />
        ) : (
          <>
            <Stepper label="Rayon du premier rang" value={spec.radiusM ?? 12} unit="m" step={0.5} min={1} max={300} disabled={disabled} onChange={(v) => apply({ radiusM: v }, `Rayon de ${num(v)} m`)} />
            <Stepper label="Ouverture" value={Math.round(spec.sweepDeg ?? 90)} unit="°" step={5} min={10} max={360} disabled={disabled} onChange={(v) => apply({ sweepDeg: v }, `Ouverture de ${v}°`)} />
          </>
        )}
        <Stepper label="Blocs" hint="séparés par un escalier" value={spec.sections} step={1} min={1} max={STAND_SECTIONS_MAX} disabled={disabled} onChange={(v) => apply({ sections: v }, `${v} blocs`)} />
        <Stepper label="Largeur des escaliers" value={spec.aisleM} unit="m" step={0.1} min={0.6} max={3} disabled={disabled} onChange={(v) => apply({ aisleM: v }, `Escaliers de ${num(v)} m`)} />
        <Stepper label="Profondeur d’un rang" value={spec.rowDepthM} unit="m" step={0.05} min={0.6} max={1.6} disabled={disabled} onChange={(v) => apply({ rowDepthM: v }, `Rangs de ${num(v)} m`)} />
        <Stepper label="Hauteur de marche" value={spec.riseM} unit="m" step={0.02} min={0} max={0.7} disabled={disabled} onChange={(v) => apply({ riseM: v }, `Marches de ${num(v)} m`)} />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted">Fauteuils et matière</p>
        <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
          <input type="checkbox" className="rounded border-border size-4" checked={bookable} disabled={disabled || (!bookable && standCapacity(spec, 0.55) > STAND_BOOKABLE_MAX)} onChange={(e) => apply({ bookable: e.target.checked }, e.target.checked ? 'Fauteuils réservables un à un' : 'Places vendues par bloc')} />
          <span>Fauteuils réservables un à un</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs space-y-1">
            <span className="font-semibold text-muted">Places</span>
            <select
              className={FIELD}
              value={seating}
              disabled={disabled}
              onChange={(e) => {
                const next = e.target.value as StandSeating;
                // Un pupitre prend de la place : le rang s’élargit pour laisser passer derrière.
                apply({ seating: next, ...(next === 'desk' && spec.rowDepthM < 0.9 ? { rowDepthM: 0.95 } : {}) }, `Places : ${STAND_SEATING_LABELS[next]}`);
              }}
            >
              {(Object.keys(STAND_SEATING_LABELS) as StandSeating[]).map((s) => <option key={s} value={s}>{STAND_SEATING_LABELS[s]}</option>)}
            </select>
          </label>
          {bookable && seating !== 'bench' && (
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Matière des sièges</span>
              <select className={FIELD} value={material} disabled={disabled} onChange={(e) => apply({ seatMaterial: e.target.value as SeatMaterial }, `Sièges : ${SEAT_MATERIALS[e.target.value as SeatMaterial]}`)}>
                {Object.entries(SEAT_MATERIALS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                {SEAT_MATERIALS[material] ? null : <option value={material}>Autre</option>}
              </select>
            </label>
          )}
          {!spec.suspended && (
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-muted">Arrière du bloc</span>
              <select className={FIELD} value={spec.outside ?? 'wall'} disabled={disabled} onChange={(e) => apply({ outside: e.target.value as StandOutside }, `Arrière : ${OUTSIDES[e.target.value as StandOutside]}`)}>
                {(Object.keys(OUTSIDES) as StandOutside[]).map((o) => <option key={o} value={o}>{OUTSIDES[o]}</option>)}
              </select>
            </label>
          )}
          <label className="block text-xs space-y-1">
            <span className="font-semibold text-muted">Structure</span>
            <select className={FIELD} value={spec.finish} disabled={disabled} onChange={(e) => apply({ finish: e.target.value as StandFinish }, `Structure : ${FINISHES[e.target.value as StandFinish]}`)}>
              {(Object.keys(FINISHES) as StandFinish[]).map((f) => <option key={f} value={f}>{FINISHES[f]}</option>)}
            </select>
          </label>
          <label className="block text-xs space-y-1">
            <span className="font-semibold text-muted">Couleur des sièges</span>
            <input type="color" className="h-11 w-full rounded-[var(--radius-button)] border border-border bg-surface p-1" value={/^#[0-9a-f]{6}$/i.test(spec.seatColor ?? '') ? spec.seatColor : '#1f6fb5'} disabled={disabled} onChange={(e) => apply({ seatColor: e.target.value }, 'Couleur des sièges')} />
          </label>
        </div>
        {!bookable && (
          <label className="flex items-center gap-2 min-h-11 text-sm text-foreground cursor-pointer">
            <input type="checkbox" className="rounded border-border size-4" checked={Boolean(spec.roof)} disabled={disabled} onChange={(e) => apply({ roof: e.target.checked }, e.target.checked ? 'Tribune couverte' : 'Tribune découverte')} />
            <span>Auvent au-dessus de la tribune</span>
          </label>
        )}
      </div>

      {checks.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted">Espaces mesurés dans tout le lieu</p>
          <ul className="divide-y divide-border/60">
            {checks.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-1.5">
                {c.ok
                  ? <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Correct" />
                  : <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-label="À revoir" />}
                <span className="min-w-0 flex-1 text-sm text-foreground leading-tight">
                  {c.label}
                  {!c.ok && <span className="block text-xs text-muted">Conseillé : {c.advice}</span>}
                </span>
                <span className="text-sm font-semibold tabular-nums text-right">{c.value}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
