'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ThreeEvent } from '@react-three/fiber';
import { getDetailSet, withRepeat, type DetailKind } from '@/lib/roomSurfaceFinish';
import type { SeatMaterial } from '@/lib/roomLayoutUtils';

/**
 * Rangée de fauteuils de salle (théâtre / amphithéâtre) rendue en instances :
 * assise et dossier capitonnés à arêtes arrondies, coque arrière, joues latérales
 * partagées entre deux sièges avec accoudoir bois, plaque de numéro laiton.
 * Repère d’un siège : face vers +z, sol en y = 0.
 */

export type SeatPose = { localX: number; localZ: number; y: number; faceY: number };
/** `folding` : siège d’amphi en contreplaqué sur pied ; `bench` : place marquée sur un banc continu. */
export type TheaterSeatVariant = 'theater' | 'lounge' | 'cinema' | 'folding' | 'bench';

const PICKED = '#93c5fd';
const BLOCKED = '#64748b';

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; colors?: string[] };

/** Tissu de l’assise : trame, velours ou cuir, en relief sous la teinte choisie. */
const FABRIC: Partial<Record<SeatMaterial, DetailKind>> = {
  velvet: 'velvet', leather: 'leather', linen: 'linen', fabric: 'fabricWeave', boucle: 'boucle', suede: 'suede',
};

type Rounded = (w: number, h: number, d: number, r: number, rotX?: number, pos?: [number, number, number]) => THREE.BufferGeometry;

