'use client';

import React, { useId, useMemo, useSyncExternalStore } from 'react';
import {
  getRoomOutlineClipPath,
  outlinePolygonPoints,
  resolveBlueprintWalls,
  resolveTableColor,
  isBlueprintWallsVisible,
  type ChairStyle,
  type ChairType,
  type RoomLayoutBlueprint,
  type SeatMaterial,
  type TableSurfaceStyle,
} from '@/lib/roomLayoutUtils';
import { activeFootprint } from '@/lib/roomBuildingImport';
import { BuiltZonePlan, StandPaths } from '@/components/room/StandPlan';
import { belongsToActiveStory } from '@/lib/roomBuildingUtils';
import { getRoomTheme } from '@/lib/roomThemeUtils';
import { resolveFloorTopViewStyle } from '@/lib/roomFloorUtils';
import { isProceduralFloor, proceduralFloorDataUrl } from '@/lib/roomFloorProcedural';
import { resolveChairVisual } from '@/lib/roomChairVisual';
import { centerpieceStyleColor, isCenterpieceStyle, resolveCouvertSpec } from '@/lib/roomTableware';
import { planRotationScreenDeg } from '@/lib/tablePlanUtils';
import { TABLE_DEFAULT_TEXTURE, TABLE_SURFACE_TEXTURES, resolveTableSurface } from '@/lib/roomTableSurface';
import { zoneTopViewStyle } from '@/lib/roomZoneSurface';
import { isLightHexColor } from '@/lib/ticketPricing';
import {
  arcTablePath,
  topViewFreeChair,
  topViewRow,
  topViewTable,
  type TopViewSeat,
  type TopViewTable,
} from '@/lib/roomPlanTopViewGeom';
import FixtureRenderer from '@/components/FixtureRenderer';
import Room2DPlanWalls from '@/components/Room2DPlanWalls';
import { wallArtPlanStrips } from '@/lib/roomWallArtPlan';
import type { SimulatedGuest } from '@/lib/roomGuestSimulation';
import { cn } from '@/lib/cn';

/** Couleur par défaut du plateau, identique à la vue 3D. */
const DEFAULT_TABLE_COLOR = '#f8fafc';
const OUTLINE = 'rgba(15, 23, 42, 0.45)';
/** Jupe de scène sombre, comme les flancs de l’estrade en 3D. */
const STAGE_SKIRT = '#1c1a19';

const noopSubscribe = () => () => {};

type ChairLook = { chairType: ChairType; chairStyle?: ChairStyle; seatMaterial?: SeatMaterial; chairSeatColor?: string; chairFrameColor?: string };

function isNearWhite(color: string): boolean {
  const hex = color.trim().toLowerCase();
  return hex === '#fff' || hex === '#ffffff' || hex === '#fafafa' || hex === '#f8fafc';
}

/** Styles à assise ronde vus du dessus (coque, tonneau, paon…). */
const ROUND_CHAIR_STYLES = new Set<ChairStyle>(['egg', 'tulip', 'barrel', 'peacock', 'acapulco']);

/** Une chaise vue du dessus : assise et dossier aux couleurs de la 3D, dossier en haut à 0°. */
function ChairGlyph({ seat, look }: { seat: TopViewSeat; look: ChairLook }) {
  const visual = resolveChairVisual(look.chairType, look.chairStyle, look.seatMaterial, { seat: look.chairSeatColor, frame: look.chairFrameColor });
  const w = Math.max(0.3, visual.seatSize[0] * visual.scale + 0.02);
  const d = Math.max(0.28, visual.seatSize[2] * visual.scale);
  const back = visual.backHeight > 0 ? 0.07 : 0;
  return (
    <g transform={`translate(${seat.x} ${seat.y}) rotate(${seat.rotDeg})`}>
      {visual.hasArms ? (
        <rect x={-w / 2 - 0.06} y={-d / 2} width={w + 0.12} height={d} rx={0.05} fill={visual.frameColor} stroke={OUTLINE} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
      ) : null}
      <rect
        x={-w / 2}
        y={-d / 2}
        width={w}
        height={d}
        rx={look.chairType === 'POUF' || look.chairType === 'STOOL' || look.chairType === 'BARSTOOL' || (look.chairStyle && ROUND_CHAIR_STYLES.has(look.chairStyle)) ? w / 2 : 0.06}
        fill={visual.seatColor}
        stroke={OUTLINE}
        strokeWidth={0.6}
        vectorEffect="non-scaling-stroke"
      />
      {back > 0 ? (
        <rect x={-w / 2} y={-d / 2 - back * 0.6} width={w} height={back} rx={0.03} fill={visual.frameColor} stroke={OUTLINE} strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
      ) : null}
    </g>
  );
}

