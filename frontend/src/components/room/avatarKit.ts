/**
 * Avatars 3D : chargement des corps, têtes et tenues, et matière qui les anime sur la carte graphique.
 *
 * Les modèles viennent de MakeHuman (CC0, libres de droits), préparés par `scripts/avatars`.
 * Chaque avatar = une tenue + une tête, dessinées en instances : une salle pleine tient en quelques dessins.
 */
import * as THREE from 'three';
import { avatarClip, buildAvatarPoseTable, type AvatarClipId, type AvatarPoseTable } from '../../lib/avatarPoses.ts';
import type { AvatarSex } from '../../lib/avatarSkeleton.ts';

const BASE = '/avatars/';
/** Niveaux de détail : de près, dans la salle, au fond. */
export const AVATAR_LODS = 3;
/** Échelle des positions compactées (mètres). */
const POSITION_SCALE = 2.2;

interface MeshEntry {
  sexe: 'F' | 'M';
  genre: 'corps' | 'tete';
  /** Carte de peau. */
  a: string;
  /** Carte de la tenue ou de la coiffure. */
  b: string | null;
  debut: number;
  sommets: number;
  indices: number;
  niveaux: Array<[number, number]>;
}
type Manifest = Record<string, MeshEntry>;

export interface AvatarKit {
  has: (name: string) => boolean;
  /** Géométrie partagée d'une pièce, à un niveau de détail donné. */
  geometry: (name: string, lod: number) => THREE.BufferGeometry;
  /** Cartes de couleur d'une pièce (peau, tenue ou coiffure). */
  maps: (name: string) => { skin: THREE.Texture; cloth: THREE.Texture };
  poses: { texture: THREE.DataTexture; table: AvatarPoseTable };
}

