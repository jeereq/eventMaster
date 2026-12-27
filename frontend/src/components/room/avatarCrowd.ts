/**
 * Foule d'avatars : une salle pleine en quelques dessins.
 *
 * Chaque pièce (tenue ou tête) est dessinée en instances, à trois niveaux de détail. On ne touche aux
 * instances que lorsqu'un invité change de niveau : le reste (respiration, gestes, danse) se passe sur la carte graphique.
 */
import * as THREE from 'three';
import { castGuest, type AvatarCasting } from '../../lib/avatarCasting.ts';
import { HOLDS_GLASS, avatarFrame } from '../../lib/avatarPoses.ts';
import { AVATAR_BONES, AVATAR_SKELETONS, type AvatarSex } from '../../lib/avatarSkeleton.ts';
import { add, rotate, sub, type Quat, type Vec3 } from '../../lib/avatarMath.ts';
import type { SimulatedGuest } from '../../lib/roomGuestSimulation.ts';
import {
  AVATAR_LODS, clipAttribute, createAvatarDepthMaterial, createAvatarMaterial, createAvatarPropMaterial,
  type AvatarClock, type AvatarKit, type AvatarPhoto,
} from './avatarKit.ts';

/** Hauteur à l'écran (pixels) d'un invité debout à partir de laquelle on passe au niveau plus fin. */
const LOD_PIXELS = [430, 150] as const;
/** Marge pour ne pas hésiter entre deux niveaux quand la caméra bouge à peine. */
const LOD_MARGIN = 0.14;

const noRaycast = () => undefined;
const UP = new THREE.Vector3(0, 1, 0);
const color = new THREE.Color();

function tintBytes(hex: string): [number, number, number] {
  const v = color.set(hex).getHex(THREE.SRGBColorSpace);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Coupe de champagne : tenue par la main droite, posée dans le repère de la main au repos. */
const fluteGeometries = new Map<AvatarSex, THREE.BufferGeometry>();
function fluteGeometry(sex: AvatarSex): THREE.BufferGeometry {
  const cached = fluteGeometries.get(sex);
  if (cached) return cached;
  const profile = [[0.03, 0], [0.028, 0.004], [0.004, 0.01], [0.0035, 0.085], [0.012, 0.1], [0.022, 0.13], [0.0245, 0.17], [0.022, 0.215], [0.0205, 0.214], [0.0225, 0.17], [0.0001, 0.108]];
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const hand = AVATAR_BONES.indexOf('hand_r');
  const middle = AVATAR_BONES.indexOf('middle_02_r');
  const thumb = AVATAR_BONES.indexOf('thumb_03_r');
  const frame = avatarFrame(sex, 'glass', 0);
  const q = frame.rotations[hand];
  const back: Quat = [-q[0], -q[1], -q[2], q[3]];
  // Entre le pouce et les doigts, à la hauteur du pied du verre.
  const a = frame.joints[middle];
  const b = frame.joints[thumb];
  const grip: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.075, (a[2] + b[2]) / 2];
  const rest = AVATAR_SKELETONS[sex].heads[hand];
  const position = g.attributes.position as THREE.BufferAttribute;
  const normal = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const world = add([position.getX(i), position.getY(i), position.getZ(i)], grip);
    position.setXYZ(i, ...add(rotate(back, sub(world, frame.joints[hand])), rest));
    normal.setXYZ(i, ...rotate(back, [normal.getX(i), normal.getY(i), normal.getZ(i)]));
  }
  const bones = new Uint8Array(position.count * 4);
  const weights = new Uint8Array(position.count * 4);
  for (let i = 0; i < position.count; i += 1) {
    bones[i * 4] = hand;
    weights[i * 4] = 255;
  }
  g.setAttribute('aBone', new THREE.BufferAttribute(bones, 4));
  g.setAttribute('aWeight', new THREE.BufferAttribute(weights, 4, true));
  g.deleteAttribute('uv');
  fluteGeometries.set(sex, g);
  return g;
}