/** Au-delà, un tracé unique par couleur : 2 000 fauteuils restent fluides sur un téléphone. */
const DETAILED_CHAIRS_MAX = 700;

const ChairGlyphs = React.memo(function ChairGlyphs({ chairs }: { chairs: ReadonlyArray<{ key: string; seat: TopViewSeat; look: ChairLook }> }) {
  if (chairs.length <= DETAILED_CHAIRS_MAX) {
    return <>{chairs.map(({ key, seat, look }) => <ChairGlyph key={key} seat={seat} look={look} />)}</>;
  }
  const seatPaths = new Map<string, string>();
  let backs = '';
  const f = (v: number) => v.toFixed(2);
  for (const { seat, look } of chairs) {
    const visual = resolveChairVisual(look.chairType, look.chairStyle, look.seatMaterial, { seat: look.chairSeatColor, frame: look.chairFrameColor });
    const a = (seat.rotDeg * Math.PI) / 180;
    const [ux, uy] = [Math.cos(a) * 0.23, Math.sin(a) * 0.23];
    const [vx, vy] = [-Math.sin(a) * 0.23, Math.cos(a) * 0.23];
    const at = (s: number, t: number) => `${f(seat.x + ux * s + vx * t)} ${f(seat.y + uy * s + vy * t)}`;
    seatPaths.set(visual.seatColor, `${seatPaths.get(visual.seatColor) ?? ''}M${at(-1, -1)}L${at(1, -1)}L${at(1, 1)}L${at(-1, 1)}Z`);
    backs += `M${at(-1, -1.1)}L${at(1, -1.1)}`;
  }
  return (
    <>
      {[...seatPaths].map(([color, d]) => <path key={color} d={d} fill={color} stroke={OUTLINE} strokeWidth={0.5} vectorEffect="non-scaling-stroke" />)}
      <path d={backs} fill="none" stroke={OUTLINE} strokeWidth={0.07} />
    </>
  );
});

function TableTopShape({
  table,
  cornerRadiusM,
  ...paint
}: {
  table: TopViewTable;
  cornerRadiusM?: number;
} & React.SVGProps<SVGElement>) {
  const [w, d] = table.size;
  const props = paint as React.SVGProps<SVGCircleElement & SVGRectElement & SVGEllipseElement & SVGPathElement>;
  if (table.shape === 'round' || table.shape === 'cocktail' || table.shape === 'highTop') {
    return <circle cx={0} cy={0} r={w / 2} {...(props as React.SVGProps<SVGCircleElement>)} />;
  }
  if (table.shape === 'oval') {
    return <ellipse cx={0} cy={0} rx={w / 2} ry={d / 2} {...(props as React.SVGProps<SVGEllipseElement>)} />;
  }
  if (table.shape === 'arc') {
    return <path d={arcTablePath(table.size)} {...(props as React.SVGProps<SVGPathElement>)} />;
  }
  const r = Math.min(cornerRadiusM ?? 0.03, Math.min(w, d) / 2);
  return <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={r} {...(props as React.SVGProps<SVGRectElement>)} />;
}

