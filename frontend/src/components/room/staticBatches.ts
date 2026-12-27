import * as THREE from 'three';
import { materialSignature } from '@/lib/roomRenderLoad';
import { shadowTriangles, simplifyGeometry } from './simplifyGeometry';

/** Couche des originaux remplacés : plus dessinés, toujours cliquables. */
export const BATCHED_LAYER = 30;
/** Un objet déjà lourd est dessiné efficacement seul : le recopier ne ferait que prendre de la mémoire. */
const MAX_SOURCE_VERTICES = 12000;
const MAX_BATCH_VERTICES = 160000;

/** Écart admis pour l'ombre d'un objet, en mètres : moins qu'un point de la carte d'ombre d'une salle. */
const SHADOW_TOLERANCE = 0.005;

/** Une forme allégée, et les triangles qui suffisent à son ombre (`null` : tous). */
type Shape = { geometry: THREE.BufferGeometry; shadow?: Uint32Array | null; rows?: THREE.BufferGeometry };
type Group = { material: THREE.Material; textured: boolean; meshes: THREE.Mesh[]; shapes: Shape[]; vertices: number };

/** Un objet dessiné à la place de plusieurs autres (ou d'un seul, trop détaillé). */
export type StaticBatch = { drawn: THREE.Mesh; sources: THREE.Mesh[]; release: () => void };

const ownsCallback = (o: THREE.Mesh) => Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') || Object.prototype.hasOwnProperty.call(o, 'onAfterRender');

function plainShape(geometry: THREE.BufferGeometry, allowed: string[]): boolean {
  const { attributes, morphAttributes, drawRange } = geometry;
  return Boolean(attributes.position && attributes.normal)
    && Object.keys(attributes).every((name) => allowed.includes(name))
    && Object.keys(morphAttributes).length === 0
    && drawRange.start === 0 && drawRange.count === Infinity;
}

function isPlainMesh(mesh: THREE.Mesh): boolean {
  const special = mesh as THREE.Mesh & { isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  return mesh.layers.mask === 1 && !special.isSkinnedMesh && !special.isBatchedMesh && !ownsCallback(mesh)
    && !mesh.customDepthMaterial && !mesh.customDistanceMaterial && !Array.isArray(mesh.material);
}

/** Objet fixe, simple et léger, qu'on peut fondre avec ses semblables. */
function groupKey(mesh: THREE.Mesh): { key: string; textured: boolean } | null {
  if (!isPlainMesh(mesh) || (mesh as THREE.InstancedMesh).isInstancedMesh) return null;
  const material = mesh.material as THREE.Material;
  // Un verre qui écrit la profondeur dépend de l'ordre d'affichage : on le laisse trié par three.
  if (!material.visible || (material.transparent && material.depthWrite)) return null;
  if (!plainShape(mesh.geometry, ['position', 'normal', 'uv']) || mesh.geometry.attributes.position.count > MAX_SOURCE_VERTICES) return null;
  const signature = materialSignature(material);
  if (!signature || (signature.textured && !mesh.geometry.attributes.uv)) return null;
  return { textured: signature.textured, key: `${signature.key}|${mesh.castShadow}|${mesh.receiveShadow}|${mesh.renderOrder}` };
}

/** L'image et l'ombre se partagent les mêmes sommets : chacune lit sa part de la liste de triangles. */
function drawShadowPart(mesh: THREE.Mesh, imageCount: number, shadowCount: number) {
  const { geometry } = mesh;
  geometry.setDrawRange(0, imageCount);
  mesh.onBeforeShadow = () => geometry.setDrawRange(imageCount, shadowCount);
  mesh.onAfterShadow = () => geometry.setDrawRange(0, imageCount);
}

const vector = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

function* mergeGroup(group: Group): Generator<void, StaticBatch> {
  const { meshes, shapes, textured, vertices } = group;
  const imageSize = ({ geometry: g }: Shape) => g.index?.count ?? g.attributes.position.count;
  const imageCount = shapes.reduce((sum, s) => sum + imageSize(s), 0);
  const lighterShadow = meshes[0].castShadow && shapes.some((s) => s.shadow);
  const shadowCount = lighterShadow ? shapes.reduce((sum, s) => sum + (s.shadow?.length ?? imageSize(s)), 0) : 0;
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = textured ? new Float32Array(vertices * 2) : null;
  const index = vertices > 65535 ? new Uint32Array(imageCount + shadowCount) : new Uint16Array(imageCount + shadowCount);
  let v = 0;
  let k = 0;
  let shadowAt = imageCount;
  for (let n = 0; n < meshes.length; n += 1) {
    const { matrixWorld } = meshes[n];
    const { geometry: { attributes, index: source }, shadow } = shapes[n];
    const count = attributes.position.count;
    normalMatrix.getNormalMatrix(matrixWorld);
    for (let i = 0; i < count; i += 1) {
      vector.fromBufferAttribute(attributes.position, i).applyMatrix4(matrixWorld).toArray(position, (v + i) * 3);
      vector.fromBufferAttribute(attributes.normal, i).applyNormalMatrix(normalMatrix).toArray(normal, (v + i) * 3);
      if (uv) {
        uv[(v + i) * 2] = attributes.uv.getX(i);
        uv[(v + i) * 2 + 1] = attributes.uv.getY(i);
      }
    }
    // Échelle négative (objet en miroir) : les faces changent de sens.
    const mirrored = matrixWorld.determinant() < 0;
    const write = (to: number, total: number, vertex: (i: number) => number) => {
      for (let i = 0; i < total; i += 3) {
        index[to + i] = v + vertex(i);
        index[to + i + 1] = v + vertex(i + (mirrored ? 2 : 1));
        index[to + i + 2] = v + vertex(i + (mirrored ? 1 : 2));
      }
      return to + total;
    };
    const fromSource = (i: number) => (source ? source.getX(i) : i);
    k = write(k, source?.count ?? count, fromSource);
    if (lighterShadow) shadowAt = shadow ? write(shadowAt, shadow.length, (i) => shadow[i]) : write(shadowAt, source?.count ?? count, fromSource);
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
  const drawn = new THREE.Mesh(geometry, material);
  if (lighterShadow) drawShadowPart(drawn, imageCount, shadowCount);
  return finish(drawn, meshes, () => {
    geometry.dispose();
    if (material !== group.material) material.dispose();
  });
}

function finish(drawn: THREE.Mesh, sources: THREE.Mesh[], dispose: () => void): StaticBatch {
  const [first] = sources;
  drawn.name = 'regroupement';
  drawn.castShadow = first.castShadow;
  drawn.receiveShadow = first.receiveShadow;
  drawn.renderOrder = first.renderOrder;
  drawn.matrixAutoUpdate = false;
  drawn.raycast = () => undefined;
  return {
    drawn,
    sources,
    release() {
      for (const mesh of sources) mesh.layers.set(0);
      drawn.removeFromParent();
      dispose();
    },
  };
}

/** Rangée de sièges, feuillage : mêmes positions et mêmes couleurs, forme allégée. */
function lighterInstances(mesh: THREE.InstancedMesh, shape: Shape): StaticBatch {
  const { index } = shape.geometry;
  const shadow = mesh.castShadow && index ? shape.shadow : null;
  if (shadow && index && !shape.rows) {
    // Un seul exemplaire pour toutes les rangées de cette forme, avec les triangles de l'ombre à la suite.
    const both = new (index.array.constructor as typeof Uint32Array)(index.count + shadow.length);
    both.set(index.array);
    both.set(shadow, index.count);
    shape.rows = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shape.geometry.attributes)) shape.rows.setAttribute(name, attribute);
    shape.rows.setIndex(new THREE.BufferAttribute(both, 1));
  }
  const geometry = (shadow && shape.rows) || shape.geometry;
  const drawn = new THREE.InstancedMesh(geometry, mesh.material, 0);
  if (shadow && index) drawShadowPart(drawn, index.count, shadow.length);
  drawn.instanceMatrix = mesh.instanceMatrix;
  drawn.instanceColor = mesh.instanceColor;
  drawn.count = mesh.count;
  drawn.matrix.copy(mesh.matrixWorld);
  drawn.matrixWorld.copy(mesh.matrixWorld);
  drawn.computeBoundingSphere();
  return finish(drawn, [mesh], () => geometry.dispose());
}

