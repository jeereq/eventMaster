'use client';

/**
 * Tribunes, gradins et balcons (zone « stand »), et terrains de sport (zone « sport »).
 * La géométrie vient de `standGeometry.ts` ; ici, les matières et la sélection.
 */
import React, { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { generatedDetailMaps, loadTiledTexture, tintOnMap } from '@/lib/roomWebGLMaterials';
import { getDetailSet, withRepeat } from '@/lib/roomSurfaceFinish';
import { SPORT_FIELDS, fieldAreaOutline, type FieldArea, type SportFieldKind } from '@/lib/roomSportField';
import { normalizeStand, type StandSpec } from '@/lib/roomStands';
import { arcadeTexture } from '@/components/room/arcadeTexture';
import { buildStandGeometries } from '@/components/room/standGeometry';
import { sportFieldTexture } from '@/components/room/sportFieldTexture';

const SELECTED = '#c7d2fe';

/**
 * Un module de huit sièges : arrêtes arrondies, fente entre deux places, ombre au creux de l’assise,
 * légères différences de teinte. Répété le long du rang ; la couleur vient du matériau.
 */
let seatMaps: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } | null = null;
function getSeatMaps() {
  if (seatMaps || typeof document === 'undefined') return seatMaps;
  const SEATS = 8;
  const W = 1024;
  const H = 256;
  const cell = W / SEATS;
  const color = document.createElement('canvas');
  const normal = document.createElement('canvas');
  for (const c of [color, normal]) {
    c.width = W;
    c.height = H;
  }
  const a = color.getContext('2d');
  const b = normal.getContext('2d');
  if (!a || !b) return null;
  const ca = a.createImageData(W, H);
  const cb = b.createImageData(W, H);
  const tone = [1, 0.965, 0.985, 0.95, 1, 0.975, 0.96, 0.99];
  for (let y = 0; y < H; y += 1) {
    // v = 0 à l’avant de l’assise, 1 au dos du dossier (image lue de bas en haut).
    const v = 1 - y / H;
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const u = (x % cell) / cell;
      const edge = Math.min(u, 1 - u);
      const gap = edge < 0.055;
      // Creux de l’assise et galbe du dossier : la lumière glisse sur la coque.
      const hollow = Math.cos((u - 0.5) * Math.PI);
      const crease = Math.exp(-(((v - 0.47) / 0.05) ** 2));
      const shade = (0.8 + 0.2 * hollow) * (1 - 0.35 * crease) * tone[Math.floor(x / cell)];
      const rim = edge < 0.09 ? 0.86 : 1;
      const l = Math.round(255 * Math.min(1, shade * rim));
      ca.data[i] = l;
      ca.data[i + 1] = l;
      ca.data[i + 2] = l;
      ca.data[i + 3] = gap ? 0 : 255;
      const nx = Math.sin((u - 0.5) * Math.PI) * 0.55;
      cb.data[i] = Math.round((0.5 - nx * 0.5) * 255);
      cb.data[i + 1] = 128;
      cb.data[i + 2] = Math.round((0.5 + 0.5 * Math.sqrt(1 - nx * nx)) * 255);
      cb.data[i + 3] = 255;
    }
  }
  a.putImageData(ca, 0, 0);
  b.putImageData(cb, 0, 0);
  const wrap = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(1 / SEATS, 1);
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  seatMaps = { map: wrap(color, true), normalMap: wrap(normal, false) };
  return seatMaps;
}

const CONCRETE = '/floors/gen/concrete.jpg';
const CARPET = '/floors/gen/carpet-neutral.jpg';
const WOOD = '/floors/gen/oak-planks.jpg';

const GRASS = '/floors/gen/grass-lawn.jpg';
const STONE = '/floors/gen/travertine.jpg';

/** Matière de la structure : image, mètres couverts, teinte, rugosité. */
const FINISH_SURFACE: Record<NonNullable<StandSpec['finish']>, readonly [string, number, string, number]> = {
  carpet: [CARPET, 1.2, '#4a2a2e', 0.98],
  wood: [WOOD, 1.8, '#b98a5c', 0.62],
  concrete: [CONCRETE, 2.8, '#d3cfc6', 0.92],
  stone: [STONE, 2.6, '#bcae92', 0.9],
  grass: [GRASS, 5, '#ffffff', 1],
};

