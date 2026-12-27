/** Poutre ou poteau treillis carré : quatre membrures et des diagonales alternées. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Treillis de section `size` × `size` le long de +Y, de longueur `len`, départ à y = 0.
 * Avec `rungs`, des barrettes horizontales ferment chaque maille (pylône soudé).
 */
export function trussGeometry(len: number, size: number, { chordR = 0.024, strutR = 0.011, rungs = false } = {}): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const h = size / 2;
  const corners: Array<[number, number]> = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [x, z] of corners) {
    const c = new THREE.CylinderGeometry(chordR, chordR, len, 8, 1);
    c.translate(x, len / 2, z);
    parts.push(c);
  }
  const strut = (a: THREE.Vector3, b: THREE.Vector3) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const l = d.length();
    const c = new THREE.CylinderGeometry(strutR, strutR, l, 5, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    c.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
    parts.push(c);
  };
  // Un pylône fin a des mailles plus hautes que larges.
  const n = Math.max(1, Math.floor(len / (rungs ? Math.max(size, 0.3) : size)));
  const step = len / n;
  for (let f = 0; f < 4; f += 1) {
    const [ax, az] = corners[f];
    const [bx, bz] = corners[(f + 1) % 4];
    for (let k = 0; k < n; k += 1) {
      const y0 = k * step;
      const flip = k % 2 === 0;
      strut(new THREE.Vector3(flip ? ax : bx, y0, flip ? az : bz), new THREE.Vector3(flip ? bx : ax, y0 + step, flip ? bz : az));
      if (rungs) strut(new THREE.Vector3(ax, y0 + step, az), new THREE.Vector3(bx, y0 + step, bz));
    }
  }
  const merged = mergeGeometries(parts) ?? new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  return merged;
}
