/**
 * Avatars 3D : chargement des corps, têtes et tenues, et matière qui les anime sur la carte graphique.
 *
 * Les modèles viennent de MakeHuman (CC0, libres de droits), préparés par `scripts/avatars`.
 * Chaque avatar = une tenue + une tête, dessinées en instances : une salle pleine tient en quelques dessins.
 */
import * as THREE from 'three';
import { avatarClip, buildAvatarPoseTable, type AvatarClipId, type AvatarPoseTable } from '../../lib/avatarPoses.ts';
import { AVATAR_FILES_VERSION, AVATAR_SKELETONS, type AvatarSex } from '../../lib/avatarSkeleton.ts';

/** Adresse d'un fichier d'avatars : elle change avec le contenu, le cache du site sert d'abord sa copie. */
const fileUrl = (name: string) => `/avatars/${name}?v=${AVATAR_FILES_VERSION}`;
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
  /** Relief des plis de la tenue. */
  c: string | null;
  /** Taille des boucles d'une coiffure crépue (mm), 0 sinon. */
  boucle: number;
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
  maps: (name: string) => { skin: THREE.Texture; cloth: THREE.Texture; folds: THREE.Texture };
  /** Grain fin partagé : pores (rouge) et trame du tissu (vert). */
  grain: THREE.Texture;
  sex: (name: string) => AvatarSex;
  /** Taille des boucles d'une coiffure crépue (mm). */
  coil: (name: string) => number;
  poses: { texture: THREE.DataTexture; table: AvatarPoseTable };
}

/** Petit motif de grain, répété partout : dessiné une fois, il s'efface de lui-même avec la distance. */
function grainTexture(): THREE.Texture {
  const N = 128;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const cell = Float32Array.from({ length: 32 * 32 }, random);
  const smooth = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((k) => k * k * (3 - 2 * k));
    const at = (a: number, b: number) => cell[(((b % 32) + 32) % 32) * 32 + (((a % 32) + 32) % 32)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const pores = smooth(x / 4, y / 4) * 0.65 + random() * 0.35;
      // Sergé : des côtes fines en diagonale, un peu irrégulières.
      const weave = 0.5 + 0.32 * Math.sin(((x + y) / 8) * Math.PI * 2) + 0.18 * Math.sin(((x - y) / 4) * Math.PI * 2) * smooth(x / 4, y / 4);
      data.set([pores * 255, Math.max(0, Math.min(1, weave)) * 255, 0, 255], (y * N + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function buildKit(manifest: Manifest, buffer: ArrayBuffer): AvatarKit {
  const geometries = new Map<string, THREE.BufferGeometry>();
  const bases = new Map<string, { attributes: Record<string, THREE.BufferAttribute>; index: THREE.BufferAttribute }>();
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
    const morph = e.genre === 'tete' ? take((b, o, l) => new Int8Array(b, o, l), n * 4, 1) : null;
    const indices = take((b, o, l) => new Uint16Array(b, o, l), e.indices, 2);
    const position = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) for (let k = 0; k < 3; k += 1) position[i * 3 + k] = (packed[i * 4 + k] / 32767) * POSITION_SCALE;
    const attributes: Record<string, THREE.BufferAttribute> = {
        position: new THREE.BufferAttribute(position, 3),
        // Direction de la surface, et matière (zone) dans la quatrième valeur.
        aNormal: new THREE.BufferAttribute(normal, 4, true),
        // La même, sous le nom que three cherche : sans elle, il passerait en facettes.
        normal: new THREE.BufferAttribute(normal, 4, true),
        uv: new THREE.BufferAttribute(uv, 2, true),
        aBone: new THREE.BufferAttribute(bone, 4),
        aWeight: new THREE.BufferAttribute(weight, 4, true),
    };
    if (morph) attributes.aMorph = new THREE.BufferAttribute(morph, 4, true);
    const made = { attributes, index: new THREE.BufferAttribute(indices, 1) };
    bases.set(name, made);
    return made;
  };

  const loader = new THREE.TextureLoader();
  const textures = new Map<string, THREE.Texture>();
  const blank = new THREE.DataTexture(new Uint8Array([128, 255, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  flat.needsUpdate = true;
  const texture = (file: string | null, srgb: boolean): THREE.Texture => {
    if (!file) return blank;
    const cached = textures.get(file);
    if (cached) return cached;
    const t = loader.load(fileUrl(`${file}.webp`));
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
        const { attributes, index } = base(name);
        const ranges = manifest[name].niveaux;
        const at = Math.min(lod, ranges.length - 1);
        g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
        g.setIndex(index);
        g.setDrawRange(...ranges[at]);
        // L'ombre se contente du niveau suivant : son contour suffit, pour bien moins de triangles.
        g.userData.shadowRange = ranges[Math.min(at + 1, ranges.length - 1)];
        geometries.set(key, g);
      }
      return g;
    },
    maps: (name) => ({ skin: texture(manifest[name].a, true), cloth: texture(manifest[name].b, false), folds: manifest[name].c ? texture(manifest[name].c, false) : flat }),
    grain: grainTexture(),
    sex: (name) => (manifest[name].sexe === 'F' ? 'female' : 'male'),
    coil: (name) => manifest[name].boucle || 2.5,
    poses: { texture: poses, table },
  };
}

let kitPromise: Promise<AvatarKit> | null = null;
/** Charge les avatars une seule fois ; un échec (réseau) sera retenté au prochain affichage. */
export function loadAvatarKit(): Promise<AvatarKit> {
  kitPromise ??= Promise.all([
    fetch(fileUrl('avatars.json')).then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error(`avatars.json ${r.status}`)))),
    fetch(fileUrl('avatars.bin')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`avatars.bin ${r.status}`)))),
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