const largestScale = (mesh: THREE.Mesh) => mesh.matrixWorld.getMaxScaleOnAxis() || 1;

/**
 * Fond les objets fixes de même matériau en un seul et allège leurs formes sans s'écarter de plus
 * de `tolerance` mètres. Le travail avance par étapes pour ne pas figer l'image.
 */
export function* buildStaticBatches(meshes: readonly THREE.Mesh[], tolerance: number): Generator<void, StaticBatch[]> {
  // Les couverts partagent leurs formes : chacune n'est allégée qu'une fois par échelle.
  const shapes = new Map<string, Shape>();
  const shapeFor = (mesh: THREE.Mesh, scale: number) => {
    const key = `${mesh.geometry.uuid}|${Math.round(Math.log2(scale) * 4)}`;
    let shape = shapes.get(key);
    if (!shape) {
      shape = { geometry: simplifyGeometry(mesh.geometry, tolerance / scale) };
      shapes.set(key, shape);
    }
    if (mesh.castShadow && shape.shadow === undefined) shape.shadow = shadowTriangles(shape.geometry, SHADOW_TOLERANCE / scale);
    return shape;
  };

  const open = new Map<string, Group>();
  const groups: Group[] = [];
  const batches: StaticBatch[] = [];
  const matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    const rows = mesh as THREE.InstancedMesh;
    if (rows.isInstancedMesh) {
      if (rows.count > 0 && isPlainMesh(rows) && plainShape(rows.geometry, ['position', 'normal', 'uv'])) {
        let scale = 0;
        for (let i = 0; i < rows.count; i += 1) {
          rows.getMatrixAt(i, matrix);
          scale = Math.max(scale, matrix.getMaxScaleOnAxis());
        }
        const shape = shapeFor(rows, (scale || 1) * largestScale(rows));
        if (shape.geometry !== rows.geometry) batches.push(lighterInstances(rows, shape));
      }
      yield;
      continue;
    }
    const found = groupKey(mesh);
    if (!found) continue;
    const shape = shapeFor(mesh, largestScale(mesh));
    const count = shape.geometry.attributes.position.count;
    let group = open.get(found.key);
    if (!group || group.vertices + count > MAX_BATCH_VERTICES) {
      group = { material: mesh.material as THREE.Material, textured: found.textured, meshes: [], shapes: [], vertices: 0 };
      open.set(found.key, group);
      groups.push(group);
    }
    group.meshes.push(mesh);
    group.shapes.push(shape);
    group.vertices += count;
    yield;
  }
  for (const group of groups) {
    if (group.meshes.length < 2 && group.shapes[0].geometry === group.meshes[0].geometry) continue;
    batches.push(yield* mergeGroup(group));
  }
  return batches;
}
