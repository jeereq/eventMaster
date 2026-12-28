'use client';

/** Bouquets, guirlandes et plantes : placement par instances des formes de `botanyGeometry`. */

import React, { createContext, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SurfaceMat } from '@/components/room/SurfaceMaterial';
import { GOLDEN_ANGLE, leafGeometry, orchidGeometry, palmFrondGeometry, plantRand, roseGeometry } from '@/components/room/botanyGeometry';

export type Sprig = {
  at: [number, number, number];
  /** Direction vers laquelle la fleur s'ouvre (ou la feuille pousse). */
  dir: [number, number, number];
  size: number;
  spin?: number;
  color: string;
};

const UP = new THREE.Vector3(0, 1, 0);

/** Teinte légèrement décalée d'une fleur à l'autre : aucun bouquet réel n'est uniforme. */
export function varyColor(color: string, seed: number, amount = 0.05): string {
  const c = new THREE.Color(color);
  c.offsetHSL((plantRand(seed, 21) - 0.5) * amount * 0.4, 0, (plantRand(seed, 22) - 0.5) * amount);
  return `#${c.getHexString()}`;
}

/** Densité du feuillage : 1 sur ordinateur, moins sur téléphone et dans les très grandes salles. */
export const FoliageDetailContext = createContext(1);

/** three retourne la normale au dos des faces ; sur un feuillage cela ferait une feuille sur deux noire. */
const EVEN_LIT = {
  onBeforeCompile: (shader: { fragmentShader: string }) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;',
    );
  },
  customProgramCacheKey: () => 'feuillage-deux-faces',
};

