'use client';

/**
 * Aménagements extérieurs en 3D : arbres, haies, massifs, eau, feu, clôtures, rochers,
 * et « abords » (terrain + décor qui entourent le plan : jardin, plage, forêt…).
 *
 * - Géométries procédurales à graine (même rendu à chaque ouverture) mises en cache.
 * - Feuillage, écorce, pierre et eau utilisent les textures générées (public/floors/gen) avec normales.
 * - Aucune lumière par élément, sauf le brasero : un décor chargé reste fluide sur mobile.
 */

import React, { useContext, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FoliageDetailContext, PottedPalm, Sprigs, varyColor, type Sprig } from '@/components/room/BotanyMeshes';
import { GOLDEN_ANGLE, coconutFrondGeometry, daisyGeometry, leafGeometry, leafSprigGeometry, plantRand, roseGeometry, type SprigKind } from '@/components/room/botanyGeometry';
import { generatedDetailMaps, loadTiledTexture, roughnessWithMap } from '@/lib/roomWebGLMaterials';
import {
  LANDSCAPE_STYLE_META,
  OUTDOOR_SURROUNDINGS_META,
  resolveEnvironmentSettings,
  seededRandom,
  type EnvironmentSettings,
  type LandscapeStyle,
  type OutdoorSurroundings,
  type PoolShape,
  type SurroundingSpecies,
} from '@/lib/roomOutdoorUtils';
import { PoolMesh } from '@/components/room/PoolMeshes';
import type { PoolOptions } from '@/lib/roomPoolDesign';
import { GARDEN_LAWN_SURFACE, gardenLayout, resolveGardenOptions, type GardenOptions } from '@/lib/roomGardenLayout';

// ───────────────────────── matières partagées ─────────────────────────

const matCache = new Map<string, THREE.Material>();

function texturedMat(
  key: string,
  url: string,
  repeat: number | [number, number],
  opts: Omit<THREE.MeshStandardMaterialParameters, 'normalScale'> & { normalScale?: number } = {},
): THREE.MeshStandardMaterial {
  const [rx, ry] = typeof repeat === 'number' ? [repeat, repeat] : repeat;
  const cacheKey = `${key}|${url}|${rx.toFixed(2)}x${ry.toFixed(2)}|${String(opts.color ?? '')}`;
  const cached = matCache.get(cacheKey);
  if (cached) return cached as THREE.MeshStandardMaterial;
  const { normalScale = 1, ...rest } = opts;
  const map = loadTiledTexture(url, rx, ry);
  // Normales et rugosité : seules les textures générées en ont (pas une image importée).
  const { normalMap, roughnessMap } = generatedDetailMaps(url, rx, ry);
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughness: 0.85,
    metalness: 0,
    ...rest,
  });
  mat.roughness = roughnessWithMap(mat.roughness, roughnessMap);
  matCache.set(cacheKey, mat);
  return mat;
}

/**
 * Terrain autour de la salle : passe toujours derrière le sol du plan. Trois centimètres d’écart ne
 * suffisaient pas en vue rasante, et le gazon traversait le béton par plaques.
 */
const BELOW_FLOOR = { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 };

const foliageMat = (tint = '#ffffff', repeat: number | [number, number] = 2) =>
  texturedMat('foliage', '/floors/gen/foliage.jpg', repeat, { color: tint, roughness: 0.82, normalScale: 1.2 });
const barkMat = (tint = '#8f7d69') =>
  texturedMat('bark', '/floors/gen/concrete.jpg', [2, 3], { color: tint, roughness: 0.96, normalScale: 2.2 });
const stoneMat = (tint = '#ffffff', repeat = 1) =>
  texturedMat('stone', '/floors/gen/limestone-slabs.jpg', repeat, { color: tint, roughness: 0.88, normalScale: 1 });
const rockMat = (tint = '#a39d93') =>
  texturedMat('rock', '/floors/gen/concrete.jpg', 1, { color: tint, roughness: 0.92, normalScale: 2, flatShading: true });
const woodMat = (repeat = 1) =>
  texturedMat('deck', '/floors/gen/deck-ipe.jpg', repeat, { color: '#d9b894', roughness: 0.7, normalScale: 0.8 });

// ───────────────────────── géométries procédurales ─────────────────────────

const geoCache = new Map<string, THREE.BufferGeometry>();

/** Sphère déformée par un bruit de sinus à graine : couronne d'arbre, buisson, rocher. */
function blobGeometry(seed: number, detail = 3, roughness = 0.22): THREE.BufferGeometry {
  const key = `blob:${seed}:${detail}:${roughness}`;
  const cached = geoCache.get(key);
  if (cached) return cached;
  // Sommets soudés : sinon chaque facette garde sa normale et la masse paraît taillée au couteau.
  const facets = new THREE.IcosahedronGeometry(1, detail);
  facets.deleteAttribute('normal');
  facets.deleteAttribute('uv');
  const g = mergeVertices(facets, 1e-4);
  facets.dispose();
  const rand = seededRandom(seed);
  const waves = Array.from({ length: 6 }, () => ({
    d: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
    f: 1.5 + rand() * 4,
    p: rand() * Math.PI * 2,
    a: (0.3 + rand() * 0.7) * roughness,
  }));
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    let k = 1;
    for (const w of waves) k += Math.sin(v.dot(w.d) * w.f + w.p) * w.a;
    v.multiplyScalar(Math.max(0.55, k));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const uv: number[] = [];
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    uv.push(v.x + v.z * 0.6, v.y + v.z * 0.4);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geoCache.set(key, g);
  return g;
}

function SelectionRing({ w, d }: { w: number; d: number }) {
  const r = Math.max(w, d) * 0.55 + 0.2;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
      <ringGeometry args={[r, r + 0.12, 48]} />
      <meshBasicMaterial color="#6366f1" transparent opacity={0.85} depthWrite={false} />
    </mesh>
  );
}

// ───────────────────────── végétation ─────────────────────────

type Clump = { p: [number, number, number]; s: [number, number, number]; seed: number };

/** Nuances d'un feuillage : [ombre du bas, teinte moyenne, sommet au soleil]. */
type FoliageTones = [string, string, string];
/** L'olivier est gris-vert : on retient le vert de la texture du cœur. */
const OLIVE_CORE = '#b9a0a6';
const OAK_TONES: FoliageTones = ['#3d5a2a', '#567a35', '#7d9a48'];
const OLIVE_TONES: FoliageTones = ['#5f6b4b', '#7e8b66', '#a3ad8a'];
const CYPRESS_TONES: FoliageTones = ['#28402a', '#345232', '#48683d'];
const FIR_TONES: FoliageTones = ['#263f2c', '#34543a', '#4a6b4a'];
const HEDGE_TONES: FoliageTones = ['#38562a', '#4d7236', '#6c8f48'];

/** Teinte du cœur : la texture de feuillage est déjà verte, on ne fait que la nuancer. */
function coreTint(tones: FoliageTones): string {
  return `#${new THREE.Color(tones[1]).lerp(new THREE.Color('#fbeadb'), 0.72).getHexString()}`;
}

/** Du bas de la couronne à la cime : `t` de 0 (bas) à 1 (haut), avec une variation par touffe. */
function foliageColor(tones: FoliageTones, t: number, jitter: number): string {
  const c = new THREE.Color(tones[0]).lerp(new THREE.Color(tones[1]), Math.min(1, t * 1.6));
  if (t > 0.5) c.lerp(new THREE.Color(tones[2]), (t - 0.5) * 1.5);
  c.offsetHSL((jitter - 0.5) * 0.03, 0, (jitter - 0.5) * 0.06);
  return `#${c.getHexString()}`;
}

/**
 * Couronne feuillue : masses sombres au cœur, touffes de feuilles semées à leur surface.
 * `detail` règle le nombre de touffes (1 = arbre posé dans le plan, moins pour le décor lointain) ;
 * les touffes grandissent un peu en échange, le cœur de même teinte remplit le reste.
 */
