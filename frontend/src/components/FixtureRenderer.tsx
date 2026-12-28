'use client';

import React from 'react';
import {
  RoomLayoutBlueprint,
  getFixtureClass,
  AisleStyle,
  DoorStyle,
  ChandelierFixtureStyle,
  type BarStyle,
  type InstrumentStyle,
  type PodiumStyle,
  barStyleLabels,
  instrumentStyleLabels,
  podiumStyleLabels,
} from '@/lib/roomLayoutUtils';
import { ZONE_MATERIAL_COLORS } from '@/lib/roomZoneSurface';
import { planRotationScreenDeg } from '@/lib/tablePlanUtils';
import { LANDSCAPE_STYLE_META, type LandscapeStyle, type PoolShape } from '@/lib/roomOutdoorUtils';
import {
  POOL_COPING_META,
  poolGroundHole,
  poolLaneLines,
  poolPlanColors,
  poolWaterOutline,
  resolvePoolOptions,
  resolvePoolShape,
  type PoolOptions,
} from '@/lib/roomPoolDesign';
import { resolveGardenOptions, type GardenOptions } from '@/lib/roomGardenLayout';
import { getCroppedBackgroundStyle } from '@/lib/imageCropUtils';
import { isLightHexColor } from '@/lib/ticketPricing';
import { HOME_FURNITURE_META, type HomeFurnitureStyle } from '@/lib/roomHomeFurniture';
import FlowerRenderer from '@/components/FlowerRenderer';
import { Sparkles, ShieldAlert } from '@/components/icons';

type Fixture = RoomLayoutBlueprint['fixtures'][number];

/** Vue de dessus des aménagements extérieurs (arbres, eau, feu…). */
function GardenPlanGlyph({ garden }: { garden?: Partial<GardenOptions> }) {
  const g = resolveGardenOptions(garden);
  const lawn = g.lawn === 'dry' ? '#b9b071' : g.lawn === 'meadow' ? '#7aa04a' : g.lawn === 'synthetic' ? '#3f9a3a' : '#5f9a3c';
  const border = g.border === 'hedge' ? '#2f5a26' : g.border === 'stone' ? '#d6d0c4' : g.border === 'wood' ? '#a47a45' : g.border === 'flowers' ? '#8a6a4f' : null;
  return (
    <div className="w-full h-full rounded-sm overflow-hidden relative" style={{ background: lawn, boxShadow: border ? `inset 0 0 0 4px ${border}` : undefined }}>
      {g.border === 'flowers' ? <div className="absolute inset-[2px] rounded-sm" style={{ border: `2px dotted ${g.flowerColors[0]}` }} /> : null}
      {g.path !== 'none' ? (
        <div className="absolute left-[6%] right-[6%] top-1/2 -translate-y-1/2 h-[16%] flex items-center justify-around" style={{ background: g.path === 'gravel' ? '#e7e2d6' : 'transparent' }}>
          {g.path === 'stones' ? Array.from({ length: 6 }, (_, i) => <span key={i} className="block h-full aspect-square rounded-full bg-[#d6d0c4] border border-black/10" />) : null}
        </div>
      ) : null}
      {g.flowerDensity > 0 ? (
        <div className="absolute inset-0 opacity-90" style={{ backgroundImage: g.flowerColors.slice(0, 3).map((c, i) => `radial-gradient(circle at ${20 + i * 27}% ${25 + (i % 2) * 45}%, ${c} 0 3px, transparent 4px)`).join(', '), backgroundSize: '22px 22px' }} />
      ) : null}
    </div>
  );
}

const svgPath = (pts: Array<[number, number]>) =>
  pts.map(([x, z], i) => `${i === 0 ? 'M' : 'L'}${(x + 50).toFixed(1)} ${(z + 50).toFixed(1)}`).join(' ') + ' Z';

/** Piscine vue du dessus : margelles, eau à la couleur choisie, lignes d’eau, plantes, décor flottant. */
function PoolPlanGlyph({ shape, pool }: { shape?: PoolShape; pool?: Partial<PoolOptions> }) {
  const gid = React.useId().replace(/:/g, '');
  const o = resolvePoolOptions(pool);
  const s = resolvePoolShape(o.type, shape);
  // Emprise normalisée 100 × 100 : la margelle garde une épaisseur lisible quelle que soit la taille.
  const scaled = { ...o, copingM: Math.max(3, Math.min(14, (o.copingM / 0.35) * 6)) };
  const water = poolWaterOutline(scaled, s, 100, 100);
  const hole = poolGroundHole(scaled, s, 100, 100);
  const outer = o.type === 'infinity' ? null : resolvePoolOptions({ ...o, copingM: 0.15 });
  const c = poolPlanColors(o);
  const lanes = poolLaneLines({ ...scaled, type: o.type }, 100, 100);
  const xs = water.map((p) => p[0]);
  const zs = water.map((p) => p[1]);
  const box = { x0: Math.min(...xs) + 50, x1: Math.max(...xs) + 50, z0: Math.min(...zs) + 50, z1: Math.max(...zs) + 50 };
  const dots = (n: number, k: number) => Array.from({ length: n }, (_, i) => [
    box.x0 + ((i * 37 + k) % 89) / 89 * (box.x1 - box.x0) * 0.7 + (box.x1 - box.x0) * 0.15,
    box.z0 + ((i * 53 + k * 3) % 83) / 83 * (box.z1 - box.z0) * 0.7 + (box.z1 - box.z0) * 0.15,
  ]);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full drop-shadow-sm" aria-hidden>
      <defs>
        <radialGradient id={`pw${gid}`} cx="0.45" cy="0.4" r="0.75">
          <stop offset="0" stopColor={c.light} />
          <stop offset="1" stopColor={c.deep} />
        </radialGradient>
      </defs>
      {o.type === 'infinity'
        ? <rect x="0" y="0" width="100" height="100" fill={c.coping} />
        : <path d={svgPath(outer ? poolWaterOutline(outer, s, 100, 100) : water)} fill={o.type === 'raised' ? POOL_COPING_META.ipe.color : c.coping} stroke={o.type === 'raised' ? '#8a6440' : 'none'} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
      {o.type === 'infinity' && hole ? <path d={svgPath(hole)} fill="#374151" /> : null}
      <path d={svgPath(water)} fill={`url(#pw${gid})`} stroke={c.edge} strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {lanes.map((v, i) => (
        <line key={i} x1={box.x0 + 2} x2={box.x1 - 2} y1={v + 50} y2={v + 50} stroke="#fef2f2" strokeWidth="1.2" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
      ))}
      {o.access === 'roman' && (s === 'rectangle' || s === 'rounded' || o.type === 'infinity')
        ? [0, 1, 2].map((k) => <rect key={k} x={box.x0} y={box.z0 + (box.z1 - box.z0) * (s === 'rounded' ? 0.25 : 0.02)} width={(3 - k) * 2.6} height={(box.z1 - box.z0) * (s === 'rounded' ? 0.5 : 0.96)} fill="#ffffff" opacity={0.18} />)
        : null}
      {o.type === 'natural' ? dots(7, 3).map(([x, y], i) => <circle key={i} cx={x * 0.4 + box.x0 * 0.6} cy={y} r="3.5" fill="#4f7a2e" opacity="0.85" />) : null}
      {o.type === 'spa' ? dots(14, 5).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="#ffffff" opacity="0.75" />) : null}
      {o.floating !== 'none' ? dots(o.floating === 'petals' ? 16 : 5, 9).map(([x, y], i) => (
        <circle
          key={`f${i}`}
          cx={x}
          cy={y}
          r={o.floating === 'floats' ? 4 : o.floating === 'petals' ? 1.4 : 2.2}
          fill={o.floating === 'candles' ? '#fde68a' : o.floating === 'lanterns' ? '#fbcfe8' : o.floating === 'petals' ? '#fb7185' : ['#f472b6', '#facc15', '#fb923c'][i % 3]}
          opacity="0.95"
        />
      )) : null}
    </svg>
  );
}

