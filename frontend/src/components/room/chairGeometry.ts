/**
 * Formes de chaises détaillées, fusionnées par matière : une chaise complète tient en deux
 * appels de rendu (structure + garniture) au lieu d'une dizaine, passepoil compris.
 *
 * Géométries mises en cache par dimensions et partagées : l'appelant ne les libère jamais.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cachedGeometry, legGeometry, softBoxGeometry } from './furnitureGeometry.ts';

type Vec3 = [number, number, number];
type PlacedPart = { g: THREE.BufferGeometry; pos?: Vec3; rot?: Vec3; scale?: Vec3 };

/** Arrondi du rembourrage vers le bord (1 = lentille, 0 = plaque). */
const PUFF = 0.55;

const mm = (n: number) => Math.round(n * 1000);
const spow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

/** Fusionne des pièces placées en une seule géométrie (position, normale, uv). */
export function mergeParts(parts: PlacedPart[]): THREE.BufferGeometry {
  const placed = parts.map(({ g, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] }) => {
    const c = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv'] as const) c.setAttribute(name, g.attributes[name].clone());
    const count = g.attributes.position.count;
    c.setIndex(g.index ? Array.from(g.index.array) : Array.from({ length: count }, (_, i) => i));
    c.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(...scale),
      ),
    );
    return c;
  });
  const merged = mergeGeometries(placed);
  placed.forEach((c) => c.dispose());
  if (!merged) throw new Error('Pièces de chaise incompatibles');
  return merged;
}

/** Contour arrondi (superellipse) : `round` = 1 donne une ellipse, 0,3 un rectangle aux coins doux. */
function outlinePoint(w: number, h: number, round: number, a: number): [number, number] {
  return [(w / 2) * spow(Math.cos(a), round), (h / 2) * spow(Math.sin(a), round)];
}

/**
 * Panneau garni dans le plan XY, épaisseur selon Z : bombé au centre des deux faces et
 * arrondi vers le bord, comme une mousse tendue sous le tissu.
 */
export function paddedPanelGeometry(w: number, h: number, thick: number, round: number, fine = true): THREE.BufferGeometry {
  const puff = PUFF;
  return cachedGeometry(`padded:${mm(w)}:${mm(h)}:${mm(thick)}:${mm(round)}:${Number(fine)}`, () => {
    const lon = fine ? 28 : 20;
    const lat = fine ? 8 : 6;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const push = (x: number, y: number, z: number) => {
      positions.push(x, y, z);
      uvs.push(x / w + 0.5, y / h + 0.5);
    };
    push(0, 0, -thick / 2);
    for (let j = 1; j < lat; j += 1) {
      const v = -Math.PI / 2 + (Math.PI * j) / lat;
      const reach = Math.cos(v) ** puff;
      const z = (thick / 2) * spow(Math.sin(v), puff);
      for (let i = 0; i < lon; i += 1) {
        const [x, y] = outlinePoint(w, h, round, (i / lon) * Math.PI * 2);
        push(x * reach, y * reach, z);
      }
    }
    push(0, 0, thick / 2);
    const top = positions.length / 3 - 1;
    const at = (j: number, i: number) => 1 + (j - 1) * lon + (i % lon);
    for (let i = 0; i < lon; i += 1) {
      indices.push(0, at(1, i + 1), at(1, i));
      for (let j = 1; j < lat - 1; j += 1) {
        indices.push(at(j, i), at(j, i + 1), at(j + 1, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i));
      }
      indices.push(at(lat - 1, i), at(lat - 1, i + 1), top);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  });
}

/** Jonc qui suit le contour du panneau : passepoil cousu (fin) ou cadre métallique (épais). */
export function outlineTubeGeometry(w: number, h: number, round: number, radius: number, fine = true): THREE.BufferGeometry {
  return cachedGeometry(`outline:${mm(w)}:${mm(h)}:${mm(round)}:${Math.round(radius * 10000)}:${Number(fine)}`, () => {
    // Points à pas régulier : la superellipse paramétrée les entasserait dans les angles.
    const raw = Array.from({ length: 361 }, (_, i) => outlinePoint(w, h, round, (i / 360) * Math.PI * 2));
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < 360; i += 1) {
      path.add(new THREE.LineCurve3(new THREE.Vector3(...raw[i], 0), new THREE.Vector3(...raw[i + 1], 0)));
    }
    const points = path.getSpacedPoints(48).slice(0, 48);
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), fine ? 40 : 28, radius, fine ? 5 : 4, true);
  });
}

export type ChairDims = { sw: number; sh: number; sd: number; seatH: number; backH: number };
export type ChairGeometries = { frame: THREE.BufferGeometry; upholstery: THREE.BufferGeometry };