function Foliage({ clumps, kind, tones, sprig, detail = 1, up = 0, core = coreTint(tones) }: { core?: string; clumps: Clump[]; kind: SprigKind; tones: FoliageTones; sprig: number; detail?: number; /** Redresse les touffes vers le ciel (conifères). */ up?: number }) {
  const items = useMemo<Sprig[]>(() => {
    // Moins de touffes, un peu plus grandes : au-delà de ×1,7 on verrait des feuilles géantes.
    const size = sprig * Math.min(1.7, 1 / Math.sqrt(detail));
    const tops = clumps.map((c) => c.p[1] + c.s[1]);
    const bottoms = clumps.map((c) => c.p[1] - c.s[1]);
    const yMax = Math.max(...tops);
    const yMin = Math.min(...bottoms);
    const out: Sprig[] = [];
    clumps.forEach((c, ci) => {
      const [sx, sy, sz] = c.s;
      // Aire approchée de l'ellipsoïde (formule de Knud Thomsen).
      const area = 4 * Math.PI * (((sx * sy) ** 1.6 + (sx * sz) ** 1.6 + (sy * sz) ** 1.6) / 3) ** (1 / 1.6);
      const n = Math.min(900, Math.round((area / (sprig * sprig)) * 1.15 * detail));
      for (let i = 0; i < n; i += 1) {
        const y = 1 - ((i + 0.5) / n) * 2;
        const r = Math.sqrt(1 - y * y);
        const a = i * GOLDEN_ANGLE + c.seed;
        const j = plantRand(i + c.seed, 11);
        const reach = 0.86 + 0.16 * j;
        const at: [number, number, number] = [c.p[0] + Math.cos(a) * r * sx * reach, c.p[1] + y * sy * reach, c.p[2] + Math.sin(a) * r * sz * reach];
        // Touffe noyée dans une masse voisine : invisible, on ne la dessine pas.
        const hidden = clumps.some((o, oi) => oi !== ci && ((at[0] - o.p[0]) / o.s[0]) ** 2 + ((at[1] - o.p[1]) / o.s[1]) ** 2 + ((at[2] - o.p[2]) / o.s[2]) ** 2 < 0.62);
        if (hidden || at[1] < 0.02) continue;
        out.push({
          at,
          dir: [(Math.cos(a) * r) / sx, y / sy + up / Math.max(sx, sz), (Math.sin(a) * r) / sz],
          size: size * (0.8 + 0.5 * plantRand(i, 12)),
          spin: j * 6.28,
          color: foliageColor(tones, (at[1] - yMin) / (yMax - yMin), plantRand(i + c.seed, 13)),
        });
      }
    });
    return out;
  }, [clumps, sprig, detail, up, tones]);
  return (
    <group>
      {clumps.map((c, i) => (
        <mesh key={i} position={c.p} scale={[c.s[0] * 0.86, c.s[1] * 0.86, c.s[2] * 0.86]} geometry={blobGeometry(c.seed, 2, 0.1)} material={foliageMat(core, 2)} castShadow />
      ))}
      <Sprigs geometry={leafSprigGeometry(kind)} items={items} roughness={0.72} castShadow={detail >= 1} evenLit />
    </group>
  );
}