function LandscapePlanGlyph({ style, poolShape = 'rectangle', pool }: { style: LandscapeStyle; poolShape?: PoolShape; pool?: Partial<PoolOptions> }) {
  switch (style) {
    case 'oak':
    case 'olive':
    case 'cypress': {
      const fill = style === 'olive' ? '#8e9a6e' : style === 'cypress' ? '#2f4f28' : '#4a7a32';
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          <ellipse cx="54" cy="56" rx="44" ry="42" fill="rgba(0,0,0,0.18)" />
          {[[50, 50, 40], [30, 38, 20], [68, 36, 20], [70, 64, 20], [32, 66, 20]].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={style === 'cypress' ? r * 0.8 : r} fill={fill} stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" />
          ))}
          <circle cx="42" cy="40" r="12" fill="rgba(255,255,255,0.14)" />
        </svg>
      );
    }
    case 'palm':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => {
            const a = (i / 9) * Math.PI * 2;
            return <path key={i} d={`M50 50 Q ${50 + Math.cos(a + 0.3) * 30} ${50 + Math.sin(a + 0.3) * 30} ${50 + Math.cos(a) * 48} ${50 + Math.sin(a) * 48}`} stroke="#4f7f2f" strokeWidth="9" strokeLinecap="round" fill="none" />;
          })}
          <circle cx="50" cy="50" r="7" fill="#7a5a34" />
        </svg>
      );
    case 'christmasTree':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          <path d="M50 2 61 20 80 13 80 33 98 40 86 56 95 74 76 77 72 96 54 87 39 98 31 80 11 80 17 61 3 48 20 38 17 17 37 20Z" fill="#2f5a34" stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" strokeLinejoin="round" />
          {[[28, 34, '#b3202a'], [70, 30, '#d4a63a'], [78, 60, '#b3202a'], [52, 74, '#d9dde2'], [27, 64, '#d4a63a']].map(([x, y, fill], i) => <circle key={i} cx={x} cy={y} r="5" fill={String(fill)} />)}
          <path d="M50 38 53 46 62 47 55 52 58 61 50 56 42 61 45 52 38 47 47 46Z" fill="#f4c542" />
        </svg>
      );
    case 'pottedPlant':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => {
            const a = (i / 9) * Math.PI * 2;
            return <path key={i} d={`M50 50 Q ${50 + Math.cos(a + 0.35) * 28} ${50 + Math.sin(a + 0.35) * 28} ${50 + Math.cos(a) * 46} ${50 + Math.sin(a) * 46}`} stroke="#3f7a3a" strokeWidth="8" strokeLinecap="round" fill="none" />;
          })}
          <circle cx="50" cy="50" r="17" fill="#b4673f" stroke="#8a4a2c" strokeWidth="2" />
          <circle cx="50" cy="50" r="11" fill="#3b2a1d" />
        </svg>
      );
    case 'hedge':
      return <div className="w-full h-full rounded-md bg-[#3d6a2c] border border-[#2b4d20] shadow-inner" style={{ backgroundImage: 'radial-gradient(circle at 30% 40%, rgba(255,255,255,0.12) 0 18%, transparent 20%)', backgroundSize: '14px 14px' }} />;
    case 'shrub':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          {[[28, 40, 22], [60, 34, 24], [72, 66, 20], [38, 68, 22]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#517f36" stroke="#355a24" strokeWidth="1.5" />)}
          {[[30, 34], [62, 28], [70, 62], [40, 72], [52, 50]].map(([x, y], i) => <circle key={`f${i}`} cx={x} cy={y} r="4" fill={i % 2 ? '#f9a8d4' : '#fde047'} />)}
        </svg>
      );
    case 'planter':
      return <div className="w-full h-full rounded-sm bg-[#7a5334] border-2 border-[#5a3a22] p-[8%]"><div className="w-full h-full rounded-sm bg-[#7f9a4c]" /></div>;
    case 'pool':
      return <PoolPlanGlyph shape={poolShape} pool={pool} />;
    case 'pond':
      return <div className="w-full h-full rounded-[48%_52%_45%_55%] bg-gradient-to-br from-[#5b9c86] to-[#2f6b5e] border-4 border-[#a8a196]" />;
    case 'firePit':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden>
          <circle cx="50" cy="50" r="46" fill="#3a3530" />
          <circle cx="50" cy="50" r="30" fill="#ff7a1a" />
          <circle cx="50" cy="50" r="16" fill="#ffd27a" />
        </svg>
      );
    case 'torch':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          <circle cx="50" cy="50" r="48" fill="rgba(255,154,60,0.35)" />
          <circle cx="50" cy="50" r="22" fill="#ff9a3c" />
        </svg>
      );
    case 'fence':
      return <div className="w-full h-full min-h-[3px] bg-[repeating-linear-gradient(90deg,#b08a5a_0_5px,#8a6a43_5px_7px)] rounded-sm" />;
    case 'boulder':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden>
          <path d="M20 60 L30 30 L55 22 L72 40 L66 66 L38 74 Z" fill="#8a857c" stroke="#5f5b54" strokeWidth="2" />
          <path d="M62 70 L74 52 L90 60 L84 80 L68 82 Z" fill="#9c968c" stroke="#5f5b54" strokeWidth="2" />
        </svg>
      );
    default:
      return null;
  }
}

function InstrumentPlanGlyph({ style }: { style: InstrumentStyle }) {
  if (style === 'piano') {
    return (
      <div className="w-[78%] h-[58%] rounded-[40%_40%_18%_18%] bg-zinc-950 border border-zinc-500 relative">
        <span className="absolute bottom-0 inset-x-[12%] h-[22%] bg-zinc-100 rounded-sm" />
      </div>
    );
  }
  if (style === 'upright') {
    return (
      <div className="w-[72%] h-[70%] rounded-sm bg-zinc-950 border border-zinc-500 relative">
        <span className="absolute bottom-1 inset-x-[10%] h-[18%] bg-zinc-100 rounded-sm" />
      </div>
    );
  }
  if (style === 'harp') {
    return (
      <svg className="w-[55%] h-[78%]" viewBox="0 0 24 32" fill="none" aria-hidden="true">
        <path d="M4 2v28M4 30c8 0 16-6 16-16V4c-6 0-16-2-16-2" stroke="#92400e" strokeWidth="2" strokeLinecap="round" />
        <path d="M8 7v20M12 10v14M16 13v8" stroke="#d97706" strokeWidth="1" strokeOpacity="0.7" />
      </svg>
    );
  }
  if (style === 'cello' || style === 'doubleBass') {
    return (
      <div className="relative w-[34%] h-[82%] flex flex-col items-center">
        <span className="w-[22%] h-[36%] bg-amber-950 rounded-sm" />
        <span className="w-full h-[64%] rounded-[45%] bg-amber-900 border border-amber-800" />
      </div>
    );
  }
  if (style === 'trumpet') {
    return <div className="w-[70%] h-2 rounded-full bg-amber-400 relative"><span className="absolute -right-1 -top-1 w-3 h-3 rounded-full border-2 border-amber-400" /></div>;
  }
  if (style === 'conga') {
    return (
      <div className="flex items-end gap-1 h-[70%]">
        <span className="w-4 h-full rounded-t-full bg-amber-900 border border-amber-700" />
        <span className="w-3.5 h-[80%] rounded-t-full bg-amber-800 border border-amber-700" />
      </div>
    );
  }
  if (style === 'cajon') {
    return <div className="w-[42%] h-[48%] bg-amber-900 border border-amber-700 rounded-sm" />;
  }
  if (style === 'mixer') {
    return (
      <div className="w-[80%] h-[36%] bg-zinc-800 border border-zinc-500 rounded-sm flex justify-around items-end px-0.5 pb-0.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <span key={i} className="w-[6%] bg-zinc-300" style={{ height: `${40 + (i % 3) * 18}%` }} />
        ))}
      </div>
    );
  }
  if (style === 'keyboard') {
    return (
      <div className="w-[86%] h-[28%] rounded-sm bg-zinc-800 border border-zinc-500">
        <div className="h-full w-full bg-[repeating-linear-gradient(90deg,#f8fafc_0_3px,#171717_3px_5px)] opacity-80 rounded-sm" />
      </div>
    );
  }
  if (style === 'drums') {
    return (
      <div className="relative w-[70%] h-[70%]">
        <span className="absolute inset-[18%] rounded-full border-4 border-sky-800 bg-sky-950" />
        <span className="absolute top-0 right-1 w-4 h-4 rounded-full border border-amber-300 bg-amber-200/70" />
      </div>
    );
  }
  if (style === 'micStand') {
    return (
      <div className="flex flex-col items-center gap-0.5">
        <span className="w-2 h-2 rounded-full bg-zinc-200" />
        <span className="w-px h-5 bg-zinc-400" />
        <span className="w-3 h-1 rounded-full bg-zinc-600" />
      </div>
    );
  }
  if (style === 'guitar') {
    return (
      <div className="relative w-[38%] h-[78%] flex flex-col items-center">
        <span className="w-[28%] h-[38%] bg-stone-800 rounded-sm" />
        <span className="w-full h-[62%] rounded-[45%] bg-rose-950 border border-rose-800" />
      </div>
    );
  }
  if (style === 'bass') {
    return (
      <div className="relative w-[34%] h-[82%] flex flex-col items-center">
        <span className="w-[22%] h-[44%] bg-slate-800 rounded-sm" />
        <span className="w-full h-[56%] rounded-[42%] bg-sky-950 border border-sky-800" />
      </div>
    );
  }
  if (style === 'sax') {
    return (
      <div className="relative w-[42%] h-[72%] rotate-12">
        <span className="absolute inset-x-[35%] top-0 h-[55%] bg-amber-500 rounded-full" />
        <span className="absolute bottom-0 left-[8%] w-[70%] h-[40%] rounded-full border-[5px] border-amber-500" />
      </div>
    );
  }
  if (style === 'violin') {
    return (
      <div className="relative w-[36%] h-[70%] flex flex-col items-center">
        <span className="w-[22%] h-[32%] bg-amber-950 rounded-sm" />
        <span className="w-full flex-1 rounded-[48%] bg-amber-900 border border-amber-700" />
        <span className="absolute -right-1 top-2 w-px h-8 bg-stone-300 rotate-12" />
      </div>
    );
  }
  if (style === 'amp') {
    return (
      <div className="w-[48%] h-[58%] rounded-sm bg-zinc-800 border border-zinc-500 flex items-center justify-center">
        <span className="w-[58%] h-[58%] rounded-full border-2 border-zinc-500" />
      </div>
    );
  }
  return (
    <div className="w-[50%] h-[46%] rounded-sm bg-zinc-950 border border-zinc-500 rotate-12 flex items-center justify-center">
      <span className="w-[70%] h-[62%] bg-zinc-700 rounded-sm" />
    </div>
  );
}