function dimsKey(d: ChairDims): string {
  return [d.sw, d.sh, d.sd, d.seatH, d.backH].map(mm).join(':');
}

/**
 * Hauteur du rembourrage à 80 % du contour : la couture du dossier y affleure, large et peu saillante
 * (un jonc trop fin scintille de loin). */
const SEAM_Z = 0.031 * (1 - 0.8 ** (2 / PUFF)) ** (PUFF / 2) - 0.0035;

const FLAT: Vec3 = [-Math.PI / 2, 0, 0];

function fourLegs(d: ChairDims, g: THREE.BufferGeometry): PlacedPart[] {
  return [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ g, pos: [sx * d.sw * 0.38, d.seatH / 2, sz * d.sd * 0.36] as Vec3 })));
}

/** Galette d'assise bombée, passepoil à mi-épaisseur. `y` = dessous de la galette. */
function seatPad(w: number, d: number, thick: number, y: number, round: number, piping: boolean): PlacedPart[] {
  const pos: Vec3 = [0, y + thick / 2, 0];
  return [
    { g: paddedPanelGeometry(w, d, thick, round, piping), pos, rot: FLAT },
    ...(piping ? [{ g: outlineTubeGeometry(w * 1.004, d * 1.004, round, 0.0055), pos, rot: FLAT }] : []),
  ];
}

/** Chaise de banquet : assise ronde garnie, dossier rembourré tenu dans un cadre métallique. */
export function banquetChairGeometries(
  d: ChairDims,
  o: { legR: number; cushion: boolean; arms: boolean; piping: boolean },
): ChairGeometries {
  const key = `banquet:${dimsKey(d)}:${mm(o.legR)}:${Number(o.cushion)}${Number(o.arms)}`;
  const tilt = -0.1;
  const gap = 0.045;
  const panelH = d.backH - gap;
  const backPos: Vec3 = [0, d.seatH + gap + panelH / 2, -d.sd * 0.43];
  const panelW = d.sw * 0.9;
  const frame = cachedGeometry(`${key}:frame${Number(o.piping)}`, () => {
    const post = legGeometry(d.backH * 0.5, o.legR * 0.72, o.legR * 0.8, 'taper');
    return mergeParts([
      ...fourLegs(d, legGeometry(d.seatH, o.legR * 1.15, o.legR * 0.9, 'taper')),
      { g: new THREE.CylinderGeometry(d.sw * 0.5, d.sw * 0.5, d.sh * 0.5, 32), pos: [0, d.seatH - d.sh * 0.05, 0] },
      ...[-1, 1].map((s) => ({ g: post, pos: [s * panelW * 0.42, d.seatH + d.backH * 0.2, -d.sd * 0.41] as Vec3, rot: [tilt * 0.5, 0, 0] as Vec3 })),
      { g: outlineTubeGeometry(panelW, panelH, 0.32, 0.0105, o.piping), pos: backPos, rot: [tilt, 0, 0] },
      ...(o.arms
        ? [-1, 1].map((s) => ({ g: softBoxGeometry(0.05, 0.07, d.sd * 0.75, 0.02), pos: [s * d.sw * 0.48, d.seatH + 0.12, 0] as Vec3 }))
        : []),
    ]);
  });
  const upholstery = cachedGeometry(`${key}:pad${Number(o.piping)}`, () => mergeParts([
    ...seatPad(d.sw * 0.97, d.sw * 0.97, d.sh * (o.cushion ? 1.25 : 0.7), d.seatH + d.sh * 0.1, 1, o.piping),
    { g: paddedPanelGeometry(panelW - 0.012, panelH - 0.012, o.cushion ? 0.062 : 0.035, 0.32, o.piping), pos: backPos, rot: [tilt, 0, 0] },
    ...(o.piping && o.cushion
      // Couture intérieure du dossier, sur la face avant et la face arrière.
      ? [-1, 1].map((s) => ({
          g: outlineTubeGeometry((panelW - 0.012) * 0.8, (panelH - 0.012) * 0.8, 0.32, 0.007),
          pos: [backPos[0], backPos[1] + s * SEAM_Z * Math.sin(-tilt), backPos[2] + s * SEAM_Z * Math.cos(tilt)] as Vec3,
          rot: [tilt, 0, 0] as Vec3,
        }))
      : []),
  ]));
  return { frame, upholstery };
}