/** Tronc : fût évasé au pied, légèrement irrégulier, branches maîtresses comprises. */
function Trunk({ height, top, bottom, tint, limbs = [], bend = 0, turn = 0 }: { height: number; top: number; bottom: number; tint?: string; limbs?: Array<{ a: number; lean: number; len: number; from: number }>; bend?: number; turn?: number }) {
  const g = useMemo(() => {
    const geo = new THREE.CylinderGeometry(1, 1, height, 14, 12, true);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const t = Math.max(0, pos.getY(i) / height + 0.5);
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      // Empattement au sol et nervures qui s'effacent en montant.
      const flare = 1 + 0.55 * Math.max(0, 1 - t * 7) ** 2 * (1 + 0.35 * Math.sin(a * 5 + turn));
      const r = (bottom + (top - bottom) * t ** 0.8) * flare * (1 + 0.06 * Math.sin(a * 6 + t * 5 + turn));
      pos.setXYZ(i, Math.cos(a) * r + bend * t * t, t * height, Math.sin(a) * r);
    }
    geo.computeVertexNormals();
    return geo;
  }, [height, top, bottom, bend, turn]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <group rotation={[0, turn, 0]}>
      <mesh geometry={g} castShadow receiveShadow material={barkMat(tint)} />
      {limbs.map((l, i) => (
        <group key={i} position={[bend * l.from * l.from, height * l.from, 0]} rotation={[0, l.a, 0]}>
          <mesh position={[(Math.sin(l.lean) * l.len) / 2, (Math.cos(l.lean) * l.len) / 2, 0]} rotation={[0, 0, -l.lean]} castShadow material={barkMat(tint)}>
            <cylinderGeometry args={[top * 0.35, top * 0.75, l.len, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function DeciduousTree({ w, d, h, seed, detail = 1 }: { w: number; d: number; h: number; seed: number; detail?: number }) {
  const R = Math.max(0.8, Math.min(w, d) / 2);
  const trunkH = h * 0.46;
  const clumps = useMemo<Clump[]>(() => {
    const rand = seededRandom(seed);
    const list: Clump[] = [{ p: [0, h * 0.72, 0], s: [R * 0.66, h * 0.24, R * 0.66], seed: seed * 7 + 1 }];
    const n = 7;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.6;
      const rr = R * (0.5 + rand() * 0.16);
      const s = R * (0.36 + rand() * 0.14);
      list.push({ p: [Math.cos(a) * rr, h * (0.52 + (i % 2) * 0.14 + rand() * 0.08), Math.sin(a) * rr], s: [s, h * (0.12 + rand() * 0.05), s], seed: seed * 7 + 2 + i });
    }
    return list;
  }, [R, h, seed]);
  return (
    <group>
      <Trunk height={trunkH} top={R * 0.07} bottom={R * 0.1} turn={seed} limbs={[0, 1.6, 3.1, 4.7].map((a, i) => ({ a, lean: 0.6 + (i % 2) * 0.2, len: h * 0.26, from: 0.82 + i * 0.05 }))} />
      <Foliage clumps={clumps} kind="broad" tones={OAK_TONES} sprig={Math.min(0.34, R * 0.15)} detail={detail} />
    </group>
  );
}

function OliveTree({ w, d, h, seed, detail = 1 }: { w: number; d: number; h: number; seed: number; detail?: number }) {
  const R = Math.max(0.8, Math.min(w, d) / 2);
  const clumps = useMemo<Clump[]>(() => {
    const rand = seededRandom(seed);
    return Array.from({ length: 8 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2 + rand() * 0.7;
      const rr = i === 0 ? 0 : R * (0.4 + rand() * 0.24);
      // Masse centrale plus large : elle couvre le départ des branches.
      const s = i === 0 ? R * 0.62 : R * (0.34 + rand() * 0.14);
      return { p: [Math.cos(a) * rr, h * (i === 0 ? 0.72 : 0.64 + rand() * 0.2), Math.sin(a) * rr], s: [s, h * (i === 0 ? 0.16 : 0.11 + rand() * 0.04), s], seed: seed * 11 + i };
    });
  }, [R, h, seed]);
  return (
    <group>
      {/* Tronc noueux : deux fûts qui divergent. */}
      <Trunk height={h * 0.6} top={R * 0.055} bottom={R * 0.11} bend={R * 0.28} turn={seed} tint="#a39a8d" limbs={[0.4, 2.6, 4.4].map((a) => ({ a, lean: 0.5, len: h * 0.14, from: 0.88 }))} />
      <Trunk height={h * 0.58} top={R * 0.05} bottom={R * 0.1} bend={R * 0.32} turn={seed + 2.9} tint="#a39a8d" limbs={[1.2, 3.6].map((a) => ({ a, lean: 0.45, len: h * 0.13, from: 0.9 }))} />
      <Foliage clumps={clumps} kind="olive" tones={OLIVE_TONES} core={OLIVE_CORE} sprig={Math.min(0.26, R * 0.16)} detail={detail} />
    </group>
  );
}

function Cypress({ w, d, h, seed, conifer = false, detail = 1 }: { w: number; d: number; h: number; seed: number; conifer?: boolean; detail?: number }) {
  const R = Math.max(0.35, Math.min(w, d) / 2);
  const clumps = useMemo<Clump[]>(() => {
    if (conifer) {
      // Sapin : étages qui s'amincissent, chacun déborde un peu sur le suivant.
      const tiers = 7;
      return Array.from({ length: tiers }, (_, i) => {
        const t = i / (tiers - 1);
        const r = R * (1 - t * 0.86);
        return { p: [0, h * (0.2 + t * 0.7), 0], s: [r, h * 0.095, r], seed: seed * 5 + i };
      });
    }
    return [
      { p: [0, h * 0.36, 0], s: [R * 0.92, h * 0.31, R * 0.92], seed },
      { p: [0, h * 0.6, 0], s: [R * 0.74, h * 0.28, R * 0.74], seed: seed + 1 },
      { p: [0, h * 0.82, 0], s: [R * 0.4, h * 0.18, R * 0.4], seed: seed + 2 },
    ];
  }, [R, h, seed, conifer]);
  return (
    <group>
      <Trunk height={h * (conifer ? 0.9 : 0.4)} top={R * (conifer ? 0.03 : 0.1)} bottom={R * (conifer ? 0.09 : 0.15)} turn={seed} tint="#7d6a57" />
      <Foliage clumps={clumps} kind="conifer" tones={conifer ? FIR_TONES : CYPRESS_TONES} sprig={conifer ? Math.min(0.5, R * 0.26) : Math.min(0.24, R * 0.32)} detail={detail} up={conifer ? -0.15 : 1.4} />
    </group>
  );
}

const BAUBLE = new THREE.SphereGeometry(0.5, 14, 10);
const FAIRY_LIGHT = new THREE.SphereGeometry(0.5, 6, 5);
const BAUBLE_COLORS = ['#b3202a', '#d4a63a', '#d9dde2', '#1f4f8f', '#b3202a'];

/** Étoile à cinq branches, en relief. */
function starGeometry(): THREE.BufferGeometry {
  const cached = geoCache.get('star');
  if (cached) return cached;
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 ? 0.42 : 1;
    const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.05, bevelSegments: 1 });
  g.translate(0, 0, -0.06);
  geoCache.set('star', g);
  return g;
}

/** Sapin de Noël : le sapin des abords à taille d’intérieur, avec boules, guirlande lumineuse, étoile et pied. */
function ChristmasTree({ w, d, h, seed, detail = 1 }: { w: number; d: number; h: number; seed: number; detail?: number }) {
  const R = Math.max(0.35, Math.min(w, d) / 2);
  const lift = h * 0.07;
  const treeH = h * 0.93;
  const { balls, lights } = useMemo(() => {
    // Surface du cône : le rayon suit les étages du sapin.
    const onTree = (t: number, a: number, out: number): [number, number, number] => {
      const r = R * (1 - t * 0.86) * out;
      return [Math.cos(a) * r, lift + treeH * (0.17 + t * 0.72), Math.sin(a) * r];
    };
    const nBalls = 34;
    const nLights = detail >= 1 ? 90 : 48;
    const size = Math.min(0.075, h * 0.034);
    return {
      balls: Array.from({ length: nBalls }, (_, i): Instance => {
        // Plus de boules en bas, où le sapin est large.
        const t = 1 - Math.sqrt((i + 0.6) / nBalls);
        const s = size * (0.8 + 0.4 * plantRand(i + seed, 3));
        return { p: onTree(t, i * GOLDEN_ANGLE + seed, 1.03), s: [s, s, s], rot: 0, color: BAUBLE_COLORS[i % BAUBLE_COLORS.length] };
      }),
      lights: Array.from({ length: nLights }, (_, i): Instance => {
        const t = i / (nLights - 1);
        return { p: onTree(t * 0.98, t * Math.PI * 2 * 6.5 + seed, 1.05), s: [0.017, 0.017, 0.017], rot: 0, color: '#ffe2a8' };
      }),
    };
  }, [R, h, treeH, lift, seed, detail]);
  const star = Math.min(0.11, h * 0.05);
  return (
    <group>
      <group position={[0, lift, 0]}>
        <Cypress w={w} d={d} h={treeH} seed={seed} conifer detail={detail} />
      </group>
      {/* Pied à trois branches */}
      {[0, 1, 2].map((k) => (
        <mesh key={k} position={[Math.cos(k * 2.094) * R * 0.2, lift * 0.55, Math.sin(k * 2.094) * R * 0.2]} rotation={[0, -k * 2.094, -0.5]} castShadow>
          <boxGeometry args={[R * 0.46, 0.018, 0.028]} />
          <meshStandardMaterial color="#1f2a22" roughness={0.5} metalness={0.5} />
        </mesh>
      ))}
      <Instances geometry={BAUBLE} items={balls} roughness={0.18} castShadow />
      <Instances geometry={FAIRY_LIGHT} items={lights} glow />
      <mesh geometry={starGeometry()} position={[0, h * 1.0, 0]} scale={star}>
        <meshStandardMaterial color="#f4c542" emissive="#f0a81e" emissiveIntensity={0.55} roughness={0.3} metalness={0.4} />
      </mesh>
    </group>
  );
}

function PalmTree({ h, seed }: { h: number; seed: number }) {
  const { trunk, top, fronds } = useMemo(() => {
    const rand = seededRandom(seed);
    const bend = h * (0.1 + rand() * 0.1);
    const len = h * 0.9;
    // Stipe : anneaux serrés (cicatrices des palmes tombées) et pied renflé.
    const rings = 26;
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i < rings; i += 1) {
      const t = i / rings;
      const r = 0.125 - t * 0.035 + 0.09 * Math.max(0, 1 - t * 9) ** 2;
      profile.push(new THREE.Vector2(r, t * len), new THREE.Vector2(r * 1.09, (t + 0.75 / rings) * len));
    }
    profile.push(new THREE.Vector2(0.09, len));
    const g = new THREE.LatheGeometry(profile, 12);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) pos.setX(i, pos.getX(i) + bend * (pos.getY(i) / len) ** 2);
    g.computeVertexNormals();
    const n = 18;
    const items: Sprig[] = Array.from({ length: n }, (_, i) => {
      const a = i * GOLDEN_ANGLE + rand() * 0.2;
      // Palmes hautes dressées, palmes basses tombantes et plus sèches.
      const lift = 1.05 - (i / n) * 1.45;
      return {
        at: [0, 0, 0],
        dir: [-Math.sin(a) * lift, 1, -Math.cos(a) * lift],
        size: h * 0.36 * (0.88 + rand() * 0.24),
        spin: a,
        color: i > n - 4 ? '#8b8a4a' : varyColor('#5c8238', i + seed, 0.1),
      };
    });
    return { trunk: g, top: [bend, len, 0] as [number, number, number], fronds: items };
  }, [h, seed]);
  useEffect(() => () => trunk.dispose(), [trunk]);
  return (
    <group rotation={[0, seed, 0]}>
      <mesh geometry={trunk} castShadow receiveShadow material={barkMat('#a99a85')} />
      <group position={top}>
        <Sprigs geometry={coconutFrondGeometry()} items={fronds} roughness={0.55} />
        {[0, 1.5, 3, 4.4].map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 0.15, -0.14, Math.sin(a) * 0.15]} scale={[1, 1.18, 1]} castShadow>
            <sphereGeometry args={[0.1, 14, 12]} />
            <meshStandardMaterial color={i % 2 ? '#7a8a3c' : '#6b4a26'} roughness={0.55} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Touffes de buis semées sur les faces visibles d'une haie taillée (repère : base à y = 0, long de X). */
function hedgeSprigs(len: number, h: number, thick: number, detail: number): Sprig[] {
  const faces: Array<{ area: number; put: (u: number, v: number) => { at: [number, number, number]; dir: [number, number, number] } }> = [
    { area: len * h, put: (u, v) => ({ at: [(u - 0.5) * len, v * h, thick / 2], dir: [0, 0.35, 1] }) },
    { area: len * h, put: (u, v) => ({ at: [(u - 0.5) * len, v * h, -thick / 2], dir: [0, 0.35, -1] }) },
    { area: len * thick, put: (u, v) => ({ at: [(u - 0.5) * len, h, (v - 0.5) * thick], dir: [0, 1, 0] }) },
    { area: thick * h, put: (u, v) => ({ at: [len / 2, v * h, (u - 0.5) * thick], dir: [1, 0.35, 0] }) },
    { area: thick * h, put: (u, v) => ({ at: [-len / 2, v * h, (u - 0.5) * thick], dir: [-1, 0.35, 0] }) },
  ];
  const total = faces.reduce((sum, f) => sum + f.area, 0);
  const budget = Math.min(2400, total * 90) * detail;
  // Haie longue ou lointaine : moins de touffes, mais jamais des feuilles géantes.
  const size = Math.min(0.2, Math.sqrt(total / budget) * 1.3);
  return faces.flatMap((f, fi) =>
    Array.from({ length: Math.round((f.area / total) * budget) }, (_, i) => {
      const k = i + fi * 1000;
      const { at, dir } = f.put(plantRand(k, 1), plantRand(k, 2));
      const wob = 0.5;
      return {
        // Rentrées d'un tiers : seules les pointes dépassent, la taille reste nette.
        at: [at[0] - dir[0] * size * 0.35, Math.max(0.03, at[1] - (fi === 2 ? size * 0.35 : 0)), at[2] - dir[2] * size * 0.35] as [number, number, number],
        dir: [dir[0] + (plantRand(k, 3) - 0.5) * wob, dir[1] + (plantRand(k, 4) - 0.5) * wob, dir[2] + (plantRand(k, 5) - 0.5) * wob] as [number, number, number],
        size: size * (0.8 + 0.4 * plantRand(k, 6)),
        spin: plantRand(k, 7) * 6.28,
        color: foliageColor(HEDGE_TONES, 0.2 + (at[1] / h) * 0.45, plantRand(k, 8)),
      };
    }),
  );
}

function HedgeBody({ len, h, thick, detail = 1 }: { len: number; h: number; thick: number; detail?: number }) {
  const items = useMemo(() => hedgeSprigs(len, h, thick, detail), [len, h, thick, detail]);
  return (
    <group>
      <RoundedBox
        args={[len - 0.06, h - 0.03, Math.max(0.05, thick - 0.06)]}
        radius={Math.min(0.1, thick * 0.25)}
        smoothness={2}
        position={[0, (h - 0.03) / 2, 0]}
        castShadow
        receiveShadow
        material={foliageMat('#efdcc6', [Math.max(1, Math.round(len / 1.2)), Math.max(1, Math.round(h / 1.2))])}
      />
      <Sprigs geometry={leafSprigGeometry('boxwood')} items={items} roughness={0.7} castShadow={false} evenLit />
    </group>
  );
}

function Hedge({ w, d, h, detail }: { w: number; d: number; h: number; detail?: number }) {
  // Toujours modélisée le long de X puis tournée.
  return (
    <group rotation={[0, w >= d ? 0 : Math.PI / 2, 0]}>
      <HedgeBody len={Math.max(w, d)} h={h} thick={Math.max(0.4, Math.min(w, d))} detail={detail} />
    </group>
  );
}

function Shrubs({ w, d, h, seed, detail = 1 }: { w: number; d: number; h: number; seed: number; detail?: number }) {
  const { clumps, flowers } = useMemo(() => {
    const rand = seededRandom(seed);
    const n = Math.min(9, Math.max(3, Math.round((w * d) / 0.9)));
    const list: Clump[] = Array.from({ length: n }, (_, i) => {
      const r = 0.35 + rand() * 0.3;
      return { p: [(rand() - 0.5) * w * 0.7, r * h * 0.55, (rand() - 0.5) * d * 0.7], s: [r, r * h, r], seed: seed * 13 + i };
    });
    const cols = ['#f9a8d4', '#fdfcf7', '#f472b6', '#fbd34d', '#c4b5fd'];
    const blooms: Sprig[] = list.flatMap((c, ci) =>
      Array.from({ length: Math.round(16 * detail) }, (_, k) => {
        const a = k * GOLDEN_ANGLE + ci;
        const y = 0.25 + 0.75 * rand();
        const r = Math.sqrt(1 - y * y);
        const dir: [number, number, number] = [Math.cos(a) * r, y, Math.sin(a) * r];
        return {
          at: [c.p[0] + dir[0] * c.s[0] * 1.06, c.p[1] + dir[1] * c.s[1] * 1.06, c.p[2] + dir[2] * c.s[2] * 1.06] as [number, number, number],
          dir,
          size: 0.045 + rand() * 0.02,
          spin: a,
          color: varyColor(cols[ci % cols.length], k, 0.08),
        };
      }),
    );
    return { clumps: list, flowers: blooms };
  }, [w, d, h, seed, detail]);
  return (
    <group>
      <Foliage clumps={clumps} kind="boxwood" tones={HEDGE_TONES} sprig={0.14} detail={detail} />
      <Sprigs geometry={roseGeometry(true)} items={flowers} evenLit castShadow={false} />
    </group>
  );
}

function Planter({ w, d, h }: { w: number; d: number; h: number }) {
  const boxH = h * 0.5;
  const blades = useMemo<Sprig[]>(() => {
    const tufts = Math.max(3, Math.round(w / 0.22));
    return Array.from({ length: tufts }, (_, t) =>
      Array.from({ length: 16 }, (__, k) => {
        const a = k * GOLDEN_ANGLE + t;
        const open = 0.1 + 0.4 * (k / 16);
        return {
          at: [-w * 0.42 + (t / Math.max(1, tufts - 1)) * w * 0.84 + Math.cos(a) * 0.03, boxH - 0.01, Math.sin(a) * Math.min(0.08, d * 0.2)] as [number, number, number],
          dir: [Math.cos(a) * open, 1, Math.sin(a) * open] as [number, number, number],
          size: h * 0.62 * (0.7 + 0.45 * plantRand(k + t * 16, 2)),
          spin: Math.PI / 2 - a,
          color: varyColor(k % 4 === 0 ? '#b0a868' : '#7f9650', k + t * 16, 0.1),
        };
      }),
    ).flat();
  }, [w, d, h, boxH]);
  const planks = 4;
  return (
    <group>
      {/* Bac en lames horizontales, montants d'angle et couvre-joint */}
      {Array.from({ length: planks }, (_, i) => (
        <mesh key={i} position={[0, ((i + 0.5) * boxH) / planks, 0]} castShadow receiveShadow material={woodMat(1)}>
          <boxGeometry args={[w - 0.02, boxH / planks - 0.008, d - 0.02]} />
        </mesh>
      ))}
      {([-1, 1] as const).flatMap((sx) => ([-1, 1] as const).map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.02), boxH / 2 + 0.005, sz * (d / 2 - 0.02)]} castShadow material={woodMat(1)}>
          <boxGeometry args={[0.06, boxH + 0.01, 0.06]} />
        </mesh>
      )))}
      <mesh position={[0, boxH + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w * 0.94, d * 0.86]} />
        <meshStandardMaterial color="#3b2a1d" roughness={1} />
      </mesh>
      <Sprigs geometry={leafGeometry(0.018, 0.55)} items={blades} roughness={0.7} />
    </group>
  );
}