/**
 * Gabarit d'une personne : visage plus ou moins large, mâchoire, corpulence, et parole.
 * Rangé dans la quatrième valeur des teintes (0 à 255, 128 = moyen). La jonction du cou ne bouge pas.
 */
const SHAPE_VERTEX = /* glsl */ `
attribute vec4 aNormal;
attribute vec4 iTint0;
attribute vec4 iTint1;
attribute vec4 iTint2;
attribute vec4 iTint3;
/** Hauteur des yeux au repos (m). */
uniform float uEyes;
#ifdef AV_HEAD
attribute vec4 aMorph;
float avBlink() {
  if (uIdle <= 0.0) return 0.0;
  float period = 3.0 + 3.0 * fract(iClip.z * 7.31);
  float s = fract(uIdle / period + iClip.z * 5.7) * period;
  return smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.10, 0.24, s));
}
float avTalk() {
  if (iTint3.w < 0.5 || uIdle <= 0.0) return 0.0;
  float t = uIdle + iClip.z * 40.0;
  return smoothstep(-0.25, 0.25, sin(t * 0.83)) * (0.2 + 0.8 * abs(sin(t * 7.1) * sin(t * 4.3 + 1.0)));
}
#endif
vec3 avShape(vec3 p) {
  vec3 s = vec3(iTint0.w, iTint1.w, iTint2.w) * 2.0 - 1.0;
#ifdef AV_HEAD
  int kind = int(aMorph.w * 127.0 + 0.5);
  if (kind == 1 || kind == 2) p += aMorph.xyz * 0.03 * (kind == 1 ? avBlink() : avTalk());
  float k = smoothstep(uEyes - 0.125, uEyes - 0.085, p.y);
  float jaw = k * (1.0 - smoothstep(uEyes - 0.05, uEyes + 0.01, p.y));
  p.x *= 1.0 + 0.045 * s.x * k + 0.065 * s.y * jaw;
  p.y += (0.006 * s.y - 0.004 * s.x) * k * clamp((p.y - uEyes) * 12.0, -1.0, 1.0);
#else
  float k = (1.0 - smoothstep(uEyes - 0.27, uEyes - 0.19, p.y)) * (1.0 - smoothstep(0.34, 0.50, abs(p.x))) * smoothstep(0.12, 0.35, p.y);
  p += aNormal.xyz * 0.012 * s.z * k;
#endif
  return p;
}
`;