/** Chiavari et Tiffany : montants bambou, traverses, entretoises et galette nouée. */
export function chiavariChairGeometries(d: ChairDims, o: { bars: boolean; piping: boolean }): ChairGeometries {
  const key = `chiavari:${dimsKey(d)}:${Number(o.bars)}`;
  const backZ = -d.sd * 0.42;
  const lying: Vec3 = [0, 0, Math.PI / 2];
  const frame = cachedGeometry(`${key}:frame${Number(o.piping)}`, () => {
    const post = legGeometry(d.backH, 0.01, 0.011, 'bamboo');
    const rail = legGeometry(d.sw * 0.74, 0.0075, 0.0075, 'spindle');
    const rung = legGeometry(d.sd * 0.72, 0.007, 0.007, 'spindle');
    return mergeParts([
      ...fourLegs(d, legGeometry(d.seatH, 0.0138, 0.0108, 'bamboo')),
      { g: softBoxGeometry(d.sw, 0.034, d.sd, 0.012), pos: [0, d.seatH, 0] },
      ...[-1, 1].map((s) => ({ g: post, pos: [s * d.sw * 0.38, d.seatH + d.backH * 0.5, backZ] as Vec3 })),
      { g: new THREE.TorusGeometry(d.sw * 0.28, 0.01, 8, 20, Math.PI), pos: [0, d.seatH + d.backH * 0.85, backZ] },
      ...[0.3, 0.52, 0.72].map((t) => ({ g: rail, pos: [0, d.seatH + d.backH * t, backZ] as Vec3, rot: lying })),
      // Entretoises : deux hauteurs sur les côtés, une devant et une derrière.
      ...[-1, 1].flatMap((s) => [0.3, 0.46].map((t) => ({ g: rung, pos: [s * d.sw * 0.38, d.seatH * t, 0] as Vec3, rot: [Math.PI / 2, 0, 0] as Vec3 }))),
      ...[-1, 1].map((s) => ({ g: rail, pos: [0, d.seatH * 0.38, s * d.sd * 0.36] as Vec3, rot: lying })),
      ...(o.bars
        ? [-0.18, -0.06, 0.06, 0.18].map((t) => ({ g: legGeometry(d.backH * 0.6, 0.007, 0.007, 'spindle'), pos: [t * d.sw, d.seatH + d.backH * 0.55, backZ] as Vec3 }))
        : []),
    ]);
  });
  const upholstery = cachedGeometry(`${key}:pad${Number(o.piping)}`, () =>
    mergeParts(seatPad(d.sw * 0.92, d.sd * 0.9, 0.05, d.seatH + 0.012, 0.36, o.piping)).translate(0, 0, 0.005));
  return { frame, upholstery };
}

/** Chaise médaillon : pieds tournés, cadre ovale mouluré, garniture bombée au dos et à l'assise. */
export function medallionChairGeometries(d: ChairDims, o: { legR: number; stretch: number; crest: boolean; piping: boolean }): ChairGeometries {
  const key = `medallion:${dimsKey(d)}:${mm(o.stretch)}:${Number(o.crest)}`;
  const r = d.sw * 0.3;
  const ry = r * o.stretch;
  const centre: Vec3 = [0, d.seatH + 0.06 + ry, -d.sd * 0.42];
  const tilt: Vec3 = [-0.1, 0, 0];
  // Pièces du dossier exprimées autour du centre du médaillon, puis inclinées ensemble.
  const onBack = (x: number, y: number): Vec3 => [x, centre[1] + y * Math.cos(tilt[0]), centre[2] + y * Math.sin(tilt[0])];
  const frame = cachedGeometry(`${key}:frame${Number(o.piping)}`, () => mergeParts([
    ...fourLegs(d, legGeometry(d.seatH, o.legR * 1.15, o.legR * 0.8, 'turned')),
    { g: softBoxGeometry(d.sw * 1.02, 0.05, d.sd, 0.014), pos: [0, d.seatH, 0] },
    ...[-1, 1].map((s) => ({ g: legGeometry(ry * 0.9, 0.015, 0.016, 'spindle'), pos: onBack(s * r * 0.92, -ry * 0.62), rot: tilt })),
    { g: outlineTubeGeometry(r * 2, ry * 2, 1, 0.019, o.piping), pos: centre, rot: tilt },
    ...(o.piping ? [{ g: outlineTubeGeometry(r * 1.78, ry * 1.8, 1, 0.006), pos: [0, centre[1], centre[2] + 0.02] as Vec3, rot: tilt }] : []),
    ...(o.crest ? [{ g: softBoxGeometry(0.05, 0.05, 0.03, 0.008), pos: onBack(0, ry + 0.03), rot: [tilt[0], 0, Math.PI / 4] as Vec3 }] : []),
  ]));
  const upholstery = cachedGeometry(`${key}:pad${Number(o.piping)}`, () => mergeParts([
    ...seatPad(d.sw * 0.97, d.sd * 0.94, 0.075, d.seatH + 0.018, 0.4, o.piping),
    { g: paddedPanelGeometry(r * 1.92, ry * 1.94, 0.066, 1, o.piping), pos: centre, rot: tilt },
  ]));
  return { frame, upholstery };
}