// ───────────────────────── eau ─────────────────────────

/** Matière d'eau animée : deux cartes de normales qui glissent en sens contraires. */
/** `openSea` : houle vue de loin. Un miroir lisse y renvoyait l'horizon noir de l'image de reflets. */
function useWaterMaterial(color: string, repeat: number, opacity = 1, openSea = false) {
  const mat = useMemo(() => {
    const normalA = loadTiledTexture('/floors/gen/water-normal.jpg', repeat, repeat, true).clone();
    normalA.wrapS = normalA.wrapT = THREE.RepeatWrapping;
    normalA.repeat.set(repeat, repeat);
    normalA.needsUpdate = true;
    return new THREE.MeshPhysicalMaterial({
      color,
      roughness: openSea ? 0.4 : 0.06,
      metalness: 0,
      clearcoat: openSea ? 0.2 : 1,
      clearcoatRoughness: openSea ? 0.4 : 0.05,
      normalMap: normalA,
      normalScale: new THREE.Vector2(0.35, 0.35),
      envMapIntensity: openSea ? 0.6 : 1.3,
      transparent: opacity < 1,
      opacity,
    });
  }, [color, repeat, opacity, openSea]);
  const ripples = useRef<THREE.Texture | null>(null);
  useEffect(() => {
    ripples.current = mat.normalMap;
  }, [mat]);
  useFrame((_, dt) => {
    const tex = ripples.current;
    if (!tex) return;
    tex.offset.x += dt * 0.012;
    tex.offset.y += dt * 0.007;
  });
  return mat;
}

function Pond({ w, d, seed }: { w: number; d: number; seed: number }) {
  const rand = useMemo(() => seededRandom(seed), [seed]);
  const outline = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    const n = 40;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const k = 0.85 + Math.sin(a * 3 + seed) * 0.08 + Math.sin(a * 5 + seed * 2) * 0.05;
      pts.push(new THREE.Vector2(Math.cos(a) * (w / 2) * k, Math.sin(a) * (d / 2) * k));
    }
    return pts;
  }, [w, d, seed]);
  const shape = useMemo(() => new THREE.Shape(outline), [outline]);
  const water = useWaterMaterial('#3f7f6e', 1);
  const stones = useMemo(
    () =>
      outline
        .filter((_, i) => i % 1 === 0)
        .map((p, i) => ({ p: [p.x * (1.02 + rand() * 0.06), 0.04, -p.y * (1.02 + rand() * 0.06)] as [number, number, number], s: 0.12 + rand() * 0.14, seed: seed * 17 + (i % 6) })),
    [outline, rand, seed],
  );
  const pads = useMemo(
    () => Array.from({ length: 6 }, () => ({ x: (rand() - 0.5) * w * 0.55, z: (rand() - 0.5) * d * 0.55, r: 0.14 + rand() * 0.1, a: rand() * 6 })),
    [w, d, rand],
  );
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} material={water} receiveShadow>
        <shapeGeometry args={[shape, 40]} />
      </mesh>
      {stones.map((s, i) => (
        <mesh key={i} position={s.p} scale={[s.s * 1.3, s.s * 0.7, s.s]} geometry={blobGeometry(s.seed, 1, 0.3)} material={rockMat('#b7b0a4')} castShadow receiveShadow />
      ))}
      {pads.map((p, i) => (
        <group key={`p${i}`} position={[p.x, 0.04, p.z]} rotation={[-Math.PI / 2, 0, p.a]}>
          <mesh>
            <circleGeometry args={[p.r, 18, 0.3, Math.PI * 2 - 0.3]} />
            <meshStandardMaterial color="#3f7d2c" roughness={0.5} side={THREE.DoubleSide} />
          </mesh>
          {i % 2 === 0 ? (
            <mesh position={[0, 0, 0.03]}>
              <sphereGeometry args={[p.r * 0.35, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color="#f9c4d8" roughness={0.5} />
            </mesh>
          ) : null}
        </group>
      ))}
    </group>
  );
}