/** Une pièce à un niveau de détail : ses instances et leurs attributs. */
class Piece {
  readonly mesh: THREE.InstancedMesh;

  private readonly clip: THREE.InstancedBufferAttribute;

  private readonly tints: THREE.InstancedBufferAttribute[] = [];

  private readonly shared: string[];

  constructor(shape: THREE.BufferGeometry, material: THREE.Material, depth: THREE.Material | null, capacity: number, tinted: boolean) {
    const geometry = new THREE.BufferGeometry();
    this.shared = Object.keys(shape.attributes);
    for (const name of this.shared) geometry.setAttribute(name, shape.attributes[name]);
    geometry.setIndex(shape.index);
    geometry.setDrawRange(shape.drawRange.start, shape.drawRange.count);
    this.clip = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute('iClip', this.clip);
    if (tinted) {
      for (let k = 0; k < 4; k += 1) {
        const attribute = new THREE.InstancedBufferAttribute(new Uint8Array(capacity * 4), 4, true);
        this.tints.push(attribute);
        geometry.setAttribute(`iTint${k}`, attribute);
      }
    }
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = noRaycast;
    if (depth) this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = depth !== null;
    const shadow = shape.userData.shadowRange as [number, number] | undefined;
    if (shadow) {
      this.mesh.onBeforeShadow = () => geometry.setDrawRange(...shadow);
      this.mesh.onAfterShadow = () => geometry.setDrawRange(shape.drawRange.start, shape.drawRange.count);
    }
    this.mesh.receiveShadow = true;
  }

  begin() {
    this.mesh.count = 0;
  }

  add(matrix: THREE.Matrix4, clip: readonly number[], tints: readonly Tint[] | null) {
    const i = this.mesh.count;
    this.mesh.setMatrixAt(i, matrix);
    this.clip.setXYZW(i, clip[0], clip[1], clip[2], clip[3]);
    if (tints) this.tints.forEach((a, k) => (a.array as Uint8Array).set(tints[k], i * 4));
    this.mesh.count = i + 1;
  }

  end() {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.clip.needsUpdate = true;
    for (const a of this.tints) a.needsUpdate = true;
  }