interface FixtureRendererProps {
  fixture: Fixture;
  className?: string;
  showLabel?: boolean;
  /** Si true, remplit le conteneur parent (pas de position absolue) */
  fill?: boolean;
  /** Plateau de scène (texture à l’échelle de la 3D) pour le plan vu du dessus. */
  deckStyle?: React.CSSProperties;
}

/** Étiquette courte des grands écrans sur le plan 2D. */
const SCREEN_PLAN_TAGS: Partial<Record<NonNullable<RoomLayoutBlueprint['fixtures'][number]['screenKind']>, string>> = {
  stageLedWall: 'Mur LED',
  cinemaScreen: 'Écran cinéma',
  ledCurvedWall: 'LED incurvé',
  videoWall: 'Mur d’images',
  motorizedScreen: 'Toile + projecteur',
  tripodScreen: 'Écran trépied',
  ledTotem: 'Totem',
  tvCart: 'TV mobile',
  inflatableScreen: 'Écran gonflable',
};

/** Poteau treillis vu de dessus : quatre montants reliés par des croisillons. */
function trussTopStyle(color = '#2a2b2e'): React.CSSProperties {
  const dot = (at: string) => `radial-gradient(circle at ${at}, ${color} 0 18%, transparent 19%)`;
  return {
    backgroundColor: 'transparent',
    border: `1.5px solid ${color}`,
    borderRadius: 2,
    backgroundImage: `${dot('0% 0%')}, ${dot('100% 0%')}, ${dot('0% 100%')}, ${dot('100% 100%')}, linear-gradient(45deg, transparent 46%, ${color} 46% 54%, transparent 54%), linear-gradient(-45deg, transparent 46%, ${color} 46% 54%, transparent 54%)`,
  };
}