/** Teintes d'un invité : peau, puis tenue / bas / accent (corps) ou cheveux / étoffe / bijoux (tête). */
const TINT_VERTEX = /* glsl */ `
varying vec3 vAvTint;
varying vec3 vAvAccent;
varying vec3 vAvKind;
varying vec2 vAvUv;
varying vec3 vAvRest;
#ifdef AV_HEAD
varying vec3 vAvHair;
/** Point d'où partent les boucles : le crâne, ou le chignon. */
varying vec3 vAvPole;
uniform vec4 uSkull;
#endif
vec3 avLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void avTint() {
  int z = int(aNormal.w * 127.0 + 0.5);
  vAvUv = uv;
  vAvRest = position;
  vAvAccent = avLinear(iTint3.xyz);
#ifdef AV_HEAD
  vAvHair = avLinear(iTint1.xyz);
  vAvPole = uSkull.xyz + (aMorph.w * 127.0 > 2.5 ? aMorph.xyz * 0.25 : vec3(0.0));
#endif
  // vAvKind : matière (0 peau, 1 tissu, 2 mèches, 3 uni, 4 crépu), rugosité, métal.
  if (z == 0) { vAvTint = avLinear(iTint0.xyz); vAvKind = vec3(0.0, 0.6, 0.0); }
  else if (z == 1) { vAvTint = avLinear(iTint1.xyz); vAvKind = vec3(1.0, uGloss, 0.0); }
  else if (z == 2) { vAvTint = avLinear(iTint2.xyz); vAvKind = vec3(1.0, 0.86, 0.0); }
  else if (z == 3) { vAvTint = avLinear(iTint1.xyz); vAvKind = vec3(2.0, uGloss, 0.0); }
  else if (z == 4) {
    vAvTint = vec3(1.0); vAvKind = vec3(0.0, 0.1, 0.0);
    // Regard : de petits sauts, comme un œil qui parcourt la salle.
    float beat = floor(uIdle * 0.55 + iClip.z * 9.0);
    vAvUv += (fract(sin(vec2(beat, beat + 7.0) * 12.9898 + iClip.z * 78.2) * 43758.5453) - 0.5) * vec2(0.0075, 0.0022) * step(0.0001, uIdle);
  }
  else if (z == 5) { vAvTint = vec3(0.012, 0.01, 0.009); vAvKind = vec3(3.0, 0.34, 0.0); }
  else if (z == 6) { vAvTint = vAvAccent; vAvKind = vec3(3.0, 0.34, ACCENT_METAL); }
  else if (z == 7) { vAvTint = avLinear(iTint2.xyz); vAvKind = vec3(3.0, 0.78, 0.0); }
  else { vAvTint = avLinear(iTint1.xyz); vAvKind = vec3(4.0, 0.92, 0.0); }
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D uSkin;
uniform sampler2D uCloth;
#ifndef AV_HEAD
uniform sampler2D uFolds;
#endif
#ifdef AV_NEAR
uniform sampler2D uGrain;
#endif
#ifdef AVATAR_PHOTO
uniform sampler2D uPhoto;
uniform vec4 uFace;
uniform float uFaceZ;
uniform float uPhotoScale;
#endif
varying vec3 vAvTint;
varying vec3 vAvAccent;
varying vec3 vAvKind;
varying vec2 vAvUv;
varying vec3 vAvRest;
/** Part de poil (cheveux ras, barbe, sourcils) sur la peau. */
float avPoil = 0.0;
/** Écart de rugosité d'une mèche : les creux restent mats, le reflet se brise le long des cheveux. */
float avMat = 0.0;
#ifdef AV_HEAD
varying vec3 vAvHair;
varying vec3 vAvPole;
/** Centre du crâne au repos, et boucles par mètre. */
uniform vec4 uSkull;
float avHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float avNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(avHash(i), avHash(i + vec3(1, 0, 0)), f.x), mix(avHash(i + vec3(0, 1, 0)), avHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(avHash(i + vec3(0, 0, 1)), avHash(i + vec3(1, 0, 1)), f.x), mix(avHash(i + vec3(0, 1, 1)), avHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** Boucles vues depuis le centre du crâne : une mèche garde sa place d'une couche à l'autre. De loin, une valeur moyenne. */
float avCurl(float lift) {
  vec3 q = normalize(vAvRest - vAvPole) * 0.1 * uSkull.w;
  float size = length(fwidth(q));
  // Plus on s'éloigne, plus on regroupe les boucles : le grain reste net sans scintiller.
  float step0 = exp2(clamp(ceil(log2(size * 2.4)), 0.0, 3.0));
  float far = smoothstep(4.0, 7.0, size);
  q += 1.2 * lift * vec3(sin(q.y * 2.1), sin(q.z * 2.3), sin(q.x * 1.9));
  return mix(smoothstep(0.25, 0.75, 0.62 * avNoise(q / step0) + 0.38 * avNoise(q * 2.7 / step0)), 0.5, far);
}
#endif
`;

