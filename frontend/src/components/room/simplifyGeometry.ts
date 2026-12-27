import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Simplifier = (typeof import('three/examples/jsm/libs/meshopt_simplifier.module.js'))['MeshoptSimplifier'];

let simplifier: Simplifier | null = null;

/** Charge l'outil (55 Ko) à la première salle ; sans lui, les formes restent entières. */
export async function loadSimplifier(): Promise<void> {
  if (simplifier) return;
  try {
    const { MeshoptSimplifier } = await import('three/examples/jsm/libs/meshopt_simplifier.module.js');
    if (!MeshoptSimplifier.supported) return;
    await MeshoptSimplifier.ready;
    simplifier = MeshoptSimplifier;
  } catch {
    // Navigateur sans WebAssembly, ou réseau coupé.
  }
}

/** En dessous, simplifier ne rapporte rien. */
const MIN_TRIANGLES = 40;
/** Écart d'orientation (sinus) toléré au même titre qu'un déplacement de `tolerance`. */
const NORMAL_SLACK = 0.6;
const UV_SLACK = 0.03;
/** Un petit objet rond (assiette, verre) se verrait à facettes : l'écart suit aussi sa taille… */
const MAX_SIZE_SHARE = 0.004;
/** … sans descendre sous cette part : sur une bague de serviette, personne ne le voit. */
const MIN_TOLERANCE_SHARE = 0.4;

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;

/**
 * Même forme avec moins de triangles, sans jamais s'écarter de plus de `maxTolerance` (unités de la
 * géométrie). Une plaque de numéro de 7 cm comptait 588 triangles, un couvert dressé 6 000.
 * Renvoie la géométrie d'origine si le gain est faible.
 */
export function simplifyGeometry(source: THREE.BufferGeometry, maxTolerance: number): THREE.BufferGeometry {
  if (!simplifier || triangles(source) < MIN_TRIANGLES || !source.attributes.normal) return source;
  const geometry = source.index ? source : mergeVertices(source, 1e-5);
  const { position, normal, uv } = geometry.attributes;
  const count = position.count;
  const positions = new Float32Array(count * 3);
  const stride = uv ? 5 : 3;
  const attributes = new Float32Array(count * stride);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = position.getX(i);
    positions[i * 3 + 1] = position.getY(i);
    positions[i * 3 + 2] = position.getZ(i);
    attributes[i * stride] = normal.getX(i);
    attributes[i * stride + 1] = normal.getY(i);
    attributes[i * stride + 2] = normal.getZ(i);
    if (uv) {
      attributes[i * stride + 3] = uv.getX(i);
      attributes[i * stride + 4] = uv.getY(i);
    }
  }
  source.computeBoundingBox();
  const size = source.boundingBox!.getSize(new THREE.Vector3());
  // Les poids s'appliquent à la forme ramenée à une taille de 1.
  const largest = Math.max(size.x, size.y, size.z) || 1;
  const tolerance = Math.max(maxTolerance * MIN_TOLERANCE_SHARE, Math.min(maxTolerance, largest * MAX_SIZE_SHARE));
  const relative = tolerance / largest;
  const n = relative / NORMAL_SLACK;
  const t = relative / UV_SLACK;
  const index = Uint32Array.from(geometry.index!.array);
  const [kept] = simplifier.simplifyWithAttributes(
    index, positions, 3, attributes, stride, uv ? [n, n, n, t, t] : [n, n, n], null, 0, tolerance, ['ErrorAbsolute'],
  );
  if (kept.length === 0 || kept.length > index.length * 0.75) return source;

  // Seuls les sommets encore utilisés sont gardés.
  const remap = new Int32Array(count).fill(-1);
  const order: number[] = [];
  const next = new Uint32Array(kept.length);
  kept.forEach((v, i) => {
    if (remap[v] < 0) {
      remap[v] = order.length;
      order.push(v);
    }
    next[i] = remap[v];
  });
  const result = new THREE.BufferGeometry();
  const pick = (from: Float32Array, offset: number, width: number, size3: number) => {
    const out = new Float32Array(order.length * size3);
    order.forEach((v, i) => {
      for (let k = 0; k < size3; k += 1) out[i * size3 + k] = from[v * width + offset + k];
    });
    return new THREE.BufferAttribute(out, size3);
  };
  result.setAttribute('position', pick(positions, 0, 3, 3));
  result.setAttribute('normal', pick(attributes, 0, stride, 3));
  if (uv) result.setAttribute('uv', pick(attributes, 3, stride, 2));
  result.setIndex(new THREE.BufferAttribute(next, 1));
  return result;
}

/**
 * Triangles qui suffisent à l'ombre de cette forme : seul son contour compte, à `tolerance` près.
 * Ils désignent les mêmes sommets. Renvoie `null` si le gain est faible.
 */
export function shadowTriangles(geometry: THREE.BufferGeometry, tolerance: number): Uint32Array | null {
  const { index, attributes: { position } } = geometry;
  if (!simplifier || !index || index.count / 3 < MIN_TRIANGLES) return null;
  const positions = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    positions[i * 3] = position.getX(i);
    positions[i * 3 + 1] = position.getY(i);
    positions[i * 3 + 2] = position.getZ(i);
  }
  const [kept] = simplifier.simplify(Uint32Array.from(index.array), positions, 3, 0, tolerance, ['ErrorAbsolute']);
  return kept.length > 0 && kept.length < index.count * 0.75 ? kept : null;
}