export function Sprigs({ geometry, items, roughness = 0.62, castShadow = true, receiveShadow = true, evenLit = false }: { geometry: THREE.BufferGeometry; items: Sprig[]; roughness?: number; castShadow?: boolean; receiveShadow?: boolean; /** Feuillage : même éclairage des deux côtés de la feuille (normales tournées vers l'extérieur de la couronne). */ evenLit?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const dir = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const c = new THREE.Color();
    items.forEach((it, i) => {
      q.setFromUnitVectors(UP, dir.set(...it.dir).normalize()).multiply(spin.setFromAxisAngle(UP, it.spin ?? 0));
      mesh.setMatrixAt(i, m.compose(pos.set(...it.at), q, scale.setScalar(it.size)));
      mesh.setColorAt(i, c.set(it.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    // La géométrie est partagée (cache) : elle ne doit pas être libérée avec le bouquet.
    <instancedMesh key={items.length} ref={ref} args={[geometry, undefined, items.length]} castShadow={castShadow} receiveShadow={receiveShadow} dispose={null}>
      <meshStandardMaterial vertexColors roughness={roughness} side={THREE.DoubleSide} {...(evenLit ? EVEN_LIT : null)} />
    </instancedMesh>
  );
}

const LEAF_GREENS = ['#4a6b45', '#5b7d50', '#3f5f43', '#6d8a5e'];

/** Bouquet en dôme (ou en boule) : fleurs serrées et collerette de feuilles. Rayon hors tout ≈ `radius`. */
export function BloomDome({
  radius,
  colors,
  count = 16,
  reach = 0.55,
  leaves = 9,
  light = true,
  seed = 1,
}: {
  radius: number;
  colors: string[];
  count?: number;
  /** Part de sphère couverte : 0,5 = demi-dôme, 1 = boule entière. */
  reach?: number;
  leaves?: number;
  light?: boolean;
  seed?: number;
}) {
  // Le tableau de couleurs est souvent littéral : comparé par contenu.
  const palette = colors.join('|');
  const { roses, foliage } = useMemo(() => {
    const tints = palette.split('|');
    // Taille telle que les fleurs se touchent sur la surface couverte.
    const size = radius * Math.min(0.7, 2.05 * Math.sqrt(reach / count));
    const core = radius - size * 0.85;
    const roseItems: Sprig[] = Array.from({ length: count }, (_, i) => {
      const y = 1 - ((i + 0.5) / count) * 2 * reach;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * GOLDEN_ANGLE + seed;
      const dir: [number, number, number] = [Math.cos(a) * r, y, Math.sin(a) * r];
      const s = size * (0.85 + 0.3 * plantRand(i + seed, 2));
      return { at: [dir[0] * core, dir[1] * core, dir[2] * core], dir, size: s, spin: plantRand(i, 3) * 6.28, color: varyColor(tints[i % tints.length], i + seed) };
    });
    const leafItems: Sprig[] = Array.from({ length: leaves }, (_, i) => {
      const a = (i / leaves) * Math.PI * 2 + plantRand(i + seed, 4);
      const y = 1 - 2 * reach + 0.12 + plantRand(i, 5) * 0.35;
      return {
        at: [Math.cos(a) * core * 0.6, y * core * 0.8, Math.sin(a) * core * 0.6],
        dir: [Math.cos(a), 0.3 + plantRand(i, 6) * 0.45, Math.sin(a)],
        size: radius * (0.62 + 0.3 * plantRand(i, 7)),
        spin: Math.PI / 2 - a + (plantRand(i, 8) - 0.5),
        color: LEAF_GREENS[i % LEAF_GREENS.length],
      };
    });
    return { roses: roseItems, foliage: leafItems };
  }, [radius, palette, count, reach, leaves, seed]);
  return (
    <group>
      {/* Cœur de feuillage : bouche les jours entre les fleurs */}
      <mesh scale={radius * 0.56}>
        <icosahedronGeometry args={[1, 2]} />
        <meshStandardMaterial color="#48603f" roughness={0.95} />
      </mesh>
      <Sprigs geometry={roseGeometry(light)} items={roses} evenLit receiveShadow={false} />
      <Sprigs geometry={leafGeometry(0.22, 0.3)} items={foliage} roughness={0.7} />
    </group>
  );
}

/** Guirlande dense le long d'une courbe : roses, petites fleurs et feuillage tout autour du support. */
export function FlowerGarland({ curve, thickness, colors, seed = 3 }: { curve: THREE.Curve<THREE.Vector3>; thickness: number; colors: string[]; seed?: number }) {
  const palette = colors.join('|');
  const { roses, foliage, tube } = useMemo(() => {
    const tints = palette.split('|');
    const len = curve.getLength();
    const frames = curve.computeFrenetFrames(1, false);
    const side = frames.binormals[0];
    const place = (t: number, a: number, r: number) => {
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const n = new THREE.Vector3().crossVectors(side, tan).normalize();
      const dir = n.multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      return { at: p.addScaledVector(dir, r).toArray() as [number, number, number], dir: dir.toArray() as [number, number, number] };
    };
    const n = Math.round((len / thickness) * 5.5);
    const roseItems: Sprig[] = Array.from({ length: n }, (_, i) => {
      const t = Math.min(1, Math.max(0, (i + 0.5) / n + (plantRand(i + seed, 1) - 0.5) / n));
      const { at, dir } = place(t, i * GOLDEN_ANGLE, thickness * 0.42);
      const big = plantRand(i + seed, 2);
      return { at, dir, size: thickness * (0.42 + 0.28 * big * big), spin: big * 6.28, color: varyColor(tints[Math.floor(plantRand(i, 9) * tints.length)], i + seed, 0.07) };
    });
    const m = Math.round((len / thickness) * 6);
    const leafItems: Sprig[] = Array.from({ length: m }, (_, i) => {
      const { at, dir } = place((i + 0.5) / m, i * GOLDEN_ANGLE + 1, thickness * 0.3);
      const lean = curve.getTangentAt((i + 0.5) / m).multiplyScalar(plantRand(i, 4) * 1.6 - 0.8);
      return {
        at,
        dir: [dir[0] + lean.x, dir[1] + lean.y, dir[2] + lean.z],
        size: thickness * (0.7 + 0.55 * plantRand(i, 5)),
        spin: plantRand(i, 6) * 6.28,
        color: LEAF_GREENS[i % LEAF_GREENS.length],
      };
    });
    return { roses: roseItems, foliage: leafItems, tube: new THREE.TubeGeometry(curve, 48, thickness * 0.4, 8, false) };
  }, [curve, thickness, palette, seed]);
  return (
    <group>
      <mesh geometry={tube}>
        <meshStandardMaterial color="#48603f" roughness={0.95} />
      </mesh>
      <Sprigs geometry={roseGeometry(true)} items={roses} evenLit receiveShadow={false} />
      <Sprigs geometry={leafGeometry(0.22, 0.3)} items={foliage} roughness={0.7} />
    </group>
  );
}

/** Hampes d'orchidée papillon : tige arquée, fleurs étagées, boutons en bout. */
export function OrchidStems({ height, color, y, spread }: { height: number; color: string; y: number; spread: number }) {
  const { stems, blooms } = useMemo(() => {
    const curves = Array.from({ length: 3 }, (_, k) => {
      const a = (k / 3) * Math.PI * 2 + 0.7;
      const h = height * (0.8 + 0.2 * plantRand(k, 1));
      const c = Math.cos(a);
      const s = Math.sin(a);
      return new THREE.CatmullRomCurve3([
        new THREE.Vector3(c * 0.02, y, s * 0.02),
        new THREE.Vector3(c * spread * 0.3, y + h * 0.6, s * spread * 0.3),
        new THREE.Vector3(c * spread * 0.75, y + h * 0.95, s * spread * 0.75),
        new THREE.Vector3(c * spread * 1.35, y + h * 0.88, s * spread * 1.35),
      ]);
    });
    const items: Sprig[] = curves.flatMap((curve, k) =>
      Array.from({ length: 6 }, (_, i) => {
        const p = curve.getPointAt(0.5 + (i / 5) * 0.48);
        const tan = curve.getTangentAt(0.5 + (i / 5) * 0.48);
        const a = Math.atan2(tan.z, tan.x) + (i % 2 ? 0.7 : -0.7);
        return {
          at: [p.x + Math.cos(a) * 0.015, p.y - 0.01, p.z + Math.sin(a) * 0.015] as [number, number, number],
          dir: [Math.cos(a), 0.15, Math.sin(a)] as [number, number, number],
          size: spread * (0.42 - i * 0.035),
          color: varyColor(color, k * 7 + i),
        };
      }),
    );
    return { stems: curves.map((curve) => new THREE.TubeGeometry(curve, 20, 0.0045, 6, false)), blooms: items };
  }, [height, color, y, spread]);
  return (
    <group>
      {stems.map((g, i) => (
        <mesh key={i} geometry={g} castShadow>
          <meshStandardMaterial color="#5c7a3f" roughness={0.7} />
        </mesh>
      ))}
      <Sprigs geometry={orchidGeometry()} items={blooms} roughness={0.5} />
    </group>
  );
}

/** Palmier d'intérieur (kentia) en cache-pot. `spread` = rayon maximal du feuillage. */
export function PottedPalm({ height = 1.7, spread = 0.62, seed = 1, potColor = '#d9d2c5' }: { height?: number; spread?: number; seed?: number; potColor?: string }) {
  const potH = 0.36;
  const pot = useMemo(() => {
    const pts = [[0, 0], [0.13, 0], [0.145, 0.01], [0.185, potH - 0.03], [0.195, potH - 0.02], [0.195, potH], [0.178, potH], [0.17, potH - 0.05], [0, potH - 0.05]];
    return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 32);
  }, []);
  const fronds = useMemo<Sprig[]>(() => {
    const n = 11;
    return Array.from({ length: n }, (_, i) => {
      const a = i * GOLDEN_ANGLE + seed;
      const young = i / (n - 1);
      // Les jeunes palmes montent droit, les anciennes s'ouvrent vers l'extérieur.
      const upright = 0.42 * young;
      const len = Math.min((height - potH) * 1.2, spread / (0.66 - upright));
      return {
        at: [Math.cos(a) * 0.03, potH - 0.06, Math.sin(a) * 0.03],
        dir: [-Math.sin(a) * upright, 1, -Math.cos(a) * upright],
        size: len * (0.92 + 0.16 * plantRand(i + seed, 2)),
        spin: a,
        color: varyColor(i % 3 ? '#3f6b3a' : '#557f42', i + seed, 0.08),
      };
    });
  }, [height, spread, seed]);
  return (
    <group>
      <mesh geometry={pot} castShadow receiveShadow>
        <SurfaceMat color={potColor} finish="ceramic" roughness={0.45} />
      </mesh>
      <mesh position={[0, potH - 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.17, 24]} />
        <meshStandardMaterial color="#3a2a1e" roughness={1} />
      </mesh>
      <Sprigs geometry={palmFrondGeometry()} items={fronds} roughness={0.55} />
    </group>
  );
}