const COLOR_FRAGMENT = /* glsl */ `
if (vAvKind.x < 0.5) {
  vec4 s = texture2D(uSkin, vAvUv);
  diffuseColor.rgb = s.rgb * 2.0 * vAvTint;
#ifdef AV_HEAD
  avPoil = clamp((1.0 - s.a) * 2.0, 0.0, 1.0);
  if (avPoil > 0.02) diffuseColor.rgb = mix(diffuseColor.rgb, vAvHair * (0.35 + 0.5 * avCurl(0.0)), avPoil);
#endif
} else if (vAvKind.x < 1.5) {
  vec3 c = texture2D(uCloth, vAvUv).rgb;
  diffuseColor.rgb = c.r * 2.0 * (c.g * vAvTint + c.b * vAvAccent + max(0.0, 1.0 - c.g - c.b) * vec3(0.8, 0.79, 0.76));
  // Duvet du tissu : les bords d'une manche ou d'un revers prennent la lumière.
  float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.035, edge * edge * edge);
} else if (vAvKind.x < 2.5) {
  vec4 c = texture2D(uCloth, vAvUv);
  if (c.a < 0.45) discard;
  // Même noir, un cheveu renvoie un peu de lumière : sans elle, le tressage disparaît.
  diffuseColor.rgb = c.r * c.r * 2.2 * max(vAvTint, vec3(0.019, 0.0155, 0.0135));
  avMat = 0.2 + (0.5 - c.r) * 0.5;
#ifdef AV_HEAD
} else if (vAvKind.x > 3.5) {
  float curl = avCurl(vAvUv.x);
  // Sur le contour, les couches hautes se verraient par la tranche : elles s'éclaircissent.
  float front = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  if (curl > pow(vAvUv.y, 1.0 + 3.0 * vAvUv.x) * (1.04 - 0.78 * vAvUv.x) * mix(1.0, smoothstep(0.02, 0.42, front), vAvUv.x)) discard;
  // Racines dans l'ombre, pointes éclairées : c'est ce qui donne du volume.
  float pale = clamp(dot(vAvTint, vec3(0.5)), 0.0, 1.0);
  diffuseColor.rgb = vAvTint * mix(mix(0.35, 0.8, pale), mix(1.5, 1.05, min(1.0, pale * 6.0)), vAvUv.x) * (1.15 - 0.5 * curl);
#endif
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
  avPoil *= 1.0 - m;
}
#endif
`;