function buildKit(manifest: Manifest, buffer: ArrayBuffer): AvatarKit {
  const geometries = new Map<string, THREE.BufferGeometry>();
  const bases = new Map<string, { attributes: Record<string, THREE.BufferAttribute>; indices: Uint16Array }>();
  const base = (name: string) => {
    const cached = bases.get(name);
    if (cached) return cached;
    const e = manifest[name];
    const n = e.sommets;
    let at = e.debut;
    const take = <T>(make: (b: ArrayBuffer, o: number, l: number) => T, count: number, bytes: number): T => {
      const out = make(buffer, at, count);
      at += Math.ceil((count * bytes) / 4) * 4;
      return out;
    };
    const packed = take((b, o, l) => new Int16Array(b, o, l), n * 4, 2);
    const normal = take((b, o, l) => new Int8Array(b, o, l), n * 4, 1);
    const uv = take((b, o, l) => new Uint16Array(b, o, l), n * 2, 2);
    const bone = take((b, o, l) => new Uint8Array(b, o, l), n * 4, 1);
    const weight = take((b, o, l) => new Uint8Array(b, o, l), n * 4, 1);
    const indices = take((b, o, l) => new Uint16Array(b, o, l), e.indices, 2);
    const position = new Float32Array(n * 3);
    const zone = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) {
      for (let k = 0; k < 3; k += 1) position[i * 3 + k] = (packed[i * 4 + k] / 32767) * POSITION_SCALE;
      zone[i] = packed[i * 4 + 3];
    }
    const made = {
      attributes: {
        position: new THREE.BufferAttribute(position, 3),
        normal: new THREE.BufferAttribute(normal, 4, true),
        uv: new THREE.BufferAttribute(uv, 2, true),
        aBone: new THREE.BufferAttribute(bone, 4),
        aWeight: new THREE.BufferAttribute(weight, 4, true),
        aZone: new THREE.BufferAttribute(zone, 1),
      },
      indices,
    };
    bases.set(name, made);
    return made;
  };

  const loader = new THREE.TextureLoader();
  const textures = new Map<string, THREE.Texture>();
  const blank = new THREE.DataTexture(new Uint8Array([128, 255, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const texture = (file: string | null, srgb: boolean): THREE.Texture => {
    if (!file) return blank;
    const cached = textures.get(file);
    if (cached) return cached;
    const t = loader.load(`${BASE}${file}.webp`);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    textures.set(file, t);
    return t;
  };

  const table = buildAvatarPoseTable();
  const poses = new THREE.DataTexture(table.data, table.width, table.height, THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;

  return {
    has: (name) => name in manifest,
    geometry: (name, lod) => {
      const key = `${name}|${lod}`;
      let g = geometries.get(key);
      if (!g) {
        const { attributes, indices } = base(name);
        const [start, count] = manifest[name].niveaux[Math.min(lod, manifest[name].niveaux.length - 1)];
        g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
        g.setIndex(new THREE.BufferAttribute(indices.slice(start, start + count), 1));
        geometries.set(key, g);
      }
      return g;
    },
    maps: (name) => ({ skin: texture(manifest[name].a, true), cloth: texture(manifest[name].b, false) }),
    poses: { texture: poses, table },
  };
}

let kitPromise: Promise<AvatarKit> | null = null;
/** Charge les avatars une seule fois ; un échec (réseau) sera retenté au prochain affichage. */
export function loadAvatarKit(): Promise<AvatarKit> {
  kitPromise ??= Promise.all([
    fetch(`${BASE}avatars.json`).then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error(`avatars.json ${r.status}`)))),
    fetch(`${BASE}avatars.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`avatars.bin ${r.status}`)))),
  ]).then(([manifest, buffer]) => buildKit(manifest, buffer)).catch((error: unknown) => {
    kitPromise = null;
    throw error;
  });
  return kitPromise;
}

/* ------------------------------------------------------------------ */
/* Matière                                                             */
/* ------------------------------------------------------------------ */

export interface AvatarClock {
  /** Horloge de la scène (respiration, gestes). */
  idle: { value: number };
  /** Horloge de la musique (danseurs). */
  dance: { value: number };
}

/** Os lus dans la texture des postures, en quaternions duaux (les coudes et genoux gardent leur volume). */
const SKIN_VERTEX = /* glsl */ `
attribute vec4 aBone;
attribute vec4 aWeight;
/** Première ligne de la boucle, nombre d'images, décalage (0 à 1), durée (négative = tempo de la musique). */
attribute vec4 iClip;
uniform highp sampler2D uPoses;
uniform float uIdle;
uniform float uDance;
vec4 avReal;
vec4 avDual;
void avBone(int row, int bone, float w) {
  vec4 r = texelFetch(uPoses, ivec2(bone * 2, row), 0);
  vec4 d = texelFetch(uPoses, ivec2(bone * 2 + 1, row), 0);
  float s = dot(avReal, r) < 0.0 ? -w : w;
  avReal += r * s;
  avDual += d * s;
}
void avRow(int row, float k) {
  if (k <= 0.0) return;
  avBone(row, int(aBone.x + 0.5), aWeight.x * k);
  if (aWeight.y > 0.0) avBone(row, int(aBone.y + 0.5), aWeight.y * k);
  if (aWeight.z > 0.0) avBone(row, int(aBone.z + 0.5), aWeight.z * k);
  if (aWeight.w > 0.0) avBone(row, int(aBone.w + 0.5), aWeight.w * k);
}
void avPose() {
  float t = iClip.w < 0.0 ? uDance / -iClip.w : uIdle / iClip.w;
  float f = fract(iClip.z + t) * iClip.y;
  float f0 = floor(f);
  float f1 = f0 + 1.0 >= iClip.y ? 0.0 : f0 + 1.0;
  avReal = vec4(0.0);
  avDual = vec4(0.0);
  avRow(int(iClip.x + f0 + 0.5), 1.0 - (f - f0));
  avRow(int(iClip.x + f1 + 0.5), f - f0);
  float n = 1.0 / length(avReal);
  avReal *= n;
  avDual *= n;
}
vec3 avTurn(vec3 v) { return v + 2.0 * cross(avReal.xyz, cross(avReal.xyz, v) + avReal.w * v); }
vec3 avMove(vec3 v) { return avTurn(v) + 2.0 * (avReal.w * avDual.xyz - avDual.w * avReal.xyz + cross(avReal.xyz, avDual.xyz)); }
`;

/** Teintes d'un invité : peau, puis tenue / bas / accent (corps) ou cheveux / étoffe / bijoux (tête). */
const TINT_VERTEX = /* glsl */ `
attribute float aZone;
attribute vec3 iTint0;
attribute vec3 iTint1;
attribute vec3 iTint2;
attribute vec3 iTint3;
varying vec3 vAvTint;
varying vec3 vAvAccent;
varying vec3 vAvKind;
varying vec2 vAvUv;
varying vec3 vAvRest;
vec3 avLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void avTint() {
  int z = int(aZone + 0.5);
  vAvUv = uv;
  vAvRest = position;
  vAvAccent = avLinear(iTint3);
  // vAvKind : matière (0 peau, 1 tissu, 2 cheveux, 3 uni), rugosité, métal.
  if (z == 0) { vAvTint = avLinear(iTint0); vAvKind = vec3(0.0, 0.56, 0.0); }
  else if (z == 1) { vAvTint = avLinear(iTint1); vAvKind = vec3(1.0, 0.8, 0.0); }
  else if (z == 2) { vAvTint = avLinear(iTint2); vAvKind = vec3(1.0, 0.86, 0.0); }
  else if (z == 3) { vAvTint = avLinear(iTint1); vAvKind = vec3(2.0, 0.52, 0.0); }
  else if (z == 4) { vAvTint = vec3(1.0); vAvKind = vec3(0.0, 0.12, 0.0); }
  else if (z == 5) { vAvTint = vec3(0.012, 0.01, 0.009); vAvKind = vec3(3.0, 0.34, 0.0); }
  else if (z == 6) { vAvTint = vAvAccent; vAvKind = vec3(3.0, 0.34, ACCENT_METAL); }
  else { vAvTint = avLinear(iTint2); vAvKind = vec3(3.0, 0.72, 0.0); }
}
`;

const COLOR_FRAGMENT = /* glsl */ `
if (vAvKind.x < 0.5) {
  diffuseColor.rgb = texture2D(uSkin, vAvUv).rgb * 2.0 * vAvTint;
} else if (vAvKind.x < 1.5) {
  vec3 c = texture2D(uCloth, vAvUv).rgb;
  diffuseColor.rgb = c.r * 2.0 * (c.g * vAvTint + c.b * vAvAccent + max(0.0, 1.0 - c.g - c.b) * vec3(0.8, 0.79, 0.76));
} else if (vAvKind.x < 2.5) {
  vec4 c = texture2D(uCloth, vAvUv);
  if (c.a < 0.45) discard;
  diffuseColor.rgb = c.r * c.r * 2.2 * vAvTint;
} else {
  diffuseColor.rgb = vAvTint;
}
#ifdef AVATAR_PHOTO
{
  // Photo de la personne, projetée de face sur le visage (yeux et cils compris) et fondue dans la peau sur le pourtour.
  vec2 p = (vAvRest.xy - uFace.xy) / uFace.zw;
  float m = 1.0 - smoothstep(0.62, 1.0, length(p));
  m *= smoothstep(0.02, 0.06, vAvRest.z - uFaceZ) * max(step(vAvKind.x, 0.5), step(2.5, vAvKind.x) * step(vAvKind.y, 0.5) * step(vAvKind.z, 0.01));
  vec4 photo = texture2D(uPhoto, (vAvRest.xy - uFace.xy) / uPhotoScale * 0.5 + 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, photo.rgb, m * photo.a);
}
#endif
`;

export interface AvatarPhoto {
  texture: THREE.Texture;
  /** Centre et demi-taille du visage au repos (m), et profondeur à partir de laquelle la photo s'applique. */
  center: [number, number];
  size: [number, number];
  /** Demi-côté de la photo carrée, une fois posée sur le visage (m). */
  scale: number;
  z: number;
}

/** Matière d'une pièce (peau + tenue ou coiffure). Les cheveux ont besoin des deux faces. */
export function createAvatarMaterial(kit: AvatarKit, name: string, kind: 'corps' | 'tete', clock: AvatarClock, photo?: AvatarPhoto): THREE.MeshStandardMaterial {
  const { skin, cloth } = kit.maps(name);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  material.defines = { ...material.defines, ACCENT_METAL: kind === 'tete' ? '0.85' : '0.0', ...(photo ? { AVATAR_PHOTO: '' } : {}) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPoses: { value: kit.poses.texture },
      uIdle: clock.idle,
      uDance: clock.dance,
      uSkin: { value: skin },
      uCloth: { value: cloth },
      ...(photo ? { uPhoto: { value: photo.texture }, uFace: { value: new THREE.Vector4(...photo.center, ...photo.size) }, uFaceZ: { value: photo.z }, uPhotoScale: { value: photo.scale } } : {}),
    });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SKIN_VERTEX}${TINT_VERTEX}\nvoid main() {\navPose();\navTint();`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = avTurn(normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = avMove(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform sampler2D uSkin;\nuniform sampler2D uCloth;\n#ifdef AVATAR_PHOTO\nuniform sampler2D uPhoto;\nuniform vec4 uFace;\nuniform float uFaceZ;\nuniform float uPhotoScale;\n#endif\nvarying vec3 vAvTint;\nvarying vec3 vAvAccent;\nvarying vec3 vAvKind;\nvarying vec2 vAvUv;\nvarying vec3 vAvRest;\nvoid main() {`)
      .replace('#include <map_fragment>', COLOR_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vAvKind.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAvKind.z;');
  };
  material.customProgramCacheKey = () => `avatar-${kind}-${photo ? 'photo' : 'nu'}`;
  return material;
}

/** Ombre portée : même posture que l'avatar dessiné. */
export function createAvatarDepthMaterial(kit: AvatarKit, clock: AvatarClock): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPoses: { value: kit.poses.texture }, uIdle: clock.idle, uDance: clock.dance });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SKIN_VERTEX}\nvoid main() {\navPose();`)
      .replace('#include <begin_vertex>', 'vec3 transformed = avMove(position);');
  };
  material.customProgramCacheKey = () => 'avatar-ombre';
  return material;
}

/** Objet tenu en main (coupe) : suit l'os de la main, sans teinte. */
export function createAvatarPropMaterial(kit: AvatarKit, clock: AvatarClock): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#f1d79a', roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPoses: { value: kit.poses.texture }, uIdle: clock.idle, uDance: clock.dance });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SKIN_VERTEX}\nvoid main() {\navPose();`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = avTurn(normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = avMove(position);');
  };
  material.customProgramCacheKey = () => 'avatar-objet';
  return material;
}

/** Valeurs de l'attribut `iClip` pour une posture. */
export function clipAttribute(kit: AvatarKit, sex: AvatarSex, id: AvatarClipId, phase: number): [number, number, number, number] {
  const clip = avatarClip(id);
  return [kit.poses.table.rowOf(sex, id), clip.frames, phase, clip.dance ? -clip.seconds : clip.seconds];
}