  dispose() {
    // Les sommets sont partagés entre toutes les foules : on ne libère que ce qui appartient à celle-ci.
    for (const name of this.shared) this.mesh.geometry.deleteAttribute(name);
    this.mesh.geometry.setIndex(null);
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/** Rouge, vert, bleu, puis une valeur libre. */
type Tint = [number, number, number, number];

interface Member {
  guest: SimulatedGuest;
  casting: AvatarCasting;
  matrix: THREE.Matrix4;
  center: THREE.Vector3;
  clip: [number, number, number, number];
  /** Teintes, avec le gabarit de la personne en quatrième valeur (voir `avatarKit`). */
  bodyTints: Tint[];
  headTints: Tint[];
  level: number;
}

/** Repère d'un invité dans la salle (position, orientation, taille). */
export function guestMatrix(g: SimulatedGuest, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.compose(new THREE.Vector3(g.x, g.y, g.z), new THREE.Quaternion().setFromAxisAngle(UP, g.rotY), new THREE.Vector3(g.scale, g.scale, g.scale));
}

/** Demi-côté de la photo posée sur le visage, et distance du milieu de la photo à la ligne des yeux (m). */
const PHOTO_HALF = 0.108;
const PHOTO_DROP = 0.026;
/** Où doivent tomber les yeux dans la photo recadrée : écart entre eux et hauteur depuis le haut, en part de son côté. */
export const PHOTO_EYES = { gap: 0.063 / (PHOTO_HALF * 2), fromTop: (PHOTO_HALF - PHOTO_DROP) / (PHOTO_HALF * 2) };

/** Où poser la photo d'une personne : centrée un peu sous les yeux, du menton à la racine des cheveux. */
function photoPlacement(sex: AvatarSex, texture: THREE.Texture): AvatarPhoto {
  const [, y, z] = AVATAR_SKELETONS[sex].eyes;
  return { texture, center: [0, y - PHOTO_DROP], size: [0.07, 0.102], scale: PHOTO_HALF, z: z - 0.075 };
}

export class AvatarCrowd {
  readonly group = new THREE.Group();

  private readonly members: Member[];

  private readonly pieces = new Map<string, Piece[]>();

  private readonly flutes = new Map<AvatarSex, Piece>();

  private readonly materials: THREE.Material[] = [];

  private readonly clock: AvatarClock = { idle: { value: 0 }, dance: { value: 0 } };

  private readonly projected = new THREE.Vector3();

  private readonly dancing: boolean;

  /** Têtes en photo : une pièce par personne. */
  private readonly portraits = new Map<string, { piece: Piece[]; member: Member }>();

  constructor(private readonly kit: AvatarKit, guests: readonly SimulatedGuest[], private readonly shadows: boolean) {
    this.members = guests.map((guest) => {
      const casting = castGuest(guest);
      const [face, jaw, girth] = casting.build.map((v) => Math.round(v * 255));
      const extra = [face, jaw, girth, casting.talking ? 255 : 0];
      const tint = (hex: string, k: number): Tint => [...tintBytes(hex), extra[k]];
      return {
        guest,
        casting,
        matrix: guestMatrix(guest),
        center: new THREE.Vector3(guest.x, guest.y + (guest.pose === 'seated' ? 0.85 : 1), guest.z),
        clip: clipAttribute(kit, guest.sex, casting.clip, casting.phase),
        bodyTints: casting.bodyTints.map(tint),
        headTints: casting.headTints.map(tint),
        level: -1,
      };
    });
    this.dancing = this.members.some((m) => m.guest.pose === 'dancing');
    this.depth = shadows
      ? { female: this.keep(createAvatarDepthMaterial(kit, this.clock, 'female')), male: this.keep(createAvatarDepthMaterial(kit, this.clock, 'male')) }
      : null;
    const counts = new Map<string, number>();
    for (const m of this.members) {
      counts.set(m.casting.body, (counts.get(m.casting.body) ?? 0) + 1);
      counts.set(m.casting.head, (counts.get(m.casting.head) ?? 0) + 1);
    }
    const bodies = new Set<string>(this.members.map((m) => m.casting.body));
    for (const [name, count] of counts) {
      this.pieces.set(name, this.build(name, bodies.has(name) ? 'corps' : 'tete', count));
    }
    for (const sex of ['female', 'male'] as const) {
      const count = this.members.filter((m) => m.guest.sex === sex && HOLDS_GLASS.has(m.casting.clip)).length;
      if (count === 0) continue;
      const piece = new Piece(fluteGeometry(sex), this.keep(createAvatarPropMaterial(kit, this.clock)), null, count, false);
      this.flutes.set(sex, piece);
      this.group.add(piece.mesh);
    }
  }

  private readonly depth: Record<AvatarSex, THREE.Material> | null;

  private keep<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private build(name: string, kind: 'corps' | 'tete', capacity: number, photo?: AvatarPhoto): Piece[] {
    // Pores et trame des tissus : seulement pour les invités vus de près.
    const near = this.keep(createAvatarMaterial(this.kit, name, kind, this.clock, true, photo));
    const far = this.keep(createAvatarMaterial(this.kit, name, kind, this.clock, false, photo));
    const depth = this.depth?.[this.kit.sex(name)] ?? null;
    return Array.from({ length: AVATAR_LODS }, (_, lod) => {
      const piece = new Piece(this.kit.geometry(name, lod), lod === 0 ? near : far, depth, capacity, true);
      this.group.add(piece.mesh);
      return piece;
    });
  }

  /** Pose la photo d'une personne sur le visage de son avatar, qui prend sa teinte de peau. */
  setPhoto(guestId: string, texture: THREE.Texture, skin: [number, number, number] | null) {
    const member = this.members.find((m) => m.guest.id === guestId);
    if (!member || this.portraits.has(guestId)) return;
    if (skin) {
      member.bodyTints[0] = [...skin, member.bodyTints[0][3]];
      member.headTints[0] = [...skin, member.headTints[0][3]];
    }
    this.portraits.set(guestId, { piece: this.build(member.casting.head, 'tete', 1, photoPlacement(member.guest.sex, texture)), member });
    this.write();
  }

  private levelFor(m: Member, camera: THREE.PerspectiveCamera, pixels: number): number {
    const distance = Math.max(0.2, this.projected.copy(m.center).distanceTo(camera.position));
    const size = pixels / distance;
    // Derrière la caméra, seule l'ombre compte encore.
    if (distance > 2.5 && this.projected.applyMatrix4(camera.matrixWorldInverse).z > 0.5) return AVATAR_LODS - 1;
    let level = 0;
    while (level < LOD_PIXELS.length && size < LOD_PIXELS[level] * (m.level > level ? 1 + LOD_MARGIN : 1)) level += 1;
    return level;
  }

  /** Avance les horloges et revoit les niveaux de détail ; `checkDetail` à espacer de quelques images. */
  update(camera: THREE.Camera, viewportHeight: number, idleSeconds: number, danceSeconds: number, checkDetail: boolean) {
    this.clock.idle.value = idleSeconds;
    this.clock.dance.value = danceSeconds;
    const perspective = camera as THREE.PerspectiveCamera;
    if (checkDetail || this.members[0]?.level === -1) {
      // Taille à l'écran d'une silhouette de 1,7 m placée à un mètre.
      const pixels = perspective.isPerspectiveCamera
        ? (1.7 * viewportHeight) / (2 * Math.tan(THREE.MathUtils.degToRad(perspective.getEffectiveFOV() / 2)))
        : viewportHeight * 4;
      let changed = false;
      for (const m of this.members) {
        const level = this.levelFor(m, perspective, pixels);
        if (level !== m.level) {
          m.level = level;
          changed = true;
        }
      }
      if (changed) this.write();
    }
    if (this.dancing && this.shadows) {
      // Les danseurs bougent sur la carte graphique : on signale quand même que leurs ombres ont changé.
      const mover = this.members.find((m) => m.guest.pose === 'dancing')!;
      this.pieces.get(mover.casting.body)![mover.level].mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private write() {
    for (const list of this.pieces.values()) for (const p of list) p.begin();
    for (const p of this.flutes.values()) p.begin();
    for (const { piece } of this.portraits.values()) for (const p of piece) p.begin();
    for (const m of this.members) {
      if (m.level < 0) continue;
      this.pieces.get(m.casting.body)![m.level].add(m.matrix, m.clip, m.bodyTints);
      const heads = this.portraits.get(m.guest.id)?.piece ?? this.pieces.get(m.casting.head)!;
      heads[m.level].add(m.matrix, m.clip, m.headTints);
      if (HOLDS_GLASS.has(m.casting.clip) && m.level < AVATAR_LODS - 1) this.flutes.get(m.guest.sex)?.add(m.matrix, m.clip, null);
    }
    for (const list of this.pieces.values()) for (const p of list) p.end();
    for (const p of this.flutes.values()) p.end();
    for (const { piece } of this.portraits.values()) for (const p of piece) p.end();
  }

  dispose() {
    for (const list of this.pieces.values()) for (const p of list) p.dispose();
    for (const p of this.flutes.values()) p.dispose();
    for (const { piece } of this.portraits.values()) for (const p of piece) p.dispose();
    for (const m of this.materials) m.dispose();
    this.group.clear();
  }
}