/** Relief : plis de la tenue, et de près pores de la peau et trame du tissu. */
const RELIEF_FRAGMENT = /* glsl */ `
#include <normal_fragment_maps>
{
  vec3 dx = dFdx(-vViewPosition);
  vec3 dy = dFdy(-vViewPosition);
  vec2 ux = dFdx(vAvUv);
  vec2 uy = dFdy(vAvUv);
#ifndef AV_HEAD
  if (vAvKind.x > 0.5 && vAvKind.x < 1.5) {
    vec3 px = cross(dy, normal);
    vec3 py = cross(normal, dx);
    vec3 T = px * ux.x + py * uy.x;
    vec3 B = px * ux.y + py * uy.y;
    float d = max(dot(T, T), dot(B, B));
    vec2 f = texture2D(uFolds, vAvUv).xy * 2.0 - 1.0;
    if (d > 0.0) normal = normalize(normal + (T * f.x + B * f.y) * inversesqrt(d) * 0.85 * faceDirection);
  }
#endif
#ifdef AV_NEAR
  bool skin = vAvKind.x < 0.5 && vAvKind.y > 0.3;
  if (skin || (vAvKind.x > 0.5 && vAvKind.x < 1.5)) {
    vec2 g = vAvUv * (skin ? SKIN_GRAIN : vec2(26.0));
    vec3 pick = skin ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    float h = dot(texture2D(uGrain, g).rgb, pick);
    vec2 dh = vec2(dot(texture2D(uGrain, g + dFdx(g)).rgb, pick) - h, dot(texture2D(uGrain, g + dFdy(g)).rgb, pick) - h) * (skin ? 0.00007 : 0.00007);
    vec3 r1 = cross(dy, normal);
    vec3 r2 = cross(normal, dx);
    float det = dot(dx, r1) * faceDirection;
    normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
  }
#endif
}
`;

/** Peau : la lumière la traverse un peu, l'ombre d'une joue ou d'un nez tire sur le rouge au lieu du gris. */
const SKIN_LIGHT = /* glsl */ `
#include <lights_fragment_end>
if (vAvKind.x < 0.5 && vAvKind.y > 0.3) {
  float lit = dot(reflectedLight.directDiffuse, vec3(0.33)) / (dot(diffuseColor.rgb, vec3(0.33)) + 0.001);
  reflectedLight.directDiffuse *= mix(vec3(1.35, 1.0, 0.9), vec3(1.0), smoothstep(0.0, 0.75, lit));
  // Les nappes, le sol et les murs clairs éclairent aussi les visages, de côté et par en dessous.
  // Et une peau foncée se lit surtout par ses reflets : front, pommettes, arête du nez.
  float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  float base = dot(diffuseColor.rgb, vec3(0.33)) + 0.001;
  float dark = 1.0 - smoothstep(0.02, 0.22, base);
  // Seulement là où la lumière manque : en plein jour, la peau deviendrait crayeuse.
  float dim = 1.0 - smoothstep(0.3, 0.8, dot(reflectedLight.indirectDiffuse, vec3(0.33)) / base);
  reflectedLight.indirectDiffuse *= 1.0 + dim * (0.5 + 0.7 * dark) * (1.0 - 0.6 * max(up, 0.0));
  reflectedLight.indirectSpecular *= 1.0 + dim * (0.4 + 0.8 * dark);
  reflectedLight.directSpecular *= 1.0 + 0.5 * dark * dim;
  // En plein soleil, une peau claire garde sa couleur au lieu de virer au blanc.
  float strong = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.33));
  float held = strong > 0.45 ? (0.45 + 0.22 * (1.0 - exp((0.45 - strong) / 0.22))) / strong : 1.0;
  reflectedLight.directDiffuse *= held;
  reflectedLight.indirectDiffuse *= held;
}
`;

/** Cheveux crépus, nattes et barbes : une matière qui retient la lumière, sans voile gris sous un lustre. */
const HAIR_LIGHT = /* glsl */ `
#include <lights_physical_fragment>
{
  float dry = 1.0 - 0.8 * max(avPoil, step(3.5, vAvKind.x)) - step(1.5, vAvKind.x) * step(vAvKind.x, 2.5) * smoothstep(0.2, 0.75, vAvKind.y) * 0.78;
  material.specularColor *= dry;
  material.specularColorBlended *= dry;
  material.specularF90 *= dry;
}
`;