// ───────────────────────── feu ─────────────────────────

function Flames({ scale = 1, withLight = false }: { scale?: number; withLight?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    group.current?.children.forEach((c, i) => {
      c.scale.y = 1 + Math.sin(t * (7 + i * 1.7) + i) * 0.18 + Math.sin(t * 13.1 + i * 3) * 0.08;
      c.rotation.y = t * (0.6 + i * 0.2);
    });
    if (light.current) light.current.intensity = (2.2 + Math.sin(t * 9) * 0.35 + Math.sin(t * 23) * 0.2) * scale;
  });
  return (
    <group scale={scale}>
      <group ref={group}>
        {[
          ['#ffb347', 0.16, 0.5, 0],
          ['#ff7a1a', 0.12, 0.38, 0.05],
          ['#ffe29a', 0.08, 0.3, -0.04],
        ].map(([c, r, hh, off], i) => (
          <mesh key={i} position={[off as number, (hh as number) / 2, 0]}>
            <coneGeometry args={[r as number, hh as number, 10, 1, true]} />
            <meshBasicMaterial color={c as string} transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        ))}
      </group>
      {withLight ? <pointLight ref={light} position={[0, 0.5, 0]} color="#ff9a3c" intensity={2.2} distance={9} decay={2} /> : null}
    </group>
  );
}

function FirePit({ w }: { w: number }) {
  const r = Math.max(0.35, w / 2);
  const bowl = useMemo(() => {
    const pts = [
      new THREE.Vector2(0, 0.28),
      new THREE.Vector2(r * 0.55, 0.3),
      new THREE.Vector2(r * 0.9, 0.4),
      new THREE.Vector2(r, 0.5),
      new THREE.Vector2(r * 0.96, 0.52),
      new THREE.Vector2(r * 0.86, 0.43),
      new THREE.Vector2(r * 0.5, 0.34),
      new THREE.Vector2(0, 0.32),
    ];
    return new THREE.LatheGeometry(pts, 36);
  }, [r]);
  return (
    <group>
      <mesh geometry={bowl} castShadow receiveShadow>
        <meshStandardMaterial color="#3a3530" metalness={0.75} roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      {[0, 2.1, 4.2].map((a, i) => (
        <mesh key={i} position={[Math.cos(a) * r * 0.55, 0.15, Math.sin(a) * r * 0.55]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, 0.3, 6]} />
          <meshStandardMaterial color="#2b2622" metalness={0.8} roughness={0.5} />
        </mesh>
      ))}
      {[0, 1.2, 2.4].map((a, i) => (
        <mesh key={`l${i}`} position={[0, 0.42, 0]} rotation={[0, a, Math.PI / 2 - 0.25]} castShadow material={barkMat('#7a5a3a')}>
          <cylinderGeometry args={[0.05, 0.06, r * 1.1, 7]} />
        </mesh>
      ))}
      <mesh position={[0, 0.37, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r * 0.6, 20]} />
        <meshBasicMaterial color="#ff5a1f" toneMapped={false} />
      </mesh>
      <group position={[0, 0.4, 0]}>
        <Flames scale={Math.min(1.6, r * 1.6)} withLight />
      </group>
    </group>
  );
}

