import * as THREE from 'three';
import { materialSignature } from '@/lib/roomRenderLoad';

/** Couche des originaux remplacés par un regroupement : plus dessinés, toujours cliquables. */
export const BATCHED_LAYER = 30;
/** Un objet déjà lourd est dessiné efficacement seul : le recopier ne ferait que prendre de la mémoire. */
const MAX_SOURCE_VERTICES = 12000;
const MAX_BATCH_VERTICES = 160000;

type Group = { key: string; material: THREE.Material; textured: boolean; meshes: THREE.Mesh[]; vertices: number };

const ownsCallback = (o: THREE.Mesh) => Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') || Object.prototype.hasOwnProperty.call(o, 'onAfterRender');

/** Objet fixe, simple et léger, qu'on peut fondre avec ses semblables. */
function groupKey(mesh: THREE.Mesh): { key: string; textured: boolean } | null {
  const material = mesh.material;
  const geometry = mesh.geometry;
  if (Array.isArray(material) || mesh.layers.mask !== 1 || !material.visible) return null;
  const skinned = mesh as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (skinned.isInstancedMesh || skinned.isSkinnedMesh || skinned.isBatchedMesh || ownsCallback(mesh)) return null;
  if (mesh.customDepthMaterial || mesh.customDistanceMaterial) return null;
  // Un verre qui écrit la profondeur dépend de l'ordre d'affichage : on le laisse trié par three.
  if (material.transparent && material.depthWrite) return null;
  const { position, normal, uv, uv1, color, tangent, ...rest } = geometry.attributes;
  if (!position || !normal || uv1 || color || tangent || Object.keys(rest).length > 0) return null;
  if (Object.keys(geometry.morphAttributes).length > 0 || position.count > MAX_SOURCE_VERTICES) return null;
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return null;
  const signature = materialSignature(material);
  if (!signature || (signature.textured && !uv)) return null;
  return { textured: signature.textured, key: `${signature.key}|${mesh.castShadow}|${mesh.receiveShadow}|${mesh.renderOrder}` };
}

const vector = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

function* mergeGroup(group: Group): Generator<void, THREE.Mesh> {
  const { meshes, textured, vertices } = group;
  let indices = 0;
  for (const m of meshes) indices += m.geometry.index?.count ?? m.geometry.attributes.position.count;
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = textured ? new Float32Array(vertices * 2) : null;
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  let v = 0;
  let k = 0;
  for (const mesh of meshes) {
    const { attributes, index: source } = mesh.geometry;
    const count = attributes.position.count;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < count; i += 1) {
      vector.fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray(position, (v + i) * 3);
      vector.fromBufferAttribute(attributes.normal, i).applyNormalMatrix(normalMatrix).toArray(normal, (v + i) * 3);
      if (uv) {
        uv[(v + i) * 2] = attributes.uv.getX(i);
        uv[(v + i) * 2 + 1] = attributes.uv.getY(i);
      }
    }
    // Échelle négative (objet en miroir) : les faces changent de sens.
    const mirrored = mesh.matrixWorld.determinant() < 0;
    const total = source?.count ?? count;
    for (let i = 0; i < total; i += 3) {
      const at = (j: number) => v + (source ? source.getX(i + j) : i + j);
      index[k] = at(0);
      index[k + 1] = at(mirrored ? 2 : 1);
      index[k + 2] = at(mirrored ? 1 : 2);
      k += 3;
    }
    v += count;
    yield;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (uv) geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  let { material } = group;
  if (material.transparent && material.side === THREE.DoubleSide && !material.forceSinglePass) {
    // three dessine un verre double face en deux fois et refait son matériau à chaque image.
    material = material.clone();
    material.forceSinglePass = true;
  }
  const merged = new THREE.Mesh(geometry, material);
  merged.name = 'regroupement';
  merged.castShadow = meshes[0].castShadow;
  merged.receiveShadow = meshes[0].receiveShadow;
  merged.renderOrder = meshes[0].renderOrder;
  merged.matrixAutoUpdate = false;
  merged.raycast = () => undefined;
  return merged;
}

export type StaticBatches = { root: THREE.Group; sources: THREE.Mesh[]; release: () => void };

/**
 * Fond les objets fixes de même matériau en un seul : une salle de 96 places passe de 1 300 à une
 * cinquantaine d'appels de dessin. Le travail avance par étapes pour ne pas figer l'image.
 */
export function* buildStaticBatches(meshes: readonly THREE.Mesh[]): Generator<void, StaticBatches | null> {
  const open = new Map<string, Group>();
  const groups: Group[] = [];
  for (const mesh of meshes) {
    const found = groupKey(mesh);
    if (!found) continue;
    const count = mesh.geometry.attributes.position.count;
    let group = open.get(found.key);
    if (!group || group.vertices + count > MAX_BATCH_VERTICES) {
      group = { key: found.key, material: mesh.material as THREE.Material, textured: found.textured, meshes: [], vertices: 0 };
      open.set(found.key, group);
      groups.push(group);
    }
    group.meshes.push(mesh);
    group.vertices += count;
    yield;
  }
  const root = new THREE.Group();
  root.name = 'regroupements';
  const sources: THREE.Mesh[] = [];
  for (const group of groups) {
    if (group.meshes.length < 2) continue;
    root.add(yield* mergeGroup(group));
    sources.push(...group.meshes);
  }
  if (sources.length === 0) return null;
  const originals = new Set(groups.map((g) => g.material));
  root.updateMatrixWorld(true);
  return {
    root,
    sources,
    release() {
      for (const mesh of sources) mesh.layers.set(0);
      root.removeFromParent();
      for (const child of root.children as THREE.Mesh[]) {
        child.geometry.dispose();
        if (child.material !== undefined && !originals.has(child.material as THREE.Material)) (child.material as THREE.Material).dispose();
      }
    },
  };
}