const roundedBox = (light: boolean): Rounded => (w, h, d, r, rotX = 0, pos = [0, 0, 0]) => {
  // Un arrondi de quelques millimètres (plaque, coque) se passe de facettes intermédiaires.
  // Salle de plus de mille fauteuils : une seule facette par arête, et des pièces fines sans arrondi.
  const g = light && r < 0.03
    ? new THREE.BoxGeometry(w, h, d)
    : new RoundedBoxGeometry(w, h, d, light ? 1 : r >= 0.04 ? 3 : r >= 0.015 ? 2 : 1, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
  if (rotX) g.rotateX(rotX);
  g.translate(...pos);
  return g;
};

type SeatGeometries = Record<'cushion' | 'back' | 'shell' | 'pan' | 'standard' | 'arm' | 'plate' | 'cup', THREE.BufferGeometry | null>;

function seatGeometries(variant: TheaterSeatVariant, spacing: number, light: boolean, benchM: number): SeatGeometries {
  const rounded = roundedBox(light);
  const w = Math.min(0.5, spacing - 0.06);
  const none = { cushion: null, back: null, shell: null, pan: null, standard: null, arm: null, plate: null, cup: null };
  if (variant === 'folding') {
    // Assise et dossier moulés, traverse et montants d’acier, comme dans un amphi universitaire.
    return {
      ...none,
      cushion: rounded(w - 0.05, 0.028, 0.4, 0.012, -0.09, [0, 0.45, 0.05]),
      back: rounded(w - 0.05, 0.34, 0.026, 0.012, -0.2, [0, 0.77, -0.19]),
      shell: rounded(spacing, 0.045, 0.045, 0.01, 0, [0, 0.4, -0.16]),
      standard: rounded(0.035, 0.42, 0.09, 0.01, 0, [0, 0.21, -0.16]),
      pan: rounded(0.05, 0.4, 0.03, 0.01, -0.16, [0, 0.56, -0.18]),
    };
  }
  if (variant === 'bench') return { ...none, cushion: rounded(w - 0.02, 0.035, 0.36, 0.014, 0, [0, benchM + 0.018, 0]) };
  if (variant === 'cinema') {
    // Fauteuil de multiplexe : assise épaisse, dossier haut avec appui-tête,
    // joues pleines jusqu’au sol et larges accoudoirs avec porte-gobelet.
    const cw = Math.min(0.5, spacing - 0.05);
    return {
      cushion: rounded(cw, 0.15, 0.5, 0.06, -0.06, [0, 0.43, 0.07]),
      back: rounded(cw - 0.01, 0.8, 0.16, 0.07, -0.2, [0, 0.9, -0.19]),
      shell: rounded(cw + 0.01, 0.84, 0.04, 0.018, -0.2, [0, 0.9, -0.285]),
      pan: rounded(cw - 0.02, 0.06, 0.46, 0.012, -0.06, [0, 0.34, 0.05]),
      standard: rounded(0.07, 0.64, 0.66, 0.025, 0, [0, 0.32, -0.04]),
      arm: rounded(0.11, 0.06, 0.62, 0.028, 0, [0, 0.67, 0.0]),
      plate: rounded(0.07, 0.026, 0.006, 0.002, -0.2, [0, 1.12, -0.31]),
      cup: (() => {
        const g = new THREE.TorusGeometry(0.038, 0.009, 6, 16);
        g.rotateX(Math.PI / 2);
        g.translate(0, 0.705, 0.22);
        return g;
      })(),
    };
  }
  if (variant === 'lounge') {
    return {
      cushion: rounded(w, 0.14, 0.52, 0.05, -0.05, [0, 0.42, 0.04]),
      back: rounded(w, 0.42, 0.14, 0.06, -0.22, [0, 0.68, -0.21]),
      shell: rounded(w + 0.02, 0.36, 0.03, 0.012, -0.22, [0, 0.62, -0.29]),
      pan: rounded(w, 0.05, 0.5, 0.012, 0, [0, 0.33, 0.02]),
      standard: rounded(0.06, 0.5, 0.6, 0.02, 0, [0, 0.25, -0.03]),
      arm: rounded(0.09, 0.05, 0.56, 0.02, 0, [0, 0.55, -0.02]),
      plate: rounded(0.07, 0.025, 0.006, 0.002, -0.22, [0, 0.78, -0.305]),
      cup: null,
    };
  }
  return {
    cushion: rounded(w - 0.02, 0.1, 0.46, 0.04, -0.08, [0, 0.45, 0.05]),
    back: rounded(w - 0.01, 0.58, 0.1, 0.045, -0.2, [0, 0.8, -0.2]),
    shell: rounded(w + 0.005, 0.62, 0.03, 0.014, -0.2, [0, 0.8, -0.265]),
    pan: rounded(w - 0.03, 0.03, 0.42, 0.01, -0.08, [0, 0.385, 0.04]),
    standard: rounded(0.05, 0.6, 0.5, 0.018, 0, [0, 0.3, -0.07]),
    arm: rounded(0.075, 0.035, 0.46, 0.016, 0, [0, 0.62, -0.04]),
    plate: rounded(0.065, 0.024, 0.006, 0.002, -0.2, [0, 1.05, -0.338]),
    cup: null,
  };
}

function Instanced({ part, ...rest }: Omit<Parameters<typeof InstancedPart>[0], 'part'> & { part: Part | null }) {
  return part ? <InstancedPart part={part} {...rest} /> : null;
}

function InstancedPart({ part, castShadow, onPick, onDown }: { part: Part; castShadow: boolean; onPick?: (e: ThreeEvent<MouseEvent>) => void; onDown?: (e: ThreeEvent<PointerEvent>) => void }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const col = new THREE.Color();
    part.matrices.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      if (part.colors) mesh.setColorAt(i, col.set(part.colors[i]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [part]);
  if (!part.matrices.length) return null;
  return (
    <instancedMesh
      key={part.matrices.length}
      ref={ref}
      args={[part.geometry, part.material, part.matrices.length]}
      castShadow={castShadow}
      receiveShadow
      onClick={onPick}
      onPointerDown={onDown ?? (onPick ? (e) => e.stopPropagation() : undefined)}
    />
  );
}

export function TheaterSeatRow({
  poses,
  spacing,
  seatColor,
  frameColor,
  variant = 'theater',
  picked = [],
  blocked,
  castShadow = false,
  onSeat,
  onSeatDown,
  light = false,
  benchM = 0.44,
  seatMaterial,
  shellColor,
}: {
  /** Appui sur un fauteuil (déplacer son bloc). */
  onSeatDown?: (index: number, e: ThreeEvent<PointerEvent>) => void;
  /** Fauteuils simplifiés, pour les salles de plus de mille places. */
  light?: boolean;
  /** Hauteur du banc continu, pour la variante `bench`. */
  benchM?: number;
  seatMaterial?: SeatMaterial;
  /** Teinte de la coque arrière (dossiers bois d’un théâtre). */
  shellColor?: string;
  poses: SeatPose[];
  spacing: number;
  seatColor: string;
  frameColor: string;
  variant?: TheaterSeatVariant;
  picked?: number[];
  blocked?: Set<number>;
  castShadow?: boolean;
  onSeat?: (index: number, e: ThreeEvent<MouseEvent>) => void;
}) {
  const geos = useMemo(() => seatGeometries(variant, spacing, light, benchM), [variant, spacing, light, benchM]);
  useLayoutEffect(() => () => Object.values(geos).forEach((g) => g?.dispose()), [geos]);

  const mats = useMemo(() => {
    const detail = getDetailSet(FABRIC[seatMaterial ?? 'velvet'] ?? 'velvet');
    const leather = seatMaterial === 'leather';
    const upholstery = new (light ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial)({
      color: '#ffffff',
      map: withRepeat(detail.map, 2, 2),
      normalMap: withRepeat(detail.normalMap, 2, 2),
      normalScale: new THREE.Vector2(detail.normalScale, detail.normalScale),
      roughnessMap: withRepeat(detail.roughnessMap, 2, 2),
      roughness: leather ? 0.55 : 0.92,
      ...(light ? {} : {
      // Reflet velours discret : un voile blanc trop fort délavait la teinte du tissu.
      sheen: variant === 'theater' ? 0.5 : variant === 'cinema' ? 0.3 : 0.4,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#ffffff'),
      }),
    });
    const wood = getDetailSet('woodGrain');
    const cinema = variant === 'cinema';
    if (variant === 'folding') {
      const ply = seatMaterial === 'wood'
        ? { map: withRepeat(wood.map, 1, 1, true), normalMap: withRepeat(wood.normalMap, 1, 1, true), normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.42 }
        : { roughness: 0.5 };
      const steel = () => new THREE.MeshStandardMaterial({ color: '#5b5f63', roughness: 0.45, metalness: 0.6 });
      upholstery.dispose();
      return { upholstery: new THREE.MeshStandardMaterial({ color: '#ffffff', ...ply }), shell: steel(), standard: steel(), arm: steel(), brass: steel(), cupMat: steel() };
    }
    const shell = new THREE.MeshStandardMaterial({
      color: shellColor ?? (variant === 'theater' ? '#3d342d' : cinema ? '#4a444b' : frameColor),
      roughness: shellColor ? 0.5 : variant === 'theater' ? 0.45 : cinema ? 0.75 : 0.6,
      metalness: 0.05,
      // Coque teintée : contreplaqué verni, veines dans la hauteur du dossier.
      ...(shellColor ? { map: withRepeat(wood.map, 1, 1, true), normalMap: withRepeat(wood.normalMap, 1, 1, true), normalScale: new THREE.Vector2(0.3, 0.3) } : {}),
    });
    const standard = new THREE.MeshStandardMaterial({
      color: variant === 'theater' ? '#46403a' : cinema ? '#544e55' : frameColor,
      roughness: cinema ? 0.85 : 0.5,
      metalness: variant === 'theater' ? 0.35 : 0.05,
    });
    const arm = new THREE.MeshStandardMaterial({
      color: shellColor ?? (variant === 'theater' ? '#5b3a22' : cinema ? '#2a2629' : frameColor),
      roughness: cinema ? 0.7 : 0.45,
      ...(shellColor || variant === 'theater' ? { map: wood.map, normalMap: wood.normalMap, normalScale: new THREE.Vector2(0.35, 0.35) } : {}),
    });
    const cupMat = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.4, metalness: 0.5 });
    const brass = new THREE.MeshStandardMaterial({ color: '#c4a35a', metalness: 0.8, roughness: 0.25 });
    return { upholstery, shell, standard, arm, brass, cupMat };
  }, [variant, frameColor, light, seatMaterial, shellColor]);
  useLayoutEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  // Comparés par contenu : refaire la rangée à chaque rendu React l'empêchait d'être allégée.
  const pickedKey = picked.join(',');
  const blockedKey = blocked ? [...blocked].join(',') : '';
  const parts = useMemo(() => {
    const seatM: THREE.Matrix4[] = [];
    const colors: string[] = [];
    const standM: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const pickedSet = new Set(picked);
    const at = (p: SeatPose, dx = 0) => {
      q.setFromAxisAngle(up, p.faceY);
      const off = new THREE.Vector3(dx, 0, 0).applyQuaternion(q);
      return new THREE.Matrix4().compose(new THREE.Vector3(p.localX + off.x, p.y, p.localZ + off.z), q.clone(), one);
    };
    poses.forEach((p, i) => {
      seatM.push(at(p));
      colors.push(blocked?.has(i) ? BLOCKED : pickedSet.has(i) ? PICKED : seatColor);
      // Joue gauche partagée avec le voisin ; joue droite en bout de bloc (allée ou fin de rang).
      standM.push(at(p, -spacing / 2));
      const next = poses[i + 1];
      const gap = next ? Math.hypot(next.localX - p.localX, next.localZ - p.localZ) : Infinity;
      if (gap > spacing * 1.35) standM.push(at(p, spacing / 2));
    });
    const part = (geometry: THREE.BufferGeometry | null, material: THREE.Material, matrices: THREE.Matrix4[], tints?: string[]): Part | null =>
      geometry && { geometry, material, matrices, colors: tints };
    return {
      cushion: part(geos.cushion, mats.upholstery, seatM, colors),
      back: part(geos.back, mats.upholstery, seatM, colors),
      shell: part(geos.shell, mats.shell, seatM),
      pan: part(geos.pan, mats.shell, seatM),
      plate: part(geos.plate, mats.brass, seatM),
      standard: part(geos.standard, mats.standard, standM),
      arm: part(geos.arm, mats.arm, standM),
      cup: part(geos.cup, mats.cupMat, standM),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poses, spacing, pickedKey, blockedKey, seatColor, geos, mats]);

  const down = onSeatDown ? (e: ThreeEvent<PointerEvent>) => { if (e.instanceId != null) onSeatDown(e.instanceId, e); } : undefined;
  const pick = onSeat
    ? (e: ThreeEvent<MouseEvent>) => {
        if (e.instanceId == null) return;
        onSeat(e.instanceId, e);
      }
    : undefined;

  return (
    <group>
      <Instanced part={parts.cushion} castShadow={castShadow} onPick={pick} onDown={down} />
      <Instanced part={parts.back} castShadow={castShadow} onPick={pick} onDown={down} />
      <Instanced part={parts.shell} castShadow={castShadow} />
      {light ? null : <Instanced part={parts.pan} castShadow={false} />}
      {light ? null : <Instanced part={parts.plate} castShadow={false} />}
      <Instanced part={parts.standard} castShadow={castShadow} />
      <Instanced part={parts.arm} castShadow={castShadow} />
      {light ? null : <Instanced part={parts.cup} castShadow={false} />}
    </group>
  );
}