function Torch({ h }: { h: number }) {
  return (
    <group>
      <mesh position={[0, h / 2, 0]} castShadow material={barkMat('#c9a877')}>
        <cylinderGeometry args={[0.028, 0.035, h, 8]} />
      </mesh>
      {[0.25, 0.5, 0.75].map((t) => (
        <mesh key={t} position={[0, h * t, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.036, 0.008, 6, 14]} />
          <meshStandardMaterial color="#8a6a43" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, h + 0.07, 0]}>
        <cylinderGeometry args={[0.07, 0.045, 0.16, 12]} />
        <meshStandardMaterial color="#7a5a34" roughness={0.7} />
      </mesh>
      <group position={[0, h + 0.15, 0]}>
        <Flames scale={0.55} />
      </group>
    </group>
  );
}

// ───────────────────────── clôture & minéral ─────────────────────────

function Fence({ w, d, h }: { w: number; d: number; h: number }) {
  const len = Math.max(w, d);
  const alongX = w >= d;
  const pickets = Math.max(4, Math.round(len / 0.14));
  const posts = Math.max(2, Math.round(len / 2) + 1);
  const ref = useRef<THREE.InstancedMesh>(null);
  const picketMat = woodMat(0.5);
  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    for (let i = 0; i < pickets; i += 1) {
      const x = -len / 2 + ((i + 0.5) / pickets) * len;
      const hh = h * (0.92 + ((i * 37) % 7) * 0.012);
      m.compose(new THREE.Vector3(x, hh / 2, 0), new THREE.Quaternion(), new THREE.Vector3(1, hh, 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [pickets, len, h]);
  return (
    <group rotation={[0, alongX ? 0 : Math.PI / 2, 0]}>
      <instancedMesh ref={ref} args={[undefined, undefined, pickets]} castShadow receiveShadow material={picketMat}>
        <boxGeometry args={[0.09, 1, 0.022]} />
      </instancedMesh>
      {[0.25, 0.75].map((t) => (
        <mesh key={t} position={[0, h * t, -0.03]} castShadow material={picketMat}>
          <boxGeometry args={[len, 0.07, 0.035]} />
        </mesh>
      ))}
      {Array.from({ length: posts }, (_, i) => (
        <mesh key={`p${i}`} position={[-len / 2 + (i / (posts - 1)) * len, h * 0.55, -0.05]} castShadow material={picketMat}>
          <boxGeometry args={[0.1, h * 1.1, 0.1]} />
        </mesh>
      ))}
    </group>
  );
}

function Boulders({ w, d, h, seed }: { w: number; d: number; h: number; seed: number }) {
  const rand = useMemo(() => seededRandom(seed), [seed]);
  const rocks = useMemo(
    () =>
      [1, 0.65, 0.45].map((k, i) => ({
        p: [i === 0 ? 0 : (rand() - 0.5) * w * 0.7, h * k * 0.35, i === 0 ? 0 : (rand() - 0.5) * d * 0.7] as [number, number, number],
        s: [w * 0.35 * k, h * 0.55 * k, d * 0.35 * k] as [number, number, number],
        r: rand() * 6,
        seed: seed * 19 + i,
      })),
    [w, d, h, rand, seed],
  );
  return (
    <group>
      {rocks.map((r, i) => (
        <mesh key={i} position={r.p} rotation={[0, r.r, 0]} scale={r.s} geometry={blobGeometry(r.seed, 1, 0.35)} material={rockMat()} castShadow receiveShadow />
      ))}
    </group>
  );
}

// ───────────────────────── espace vert réglable ─────────────────────────

/** Touffe d’herbe : 5 brins effilés et inclinés, mise en cache (une géométrie pour toutes). */
function tuftGeometry(): THREE.BufferGeometry {
  const cached = geoCache.get('tuft');
  if (cached) return cached;
  const rand = seededRandom(17);
  const pos: number[] = [];
  for (let b = 0; b < 5; b += 1) {
    const a = (b / 5) * Math.PI * 2 + rand() * 0.6;
    const ox = Math.cos(a) * 0.03;
    const oz = Math.sin(a) * 0.03;
    const lean = 0.25 + rand() * 0.35;
    const tx = ox + Math.cos(a) * lean;
    const tz = oz + Math.sin(a) * lean;
    const px = -Math.sin(a) * 0.012;
    const pz = Math.cos(a) * 0.012;
    // Triangle : base large, pointe fine (hauteur 1, mise à l’échelle par instance).
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tx * 0.3, 1, tz * 0.3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  geoCache.set('tuft', g);
  return g;
}

type Instance = { p: [number, number, number]; s: [number, number, number]; rot: number; color: string };

/** Beaucoup d’objets identiques (brins, fleurs) en un seul appel de dessin. */
function Instances({ geometry, items, roughness = 0.8, castShadow = false, doubleSide = false, glow = false }: { geometry: THREE.BufferGeometry; items: Instance[]; roughness?: number; castShadow?: boolean; doubleSide?: boolean; /** Petites ampoules : visibles même dans l’ombre. */ glow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    items.forEach((it, i) => {
      q.setFromAxisAngle(up, it.rot);
      m.compose(v.set(...it.p), q, sc.set(...it.s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(it.color));
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (items.length === 0) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[geometry, undefined, items.length]} castShadow={castShadow} receiveShadow>
      {glow
        ? <meshBasicMaterial toneMapped={false} />
        : <meshStandardMaterial roughness={roughness} side={doubleSide ? THREE.DoubleSide : THREE.FrontSide} />}
    </instancedMesh>
  );
}

const FLOWER_STEM = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1);
FLOWER_STEM.translate(0, 0.5, 0);

function shade(hex: string, t: number) {
  return `#${new THREE.Color(hex).offsetHSL(0, 0, t).getHexString()}`;
}

function Garden({ w, d, seed, options }: { w: number; d: number; seed: number; options?: Partial<GardenOptions> }) {
  const opts = useMemo(() => resolveGardenOptions(options), [options]);
  const layout = useMemo(() => gardenLayout(w, d, opts, seed), [w, d, opts, seed]);
  const surface = GARDEN_LAWN_SURFACE[opts.lawn];
  const bw = layout.borderWidth;
  const lawnW = Math.max(0.2, w - (opts.border === 'flowers' ? 0 : bw * 2));
  const lawnD = Math.max(0.2, d - (opts.border === 'flowers' ? 0 : bw * 2));
  // Bandes de tonte d’un mètre ; ailleurs, une photo d’herbe de 3,2 m de côté.
  const lawnTileM = opts.lawn === 'striped' ? 4 : opts.lawn === 'synthetic' ? 1.5 : 3.2;
  const lawnMat = texturedMat('garden-lawn', surface.url, [Math.max(0.5, lawnW / lawnTileM), Math.max(0.5, lawnD / lawnTileM)], { color: surface.tint, roughness: opts.lawn === 'synthetic' ? 0.7 : 0.95, normalScale: 1.1 });
  const meadow = opts.lawn === 'meadow';
  const shrubClumps = useMemo<Clump[]>(() => layout.shrubs.map((b) => ({ p: [b.x, b.s * 0.5, b.z], s: [b.s, b.s * 0.8, b.s], seed: b.k })), [layout.shrubs]);

  const tufts = useMemo<Instance[]>(
    () => layout.tufts.map((t) => ({
      p: [t.x, 0.012, t.z],
      s: [t.s * 0.5, surface.tuftHeight * t.s, t.s * 0.5],
      rot: t.rot,
      color: shade(surface.tuftColor, (t.k - 0.5) * 0.12),
    })),
    [layout.tufts, surface],
  );
  const stems = useMemo<Instance[]>(
    () => layout.flowers.map((f) => ({ p: [f.x, 0.01, f.z], s: [0.006, (meadow ? 0.26 : 0.12) * f.s, 0.006], rot: 0, color: '#4d7a2c' })),
    [layout.flowers, meadow],
  );
  const heads = useMemo<Sprig[]>(
    () => layout.flowers.map((f) => ({
      at: [f.x, 0.01 + (meadow ? 0.26 : 0.12) * f.s, f.z],
      dir: [Math.cos(f.rot) * 0.35, 1, Math.sin(f.rot) * 0.35],
      size: 0.04 * f.s,
      spin: f.rot,
      color: opts.flowerColors[f.k % opts.flowerColors.length],
    })),
    [layout.flowers, meadow, opts.flowerColors],
  );

  const edges: Array<{ p: [number, number, number]; len: number; rot: number }> = [
    { p: [0, 0, -d / 2 + bw / 2], len: w, rot: 0 },
    { p: [0, 0, d / 2 - bw / 2], len: w, rot: 0 },
    { p: [-w / 2 + bw / 2, 0, 0], len: d - bw * 2, rot: Math.PI / 2 },
    { p: [w / 2 - bw / 2, 0, 0], len: d - bw * 2, rot: Math.PI / 2 },
  ];

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow material={lawnMat}>
        <planeGeometry args={[lawnW, lawnD]} />
      </mesh>
      <Instances geometry={tuftGeometry()} items={tufts} roughness={0.9} doubleSide />

      {/* Bordure */}
      {opts.border !== 'none' && edges.map((e, i) => (
        <group key={i} position={e.p} rotation={[0, e.rot, 0]}>
          {opts.border === 'hedge' && (
            <HedgeBody len={e.len} h={0.5} thick={bw} detail={0.7} />
          )}
          {opts.border === 'stone' && (
            <mesh position={[0, 0.05, 0]} castShadow receiveShadow material={stoneMat('#e7e1d6', Math.max(1, Math.round(e.len / 1.5)))}>
              <boxGeometry args={[e.len, 0.1, bw]} />
            </mesh>
          )}
          {opts.border === 'wood' && (
            <mesh position={[0, 0.06, 0]} castShadow receiveShadow material={woodMat(Math.max(1, Math.round(e.len / 2)))}>
              <boxGeometry args={[e.len, 0.12, 0.03]} />
            </mesh>
          )}
          {opts.border === 'flowers' && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} receiveShadow material={texturedMat('garden-mulch', '/floors/gen/dirt.jpg', [Math.max(1, e.len / 1.5), 1], { color: '#8a6a4f', roughness: 1 })}>
              <planeGeometry args={[e.len, bw]} />
            </mesh>
          )}
        </group>
      ))}

      {/* Chemin */}
      {opts.path === 'gravel' && (
        <mesh rotation={[-Math.PI / 2, 0, layout.pathAlongX ? 0 : Math.PI / 2]} position={[0, 0.016, 0]} receiveShadow material={texturedMat('garden-gravel', '/floors/gen/gravel-light.jpg', [Math.max(1, (layout.pathAlongX ? w : d) / 1.5), 1], { roughness: 0.95, normalScale: 1.4 })}>
          <planeGeometry args={[(layout.pathAlongX ? w : d) - bw * 2, layout.pathWidth]} />
        </mesh>
      )}
      {layout.stones.map((st, i) => (
        <mesh key={i} position={[st.x, 0.02, st.z]} rotation={[0, st.rot, 0]} scale={[st.s, 0.035, st.s * 0.82]} geometry={blobGeometry(seed * 3 + i, 2, 0.08)} material={stoneMat('#d6d0c4', 1)} castShadow receiveShadow />
      ))}

      <Instances geometry={FLOWER_STEM} items={stems} roughness={0.8} />
      <Sprigs geometry={daisyGeometry()} items={heads} roughness={0.55} castShadow={false} />

      {shrubClumps.length ? <Foliage clumps={shrubClumps} kind="boxwood" tones={HEDGE_TONES} sprig={0.15} /> : null}
      {layout.trees.map((t, i) => (
        <group key={`t${i}`} position={[t.x, 0, t.z]} rotation={[0, t.rot, 0]}>
          {t.k % 2 === 0
            ? <DeciduousTree w={2.6 * t.s} d={2.6 * t.s} h={3.6 * t.s} seed={t.k} detail={0.8} />
            : <OliveTree w={2.4 * t.s} d={2.4 * t.s} h={3 * t.s} seed={t.k} detail={0.8} />}
        </group>
      ))}
    </group>
  );
}

// ───────────────────────── point d'entrée fixture ─────────────────────────

export function LandscapeMesh({
  style,
  w,
  d,
  heightM,
  seed = 1,
  selected = false,
  poolShape,
  pool,
  poolSunken = true,
  garden,
  detail: askedDetail,
}: {
  style: LandscapeStyle;
  /** Densité du feuillage : 1 près du visiteur, moins pour le décor lointain. */
  detail?: number;
  /** Piscine : type, eau, revêtement, margelles, accès, éclairage… */
  pool?: Partial<PoolOptions>;
  /** Piscine : le sol est percé sous le bassin (sinon il est posé sur le sol). */
  poolSunken?: boolean;
  /** Espace vert : réglages (gazon, bordure, fleurs…). */
  garden?: Partial<GardenOptions>;
  /** Piscine : forme du bassin. */
  poolShape?: PoolShape;
  w: number;
  d: number;
  heightM?: number;
  seed?: number;
  selected?: boolean;
}) {
  // Sur téléphone : feuillage moins dense, sans ombre feuille à feuille.
  const roomDetail = useContext(FoliageDetailContext);
  const detail = askedDetail ?? roomDetail;
  const h = heightM ?? LANDSCAPE_STYLE_META[style].heightM;
  let body: React.ReactNode;
  switch (style) {
    case 'oak': body = <DeciduousTree w={w} d={d} h={h} seed={seed} detail={detail} />; break;
    case 'olive': body = <OliveTree w={w} d={d} h={h} seed={seed} detail={detail} />; break;
    case 'cypress': body = <Cypress w={w} d={d} h={h} seed={seed} detail={detail} />; break;
    case 'palm': body = <PalmTree h={h} seed={seed} />; break;
    case 'hedge': body = <Hedge w={w} d={d} h={h} detail={detail} />; break;
    case 'shrub': body = <Shrubs w={w} d={d} h={h} seed={seed} detail={detail} />; break;
    case 'planter': body = <Planter w={w} d={d} h={h} />; break;
    case 'pool': body = <PoolMesh w={w} d={d} shape={poolShape} pool={pool} depthM={heightM} sunken={poolSunken} seed={seed} />; break;
    case 'pond': body = <Pond w={w} d={d} seed={seed} />; break;
    case 'firePit': body = <FirePit w={Math.min(w, d)} />; break;
    case 'torch': body = <Torch h={h} />; break;
    case 'fence': body = <Fence w={w} d={d} h={h} />; break;
    case 'boulder': body = <Boulders w={w} d={d} h={h} seed={seed} />; break;
    case 'christmasTree': body = <ChristmasTree w={w} d={d} h={h} seed={seed} detail={detail} />; break;
    case 'pottedPlant': body = <PottedPalm height={h} spread={Math.max(0.3, Math.min(w, d) / 2)} seed={seed % 7} potColor={LANDSCAPE_STYLE_META.pottedPlant.color} />; break;
    case 'garden': body = <Garden w={w} d={d} seed={seed} options={garden} />; break;
    default: body = null;
  }
  return (
    <group>
      {body}
      {selected ? <SelectionRing w={w} d={d} /> : null}
    </group>
  );
}

/** Graine stable tirée d'un identifiant d'élément (même arbre à chaque rendu). */
export function seedFromId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

// ───────────────────────── abords de la salle ─────────────────────────

type Prop = {
  style: LandscapeStyle | 'fir' | 'vines' | 'wall';
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot?: number;
  seed: number;
  /** Ajouté à la main dans les réglages d’environnement. */
  extra?: boolean;
};

/** Point au hasard dans l'anneau autour du plan (hors salle + marge). */
function ringPoint(rand: () => number, halfW: number, halfD: number, margin: number, spread: number) {
  for (let k = 0; k < 20; k += 1) {
    const a = rand() * Math.PI * 2;
    const r = Math.max(halfW, halfD) + margin + rand() * spread;
    const x = Math.cos(a) * r * (0.8 + rand() * 0.4);
    const z = Math.sin(a) * r * (0.8 + rand() * 0.4);
    // Couloir de vue dégagé devant l'entrée (côté sud, d'où arrive la caméra).
    const inViewCorridor = z > halfD && Math.abs(x) < halfW * 0.9;
    if (!inViewCorridor && (Math.abs(x) > halfW + margin || Math.abs(z) > halfD + margin)) return { x, z };
  }
  return { x: halfW + margin + spread * rand(), z: -halfD * rand() };
}

function buildSurroundings(
  kind: Exclude<OutdoorSurroundings, 'none'>,
  widthM: number,
  depthM: number,
  lite: boolean,
  env: EnvironmentSettings = {},
): Prop[] {
  const rand = seededRandom(kind.length * 1009 + Math.round(widthM * 7 + depthM * 13) + Math.round(env.seed ?? 0) * 7919);
  const hw = widthM / 2;
  const hd = depthM / 2;
  const extent = Math.max(widthM, depthM);
  const k = (lite ? 0.5 : 1) * (env.density ?? 1);
  const spreadK = env.spread ?? 1;
  const props: Prop[] = [];
  let s = 1;
  const scatter = (
    style: Prop['style'],
    count: number,
    margin: number,
    spread: number,
    size: () => [number, number, number],
    density = k,
    extra = false,
  ) => {
    for (let i = 0; i < Math.round(count * density); i += 1) {
      const { x, z } = ringPoint(rand, hw, hd, margin * Math.min(1.6, spreadK), spread * spreadK);
      const [w, d, h] = size();
      props.push({ style, x, z, w, d, h, rot: rand() * Math.PI * 2, seed: s++, extra });
    }
  };
  const tree = (): [number, number, number] => { const r = 4 + rand() * 3; return [r, r, 6 + rand() * 4]; };
  const palm = (): [number, number, number] => [3, 3, 5.5 + rand() * 3];
  const fir = (): [number, number, number] => { const r = 2.2 + rand() * 1.6; return [r, r, 8 + rand() * 6]; };

  if (kind === 'garden') {
    const m = 3;
    // Haies au cordeau sur les 4 côtés, ouvertes au milieu (entrées).
    for (const side of [-1, 1]) {
      const segW = hw + m - 1.6;
      props.push({ style: 'hedge', x: -(hw + m) / 2 - 0.8, z: side * (hd + m), w: segW, d: 0.8, h: 1.3, seed: s++ });
      props.push({ style: 'hedge', x: (hw + m) / 2 + 0.8, z: side * (hd + m), w: segW, d: 0.8, h: 1.3, seed: s++ });
      const segD = hd + m - 1.6;
      props.push({ style: 'hedge', x: side * (hw + m), z: -(hd + m) / 2 - 0.8, w: 0.8, d: segD, h: 1.3, seed: s++ });
      props.push({ style: 'hedge', x: side * (hw + m), z: (hd + m) / 2 + 0.8, w: 0.8, d: segD, h: 1.3, seed: s++ });
    }
    // Allée de cyprès dans l'axe, derrière la salle (la caméra arrive par l'entrée côté sud).
    for (let i = 0; i < Math.round(6 * k) + 2; i += 1) {
      for (const side of [-1, 1]) props.push({ style: 'cypress', x: side * 2.4, z: -(hd + m + 3 + i * 3.2), w: 1.2, d: 1.2, h: 7, seed: s++ });
    }
    scatter('shrub', 10, m + 2, 6, () => [2.4, 1.6, 0.9]);
    scatter('oak', 8, m + 8, extent * 0.8 + 8, tree);
  } else if (kind === 'park') {
    scatter('oak', 22, 4, extent + 20, tree);
    scatter('shrub', 10, 3, 10, () => [2.6, 1.8, 1]);
    scatter('boulder', 4, 5, 14, () => [1.6, 1.2, 0.8]);
  } else if (kind === 'beach') {
    scatter('palm', 12, 3, extent * 0.6 + 10, palm);
    scatter('boulder', 5, 4, 14, () => [2, 1.6, 0.9]);
  } else if (kind === 'countryside') {
    // Rangées de vignes des deux côtés.
    for (const side of [-1, 1]) {
      for (let r = 0; r < Math.round(9 * k) + 2; r += 1) {
        props.push({ style: 'vines', x: side * (hw + 5 + r * 2.2), z: 0, w: 0.5, d: depthM + 26, h: 1.3, seed: s++ });
      }
    }
    scatter('olive', 8, 4, 12, () => [3.2, 3.2, 4 + rand()]);
    scatter('cypress', 5, 20, 20, () => [1.3, 1.3, 8]);
  } else if (kind === 'forest') {
    scatter('fir', 46, 4, extent + 22, fir);
    scatter('oak', 12, 6, extent + 18, tree);
    scatter('shrub', 8, 2.5, 6, () => [2.4, 1.8, 1]);
  } else if (kind === 'courtyard') {
    const m = 4;
    for (const side of [-1, 1]) {
      props.push({ style: 'wall', x: 0, z: side * (hd + m), w: widthM + m * 2, d: 0.45, h: 1.1, seed: s++ });
      props.push({ style: 'wall', x: side * (hw + m), z: 0, w: 0.45, d: depthM + m * 2, h: 1.1, seed: s++ });
    }
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      props.push({ style: 'planter', x: cx * (hw + m - 1.2), z: cz * (hd + m - 1.2), w: 1.6, d: 0.6, h: 0.9, seed: s++ });
      props.push({ style: 'olive', x: cx * (hw + m + 3.5), z: cz * (hd + m + 3.5), w: 3.2, d: 3.2, h: 4.2, seed: s++ });
    }
    scatter('cypress', 8, m + 6, 14, () => [1.2, 1.2, 7]);
  } else if (kind === 'desert') {
    scatter('boulder', 14, 4, extent + 20, () => { const r = 1.5 + rand() * 3; return [r, r * 0.8, r * 0.6]; });
    // Oasis : palmiers regroupés dans un coin.
    const ox = hw + 9;
    const oz = -hd - 7;
    for (let i = 0; i < Math.round(7 * k) + 1; i += 1) {
      const a = rand() * Math.PI * 2;
      props.push({ style: 'palm', x: ox + Math.cos(a) * (4 + rand() * 3), z: oz + Math.sin(a) * (3 + rand() * 3), w: 3, d: 3, h: 5 + rand() * 3, seed: s++ });
    }
    props.push({ style: 'pond', x: ox, z: oz, w: 7, d: 5, h: 0.5, seed: s++ });
  }

  // Espèces ajoutées à la main (quantité exacte, indépendante de la densité).
  const lite2 = lite ? 0.5 : 1;
  const extraSize: Record<SurroundingSpecies, () => [number, number, number]> = {
    oak: tree,
    fir,
    palm,
    olive: () => [3.2, 3.2, 4 + rand()],
    cypress: () => [1.2, 1.2, 6.5 + rand() * 1.5],
    shrub: () => [2.4, 1.6, 0.9],
    boulder: () => { const r = 1.2 + rand() * 1.8; return [r, r * 0.8, r * 0.6]; },
    planter: () => [1.6, 0.6, 0.9],
    torch: () => [0.4, 0.4, 1.7],
  };
  for (const [species, count] of Object.entries(env.extraSpecies ?? {}) as [SurroundingSpecies, number][]) {
    const near = species === 'torch' || species === 'planter' || species === 'shrub';
    scatter(species, count, near ? 1.8 : 4, near ? 7 : extent * 0.8 + 12, extraSize[species], lite2, true);
  }

  const hiddenSpecies = new Set<string>(env.hiddenSpecies ?? []);
  const hideStructures = env.hiddenFeatures?.includes('structures');
  const hideWater = env.hiddenFeatures?.includes('water');
  return props.filter((p) => {
    if (!p.extra && hiddenSpecies.has(p.style)) return false;
    if (hideStructures && (p.style === 'hedge' || p.style === 'wall' || p.style === 'vines')) return false;
    if (hideWater && p.style === 'pond') return false;
    return true;
  });
}

function Vines({ d, h, detail }: { d: number; h: number; detail: number }) {
  const stakes = Math.max(2, Math.round(d / 5));
  return (
    <group>
      <group position={[0, h * 0.3, 0]} rotation={[0, Math.PI / 2, 0]}>
        <HedgeBody len={d} h={h * 0.75} thick={0.5} detail={detail} />
      </group>
      {Array.from({ length: stakes }, (_, i) => (
        <mesh key={i} position={[0, h * 0.5, -d / 2 + (i / (stakes - 1)) * d]} material={barkMat('#9c8c78')}>
          <boxGeometry args={[0.06, h, 0.06]} />
        </mesh>
      ))}
    </group>
  );
}

function LowStoneWall({ w, d, h }: { w: number; d: number; h: number }) {
  const len = Math.max(w, d);
  const mat = useMemo(
    () => texturedMat('wallstone', '/floors/gen/wall-stone.jpg', Math.max(1, Math.round(len / 2)), { roughness: 0.9, normalScale: 1.1 }),
    [len],
  );
  return (
    <group>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow material={mat}>
        <boxGeometry args={[w, h, d]} />
      </mesh>
      <mesh position={[0, h + 0.04, 0]} castShadow material={stoneMat('#efe9dd', 1)}>
        <boxGeometry args={[w + 0.08, 0.08, d + 0.08]} />
      </mesh>
    </group>
  );
}

function Dunes({ radius, inner }: { radius: number; inner: number }) {
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(inner, radius, 96, 24);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r = Math.sqrt(x * x + y * y);
      const t = Math.min(1, Math.max(0, (r - inner) / (radius * 0.35)));
      const hgt = (Math.sin(x * 0.09 + Math.sin(y * 0.05) * 2) * 0.5 + 0.5) * (Math.sin(y * 0.07 + x * 0.02) * 0.5 + 0.5);
      pos.setZ(i, hgt * 5 * t * t);
    }
    g.computeVertexNormals();
    return g;
  }, [radius, inner]);
  const mat = useMemo(() => texturedMat('dune', '/floors/gen/sand.jpg', Math.round(radius / 4), { roughness: 0.95, normalScale: 0.8, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3 }), [radius]);
  return <mesh geometry={geo} material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow />;
}