/** Brillant des tissus et des cheveux : satin d'une robe du soir, coton d'un pagne, laine d'un costume, carré lisse, nattes mates. */
const GLOSS: Record<string, number> = { 'f-robe': 0.6, 'm-smoking': 0.7, 'm-costume': 0.8, 'f-tailleur': 0.8, 'f-carre': 0.5, 'f-long': 0.72, 'f-tresses': 0.72 };

export interface AvatarPhoto {
  texture: THREE.Texture;
  /** Centre et demi-taille du visage au repos (m), et profondeur à partir de laquelle la photo s'applique. */
  center: [number, number];
  size: [number, number];
  /** Demi-côté de la photo carrée, une fois posée sur le visage (m). */
  scale: number;
  z: number;
}

/** Milieu du crâne par rapport aux yeux (m) : les boucles des cheveux partent de là. */
const SKULL_UP = 0.045;
const SKULL_BACK = 0.095;

/**
 * Matière d'une pièce (peau + tenue ou coiffure). Les cheveux ont besoin des deux faces.
 * `near` : version de près, avec les pores et la trame des tissus.
 */
export function createAvatarMaterial(kit: AvatarKit, name: string, kind: 'corps' | 'tete', clock: AvatarClock, near: boolean, photo?: AvatarPhoto): THREE.MeshStandardMaterial {
  const { skin, cloth, folds } = kit.maps(name);
  const head = kind === 'tete';
  const [, eyeY, eyeZ] = AVATAR_SKELETONS[kit.sex(name)].eyes;
  const material = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  material.defines = {
    ...material.defines,
    ACCENT_METAL: head ? '0.85' : '0.0',
    SKIN_GRAIN: head ? 'vec2(30.0, 54.0)' : 'vec2(48.0, 48.0)',
    ...(head ? { AV_HEAD: '' } : {}),
    ...(near ? { AV_NEAR: '' } : {}),
    ...(photo ? { AVATAR_PHOTO: '' } : {}),
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPoses: { value: kit.poses.texture },
      uIdle: clock.idle,
      uDance: clock.dance,
      uSkin: { value: skin },
      uCloth: { value: cloth },
      uFolds: { value: folds },
      uGrain: { value: kit.grain },
      uGloss: { value: GLOSS[name] ?? 0.82 },
      uEyes: { value: eyeY },
      uSkull: { value: new THREE.Vector4(0, eyeY + SKULL_UP, eyeZ - SKULL_BACK, 1000 / kit.coil(name)) },
      ...(photo ? { uPhoto: { value: photo.texture }, uFace: { value: new THREE.Vector4(...photo.center, ...photo.size) }, uFaceZ: { value: photo.z }, uPhotoScale: { value: photo.scale } } : {}),
    });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SKIN_VERTEX}${SHAPE_VERTEX}uniform float uGloss;\n${TINT_VERTEX}\nvoid main() {\navPose();\navTint();`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = avTurn(aNormal.xyz);')
      .replace('#include <begin_vertex>', 'vec3 transformed = avMove(avShape(position));');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAGMENT_HEAD}\nvoid main() {`)
      .replace('#include <map_fragment>', COLOR_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(vAvKind.y, 0.95, avPoil) + avMat, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAvKind.z;')
      .replace('#include <normal_fragment_maps>', RELIEF_FRAGMENT)
      .replace('#include <lights_physical_fragment>', HAIR_LIGHT)
      .replace('#include <lights_fragment_end>', SKIN_LIGHT);
  };
  material.customProgramCacheKey = () => `avatar-${kind}-${near ? 'pres' : 'loin'}-${photo ? 'photo' : 'nu'}`;
  return material;
}

/** Ombre portée : même posture et même gabarit que l'avatar dessiné. */
export function createAvatarDepthMaterial(kit: AvatarKit, clock: AvatarClock, sex: AvatarSex): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPoses: { value: kit.poses.texture }, uIdle: clock.idle, uDance: clock.dance, uEyes: { value: AVATAR_SKELETONS[sex].eyes[1] } });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SKIN_VERTEX}${SHAPE_VERTEX}\nvoid main() {\navPose();`)
      .replace('#include <begin_vertex>', 'vec3 transformed = avMove(avShape(position));');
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
