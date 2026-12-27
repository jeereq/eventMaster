'use client';

/** Tribune, gradin ou terrain vu de dessus : SVG au mètre, étiré sur l’emprise de la zone. */
import React, { useMemo } from 'react';
import { FIELD_SURFACE_COLORS, SPORT_FIELDS, fieldAreaOutline, type SportFieldKind } from '@/lib/roomSportField';
import {
  DESK_M,
  STAND_SEAT_PITCH_M,
  benchSpanM,
  normalizeStand,
  standFrame,
  standOutline,
  standPlanLines,
  standPoint,
  standRowLengthM,
  standSectionSpan,
  type StandSpec,
} from '@/lib/roomStands';

const path = (pts: ReadonlyArray<readonly [number, number]>, closed = false) =>
  pts.map(([x, z], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${z.toFixed(2)}`).join('') + (closed ? 'Z' : '');

/** Sable vu sur le plan, sans soleil : plus clair que la teinte de la vue 3D. */
const PLAN_SAND = '#dcc497';
const FINISH_FILL: Record<NonNullable<StandSpec['finish']>, string> = { concrete: '#c9c5bb', wood: '#c8a57c', carpet: '#8b6f66', stone: '#d6cab0', grass: '#7f9b5c' };

/** Dessin d’une tribune en mètres, à placer dans un SVG existant ; `solid` cache ce qu’il y a dessous. */
export function StandPaths({ stand, color, selected = false, solid = false }: { stand: StandSpec; color?: string; selected?: boolean; solid?: boolean }) {
  const key = JSON.stringify(stand);
  const draw = useMemo(() => {
    const s = normalizeStand(JSON.parse(key) as StandSpec);
    const frame = standFrame(s);
    const every = Math.max(1, Math.ceil(s.rows / 30));
    const lines = standPlanLines(s, every);
    const outline = path(standOutline(s), true);
    // Places dessinées par la tribune : un trait par rang et par bloc.
    const along = (at: (row: number) => number) => {
      let d = '';
      for (let row = 0; row < s.rows; row += every) {
        const length = standRowLengthM(s, row);
        const n = s.shape === 'arc' ? Math.max(2, Math.ceil((s.sweepDeg ?? 90) / s.sections / 5)) : 1;
        for (let k = 0; k < s.sections; k += 1) {
          const [u0, u1] = standSectionSpan(s, k, length);
          d += path(Array.from({ length: n + 1 }, (_, i) => standPoint(s, u0 + ((u1 - u0) * i) / n, at(row), frame)));
        }
      }
      return d;
    };
    const bench = s.seating === 'bench';
    const [b0, b1] = benchSpanM(s);
    // Bancs et pupitres : un trait continu par rang et par bloc, de leur vraie largeur.
    const long = bench
      ? { d: along((row) => row * s.rowDepthM + (b0 + b1) / 2), w: b1 - b0, color: s.finish === 'stone' || s.finish === 'concrete' ? '#a99b7d' : '#a87b4b' }
      : s.seating === 'desk' ? { d: along((row) => row * s.rowDepthM + (DESK_M.from + DESK_M.to) / 2), w: DESK_M.to - DESK_M.from, color: '#a87b4b' } : null;
    const seats = s.seats > 0 && !bench ? along((row) => (row + 0.6) * s.rowDepthM) : '';
    return {
      s, outline, seats, long,
      steps: lines.rows.map((r) => path(r)).join(''),
      aisles: lines.aisles.map((r) => path(r)).join(''),
      dash: STAND_SEAT_PITCH_M,
      stroke: Math.min(0.5, s.rowDepthM * every * 0.55),
    };
  }, [key]);
  const { s } = draw;
  return (
    <>
      <path d={draw.outline} fill={FINISH_FILL[s.finish ?? 'concrete']} fillOpacity={s.suspended && !solid ? 0.5 : 0.94} stroke={selected ? '#4f46e5' : '#57534e'} strokeWidth={selected ? 0.3 : 0.14} strokeDasharray={s.suspended ? '0.8 0.4' : undefined} />
      {draw.seats ? (
        <path d={draw.seats} fill="none" stroke={color ?? s.seatColor ?? '#1f6fb5'} strokeWidth={draw.stroke} strokeDasharray={`${draw.dash * 0.84} ${draw.dash * 0.16}`} />
      ) : (
        <path d={draw.steps} fill="none" stroke="#1c1917" strokeOpacity={0.28} strokeWidth={0.05} />
      )}
      {draw.long && <path d={draw.long.d} fill="none" stroke={draw.long.color} strokeWidth={draw.long.w} />}
      <path d={draw.aisles} fill="none" stroke="#fafaf9" strokeOpacity={0.55} strokeWidth={s.aisleM * 0.86} />
    </>
  );
}

export function StandPlan({ stand, color, selected = false }: { stand: StandSpec; color?: string; selected?: boolean }) {
  const frame = standFrame(normalizeStand(stand));
  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`${-frame.widthM / 2} ${-frame.depthM / 2} ${frame.widthM} ${frame.depthM}`} preserveAspectRatio="none" aria-hidden data-stand-plan>
      <StandPaths stand={stand} color={color} selected={selected} />
    </svg>
  );
}

export function SportFieldPlan({ kind, color, selected = false }: { kind: SportFieldKind; color?: string; selected?: boolean }) {
  const field = SPORT_FIELDS[kind];
  const draw = useMemo(() => ({
    areas: field.areas.map((a) => ({ surface: a.surface, d: path(fieldAreaOutline(a, 32), true) })),
    lines: field.lines.map((l) => ({ d: path(l.points, l.closed), w: l.widthM, color: l.color })),
  }), [field]);
  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`${-field.widthM / 2} ${-field.lengthM / 2} ${field.widthM} ${field.lengthM}`} preserveAspectRatio="none" aria-hidden data-sport-field-plan>
      {draw.areas.map((a) => (
        <path key={a.surface} d={a.d} fill={a.surface === 'track' || a.surface === 'court' || (kind === 'circusRing' && a.surface === 'kerb') ? color ?? (kind === 'circusRing' ? '#a3262a' : undefined) ?? FIELD_SURFACE_COLORS[a.surface] : a.surface === 'sand' ? PLAN_SAND : FIELD_SURFACE_COLORS[a.surface]} stroke={selected ? '#4f46e5' : 'none'} strokeWidth={0.4} />
      ))}
      {draw.lines.map((l, i) => (
        <path key={i} d={l.d} fill="none" stroke={l.color ?? '#ffffff'} strokeWidth={Math.max(l.w, field.widthM / 450)} />
      ))}
    </svg>
  );
}

/** Zone construite : son dessin remplace le revêtement de sol. */
export function BuiltZonePlan({ item, selected }: {
  item: { stand?: StandSpec; sportField?: SportFieldKind; color?: string };
  selected?: boolean;
}) {
  if (item.stand) return <StandPlan stand={item.stand} color={item.color} selected={selected} />;
  if (item.sportField) return <SportFieldPlan kind={item.sportField} color={item.color} selected={selected} />;
  return null;
}