function Sea({ depthM, radius }: { depthM: number; radius: number }) {
  const water = useWaterMaterial('#1f78a0', Math.round(radius / 6), 1, true);
  const shoreZ = -depthM / 2 - 12;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, shoreZ - radius / 2]} material={water}>
        <planeGeometry args={[radius * 2.2, radius]} />
      </mesh>
      {/* Écume au bord de l'eau. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, shoreZ + 0.4]}>
        <planeGeometry args={[radius * 2.2, 1.2]} />
        <meshStandardMaterial color="#f4f7f6" transparent opacity={0.55} roughness={0.4} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, shoreZ + 2.2]}>
        <planeGeometry args={[radius * 2.2, 3.4]} />
        <meshStandardMaterial color="#b9a57f" transparent opacity={0.5} roughness={0.2} depthWrite={false} />
      </mesh>
    </group>
  );
}

const SCALABLE_STYLES = new Set<string>(['oak', 'palm', 'olive', 'cypress', 'fir', 'shrub', 'boulder', 'hedge', 'vines']);

export function OutdoorSurroundingsScene({
  kind,
  settings,
  widthM,
  depthM,
  lite = false,
  groundHoles,
}: {
  kind: OutdoorSurroundings;
  /** Contours (x, z en mètres, repère du plan) à percer dans le terrain : bassins de piscine. */
  groundHoles?: Array<Array<[number, number]>>;
  /** Réglages libres (`metadata.environment`) : terrain, densité, espèces, relief… */
  settings?: EnvironmentSettings | null;
  widthM: number;
  depthM: number;
  lite?: boolean;
}) {
  const roomDetail = useContext(FoliageDetailContext);
  const meta = kind === 'none' ? null : OUTDOOR_SURROUNDINGS_META[kind];
  const env = useMemo(() => resolveEnvironmentSettings(settings), [settings]);
  const radius = Math.max(70, Math.max(widthM, depthM) * 4 * Math.max(1, env.spread ?? 1));
  const groundUrl = env.groundUrl ?? meta?.groundUrl;
  const groundTileM = env.groundTileM ?? (env.groundUrl ? 2.5 : meta?.groundTileM ?? 2.5);
  const groundMat = useMemo(() => {
    if (!groundUrl) return null;
    return texturedMat('ground', groundUrl, Math.round((radius * 2) / groundTileM), {
      roughness: 0.95,
      normalScale: 0.9,
      ...BELOW_FLOOR,
      ...(env.groundTint ? { color: env.groundTint } : {}),
    });
  }, [groundUrl, groundTileM, radius, env.groundTint]);
  const props = useMemo(
    () => (kind === 'none' ? [] : buildSurroundings(kind, widthM, depthM, lite, env)),
    [kind, widthM, depthM, lite, env],
  );
  const groundGeo = useMemo(() => {
    if (!groundHoles || groundHoles.length === 0) return null;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
    groundHoles.forEach((h) => shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z)))));
    const g = new THREE.ShapeGeometry(shape, 64);
    // UV comme le disque d’origine (0–1 sur le diamètre) pour garder la même répétition de texture.
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / (radius * 2) + 0.5, uv.getY(i) / (radius * 2) + 0.5);
    return g;
  }, [groundHoles, radius]);
  useEffect(() => () => groundGeo?.dispose(), [groundGeo]);
  if (!meta || !groundMat) return null;
  const scale = env.vegetationScale ?? 1;
  const farDetail = (lite ? 0.12 : 0.22) * roomDetail;
  const showRelief = !env.hiddenFeatures?.includes('relief');
  const showWater = !env.hiddenFeatures?.includes('water');
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} material={groundMat} geometry={groundGeo ?? undefined} receiveShadow>
        {groundGeo ? null : <circleGeometry args={[radius, 64]} />}
      </mesh>
      {kind === 'desert' && showRelief ? <Dunes radius={radius} inner={Math.max(widthM, depthM) * 0.9 + 6} /> : null}
      {kind === 'beach' && showWater ? <Sea depthM={depthM} radius={radius} /> : null}
      {props.map((p, i) => {
        const k = SCALABLE_STYLES.has(p.style) ? scale : 1;
        const w = p.w * k;
        const d = p.style === 'hedge' || p.style === 'vines' ? p.d : p.d * k;
        const h = p.h * k;
        return (
          <group key={i} position={[p.x, 0, p.z]} rotation={[0, p.style === 'hedge' || p.style === 'wall' || p.style === 'vines' ? 0 : p.rot ?? 0, 0]}>
            {p.style === 'fir' ? (
              <Cypress w={w} d={d} h={h} seed={p.seed} conifer detail={farDetail} />
            ) : p.style === 'vines' ? (
              // Seuls les premiers rangs se voient de près.
              <Vines d={p.d} h={h} detail={Math.abs(p.x) < widthM / 2 + 8 ? 0.6 * roomDetail : farDetail * 0.4} />
            ) : p.style === 'wall' ? (
              <LowStoneWall w={p.w} d={p.d} h={p.h} />
            ) : (
              <LandscapeMesh style={p.style} w={p.style === 'hedge' ? p.w : w} d={d} heightM={h} seed={p.seed + 500} detail={farDetail} />
            )}
          </group>
        );
      })}
    </group>
  );
}