export default function FixtureRenderer({
  fixture,
  className = '',
  showLabel = true,
  fill = false,
  deckStyle,
}: FixtureRendererProps) {
  const isColumn = fixture.kind === 'pillar' || fixture.kind === 'column';
  const isStage = fixture.kind === 'stage' || fixture.kind === 'podium';
  const isFlower = fixture.kind === 'flower';
  const isArch = fixture.kind === 'arch';
  const isPartition = fixture.kind === 'partition';
  const isDecal = fixture.kind === 'decal';
  const isPedestal = fixture.kind === 'pedestal';
  const isStringLight = fixture.kind === 'stringLight';
  const isFountain = fixture.kind === 'fountain';
  const isGazebo = fixture.kind === 'gazebo';
  const isDjBooth = fixture.kind === 'djBooth';
  const isScreen = fixture.kind === 'screen';
  const isInstrument = fixture.kind === 'instrument';
  const isBar = fixture.kind === 'bar';
  const isAisle = fixture.kind === 'aisle';
  const isCarpet = fixture.kind === 'carpet';
  const isDoor = fixture.kind === 'door' || fixture.kind === 'entrance';
  const isChandelier = fixture.kind === 'chandelier';
  const isBuffet = fixture.kind === 'buffet';
  const isStairs = fixture.kind === 'stairs';
  const isBalcony = fixture.kind === 'balcony';
  const colShape = fixture.columnShape ?? 'round';
  const hasImage = Boolean(fixture.imageUrl);

  const imageStyle = hasImage ? getCroppedBackgroundStyle(fixture.imageUrl!, fixture.imageCrop) : undefined;

  const positionStyle: React.CSSProperties = fill
    ? {
        width: '100%',
        height: '100%',
        transform: fixture.rotation ? `rotate(${planRotationScreenDeg(fixture.rotation)}deg)` : undefined,
      }
    : {
        left: `${fixture.x}%`,
        top: `${fixture.y}%`,
        width: `${fixture.w}%`,
        height: `${fixture.h}%`,
        transform: fixture.rotation ? `rotate(${planRotationScreenDeg(fixture.rotation)}deg)` : undefined,
      };

  // ─────────────────────────────────────────────────────────────
  // 1. FLEURS & DÉCORATIONS FLORALES
  // ─────────────────────────────────────────────────────────────
  if (isArch) {
    const bloom = fixture.color ?? fixture.flowerColor ?? '#f4e8e4';
    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} flex items-center justify-center ${className}`}
        style={positionStyle}
      >
        <div
          className="relative w-full h-full rounded-t-full border-[6px] border-b-0"
          style={{ borderColor: bloom, background: 'transparent' }}
        >
          <span className="absolute inset-x-2 top-1 h-1.5 rounded-full bg-emerald-700/70" />
        </div>
        {showLabel && fixture.label && (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        )}
      </div>
    );
  }

  if (isDecal) {
    const tint = fixture.color ?? '#dcaeae';
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div
          className="w-full h-full rounded-full opacity-80"
          style={{ background: fixture.decalKind === 'butterfly'
            ? `radial-gradient(circle at 30% 40%, ${tint}, transparent 55%), radial-gradient(circle at 70% 40%, ${tint}, transparent 55%)`
            : `radial-gradient(circle, ${tint}, transparent 70%)` }}
        />
        {showLabel && fixture.label ? (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        ) : null}
      </div>
    );
  }

  if (isStringLight) {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="w-full h-full border border-dashed border-amber-400/70 rounded-[var(--radius-button)] bg-amber-100/10" />
        {showLabel && fixture.label ? (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        ) : null}
      </div>
    );
  }

  if (isScreen) {
    const sKind = fixture.screenKind ?? 'stageLedWall';
    const isWall = sKind === 'wallTv';
    const isTable = sKind === 'tableMonitor';
    const isLap = sKind === 'laptop';
    const isPc = sKind === 'desktopPc';

    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        {isWall ? (
          <div className="w-full h-full relative flex items-center justify-center">
            <div className="absolute -top-1 inset-x-1/4 h-1 bg-zinc-700 rounded-t-xs border border-zinc-500" />
            <div className="w-full h-full rounded-xs bg-zinc-900 border border-cyan-500/60 shadow-xs flex items-center justify-between px-1 overflow-hidden">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
              <span className="text-[7.5px] font-mono font-bold text-cyan-300/90 tracking-tighter uppercase truncate mx-1">
                TV {fixture.screenRatio ?? '16:9'}
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
            </div>
          </div>
        ) : isTable ? (
          <div className="w-full h-full relative flex flex-col items-center justify-center">
            <div className="w-full h-[70%] rounded-xs bg-slate-900 border border-blue-400/70 shadow-xs flex items-center justify-center">
              <span className="text-[7px] font-mono font-semibold text-blue-300 tracking-tighter">ÉCRAN</span>
            </div>
            <div className="w-1/3 h-[25%] -mt-0.5 rounded-b-xs bg-slate-700 border-x border-b border-slate-500" />
          </div>
        ) : isLap ? (
          <div className="w-full h-full relative flex flex-col rounded-xs bg-slate-200 border border-slate-400 shadow-xs overflow-hidden p-0.5">
            <div className="w-full h-3/5 bg-slate-900 rounded-[2px] flex items-center justify-center">
              <div className="w-4/5 h-3/5 bg-slate-800 rounded-xs grid grid-cols-4 gap-0.5 p-0.5 opacity-80">
                <span className="bg-slate-500 rounded-[0.5px]" />
                <span className="bg-slate-500 rounded-[0.5px]" />
                <span className="bg-slate-500 rounded-[0.5px]" />
                <span className="bg-slate-500 rounded-[0.5px]" />
              </div>
            </div>
            <div className="w-1/3 h-1/4 mx-auto mt-0.5 bg-slate-300 rounded-[1px] border border-slate-400" />
          </div>
        ) : isPc ? (
          <div className="w-full h-full relative flex flex-col justify-between p-0.5">
            <div className="w-full h-1/2 rounded-xs bg-zinc-900 border border-indigo-400/70 flex items-center justify-center">
              <span className="text-[7px] font-mono font-bold text-indigo-300">PC FIXE</span>
            </div>
            <div className="w-full h-2/5 flex items-center gap-1 justify-between">
              <div className="flex-1 h-full bg-zinc-800 rounded-xs border border-zinc-600 flex items-center justify-center">
                <div className="w-4/5 h-1/2 bg-zinc-700 rounded-[0.5px]" />
              </div>
              <div className="w-2 h-full bg-zinc-300 rounded-full border border-zinc-500" />
            </div>
          </div>
        ) : (
          <div className="w-full h-full rounded-xs bg-zinc-950 border-2 border-indigo-500/80 shadow-md flex items-center justify-between px-1 overflow-hidden">
            <div className="w-2.5 h-full bg-slate-800 border-r border-slate-600 flex flex-col justify-around py-0.5 shrink-0">
              <span className="h-0.5 bg-slate-400 w-full" />
              <span className="h-0.5 bg-slate-400 w-full" />
            </div>
            <div className="flex-1 flex flex-col items-center justify-center px-1 overflow-hidden">
              <span className="text-[7.5px] font-bold text-indigo-300 tracking-wider truncate uppercase">
                {SCREEN_PLAN_TAGS[sKind] ?? 'Mur LED'}
              </span>
            </div>
            <div className="w-2.5 h-full bg-slate-800 border-l border-slate-600 flex flex-col justify-around py-0.5 shrink-0">
              <span className="h-0.5 bg-slate-400 w-full" />
              <span className="h-0.5 bg-slate-400 w-full" />
            </div>
          </div>
        )}
        {showLabel && fixture.label ? (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        ) : null}
      </div>
    );
  }

  if (fixture.kind === 'speaker') {
    // Enceinte vue de dessus : caisson noir, membrane ronde vers l'avant.
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="flex h-full w-full items-center justify-center rounded-[3px] border border-zinc-600 bg-zinc-900">
          <div className="h-3/5 w-3/5 rounded-full border border-zinc-500 bg-zinc-800 shadow-[inset_0_0_0_2px_rgba(0,0,0,0.5)]" />
        </div>
        {showLabel && fixture.label ? (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        ) : null}
      </div>
    );
  }

  if (isFountain || isGazebo || isDjBooth) {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div
          className={`w-full h-full border ${isFountain ? 'rounded-full bg-sky-100 border-sky-300' : isGazebo ? 'rounded-[0.4rem] bg-stone-50 border-stone-300' : 'bg-zinc-200 border-zinc-400'}`}
        />
        {showLabel && fixture.label ? (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        ) : null}
      </div>
    );
  }

  if (isPedestal) {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="w-full h-full flex flex-col items-center justify-end">
          <div className="w-3/5 h-3/5 rounded-sm border border-stone-300 bg-stone-50" />
          <FlowerRenderer flowerType={fixture.flowerType ?? 'rose'} color={fixture.flowerColor ?? '#f4e8e4'} size="sm" />
        </div>
        {showLabel && fixture.label ? (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        ) : null}
      </div>
    );
  }

  if (isPartition && fixture.partitionStyle === 'straight') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="w-full h-full rounded-[2px] border shadow-xs" style={{ backgroundColor: fixture.color ?? '#e7e2d8', borderColor: '#57534e' }} />
        {showLabel && fixture.label && (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        )}
      </div>
    );
  }
  if (isPartition) {
    const tint = fixture.color ?? '#c4a4a4';
    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} select-none ${className}`}
        style={positionStyle}
      >
        <div
          className="w-full h-full rounded-[2rem] border-2 shadow-xs flex items-end justify-center pb-0.5"
          style={{ backgroundColor: tint, borderColor: '#9a7a7a' }}
        >
          <span className="text-[8px] font-bold text-rose-950/80">🌿</span>
        </div>
        {showLabel && fixture.label && (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        )}
      </div>
    );
  }

  if (isFlower) {
    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} flex items-center justify-center ${className}`}
        style={{ ...positionStyle, containerType: 'size' }}
      >
        <FlowerRenderer
          flowerType={fixture.flowerType ?? 'boquet'}
          color={fixture.flowerColor ?? '#e11d48'}
          imageUrl={fixture.imageUrl}
          size="fit"
        />
        {showLabel && fixture.label && (
          <span className="absolute -bottom-4 text-[8px] font-bold text-muted whitespace-nowrap bg-surface/80 px-1 rounded shadow-xs">
            {fixture.label}
          </span>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 2. PORTES & ENTRÉES D’ACCUEIL (Styles Pinterest réalistes)
  // ─────────────────────────────────────────────────────────────
  if (isDoor) {
    const doorStyle: DoorStyle = fixture.doorStyle ?? (fixture.kind === 'entrance' ? 'grandPortal' : 'frenchDoor');
    const swing = fixture.doorSwing ?? (doorStyle === 'single' ? 'right' : 'double');
    const doorColor = fixture.color || '#78350f';
    const hasMat = fixture.hasMat !== false;
    const matColor = fixture.matColor || '#451a03';

    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} select-none ${className}`}
        style={positionStyle}
      >
        <div className="relative w-full h-full flex flex-col items-center justify-center">
          {/* Paillasson d’accueil de prestige */}
          {hasMat && (
            <div
              className="absolute -bottom-2 inset-x-2 h-3 rounded-sm border border-amber-600/40 shadow-xs flex items-center justify-center"
              style={{ backgroundColor: matColor }}
            >
              <div className="w-4/5 h-[1px] bg-amber-400/40 border-t border-dashed border-amber-300/40" />
            </div>
          )}

          {/* Cadre de mur / Huisserie */}
          <div className="w-full h-full rounded-md border-2 border-stone-800 bg-stone-900/90 p-1 flex items-center justify-between shadow-md relative overflow-hidden">
            {/* Style : Grand Portail Royal Doré */}
            {doorStyle === 'grandPortal' && (
              <div className="w-full h-full bg-gradient-to-r from-amber-700 via-amber-400 to-amber-700 rounded flex items-center justify-between px-2 text-stone-900 shadow-inner">
                <span className="w-1.5 h-full bg-amber-900/40 rounded-full" />
                <div className="flex items-center gap-1 font-black text-[9px] text-amber-950">
                  <Sparkles className="w-3 h-3 text-amber-200" />
                  {fixture.label || 'Portail Royal'}
                </div>
                <span className="w-1.5 h-full bg-amber-900/40 rounded-full" />
              </div>
            )}

            {/* Style : Double Porte Française avec petits carreaux */}
            {(doorStyle === 'frenchDoor' || doorStyle === 'double') && (
              <div className="w-full h-full grid grid-cols-2 gap-1 p-0.5 bg-stone-800 rounded">
                {/* Battant Gauche */}
                <div
                  className="h-full border border-amber-400/40 rounded-xs flex items-center justify-between px-1 shadow-inner relative"
                  style={{ backgroundColor: doorColor }}
                >
                  <div className="w-full grid grid-cols-2 gap-0.5 py-0.5 opacity-60">
                    <div className="h-2 bg-white/20 rounded-xs border border-white/30" />
                    <div className="h-2 bg-white/20 rounded-xs border border-white/30" />
                  </div>
                  <span className="w-1 h-1 rounded-full bg-amber-300 absolute right-1 shadow-xs" />
                </div>

                {/* Battant Droit */}
                <div
                  className="h-full border border-amber-400/40 rounded-xs flex items-center justify-between px-1 shadow-inner relative"
                  style={{ backgroundColor: doorColor }}
                >
                  <span className="w-1 h-1 rounded-full bg-amber-300 absolute left-1 shadow-xs" />
                  <div className="w-full grid grid-cols-2 gap-0.5 py-0.5 opacity-60">
                    <div className="h-2 bg-white/20 rounded-xs border border-white/30" />
                    <div className="h-2 bg-white/20 rounded-xs border border-white/30" />
                  </div>
                </div>
              </div>
            )}

            {/* Style : Porte de Grange Bois Rustique */}
            {doorStyle === 'barnDoor' && (
              <div
                className="w-full h-full rounded border border-amber-950 flex items-center justify-center relative shadow-inner overflow-hidden"
                style={{ backgroundColor: doorColor }}
              >
                {/* Rail supérieur métallique */}
                <div className="absolute top-0 inset-x-0 h-1 bg-stone-900 border-b border-stone-600 flex justify-around">
                  <span className="w-1 h-1 rounded-full bg-stone-400 -mt-0.5" />
                  <span className="w-1 h-1 rounded-full bg-stone-400 -mt-0.5" />
                </div>
                {/* Croix en bois */}
                <div className="text-[8px] font-bold text-amber-200/90 ">
                  {fixture.label || 'Porte Grange'}
                </div>
              </div>
            )}

            {/* Style : Rideau de velours VIP */}
            {doorStyle === 'velvetCurtain' && (
              <div className="w-full h-full bg-gradient-to-r from-red-950 via-red-800 to-red-950 rounded flex items-center justify-between px-2 text-amber-300 border border-amber-500/40">
                <span className="text-xs">⚜</span>
                <span className="text-[8px] font-bold text-amber-200">
                  {fixture.label || 'Sas VIP'}
                </span>
                <span className="text-xs">⚜</span>
              </div>
            )}

            {/* Style : Issue de Secours Sécurisée */}
            {doorStyle === 'fireExit' && (
              <div className="w-full h-full bg-emerald-700 text-white rounded border border-emerald-400 flex items-center justify-between px-2 shadow-inner">
                <ShieldAlert className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                <span className="text-[8px] font-black ">
                  {fixture.label || 'SORTIE SECOURS'}
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
              </div>
            )}

            {/* Style : Porte Simple / Vitrée / Standard */}
            {!['grandPortal', 'frenchDoor', 'double', 'barnDoor', 'velvetCurtain', 'fireExit'].includes(doorStyle) && (
              <div
                className="w-full h-full rounded flex items-center justify-between px-2 text-[8px] font-bold text-white shadow-inner"
                style={{ backgroundColor: doorColor }}
              >
                <span>🚪</span>
                <span className="truncate">{fixture.label || 'Porte'}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              </div>
            )}
          </div>

          {/* Arcs d'ouverture en pointillés (Double battant) */}
          {swing === 'double' && (
            <div className="absolute -top-3 inset-x-1 h-3 pointer-events-none flex justify-between opacity-60">
              <div className="w-1/2 h-full border-t border-l border-dashed border-amber-500 rounded-tl-full" />
              <div className="w-1/2 h-full border-t border-r border-dashed border-amber-500 rounded-tr-full" />
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 3. ALLÉES & TAPIS DE PRESTIGE (Styles Pinterest réalistes)
  // ─────────────────────────────────────────────────────────────
  if (isAisle || isCarpet) {
    const aisleStyle: AisleStyle = fixture.aisleStyle ?? (isAisle ? 'royalRed' : 'damaskGold');
    const hasGoldBorder = fixture.hasGoldBorder !== false;
    // Comme la vue 3D : lanternes et pétales seulement s’ils sont cochés.
    const hasLanterns = fixture.hasSideLanterns === true;
    const hasPetals = fixture.hasPetals === true;

    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} select-none overflow-hidden rounded-md shadow-sm transition-all duration-300 ${className}`}
        style={positionStyle}
      >
        <div className="relative w-full h-full flex flex-col justify-between p-1">
          {/* Texture & Fond du Tapis selon le Style */}
          {aisleStyle === 'royalRed' && (
            <div className="absolute inset-0 bg-gradient-to-r from-rose-950 via-red-800 to-rose-950 shadow-inner" />
          )}

          {aisleStyle === 'whiteMirror' && (
            <div className="absolute inset-0 bg-gradient-to-b from-white via-slate-100 to-white shadow-inner border border-slate-300" />
          )}

          {aisleStyle === 'botanicalRunner' && (
            <div className="absolute inset-0 bg-[#f8f6f0] border border-stone-300 shadow-inner" />
          )}

          {aisleStyle === 'rusticWood' && (
            <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#78350f_2px,transparent_2px),linear-gradient(to_right,#92400e,#78350f)] bg-[size:100%_12px] shadow-inner" />
          )}

          {aisleStyle === 'damaskGold' && (
            <div className="absolute inset-0 bg-gradient-to-r from-amber-950 via-amber-800 to-amber-950 border border-amber-500/40 shadow-inner" />
          )}

          {aisleStyle === 'ledRunway' && (
            <div className="absolute inset-0 bg-slate-950 border-x-2 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.4)]" />
          )}

          {aisleStyle === 'blackVelvet' && (
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-neutral-900 to-zinc-950 border-x border-amber-400/50 shadow-inner" />
          )}

          {aisleStyle === 'sequinGold' && (
            <div className="absolute inset-0 bg-gradient-to-b from-amber-400 via-yellow-600 to-amber-700 shadow-inner" />
          )}

          {aisleStyle === 'marbleInlay' && (
            <div className="absolute inset-0 bg-gradient-to-b from-stone-50 via-stone-200 to-stone-100 border-x-2 border-amber-400 shadow-inner" />
          )}

          {aisleStyle === 'fairyLight' && (
            <div className="absolute inset-0 bg-slate-950 border-x border-amber-300/70 shadow-inner" />
          )}

          {aisleStyle === 'herringbone' && (
            <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,#78350f_0_6px,#92400e_6px_12px)] shadow-inner" />
          )}

          {aisleStyle === 'silkIvory' && (
            <div className="absolute inset-0 bg-gradient-to-b from-amber-50 via-stone-100 to-amber-50 border border-stone-200 shadow-inner" />
          )}

          {/* Couleur choisie : remplace la teinte du thème, garde son relief */}
          {isAisle && fixture.aisleColor && (
            <div className="absolute inset-0 shadow-inner" style={{ background: `linear-gradient(to right, rgba(0,0,0,0.25), transparent 30%, transparent 70%, rgba(0,0,0,0.25)), ${fixture.aisleColor}` }} />
          )}

          {/* Bordure Dorée / Liseré Prestige */}
          {hasGoldBorder && (
            <>
              <div className="absolute inset-y-0 left-0.5 w-[2px] bg-gradient-to-b from-amber-400 via-amber-200 to-amber-400 opacity-90" style={fixture.aisleBorderColor ? { background: fixture.aisleBorderColor } : undefined} />
              <div className="absolute inset-y-0 right-0.5 w-[2px] bg-gradient-to-b from-amber-400 via-amber-200 to-amber-400 opacity-90" style={fixture.aisleBorderColor ? { background: fixture.aisleBorderColor } : undefined} />
            </>
          )}

          {/* Lanternes & Bougies latérales */}
          {hasLanterns && (
            <div className="absolute inset-y-2 inset-x-0.5 pointer-events-none flex justify-between flex-col">
              <div className="flex justify-between w-full px-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#f59e0b]" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#f59e0b]" />
              </div>
              <div className="flex justify-between w-full px-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#f59e0b]" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#f59e0b]" />
              </div>
              <div className="flex justify-between w-full px-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#f59e0b]" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#f59e0b]" />
              </div>
            </div>
          )}

          {/* Pétales de fleurs parsemés */}
          {hasPetals && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-80 flex flex-wrap gap-3 p-2 justify-around">
              <span className="w-1 h-1 rounded-full bg-rose-400 rotate-45" />
              <span className="w-1.5 h-1 rounded-full bg-rose-600 -rotate-12" />
              <span className="w-1 h-1.5 rounded-full bg-red-400 rotate-30" />
              <span className="w-1.5 h-1.5 rounded-full bg-pink-400 rotate-90" />
            </div>
          )}

          {/* Libellé centré */}
          {showLabel && fixture.label && (
            <div className="relative z-10 my-auto text-center">
              <span
                className={`text-[8px] font-black px-1.5 py-0.5 rounded shadow-xs ${
                  aisleStyle === 'whiteMirror' || aisleStyle === 'botanicalRunner'
                    ? 'bg-black/60 text-white'
                    : 'bg-black/40 text-amber-200'
                }`}
              >
                {fixture.label}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 4. LUSTRES & SUSPENSIONS DE CRISTAL (Styles Pinterest réalistes)
  // ─────────────────────────────────────────────────────────────
  if (isChandelier) {
    const chandelierStyle: ChandelierFixtureStyle = fixture.chandelierStyle ?? 'crystalCascade';
    const warmth = fixture.lightWarmth ?? 'gold';
    const intensity = fixture.lightIntensity ?? 85;

    const glowColor =
      warmth === 'candle' ? 'rgba(245, 158, 11, 0.45)' :
      warmth === 'rose' ? 'rgba(244, 63, 94, 0.4)' :
      warmth === 'neutral' ? 'rgba(255, 255, 255, 0.45)' :
      warmth === 'night' ? 'rgba(99, 102, 241, 0.45)' :
      'rgba(251, 191, 36, 0.5)';

    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} select-none flex items-center justify-center ${className}`}
        style={positionStyle}
      >
        <div className="relative w-full h-full flex items-center justify-center">
          {/* Halo de diffusion de lumière tamisée */}
          <div
            className="absolute rounded-full pointer-events-none transition-all duration-500 animate-pulse-slow"
            style={{
              inset: '-50%',
              background: `radial-gradient(circle, ${glowColor} 0%, transparent 70%)`,
              opacity: intensity / 100,
            }}
          />

          {/* Rosace du Lustre */}
          <div className="relative z-10 w-full h-full rounded-full border-2 border-amber-400 bg-gradient-to-br from-amber-200 via-amber-500 to-amber-900 shadow-[0_4px_16px_rgba(0,0,0,0.4)] flex flex-col items-center justify-center p-1 text-center group cursor-pointer hover:scale-110 transition-transform">
            {/* Style : Cascade de Cristal */}
            {chandelierStyle === 'crystalCascade' && (
              <div className="w-full h-full rounded-full border border-dashed border-white/80 flex items-center justify-center bg-black/20">
                <Sparkles className="w-4 h-4 text-amber-200 animate-spin-slow" />
              </div>
            )}

            {/* Style : Halos géométriques laiton */}
            {chandelierStyle === 'brassRings' && (
              <div className="w-full h-full rounded-full border-2 border-amber-300 flex items-center justify-center">
                <div className="w-2/3 h-2/3 rounded-full border-2 border-amber-200 flex items-center justify-center">
                  <span className="w-1.5 h-1.5 rounded-full bg-white shadow-xs" />
                </div>
              </div>
            )}

            {/* Style : Couronne Végétale & Fleurs */}
            {chandelierStyle === 'botanicalHalo' && (
              <div className="w-full h-full rounded-full bg-emerald-900/80 border-2 border-emerald-400 flex items-center justify-center text-[8px] text-emerald-200 font-bold">
                🌿
              </div>
            )}

            {/* Style : Ciel Étoilé / Autre */}
            {!['crystalCascade', 'brassRings', 'botanicalHalo'].includes(chandelierStyle) && (
              <div className="w-full h-full rounded-full flex items-center justify-center text-white text-[9px] font-black">
                ✨
              </div>
            )}
          </div>

          {/* Libellé au survol / affichage */}
          {showLabel && fixture.label && (
            <span className="absolute -bottom-4 text-[8px] font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap bg-surface/90 px-1 rounded shadow-xs border border-amber-300/40">
              {fixture.label}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (isInstrument) {
    const style: InstrumentStyle = fixture.instrumentStyle ?? 'piano';
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-zinc-700 bg-zinc-900 text-zinc-100 flex flex-col items-center justify-center overflow-hidden shadow-xs">
          <InstrumentPlanGlyph style={style} />
          {showLabel ? (
            <span className="absolute bottom-0.5 text-[9px] font-black text-zinc-200">
              {fixture.label || instrumentStyleLabels[style]}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (isBar) {
    const style: BarStyle = fixture.barStyle ?? 'cocktail';
    const bottleColors =
      style === 'wine' ? ['#7f1d1d', '#450a0a', '#3f1d1d'] :
      style === 'champagne' ? ['#ca8a04', '#a16207', '#854d0e'] :
      style === 'beer' ? ['#b45309', '#92400e'] :
      style === 'coffee' ? ['#292524', '#44403c'] :
      style === 'whiskey' ? ['#9a3412', '#7c2d12'] :
      style === 'juice' ? ['#ea580c', '#65a30d', '#eab308'] :
      style === 'mocktail' ? ['#db2777', '#7c3aed', '#06b6d4'] :
      style === 'tapas' ? ['#7f1d1d', '#854d0e'] :
      style === 'tea' ? ['#78716c', '#a8a29e'] :
      style === 'tiki' ? ['#7c2d12', '#b45309', '#f59e0b'] :
      style === 'gin' ? ['#9fd3c7', '#2f5d4e', '#e0f2fe'] :
      style === 'dessert' ? ['#f472b6', '#a78bfa', '#facc15', '#34d399'] :
      style === 'iceCream' ? ['#fde68a', '#fbcfe8', '#bbf7d0'] :
      style === 'neonClub' ? ['#22d3ee', '#a855f7', '#ec4899'] :
      style === 'oyster' ? ['#d9f99d', '#facc15'] :
      ['#14532d', '#7f1d1d', '#1e3a5f', '#854d0e'];
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-amber-800/50 bg-gradient-to-b from-amber-100 to-amber-200 overflow-hidden flex flex-col">
          <div className="flex justify-around items-end px-1 pt-0.5 h-[42%]">
            {bottleColors.concat(bottleColors).slice(0, 7).map((c, i) => (
              <span key={i} className="w-[7%] rounded-t-sm border border-black/20" style={{ height: i % 2 ? '88%' : '70%', background: c }} />
            ))}
          </div>
          <div className="flex-1 border-t border-amber-900/20 bg-amber-50/80 flex items-end justify-around px-1 pb-0.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <span
                key={i}
                className={`w-[9%] border border-sky-300/60 bg-sky-100/70 ${style === 'wine' || style === 'champagne' || style === 'cocktail' ? 'h-[38%] rounded-b-full' : 'h-[32%] rounded-sm'}`}
              />
            ))}
          </div>
          {showLabel ? (
            <span className="absolute inset-x-0 bottom-0.5 text-center text-[9px] font-black text-amber-950">
              {fixture.label || barStyleLabels[style]}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'orderCounter') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-amber-900/60 bg-gradient-to-b from-stone-800 to-stone-900 text-white flex flex-col justify-between p-1 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between gap-1 border-b border-white/20 pb-0.5">
            <span className="w-2.5 h-2 bg-amber-400 rounded-xs flex items-center justify-center text-[6px] font-black text-black">POS</span>
            <span className="text-[7.5px] font-bold tracking-wider text-amber-300 uppercase truncate">Commande & Caisse</span>
          </div>
          <div className="flex justify-around items-center opacity-80 py-0.5">
            <span className="w-4 h-2.5 bg-black/60 rounded-xs border border-white/30" />
            <span className="w-3 h-1.5 bg-amber-500/40 rounded-xs" />
            <span className="w-4 h-2.5 bg-black/60 rounded-xs border border-white/30" />
          </div>
          {showLabel && (
            <span className="text-[8px] font-black text-center text-amber-200 truncate">
              {fixture.label || 'Comptoir Commande'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'pickupCounter') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-sky-800 bg-gradient-to-b from-sky-950 to-slate-900 text-white flex flex-col justify-between p-1 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between gap-1 border-b border-sky-400/30 pb-0.5">
            <span className="text-[7.5px] font-black tracking-wider text-sky-300 uppercase truncate">Zone Retrait</span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>
          <div className="flex justify-around items-center opacity-80 py-0.5">
            <span className="w-5 h-2 bg-amber-200/40 rounded-xs border border-amber-300/40" />
            <span className="w-5 h-2 bg-amber-200/40 rounded-xs border border-amber-300/40" />
          </div>
          {showLabel && (
            <span className="text-[8px] font-black text-center text-sky-200 truncate">
              {fixture.label || 'Retrait / Pick-up'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'pizzaOven') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-full border-3 border-amber-800 bg-gradient-to-br from-stone-700 via-stone-800 to-amber-950 flex flex-col items-center justify-center p-1 shadow-md overflow-hidden text-center">
          {/* Sole et foyer incandescent */}
          <div className="w-2/3 h-2/3 rounded-full border-2 border-orange-500/80 bg-gradient-to-t from-amber-500 via-orange-600 to-stone-900 flex flex-col items-center justify-end pb-1 shadow-inner">
            <div className="w-3/5 h-2.5 rounded-t-full bg-gradient-to-t from-yellow-300 to-red-600 animate-pulse shadow-[0_0_8px_#f97316]" />
          </div>
          {showLabel && (
            <span className="absolute bottom-1 text-[7.5px] font-black uppercase text-amber-200 tracking-wider bg-black/60 px-1 rounded">
              {fixture.label || 'Four Pizza'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'kitchenLine') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-slate-500 bg-gradient-to-b from-slate-200 via-slate-300 to-slate-400 text-slate-900 flex flex-col justify-between p-1 shadow-xs overflow-hidden">
          <div className="flex justify-around items-center h-1/2 border-b border-slate-400/80 px-1">
            {/* Brûleurs & Plaque cuisson */}
            <span className="w-3 h-3 rounded-full border-2 border-slate-700 bg-slate-800 flex items-center justify-center">
              <span className="w-1 h-1 rounded-full bg-blue-500 shadow-[0_0_4px_#3b82f6]" />
            </span>
            <span className="w-3 h-3 rounded-full border-2 border-slate-700 bg-slate-800 flex items-center justify-center">
              <span className="w-1 h-1 rounded-full bg-blue-500 shadow-[0_0_4px_#3b82f6]" />
            </span>
            <span className="w-4 h-3.5 rounded-xs border border-slate-600 bg-slate-500" />
          </div>
          <div className="flex justify-around items-center h-1/2 pt-0.5 text-[7.5px] font-bold text-slate-800">
            <span>Inox Pro</span>
            {showLabel && <span className="truncate">{fixture.label || 'Cuisine'}</span>}
          </div>
        </div>
      </div>
    );
  }

  if (fixture.kind === 'displayCase') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-cyan-500/80 bg-gradient-to-b from-cyan-950/80 via-slate-900 to-cyan-900 text-white flex flex-col justify-between p-1 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-cyan-400/40 pb-0.5">
            <span className="text-[7.5px] font-bold text-cyan-300 ">Vitrine Réfrigérée</span>
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
          </div>
          <div className="flex justify-around items-center opacity-90 py-0.5">
            <span className="w-2 h-2 rounded-full bg-amber-400 shadow-2xs" />
            <span className="w-2 h-2 rounded-full bg-rose-400 shadow-2xs" />
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-2xs" />
            <span className="w-2 h-2 rounded-full bg-amber-200 shadow-2xs" />
          </div>
          {showLabel && (
            <span className="text-[8px] font-semibold text-center text-cyan-200 truncate">
              {fixture.label || 'Présentoir'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'stylingStation') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-xl border-2 border-indigo-400/80 bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-col items-center justify-between p-1.5 shadow-sm overflow-hidden text-center">
          {/* Miroir avec halos */}
          <div className="w-4/5 h-2.5 rounded-md border border-cyan-300/80 bg-gradient-to-r from-cyan-100 via-white to-cyan-100 opacity-90 shadow-[0_0_6px_rgba(255,255,255,0.6)]" />
          {/* Fauteuil de coiffure stylisé */}
          <div className="w-6 h-6 rounded-full border-2 border-indigo-300 bg-indigo-900 flex items-center justify-center shadow-inner">
            <span className="w-3 h-2 rounded-t-sm bg-indigo-200" />
          </div>
          {showLabel && (
            <span className="text-[7.5px] font-bold text-indigo-200 truncate">
              {fixture.label || 'Poste Coiffure'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'washBasin') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-lg border-2 border-blue-400/80 bg-slate-900 text-white flex flex-col items-center justify-between p-1 shadow-xs overflow-hidden">
          {/* Bac de lavage ergonomique en céramique */}
          <div className="w-3/4 h-1/2 rounded-b-xl border-2 border-slate-300 bg-gradient-to-b from-white to-slate-200 shadow-inner flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
          </div>
          {/* Fauteuil bac */}
          <div className="w-4/5 h-1/3 rounded-t-md bg-blue-900 border border-blue-400/40" />
          {showLabel && (
            <span className="text-[7px] font-bold text-blue-200 uppercase truncate">
              {fixture.label || 'Bac Shampoing'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'condimentStation') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-md border-2 border-stone-400 bg-stone-100 text-stone-900 flex flex-col justify-between p-1 shadow-xs overflow-hidden">
          <div className="flex justify-around items-center border-b border-stone-300 pb-0.5">
            <span className="w-1.5 h-2.5 rounded-t-xs bg-red-600" title="Ketchup" />
            <span className="w-1.5 h-2.5 rounded-t-xs bg-amber-500" title="Moutarde" />
            <span className="w-2 h-2 rounded-xs bg-stone-300 border border-stone-400" title="Serviettes" />
          </div>
          <span className="text-[7.5px] font-bold text-center text-stone-700 truncate">
            {fixture.label || 'Condiments & Eau'}
          </span>
        </div>
      </div>
    );
  }

  if (fixture.kind === 'loungeSofa') {
    // Même tissu qu’en 3D : un canapé bleu reste bleu sur le plan.
    const fabric = fixture.color ?? '#475569';
    const shade = (percent: number, toward: 'black' | 'white') => `color-mix(in srgb, ${fabric} ${percent}%, ${toward})`;
    const cushion = { backgroundColor: fabric, borderColor: shade(70, 'black') };
    if (fixture.sofaStyle === 'metalFrame') {
      const seats = /fauteuil/i.test(fixture.label ?? '') ? [0] : [0, 1];
      return (
        <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
          <div className="relative w-full h-full rounded-[3px] border-2 border-[#17181a] bg-[#17181a] flex flex-col gap-px shadow-sm overflow-hidden">
            <div className="h-[22%] rounded-[2px]" style={{ backgroundColor: fixture.backColor ?? fabric }} />
            <div className="flex-1 flex gap-px">
              {seats.map((i) => <span key={i} className="flex-1 rounded-[2px]" style={{ backgroundColor: fabric }} />)}
            </div>
            {showLabel && (
              <span className={`absolute inset-x-0 bottom-0.5 text-[7.5px] font-bold text-center uppercase truncate ${isLightHexColor(fabric) ? 'text-slate-900' : 'text-white'}`}>
                {fixture.label || 'Canapé'}
              </span>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div
          className="relative w-full h-full rounded-xl border-2 flex flex-col justify-between p-1.5 shadow-sm overflow-hidden"
          style={{ backgroundColor: shade(82, 'black'), borderColor: shade(60, 'black') }}
        >
          {/* Dossier rembourré */}
          <div className="w-full h-2 rounded-full border" style={{ backgroundColor: shade(78, 'white'), borderColor: shade(70, 'black') }} />
          {/* Assise et coussins */}
          <div className="flex justify-around items-center gap-1 flex-1 py-0.5">
            <span className="flex-1 h-full rounded-md border" style={cushion} />
            <span className="flex-1 h-full rounded-md border" style={cushion} />
          </div>
          {showLabel && (
            <span className={`text-[7.5px] font-bold text-center uppercase truncate ${isLightHexColor(fabric) ? 'text-slate-900' : 'text-white'}`}>
              {fixture.label || 'Canapé Lounge'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'car') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-2xl border-2 border-teal-600 bg-gradient-to-b from-teal-800 to-teal-950 text-white flex flex-col items-center justify-between p-1.5 shadow-md overflow-hidden">
          {/* Pare-brise avant */}
          <div className="w-3/4 h-2 rounded-t-lg bg-sky-200/80 border border-teal-300 shadow-inner" />
          {/* Toit */}
          <div className="w-4/5 flex-1 rounded-sm bg-teal-900 border border-teal-700/60 my-0.5 flex items-center justify-center">
            <span className="text-[7px] font-black text-teal-300">Véhicule</span>
          </div>
          {/* Lunette arrière */}
          <div className="w-3/4 h-1.5 rounded-b-md bg-sky-200/80 border border-teal-300" />
        </div>
      </div>
    );
  }

  if (fixture.kind === 'customElement') {
    const def = fixture.customElement;
    const round = def?.mode === 'cylinder';
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div
          className={`relative w-full h-full border-2 border-indigo-500/80 bg-indigo-50/80 shadow-md overflow-hidden flex items-center justify-center ${round ? 'rounded-full' : 'rounded-md'}`}
        >
          {def?.imageUrl ? (
            // Vignette de l’image source (vue de dessus schématique).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={def.imageUrl} alt="" className="w-full h-full object-contain pointer-events-none" draggable={false} />
          ) : null}
          {showLabel ? (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10 text-[7px] font-black uppercase text-indigo-950 bg-white/85 px-1 rounded shadow-xs whitespace-nowrap">
              {fixture.label || def?.name || 'Élément'}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'homeFurniture') {
    const style: HomeFurnitureStyle = fixture.homeStyle ?? 'bed';
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className={`relative w-full h-full overflow-hidden border border-amber-700/50 shadow-sm ${style === 'coffeeTable' ? 'rounded-full' : style === 'bathtub' || style === 'clawfootTub' || style === 'armchair' ? 'rounded-xl' : 'rounded-sm'}`} style={{ background: HOME_FURNITURE_META[style].color }}>
          <HomeFurniturePlanGlyph style={style} />
          {showLabel && style !== 'rug' ? (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10 text-[7px] font-black uppercase text-amber-950 bg-white/85 px-1 rounded shadow-xs whitespace-nowrap">
              {fixture.label || HOME_FURNITURE_META[style].label}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'landscape') {
    const style: LandscapeStyle = fixture.landscapeStyle ?? 'oak';
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full flex items-center justify-center">
          {style === 'garden' ? <GardenPlanGlyph garden={fixture.garden} /> : <LandscapePlanGlyph style={style} poolShape={fixture.poolShape} pool={fixture.pool} />}
          {showLabel && style !== 'fence' && style !== 'hedge' ? (
            <span className="absolute bottom-0 translate-y-1/2 z-10 text-[7px] font-black uppercase text-emerald-950 bg-white/85 px-1 rounded shadow-xs whitespace-nowrap">
              {fixture.label || LANDSCAPE_STYLE_META[style].label}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (fixture.kind === 'parasol') {
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div className="relative w-full h-full rounded-full border-2 border-amber-600 bg-amber-100 text-amber-900 shadow-md flex items-center justify-center overflow-hidden">
          {/* Rayons du parasol (8 baleines) */}
          <svg viewBox="0 0 100 100" className="w-full h-full absolute inset-0">
            <circle cx="50" cy="50" r="48" fill="#fef3c7" stroke="#d97706" strokeWidth="2" />
            <line x1="50" y1="2" x2="50" y2="98" stroke="#b45309" strokeWidth="1.5" />
            <line x1="2" y1="50" x2="98" y2="50" stroke="#b45309" strokeWidth="1.5" />
            <line x1="16" y1="16" x2="84" y2="84" stroke="#b45309" strokeWidth="1.5" />
            <line x1="84" y1="16" x2="16" y2="84" stroke="#b45309" strokeWidth="1.5" />
            <circle cx="50" cy="50" r="6" fill="#b45309" />
          </svg>
          {showLabel && (
            <span className="relative z-10 text-[7px] font-black uppercase text-amber-950 bg-white/80 px-1 rounded shadow-xs">
              {fixture.label || 'Parasol'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (isStage && fixture.kind === 'podium') {
    const style: PodiumStyle = fixture.podiumStyle ?? 'speaker';
    const round = style === 'circular' || style === 'couple';
    const podiumTint = !hasImage && fixture.material ? ZONE_MATERIAL_COLORS[fixture.material] : undefined;
    return (
      <div className={`${fill ? 'relative' : 'absolute'} select-none ${className}`} style={positionStyle}>
        <div
          className={`relative w-full h-full border-2 border-orange-400 ${getFixtureClass('podium')} overflow-hidden flex items-center justify-center ${round ? 'rounded-full' : style === 'runway' ? 'rounded-sm' : 'rounded-lg'}`}
          style={{
            backgroundColor: podiumTint,
            ...imageStyle,
            ...(!hasImage && deckStyle ? deckStyle : {}),
          }}
        >
          {style === 'runway' ? <span className="absolute inset-y-1 left-0.5 w-0.5 bg-pink-400" /> : null}
          {style === 'runway' ? <span className="absolute inset-y-1 right-0.5 w-0.5 bg-pink-400" /> : null}
          {style === 'bandRiser' ? (
            <div className="absolute inset-1 flex gap-0.5">
              <span className="flex-1 bg-orange-300/70 rounded-sm" />
              <span className="flex-1 bg-orange-400/80 rounded-sm" />
              <span className="flex-1 bg-orange-500/80 rounded-sm" />
            </div>
          ) : null}
          {style === 'lectern' || style === 'speaker' ? (
            <span className="absolute w-[28%] h-[42%] rounded-sm bg-stone-800/80 border border-stone-600" />
          ) : null}
          {showLabel ? (
            <span className="relative z-10 text-[9px] font-black px-1">
              {fixture.label || podiumStyleLabels[style]}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 4b. ESCALIERS (Marches, Palier & Flèche de montée)
  // ─────────────────────────────────────────────────────────────
  if (isStairs) {
    const stairStyle = fixture.stairStyle ?? 'straight';
    const nSteps = Math.max(4, Math.min(16, fixture.steps ?? 8));
    const dir = fixture.stairDirection ?? 0;
    const isHorizontal = dir === 90 || dir === 270;

    return (
      <div
        className={`${fill ? 'relative' : 'absolute'} border-2 border-stone-600 bg-stone-100 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-[9px] font-bold flex items-center justify-center overflow-hidden rounded-md shadow-xs ${className}`}
        style={positionStyle}
      >
        {stairStyle === 'spiral' ? (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-4/5 h-4/5 rounded-full border border-dashed border-stone-400 dark:border-stone-500 flex items-center justify-center">
              <span className="w-2.5 h-2.5 rounded-full bg-stone-700 dark:bg-stone-300" />
            </div>
          </div>
        ) : (
          <div
            className={`absolute inset-0 flex pointer-events-none ${isHorizontal ? 'flex-row' : 'flex-col'}`}
          >
            {Array.from({ length: nSteps }).map((_, i) => (
              <div
                key={i}
                className={`flex-1 border-stone-300 dark:border-stone-600 ${
                  isHorizontal ? 'border-r' : 'border-b'
                } ${i === nSteps - 1 ? 'bg-amber-100/50 dark:bg-amber-900/30' : ''}`}
              />
            ))}
          </div>
        )}
        {showLabel && (
          <span className="relative z-10 bg-surface/85 px-1.5 py-0.5 rounded text-[8px] font-bold shadow-xs whitespace-nowrap">
            {fixture.label || 'Escalier'}
          </span>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 5. AUTRES FIXTURES (Scène, Podium, Colonne, Buffet, etc.)
  // ─────────────────────────────────────────────────────────────
  const usesZoneMaterial = isStage || isBuffet || isStairs || isBalcony;
  const materialTint = usesZoneMaterial && fixture.material && !hasImage
    ? ZONE_MATERIAL_COLORS[fixture.material]
    : undefined;

  return (
    <div
      className={`${fill ? 'relative' : 'absolute'} border-2 text-[9px] font-bold flex items-center justify-center px-1 text-center overflow-hidden ${getFixtureClass(
        fixture.kind,
      )} ${className} ${isColumn && colShape !== 'square' && colShape !== 'octagonal' && colShape !== 'truss' && !hasImage ? 'rounded-full' : isColumn && !hasImage ? 'rounded-md' : 'rounded-lg'}`}
      style={{
        ...positionStyle,
        backgroundColor: materialTint ?? (!hasImage && isColumn && fixture.color && colShape !== 'truss' ? fixture.color : undefined),
        ...(isColumn && colShape === 'truss' && !hasImage ? trussTopStyle(fixture.color) : {}),
        ...(isColumn && colShape === 'octagonal' ? { clipPath: 'polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%)' } : {}),
        ...imageStyle,
        ...(isStage && !hasImage && deckStyle ? deckStyle : {}),
      }}
    >
      {hasImage && <div className="absolute inset-0 bg-black/10" />}
      {fixture.kind !== 'aisle' && !(isColumn && colShape === 'truss') && showLabel && !hasImage && (fixture.label || fixture.kind)}
      {hasImage && isStage && fixture.label && (
        <span className="relative z-10 bg-black/50 text-white px-1.5 py-0.5 rounded text-[8px]">
          {fixture.label}
        </span>
      )}
    </div>
  );
}

/** Pictogramme vu de dessus pour le mobilier résidentiel (plan 2D). */
function HomeFurniturePlanGlyph({ style }: { style: HomeFurnitureStyle }) {
  if (style === 'bed') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="4" y="2" width="92" height="10" fill="#e8dcc6" />
        <rect x="8" y="14" width="84" height="84" rx="4" fill="#f3eee4" />
        <rect x="14" y="17" width="32" height="14" rx="4" fill="#fbf8f2" stroke="#d6cbb6" />
        <rect x="54" y="17" width="32" height="14" rx="4" fill="#fbf8f2" stroke="#d6cbb6" />
        <rect x="8" y="50" width="84" height="48" rx="3" fill="#d9c7a7" />
      </svg>
    );
  }
  if (style === 'lowBed') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="0" width="100" height="100" fill="#c49a68" />
        <rect x="4" y="3" width="92" height="94" rx="5" fill="#f3eee4" />
        <rect x="14" y="7" width="44" height="16" rx="5" fill="#fbf8f2" stroke="#d6cbb6" />
        <rect x="4" y="34" width="92" height="63" rx="4" fill="#d9cdb8" />
      </svg>
    );
  }
  if (style === 'clothesRack') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="0" width="100" height="100" fill="#f1f5f9" />
        <line x1="2" y1="50" x2="98" y2="50" stroke="#2b2c30" strokeWidth="6" />
        {['#2f3b4c', '#c9b18c', '#8b2f38', '#5f7f9b', '#e6d8bf', '#3d4a3a', '#7a5a45'].map((fill, i) => (
          <rect key={fill} x={9 + i * 12} y="10" width="7" height="80" rx="2" fill={fill} />
        ))}
      </svg>
    );
  }
  if (style === 'closet' || style === 'dresser') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="84" width="100" height="16" fill="#b98d5c" />
        <line x1="50" y1="0" x2="50" y2="100" stroke="#8a6a45" strokeWidth="1.2" />
      </svg>
    );
  }
  if (style === 'luggage') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="0" width="100" height="100" fill="#f1f5f9" />
        <rect x="3" y="8" width="42" height="56" rx="6" fill="#33475b" />
        <rect x="52" y="6" width="45" height="80" rx="3" fill="#b98f61" />
        <rect x="55" y="16" width="39" height="52" rx="10" fill="#5b4636" />
      </svg>
    );
  }
  if (style === 'wardrobe' || style === 'kitchenRun' || style === 'tvUnit') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        {Array.from({ length: 6 }).map((_, i) => (
          <line key={i} x1={(i + 1) * (100 / 7)} y1="0" x2={(i + 1) * (100 / 7)} y2="100" stroke="#8a6a45" strokeWidth="1.2" />
        ))}
      </svg>
    );
  }
  if (style === 'kitchenIsland') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="3" y="3" width="94" height="70" fill="#ece7dd" />
        <rect x="14" y="18" width="24" height="30" rx="3" fill="#9ca3af" />
      </svg>
    );
  }
  if (style === 'bathtub' || style === 'clawfootTub') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="6" y="8" width="88" height="84" rx="40" fill="#f8f6f1" />
        <rect x="14" y="18" width="72" height="64" rx="30" fill="#cfe3ea" />
      </svg>
    );
  }
  if (style === 'bathtubBuiltIn') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="2" y="2" width="96" height="96" fill="#f4f1ea" stroke="#d6d3d1" />
        <rect x="14" y="16" width="72" height="68" rx="30" fill="#cfe3ea" />
      </svg>
    );
  }
  if (style === 'vanity') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="0" width="100" height="100" fill="#ece7dd" />
        <ellipse cx="50" cy="55" rx="18" ry="30" fill="#fbfaf7" stroke="#d6d3d1" strokeWidth="2" />
        <circle cx="50" cy="55" r="3" fill="#9ca3af" />
      </svg>
    );
  }
  if (style === 'handWash') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="0" width="100" height="100" fill="#e7e5e4" />
        <circle cx="50" cy="42" r="34" fill="#8b9095" stroke="#4b5055" strokeWidth="4" />
        <circle cx="50" cy="42" r="8" fill="#5b6066" />
        <rect x="46" y="74" width="8" height="18" rx="3" fill="#9ca3af" />
      </svg>
    );
  }
  if (style === 'toilet') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="8" y="2" width="84" height="26" rx="4" fill="#f8f6f1" stroke="#d6d3d1" strokeWidth="2" />
        <ellipse cx="50" cy="62" rx="38" ry="34" fill="#f8f6f1" stroke="#d6d3d1" strokeWidth="2" />
        <ellipse cx="50" cy="64" rx="24" ry="22" fill="#cfe3ea" />
      </svg>
    );
  }
  if (style === 'shower') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        <rect x="0" y="0" width="100" height="100" fill="#d9d4cb" />
        <rect x="10" y="84" width="80" height="4" fill="#9ca3af" />
        <line x1="60" y1="0" x2="60" y2="100" stroke="#93c5fd" strokeWidth="3" />
        <circle cx="30" cy="22" r="10" fill="none" stroke="#9ca3af" strokeWidth="2" />
      </svg>
    );
  }
  if (style === 'towelRail') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        {[16, 36, 56, 76].map((x) => <line key={x} x1="0" y1="50" x2="100" y2="50" stroke="#9ca3af" strokeWidth="6" transform={`translate(0 ${x - 50})`} />)}
      </svg>
    );
  }
  if (style === 'coffeeTable') {
    return <span className="absolute inset-[22%] rounded-full bg-[#b98d5c]/40" />;
  }
  if (style === 'plasticTable') {
    return <span className="absolute inset-[6%] rounded-[3px] border border-white/50" />;
  }
  if (style === 'coffeeTableSquare') {
    return <span className="absolute inset-[12%] rounded-[2px] bg-[#2c3a47]/80" />;
  }
  return null;
}