/** UV en mètres, donc une répétition par `tile` mètres. */
function useStandSurface(finish: StandSpec['finish']) {
  return useMemo(() => {
    const [url, tile, tint, roughness] = FINISH_SURFACE[finish ?? 'concrete'];
    const map = loadTiledTexture(url, 1 / tile, 1 / tile);
    const detail = generatedDetailMaps(url, 1 / tile, 1 / tile);
    return { map, normalMap: detail.normalMap, roughnessMap: detail.roughnessMap, tint, roughness };
  }, [finish]);
}

export function StandMesh({ stand, selected = false, lowDetail = false, seatColor }: {
  stand: StandSpec;
  selected?: boolean;
  lowDetail?: boolean;
  seatColor?: string;
}) {
  const key = JSON.stringify(stand);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const spec = useMemo(() => normalizeStand(stand), [key]);
  const geo = useMemo(() => buildStandGeometries(spec, { lowDetail }), [spec, lowDetail]);
  useEffect(() => () => Object.values(geo).forEach((g) => g?.dispose()), [geo]);
  const surface = useStandSurface(spec.finish);
  const seatMap = useMemo(() => getSeatMaps(), []);
  const plaster = useMemo(() => {
    const set = getDetailSet('plaster');
    return { normalMap: withRepeat(set.normalMap, 0.5, 0.5, false), scale: new THREE.Vector2(0.35, 0.35) };
  }, []);
  const concrete = useStandSurface('concrete');
  const wood = useStandSurface('wood');
  // Images de pierre et d’herbe chargées seulement si ce gradin en a besoin.
  const stone = useStandSurface(spec.finish === 'stone' || spec.finish === 'grass' ? 'stone' : 'concrete');
  const grass = useStandSurface(spec.outside === 'hill' ? 'grass' : 'concrete');
  const mineral = spec.finish === 'concrete' || spec.finish === 'stone';
  const front = spec.finish === 'stone' ? stone : mineral ? concrete : wood;
  // Banc de la matière des marches quand elles sont en dur, en bois sinon.
  const bench = spec.finish === 'stone' ? stone : mineral ? concrete : wood;
  const chosen = seatColor ?? spec.seatColor;
  const benchTint = useMemo(() => {
    if (!chosen || !bench.map) return bench.tint;
    const tint = tintOnMap(chosen, bench.map);
    // En plein soleil, une pierre peinte à sa teinte relevée virait au blanc.
    return spec.finish === 'stone' ? tint.multiplyScalar(0.72) : tint;
  }, [chosen, bench, spec.finish]);
  const invalidate = useThree((s) => s.invalidate);
  const arcades = useMemo(() => (spec.outside === 'arcade' ? arcadeTexture(() => invalidate()) : null), [spec.outside, invalidate]);
  const seatNormal = useMemo(() => new THREE.Vector2(0.9, 0.9), []);
  const stadium = spec.finish === 'concrete';
  const tint = selected ? SELECTED : surface.tint;
  return (
    <group>
      <mesh geometry={geo.body} castShadow receiveShadow>
        <meshStandardMaterial color={tint} map={surface.map} normalMap={surface.normalMap} roughnessMap={surface.roughnessMap} roughness={surface.roughness} metalness={0} side={THREE.DoubleSide} />
      </mesh>
      {geo.stairs && (
        <mesh geometry={geo.stairs} receiveShadow>
          <meshStandardMaterial color={selected ? SELECTED : stadium ? '#bdb9b0' : spec.finish === 'grass' ? stone.tint : surface.tint} map={spec.finish === 'grass' ? stone.map : surface.map} normalMap={surface.normalMap} roughness={surface.roughness} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.nosing && (
        <mesh geometry={geo.nosing} visible={spec.finish !== 'stone' && spec.finish !== 'grass'}>
          {stadium
            ? <meshStandardMaterial color="#e2b530" roughness={0.75} side={THREE.DoubleSide} />
            : <meshStandardMaterial color="#c9a86a" metalness={0.6} roughness={0.35} emissive="#ffcf7a" emissiveIntensity={0.18} side={THREE.DoubleSide} />}
        </mesh>
      )}
      {geo.soffit && (
        <mesh geometry={geo.soffit} receiveShadow>
          <meshStandardMaterial color={stadium ? '#b9b5ac' : '#ece4d6'} normalMap={plaster.normalMap} normalScale={plaster.scale} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.seats && seatMap && (
        <mesh geometry={geo.seats} castShadow={!lowDetail} receiveShadow>
          <meshStandardMaterial color={selected ? '#8ea2f5' : seatColor ?? spec.seatColor ?? '#1f6fb5'} map={seatMap.map} normalMap={seatMap.normalMap} normalScale={seatNormal} alphaTest={0.5} roughness={0.48} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.desks && (
        <mesh geometry={geo.desks} castShadow={!lowDetail} receiveShadow>
          <meshStandardMaterial color={selected ? SELECTED : '#c49a68'} map={wood.map} normalMap={wood.normalMap} roughnessMap={wood.roughnessMap} roughness={0.5} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.benches && (
        <mesh geometry={geo.benches} castShadow={!lowDetail} receiveShadow>
          <meshStandardMaterial color={selected ? SELECTED : benchTint} map={bench.map} normalMap={bench.normalMap} roughnessMap={bench.roughnessMap} roughness={bench.roughness} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.hill && (
        <mesh geometry={geo.hill} receiveShadow raycast={() => null}>
          <meshStandardMaterial vertexColors color={grass.tint} map={grass.map} normalMap={grass.normalMap} roughness={1} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.arcade && arcades && (
        <mesh geometry={geo.arcade} castShadow receiveShadow>
          <meshStandardMaterial color={selected ? SELECTED : '#ffffff'} map={arcades} roughness={0.92} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.rails && (
        <mesh geometry={geo.rails} castShadow>
          <meshStandardMaterial color={stadium ? '#c9ced4' : '#2a2724'} metalness={0.85} roughness={0.35} />
        </mesh>
      )}
      {geo.front && (
        <mesh geometry={geo.front} castShadow receiveShadow>
          <meshStandardMaterial color={selected ? SELECTED : front.tint} map={front.map} normalMap={front.normalMap} roughnessMap={front.roughnessMap} roughness={front.roughness} side={THREE.DoubleSide} />
        </mesh>
      )}
      {geo.frame && (
        <mesh geometry={geo.frame} castShadow={!lowDetail} receiveShadow>
          <meshStandardMaterial color={selected ? SELECTED : '#cfc9bb'} map={concrete.map} normalMap={concrete.normalMap} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/** Le terrain dépasse à peine du sol. */
const FIELD_LIFT_M = 0.03;

/** Relief de la surface principale, à l’échelle des brins d’herbe ou des lames. */
const FIELD_RELIEF: Record<FieldArea['surface'], { url: string; tileM: number; roughness: number }> = {
  grass: { url: '/floors/gen/turf-synthetic.jpg', tileM: 3, roughness: 0.95 },
  track: { url: '/floors/gen/concrete.jpg', tileM: 1.6, roughness: 0.9 },
  parquet: { url: '/floors/gen/oak-planks.jpg', tileM: 1.8, roughness: 0.34 },
  court: { url: '/floors/gen/epoxy-grey.jpg', tileM: 2.4, roughness: 0.4 },
  sand: { url: '/floors/gen/sand.jpg', tileM: 3, roughness: 1 },
  kerb: { url: '/floors/gen/travertine.jpg', tileM: 2, roughness: 0.8 },
};

function Goal({ z }: { z: number }) {
  const s = z > 0 ? 1 : -1;
  const post: [number, number, number, number] = [0.06, 0.06, 2.44, 10];
  return (
    <group position={[0, 0, z]}>
      {[-3.66, 3.66].map((x) => (
        <mesh key={x} position={[x, 1.22, 0]} castShadow><cylinderGeometry args={post} /><meshStandardMaterial color="#f8fafc" roughness={0.35} /></mesh>
      ))}
      <mesh position={[0, 2.44, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.06, 0.06, 7.44, 10]} /><meshStandardMaterial color="#f8fafc" roughness={0.35} /></mesh>
      <mesh position={[0, 1.2, s * 1.1]} rotation={[s * 0.42, 0, 0]}>
        <planeGeometry args={[7.32, 2.6, 36, 13]} />
        <meshBasicMaterial color="#e5e7eb" wireframe transparent opacity={0.45} />
      </mesh>
    </group>
  );
}

/** Banquette de piste : le bourrelet rouge et or d’un cirque. */
function RingKerb({ color }: { color: string }) {
  const profile = useMemo(() => [[6.5, 0], [6.5, 0.4], [6.56, 0.46], [6.94, 0.46], [7, 0.4], [7, 0]].map(([r, y]) => new THREE.Vector2(r, y)), []);
  return (
    <group>
      <mesh castShadow receiveShadow><latheGeometry args={[profile, 72]} /><meshStandardMaterial color={color} roughness={0.7} side={THREE.DoubleSide} /></mesh>
      {[6.49, 7.01].map((r) => <mesh key={r} position={[0, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.025, 6, 72]} /><meshStandardMaterial color="#d1a13c" roughness={0.35} metalness={0.5} /></mesh>)}
    </group>
  );
}

function Hoop({ z }: { z: number }) {
  const s = z > 0 ? 1 : -1;
  return (
    <group position={[0, 0, z]}>
      <mesh position={[0, 1.5, s * 1.4]} castShadow><boxGeometry args={[0.18, 3, 0.18]} /><meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.4} /></mesh>
      <mesh position={[0, 3.1, s * 0.6]} castShadow><boxGeometry args={[0.12, 0.12, 1.7]} /><meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.4} /></mesh>
      <mesh position={[0, 3.4, -s * 0.24]} castShadow><boxGeometry args={[1.8, 1.05, 0.04]} /><meshPhysicalMaterial color="#e8f1f5" transparent opacity={0.4} roughness={0.05} /></mesh>
      <mesh position={[0, 3.05, -s * 0.62]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.225, 0.018, 8, 24]} /><meshStandardMaterial color="#ea580c" roughness={0.4} metalness={0.5} /></mesh>
    </group>
  );
}

export function SportFieldMesh({ kind, color, selected = false, lowDetail = false }: { kind: SportFieldKind; color?: string; selected?: boolean; lowDetail?: boolean }) {
  const field = SPORT_FIELDS[kind];
  const invalidate = useThree((s) => s.invalidate);
  const map = useMemo(() => sportFieldTexture(kind, color, lowDetail ? 2048 : 4096, () => invalidate()), [kind, color, lowDetail, invalidate]);
  const outline = field.areas[0];
  const geo = useMemo(() => {
    // Contour convexe : des triangles depuis le centre.
    const pts = fieldAreaOutline(outline, 48);
    const at: number[] = [0, 0, 0];
    const uv: number[] = [0.5, 0.5];
    for (const [x, z] of pts) {
      at.push(x, 0, z);
      uv.push(x / field.widthM + 0.5, 0.5 - z / field.lengthM);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(pts.flatMap((_, i) => [0, ((i + 1) % pts.length) + 1, i + 1]));
    return g;
  }, [outline, field]);
  useEffect(() => () => geo.dispose(), [geo]);
  const relief = FIELD_RELIEF[field.areas[field.areas.length - 1].surface];
  const normalMap = useMemo(() => generatedDetailMaps(relief.url, field.widthM / relief.tileM, field.lengthM / relief.tileM).normalMap, [relief, field]);
  return (
    <group>
      <mesh geometry={geo} position={[0, FIELD_LIFT_M, 0]} receiveShadow>
        {/* Vu de deux cents mètres, trois centimètres ne suffisent plus à séparer le terrain du sol. */}
        <meshStandardMaterial polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-12} map={map} normalMap={normalMap} roughness={relief.roughness} metalness={0} emissive={selected ? SELECTED : '#000000'} emissiveIntensity={selected ? 0.35 : 0} />
      </mesh>
      {(kind === 'football' || kind === 'footballTrack') && <><Goal z={52.5} /><Goal z={-52.5} /></>}
      {kind === 'circusRing' && <RingKerb color={color ?? '#a3262a'} />}
      {kind === 'basketball' && <><Hoop z={14} /><Hoop z={-14} /></>}
    </group>
  );
}