export interface RoomPlanTopViewProps {
  blueprint: RoomLayoutBlueprint;
  /** Noms des tables et libellés des éléments fixes ; « rooms » : seulement le nom des salles d’un bâtiment. */
  showLabels?: boolean | 'rooms';
  className?: string;
  /** Invités simulés (salle remplie), dessinés vus du dessus comme en 3D. */
  guests?: SimulatedGuest[] | null;
  /** Éléments touchables posés sur le plan, placés en % de la salle. */
  overlay?: React.ReactNode;
}

/** Invité vu du dessus : épaules dans la couleur de la tenue, tête (cheveux ou foulard). */
function GuestGlyph({ g, W, H }: { g: SimulatedGuest; W: number; H: number }) {
  const x = g.x + W / 2;
  const y = g.z + H / 2;
  const s = g.scale;
  const deg = (-g.rotY * 180) / Math.PI;
  const dress = g.style === 'dress' && g.pose !== 'seated';
  return (
    <g transform={`translate(${x} ${y}) rotate(${deg})`}>
      {dress ? <ellipse rx={0.2 * s} ry={0.17 * s} fill={g.outfit} opacity={0.9} /> : null}
      <ellipse rx={0.23 * s} ry={0.12 * s} fill={g.outfit} stroke="rgba(15,23,42,0.35)" strokeWidth={0.015} />
      <circle cy={0.02 * s} r={0.085 * s} fill={g.headwrap ?? g.hair} stroke="rgba(15,23,42,0.3)" strokeWidth={0.012} />
    </g>
  );
}

/**
 * Plan 2D vu du dessus, à l’échelle réelle de la salle : mêmes proportions,
 * même sol, mêmes tables et chaises (taille, place, couleur) que la vue 3D.
 */
export default function RoomPlanTopView({ blueprint, showLabels: labels = true, className, guests = null, overlay }: RoomPlanTopViewProps) {
  const showLabels = labels === true;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const W = Math.max(1, blueprint.canvas.widthM || 20);
  const H = Math.max(1, blueprint.canvas.heightM || 16);
  const ratio = W / H;
  const meta = blueprint.metadata;
  const theme = getRoomTheme(meta.roomThemeId, blueprint);
  const floorType = meta.floorType ?? theme.defaultFloorType;

  // Sols dessinés en 3D (miroir, LED, Versailles) : même dessin, généré côté navigateur.
  const procedural = !meta.floorImageUrl && floorType && isProceduralFloor(floorType) ? floorType : null;
  // Dessin mis en cache : instantané stable ; rien côté serveur (pas de canvas).
  const proceduralUrl = useSyncExternalStore(
    noopSubscribe,
    () => (procedural ? proceduralFloorDataUrl(procedural) : null),
    () => null,
  );

  const floorStyle = resolveFloorTopViewStyle({
    floorType,
    floorImageUrl: meta.floorImageUrl,
    floorImageFit: meta.floorImageFit,
    floorImageTileM: meta.floorImageTileM,
    floorColor: meta.floorColor,
    widthM: W,
    heightM: H,
    proceduralUrl,
  });

  const onStory = (storyId: string | undefined) => belongsToActiveStory(blueprint, storyId);
  const fixtures = blueprint.fixtures.filter((f) => onStory(f.storyId));
  const furniture = blueprint.furniture.filter((item) => onStory(item.storyId));
  const walls = isBlueprintWallsVisible(meta) ? resolveBlueprintWalls(blueprint) : [];
  const outline = activeFootprint(blueprint);
  /** Bâtiment de plusieurs salles : le sol s’arrête à ses murs, les coins vides restent vides. */
  const footprint = outline?.shape === 'custom'
    ? `polygon(${outlinePolygonPoints(outline).map((p) => `${p.x}% ${p.y}%`).join(', ')})`
    : undefined;
  // Images et graffitis : liseré coloré le long du mur, du côté où ils sont posés.
  const artStrips = wallArtPlanStrips(walls.filter((w) => onStory(w.storyId)), W, H);

  const geometry = useMemo(() => {
    const tables: Array<{ item: Extract<typeof furniture[number], { kind: 'table' }>; top: TopViewTable }> = [];
    const chairs: Array<{ key: string; seat: TopViewSeat; look: ChairLook }> = [];
    /** Fauteuils d’un balcon : dessinés par-dessus le parterre, sur le plancher du balcon. */
    const upperChairs: typeof chairs = [];
    const balconies = furniture.filter((f): f is Extract<typeof f, { kind: 'zone' }> => f.kind === 'zone' && f.stand?.suspended === true);
    const upperGroups = new Set(balconies.map((b) => b.groupId).filter(Boolean));
    /** Places pour fauteuil roulant : marquage bleu au sol à la place du siège. */
    const pmrSpots: Array<{ key: string; seat: TopViewSeat }> = [];
    for (const item of furniture) {
      if (item.kind === 'table') {
        const top = topViewTable(item, W, H);
        tables.push({ item, top });
        const look = { chairType: item.chairType, chairStyle: item.chairStyle, seatMaterial: item.seatMaterial, chairSeatColor: item.chairSeatColor, chairFrameColor: item.chairFrameColor };
        for (const seat of top.seats) chairs.push({ key: `${item.id}-${seat.index}`, seat, look });
      } else if (item.kind === 'row') {
        const row = topViewRow(item, blueprint.fixtures, W, H);
        const look = { chairType: item.chairType, chairStyle: item.chairStyle, seatMaterial: item.seatMaterial, chairSeatColor: item.chairSeatColor, chairFrameColor: item.chairFrameColor };
        const pmr = new Set(item.pmrSeatIndices ?? []);
        for (const seat of row.seats) {
          if (pmr.has(seat.index)) pmrSpots.push({ key: `${item.id}-pmr-${seat.index}`, seat });
          else (item.onStand && upperGroups.has(item.groupId) ? upperChairs : chairs).push({ key: `${item.id}-${seat.index}`, seat, look });
        }
      } else if (item.kind === 'chair') {
        chairs.push({
          key: item.id,
          seat: topViewFreeChair(item, W, H),
          look: { chairType: item.chairType, chairStyle: item.chairStyle, seatMaterial: item.seatMaterial, chairSeatColor: item.chairSeatColor, chairFrameColor: item.chairFrameColor },
        });
      }
    }
    return { tables, chairs, upperChairs, balconies, pmrSpots };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blueprint, W, H]);

  // Textures de plateau utilisées (une définition par surface).
  const surfaces = new Set<TableSurfaceStyle>();
  for (const { item } of geometry.tables) {
    if (!item.tableImageUrl) surfaces.add(resolveTableSurface(item.shape, item.tableSurface ?? meta.defaultTableSurface));
  }
  const textureFor = (surface: TableSurfaceStyle) => TABLE_SURFACE_TEXTURES[surface as keyof typeof TABLE_SURFACE_TEXTURES] ?? (surface === 'glass' || surface === 'whiteLacquer' ? null : TABLE_DEFAULT_TEXTURE);

  return (
    <div
      className={cn('relative h-full w-full overflow-hidden', className)}
      style={{ containerType: 'size' }}
    >
      <div
        className={cn('absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2', !footprint && 'shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)]')}
        style={{
          width: `min(calc(100cqw - 16px), calc((100cqh - 16px) * ${ratio}))`,
          aspectRatio: `${W} / ${H}`,
        }}
        data-plan-top-view
      >
        <div className="absolute inset-0" style={{ ...floorStyle, clipPath: footprint }} />
        {furniture.map((item) => (item.kind === 'zone' && item.space?.floorType ? (
          <div
            key={`sol-${item.id}`}
            className="absolute"
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              width: `${item.w}%`,
              height: `${item.h}%`,
              ...resolveFloorTopViewStyle({
                floorType: item.space.floorType, floorColor: item.space.floorColor, widthM: (item.w / 100) * W, heightM: (item.h / 100) * H,
              }),
            }}
          />
        ) : null))}
        {/* Voile léger : le sol garde sa matière sans brouiller tables, chaises et libellés. */}
        <div className="absolute inset-0 pointer-events-none bg-white/25" style={{ clipPath: footprint }} aria-hidden />

        {outline && !footprint ? (
          <div
            className="absolute pointer-events-none z-0 overflow-hidden"
            style={{
              left: `${outline.x}%`,
              top: `${outline.y}%`,
              width: `${outline.w}%`,
              height: `${outline.h}%`,
              border: `2px solid ${outline.stroke ?? theme.roomOutline.stroke}`,
              borderRadius: outline.shape === 'circle' ? '50%' : '4px',
              clipPath: getRoomOutlineClipPath(outline.shape, outline.points),
            }}
          />
        ) : null}

        {furniture.map((item) =>
          item.kind === 'zone' && item.space ? (
            labels ? (
              <span
                key={item.id}
                className="pointer-events-none absolute z-[4] -translate-x-1/2 -translate-y-1/2 truncate rounded bg-foreground/80 px-1.5 py-0.5 text-[10px] font-bold leading-none text-background"
                style={{ left: `${item.x + item.w / 2}%`, top: `${item.y + item.h / 2}%`, maxWidth: `${item.w}%` }}
              >
                {item.label}
              </span>
            ) : null
          ) : item.kind === 'zone' ? (
            <div
              key={item.id}
              className="absolute z-[1]"
              style={{
                left: `${item.x}%`,
                top: `${item.y}%`,
                width: `${item.w}%`,
                height: `${item.h}%`,
                ...(item.stand || item.sportField ? {} : item.pricing
                  ? {
                      // Zone tarifaire : voile de la couleur de la zone, le sol reste visible.
                      backgroundColor: `color-mix(in srgb, ${item.color ?? '#c4a35a'} 22%, transparent)`,
                      outline: `2px solid ${item.color ?? '#c4a35a'}`,
                      outlineOffset: '-2px',
                      borderRadius: 6,
                    }
                  : {
                      ...zoneTopViewStyle(item, (item.w / 100) * W, (item.h / 100) * H),
                      boxShadow: 'inset 0 0 0 1px rgba(15,23,42,0.18)',
                    }),
                transform: item.rotation ? `rotate(${planRotationScreenDeg(item.rotation)}deg)` : undefined,
              }}
            >
              <BuiltZonePlan item={item} />
              {item.pricing && showLabels ? (
                <span
                  className="absolute left-1 top-1 max-w-[calc(100%-8px)] truncate rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none shadow-sm"
                  style={{ backgroundColor: item.color ?? '#c4a35a', color: isLightHexColor(item.color) ? '#111827' : '#ffffff' }}
                >
                  {item.label}
                </span>
              ) : null}
              {item.zoneKind === 'plot' ? (
                <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold text-foreground/80 leading-none truncate px-0.5">
                  {item.label}
                </span>
              ) : null}
            </div>
          ) : null,
        )}

        {walls.length > 0 ? (
          <Room2DPlanWalls
            walls={walls}
            canvasWidthM={W}
            canvasHeightM={H}
            activeStoryId={meta.activeStoryId}
            showDoorSwings
            metric
          />
        ) : null}

        <div className="absolute inset-0 z-[2] pointer-events-none">
          {fixtures.map((f) => (
            <FixtureRenderer
              key={f.id}
              fixture={f}
              showLabel={showLabels}
              deckStyle={f.kind === 'stage' || f.kind === 'podium' ? {
                ...zoneTopViewStyle({ material: f.material ?? 'wood' }, (f.w / 100) * W, (f.h / 100) * H),
                borderColor: STAGE_SKIRT,
                color: '#fef3c7',
                textShadow: '0 1px 2px rgba(0,0,0,0.7)',
              } : undefined}
            />
          ))}
        </div>

        <svg
          className="absolute inset-0 z-[3] h-full w-full pointer-events-none overflow-visible"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden
        >
          <defs>
            {[...surfaces].map((surface) => {
              const url = textureFor(surface);
              return url ? (
                <pattern key={surface} id={`${uid}-top-${surface}`} patternContentUnits="objectBoundingBox" width="1" height="1">
                  <image href={url} width="1" height="1" preserveAspectRatio="xMidYMid slice" />
                </pattern>
              ) : null;
            })}
            {geometry.tables.filter(({ item }) => item.tableImageUrl).map(({ item }) => (
              <pattern key={item.id} id={`${uid}-img-${item.id}`} patternContentUnits="objectBoundingBox" width="1" height="1">
                <image href={item.tableImageUrl} width="1" height="1" preserveAspectRatio="xMidYMid slice" />
              </pattern>
            ))}
          </defs>

          {/* Chaises sous les plateaux, comme en 3D où elles glissent sous la table. */}
          <ChairGlyphs chairs={geometry.chairs} />
          {geometry.balconies.filter((b) => b.stand).map((b) => (
            <g key={b.id} transform={`translate(${((b.x + b.w / 2) / 100) * W} ${((b.y + b.h / 2) / 100) * H}) rotate(${planRotationScreenDeg(b.rotation)})`}>
              <StandPaths stand={b.stand!} color={b.color} solid />
            </g>
          ))}
          <ChairGlyphs chairs={geometry.upperChairs} />

          {geometry.pmrSpots.map(({ key, seat }) => (
            <g key={key} transform={`translate(${seat.x} ${seat.y}) rotate(${seat.rotDeg})`}>
              <title>Emplacement fauteuil roulant</title>
              <rect x={-0.4} y={-0.85} width={0.8} height={1.3} rx={0.06} fill="#1d4ed8" stroke="#ffffff" strokeWidth={0.04} />
              <circle cx={-0.02} cy={-0.42} r={0.07} fill="#ffffff" />
              <path d="M -0.05 -0.32 L -0.05 -0.12 L 0.1 -0.12 L 0.16 0.04 M -0.05 -0.24 L 0.08 -0.24" stroke="#ffffff" strokeWidth={0.05} fill="none" strokeLinecap="round" />
              <path d="M 0.1 -0.02 A 0.16 0.16 0 1 1 -0.17 -0.2" stroke="#ffffff" strokeWidth={0.04} fill="none" />
            </g>
          ))}

          {geometry.tables.map(({ item, top }) => {
            const color = resolveTableColor(item.tableColor, meta.defaultTableColor) ?? DEFAULT_TABLE_COLOR;
            const surface = resolveTableSurface(item.shape, item.tableSurface ?? meta.defaultTableSurface);
            const texture = item.tableImageUrl
              ? `url(#${uid}-img-${item.id})`
              : textureFor(surface)
                ? `url(#${uid}-top-${surface})`
                : null;
            const plainFill = surface === 'glass' ? '#e2e8f0' : '#fafafa';
            const tinted = !isNearWhite(color);
            const dressed = item.hasCenterpiece
              || (meta.dressAllTables === true && item.shape !== 'cocktail' && item.shape !== 'highTop' && item.capacity >= 4);
            return (
              <g key={item.id} transform={`translate(${top.cx} ${top.cy}) rotate(${top.rotDeg})`}>
                <g transform="translate(0.05 0.08)">
                  <TableTopShape table={top} cornerRadiusM={item.cornerRadiusM} fill="rgba(0,0,0,0.22)" />
                </g>
                <TableTopShape
                  table={top}
                  cornerRadiusM={item.cornerRadiusM}
                  fill={texture ?? (tinted ? color : plainFill)}
                  fillOpacity={surface === 'glass' && !item.tableImageUrl ? 0.6 : 1}
                />
                {texture && tinted ? (
                  <TableTopShape table={top} cornerRadiusM={item.cornerRadiusM} fill={color} style={{ mixBlendMode: 'multiply' }} />
                ) : null}
                <TableTopShape
                  table={top}
                  cornerRadiusM={item.cornerRadiusM}
                  fill="none"
                  stroke={OUTLINE}
                  strokeWidth={0.8}
                  vectorEffect="non-scaling-stroke"
                />
                {dressed && item.shape !== 'arc' ? (
                  <circle
                    r={Math.min(0.16, top.size[1] / 5)}
                    fill={isCenterpieceStyle(item.centerpieceStyle) ? centerpieceStyleColor[item.centerpieceStyle] : '#7fa36b'}
                    stroke="#f9a8d4"
                    strokeWidth={0.04}
                  />
                ) : null}
              </g>
            );
          })}

          {/* Assiettes : une pastille par convive, aux couleurs du service choisi. */}
          {geometry.tables.map(({ item, top }) => {
            if (!(item.hasCouverts || meta.dressAllTables === true) || item.shape === 'cocktail' || item.shape === 'highTop') return null;
            const spec = resolveCouvertSpec(item.couvertStyle);
            return top.seats.map((seat) => {
              const dx = top.cx - seat.x;
              const dy = top.cy - seat.y;
              const len = Math.hypot(dx, dy) || 1;
              const k = Math.min(0.5, len * 0.6) / len;
              return (
                <circle
                  key={`${item.id}-p-${seat.index}`}
                  cx={seat.x + dx * k}
                  cy={seat.y + dy * k}
                  r={0.13}
                  fill={spec.plate}
                  stroke={spec.charger === 'none' ? spec.rim ?? OUTLINE : spec.chargerColor}
                  strokeWidth={0.04}
                />
              );
            });
          })}

          {artStrips.map((a) => (
            <g key={a.id}>
              <title>{`${a.label} · ${a.face === 'outside' ? 'côté extérieur' : 'côté salle'}`}</title>
              <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="rgba(15,23,42,0.55)" strokeWidth={a.painted ? 0.07 : 0.16} strokeLinecap={a.painted ? 'butt' : 'round'} />
              <line
                x1={a.x1}
                y1={a.y1}
                x2={a.x2}
                y2={a.y2}
                stroke={a.color}
                strokeWidth={a.painted ? 0.04 : 0.1}
                strokeLinecap={a.painted ? 'butt' : 'round'}
                strokeDasharray={a.kind === 'graffiti' ? '0.22 0.08' : undefined}
              />
            </g>
          ))}

          {guests?.map((g) => <GuestGlyph key={g.id} g={g} W={W} H={H} />)}

        </svg>

        {/* Noms des tables : étiquettes HTML à taille de texte fixe, lisibles quelle que soit la taille de la salle. */}
        {showLabels ? (
          <div className="absolute inset-0 z-[4] pointer-events-none @max-[26rem]:hidden" aria-hidden>
            {geometry.tables.map(({ item, top }) => {
              if (!item.name) return null;
              const seats = top.seats.length;
              return (
                <span
                  key={`${item.id}-label`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 max-w-[9rem] truncate whitespace-nowrap rounded-full border border-slate-900/10 bg-[#fff]/90 px-1.5 py-px font-semibold leading-tight text-[#0f172a] shadow-[0_1px_3px_rgba(15,23,42,0.35)] tabular-nums"
                  style={{
                    left: `${(top.cx / W) * 100}%`,
                    top: `${(top.cy / H) * 100}%`,
                    fontSize: 'clamp(9px, 1.05cqw, 12px)',
                  }}
                >
                  {item.name}
                  {seats > 0 ? <span className="font-normal text-slate-600 @max-[48rem]:hidden"> · {seats}</span> : null}
                </span>
              );
            })}
          </div>
        ) : null}
        {overlay ? <div className="absolute inset-0 z-[5]">{overlay}</div> : null}
      </div>
    </div>
  );
}
