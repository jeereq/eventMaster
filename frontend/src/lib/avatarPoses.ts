/**
 * Postures des avatars : assis, debout, un verre à la main, en train de danser.
 *
 * Module pur : chaque posture est une petite boucle (respiration, regard, geste, pas de danse)
 * calculée image par image sur le squelette. La 3D range toutes les images dans une texture que la carte
 * graphique lit elle-même : une salle pleine bouge sans que le processeur ait à écrire quoi que ce soit.
 */
import {
  add, alignFrames, axisAngle, bendJoint, cross, dot, euler, length, mixQuat, mulQuat, normalize, normalizeQuat, QUAT_ID, rotate, scale, sub,
  type Quat, type Vec3,
} from './avatarMath.ts';
import { AVATAR_BONES, AVATAR_BONE_PARENTS, AVATAR_SKELETONS, type AvatarBone, type AvatarSex } from './avatarSkeleton.ts';

const BONE = Object.fromEntries(AVATAR_BONES.map((b, i) => [b, i])) as Record<AvatarBone, number>;
const TAU = Math.PI * 2;

/** Main : où est le poignet, vers où pointent les doigts, où regarde la paume. */
interface HandPose {
  wrist: Vec3;
  /** Côté vers lequel sort le coude. */
  elbow: Vec3;
  dir: Vec3;
  palm: Vec3;
  /** Doigts : 0 = tendus, 1 = poing fermé. */
  curl: number;
  thumb?: number;
}
interface LegPose {
  ankle: Vec3;
  knee: Vec3;
  /** Pointe du pied vers l'extérieur (rad). */
  toeOut?: number;
  /** Talon levé (rad). */
  heel?: number;
}
/** Une image d'une posture, décrite par ses points d'appui. Côté gauche = +X ; le côté droit est en miroir. */
interface BodyPose {
  /** Position des hanches (milieu des deux articulations). */
  hips: Vec3;
  pelvis: Quat;
  /** Courbure du dos, du bassin aux épaules. */
  spine: Quat;
  neck: Quat;
  head: Quat;
  shrug?: [number, number];
  hands: [HandPose, HandPose];
  legs: [LegPose, LegPose];
}

export type AvatarClipId =
  | 'lap' | 'lap2' | 'lap3' | 'table' | 'table2' | 'table3' | 'talk' | 'talk2'
  | 'stand' | 'stand2' | 'clasp' | 'glass' | 'glass2' | 'chat'
  | 'dance' | 'dance2' | 'dance3' | 'dance4' | 'dance5';

export interface AvatarClip {
  id: AvatarClipId;
  /** Images de la boucle. */
  frames: number;
  /** Durée de la boucle (s). */
  seconds: number;
  /** Suit le tempo de la musique au lieu de l'horloge de la scène. */
  dance?: boolean;
}

/** Deux temps forts, au tempo de base de l'horloge de danse (4,2 rad/s). */
const DANCE_SECONDS = (2 * TAU) / 4.2;
const idle = (id: AvatarClipId, seconds: number, frames = 16): AvatarClip => ({ id, frames, seconds });
const dance = (id: AvatarClipId, bars = 1): AvatarClip => ({ id, frames: 32, seconds: DANCE_SECONDS * bars, dance: true });

export const AVATAR_CLIPS: readonly AvatarClip[] = [
  idle('lap', 9), idle('lap2', 11), idle('lap3', 8), idle('table', 10), idle('table2', 9), idle('table3', 12), idle('talk', 6, 24), idle('talk2', 7, 24),
  idle('stand', 9), idle('stand2', 11), idle('clasp', 10), idle('glass', 10), idle('glass2', 9), idle('chat', 6, 24),
  dance('dance'), dance('dance2'), dance('dance3'), dance('dance4'), dance('dance5'),
];
const CLIP_BY_ID = new Map(AVATAR_CLIPS.map((c) => [c.id, c]));
export const avatarClip = (id: AvatarClipId): AvatarClip => CLIP_BY_ID.get(id)!;

/** Postures possibles selon la situation, dans l'ordre où on les distribue. */
export const CLIPS_BY_SITUATION: Record<'seated' | 'seatedAtTable' | 'standing' | 'dancing', readonly AvatarClipId[]> = {
  seated: ['lap', 'lap2', 'lap3'],
  seatedAtTable: ['table', 'lap', 'table2', 'talk', 'lap3', 'table3', 'talk2', 'lap2'],
  standing: ['glass', 'stand', 'chat', 'glass2', 'clasp', 'stand2'],
  dancing: ['dance', 'dance5', 'dance3', 'dance4', 'dance2'],
};
/** Postures où la main droite tient un verre. */
export const HOLDS_GLASS: ReadonlySet<AvatarClipId> = new Set(['glass', 'glass2']);

const mirror = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];
/** Main décrite pour le côté gauche, reportée à droite si besoin. */
const side = (h: HandPose, right: boolean): HandPose => (right ? { ...h, wrist: mirror(h.wrist), elbow: mirror(h.elbow), dir: mirror(h.dir), palm: mirror(h.palm) } : h);

/* ------------------------------------------------------------------ */
/* Assis                                                               */
/* ------------------------------------------------------------------ */

function seated(sex: AvatarSex, id: AvatarClipId, u: number): BodyPose {
  const f = sex === 'female';
  const w = u * TAU;
  const breath = Math.sin(w * 2) * 0.012;
  const turn = { lap: 0.1, lap2: -0.35, lap3: 0.3, table: -0.12, table2: 0.38, table3: 0, talk: -0.45, talk2: 0.42 }[id as 'lap'] ?? 0;
  const look = turn + Math.sin(w) * 0.1;
  const nod = 0.06 + Math.sin(w * 2 + 1) * 0.025 + (id === 'table3' ? 0.16 : 0);
  const atTable = id === 'table' || id === 'table2' || id === 'table3' || id === 'talk' || id === 'talk2';
  const lean = atTable ? 0.13 : id === 'lap3' ? -0.06 : 0.01;
  // Cuisses posées sur l'assise ; les femmes gardent les genoux serrés, légèrement de côté.
  const kneeX = f ? 0.075 : 0.15;
  const shift = f ? (id === 'lap2' || id === 'table2' ? 0.05 : id === 'lap3' ? -0.05 : 0) : 0;
  const foot = (right: boolean): LegPose => {
    const s = right ? -1 : 1;
    const back = !f && id === 'lap2' && right ? -0.12 : f && right ? -0.03 : 0;
    return { ankle: [s * (f ? 0.065 : 0.155) + shift * 1.6, 0.088 + (back < -0.05 ? 0.03 : 0), 0.38 + back], knee: [s * (kneeX - 0.07) + shift * 4, 0.6, 0.8], toeOut: s * (f ? 0.05 : 0.18), heel: back < -0.05 ? 0.35 : 0 };
  };
  const lapHand = (right: boolean): HandPose => side({ wrist: [f ? 0.1 : 0.15, 0.665 + breath * 0.3, 0.19], elbow: [0.6, -0.5, -0.75], dir: [f ? -0.45 : -0.12, -0.22, 1], palm: [-0.12, -1, -0.1], curl: 0.22 }, right);
  const restHand = (right: boolean): HandPose => side({ wrist: [f ? 0.05 : 0.07, 0.69 + breath * 0.3, 0.19 + (right ? 0.02 : 0)], elbow: [0.7, -0.5, -0.5], dir: [-0.85, -0.12, 0.55], palm: [-0.1, -1, 0.05], curl: 0.35 }, right);
  const tableHand = (right: boolean, x = 0.13, z = 0.37, inward = -0.55): HandPose => side({ wrist: [x, 0.792, z], elbow: [0.5, -0.85, -0.4], dir: [inward, -0.03, 0.9], palm: [-0.15, -1, 0], curl: 0.2 }, right);
  const gesture = (right: boolean, k: number): HandPose => {
    const a = Math.sin(w * 2 + k) * 0.5 + Math.sin(w * 3) * 0.3;
    return side({ wrist: [0.21 + a * 0.03, 0.94 + Math.max(0, Math.sin(w)) * 0.07 + a * 0.025, 0.33 + a * 0.02], elbow: [0.6, -0.9, -0.2], dir: [-0.15 + a * 0.25, 0.55 + a * 0.15, 0.75], palm: [-0.75, 0.25, 0.25], curl: 0.22 + a * 0.08 }, right);
  };
  let hands: [HandPose, HandPose];
  if (id === 'lap') hands = [lapHand(false), lapHand(true)];
  else if (id === 'lap2') hands = f ? [restHand(false), restHand(true)] : [lapHand(false), restHand(true)];
  else if (id === 'lap3') hands = [restHand(false), f ? restHand(true) : lapHand(true)];
  else if (id === 'table') hands = [tableHand(false, 0.1, 0.37, -0.9), tableHand(true, 0.1, 0.385, -0.9)];
  else if (id === 'table2') hands = [tableHand(false), lapHand(true)];
  else if (id === 'table3') hands = [lapHand(false), tableHand(true, 0.15, 0.38, -0.3)];
  else if (id === 'talk') hands = [tableHand(false), gesture(true, 0)];
  else hands = [gesture(false, 1), lapHand(true)];
  const talking = id === 'talk' || id === 'talk2';
  return {
    hips: [0, f ? 0.565 : 0.575, -0.015],
    pelvis: euler(-0.14 + lean * 0.4, 0, 0),
    spine: euler(0.1 + lean + breath, look * 0.18, 0),
    neck: euler(-0.04 - lean * 0.5, look * 0.35, 0),
    head: euler(nod + (talking ? Math.sin(w * 3) * 0.04 : 0), look * 0.5, Math.sin(w + 2) * 0.03 + turn * 0.08),
    shrug: [0, 0],
    hands,
    legs: [foot(false), foot(true)],
  };
}

/* ------------------------------------------------------------------ */
/* Debout                                                              */
/* ------------------------------------------------------------------ */

function hipHeight(sex: AvatarSex): number {
  return AVATAR_SKELETONS[sex].heads[BONE.thigh_l][1];
}

function standing(sex: AvatarSex, id: AvatarClipId, u: number): BodyPose {
  const f = sex === 'female';
  const w = u * TAU;
  const breath = Math.sin(w * 2) * 0.01;
  const H = hipHeight(sex);
  // Poids sur une jambe : le bassin glisse, l'autre genou se relâche.
  const lead = id === 'stand2' || id === 'glass2' ? -1 : 1;
  const sway = lead * 0.032 + Math.sin(w) * 0.008;
  const turn = { stand: 0.18, stand2: -0.3, clasp: 0.08, glass: 0.22, glass2: -0.2, chat: -0.15 }[id as 'stand'] ?? 0;
  const look = turn + Math.sin(w) * 0.1;
  const leg = (right: boolean): LegPose => {
    const s = right ? -1 : 1;
    const free = s === -lead;
    return { ankle: [s * (f ? 0.085 : 0.12), 0.084, free ? 0.07 : -0.02], knee: [s * (free ? 0.25 : 0.12), 0, 1], toeOut: s * (free ? 0.3 : 0.14) };
  };
  const y = H + 0.2;
  const hang = (right: boolean): HandPose => side({ wrist: [f ? 0.24 : 0.275, H - (f ? 0.015 : 0.075) + breath, 0.05 + (right ? 0.02 : 0)], elbow: [0.35, -0.1, -1], dir: [-0.12, -1, 0.18], palm: [-1, 0, -0.15], curl: 0.32 }, right);
  const glass = (): HandPose => side({ wrist: [0.155, y + 0.09 + breath + Math.max(0, Math.sin(w)) * 0.015, 0.25], elbow: [0.75, -0.8, -0.35], dir: [-0.62, 0.12, 0.75], palm: [-0.8, 0, -0.55], curl: 0.55, thumb: 0.5 }, true);
  const clasp = (right: boolean): HandPose => side({ wrist: [0.075, y - 0.13 + breath, 0.215 + (right ? 0.025 : 0)], elbow: [0.6, -0.4, -0.8], dir: [-0.8, -0.45, 0.25], palm: [-0.2, -0.1, -1], curl: 0.4 }, right);
  const pocket = (right: boolean): HandPose => side({ wrist: [f ? 0.2 : 0.235, H + 0.03, 0.1], elbow: [0.6, 0, -1], dir: [-0.35, -0.9, 0.35], palm: [-0.7, -0.1, -0.7], curl: 0.35 }, right);
  const talk = (right: boolean, k: number): HandPose => {
    const a = Math.sin(w * 2 + k);
    return side({ wrist: [0.2 + a * 0.03, y + 0.05 + Math.max(0, Math.sin(w + k)) * 0.09, 0.28 + a * 0.02], elbow: [0.6, -0.9, -0.3], dir: [-0.1 + a * 0.2, 0.45, 0.8], palm: [-0.8, 0.35, 0.1], curl: 0.2 }, right);
  };
  let hands: [HandPose, HandPose];
  if (id === 'stand') hands = [hang(false), hang(true)];
  else if (id === 'stand2') hands = [pocket(false), hang(true)];
  else if (id === 'clasp') hands = [clasp(false), clasp(true)];
  else if (id === 'glass') hands = [hang(false), glass()];
  else if (id === 'glass2') hands = [pocket(false), glass()];
  else hands = [talk(false, 0), id === 'chat' ? talk(true, 2.2) : hang(true)];
  return {
    hips: [sway, H - 0.012, 0],
    pelvis: euler(0.02, 0, lead * 0.045),
    spine: euler(0.01 + breath, look * 0.15, -lead * 0.075),
    neck: euler(0.02, look * 0.35, lead * 0.02),
    head: euler(0.03 + Math.sin(w * 2 + 0.7) * 0.02, look * 0.5, lead * 0.02),
    hands,
    legs: [leg(false), leg(true)],
  };
}

/* ------------------------------------------------------------------ */
/* Danse                                                               */
/* ------------------------------------------------------------------ */

function dancing(sex: AvatarSex, id: AvatarClipId, u: number): BodyPose {
  const f = sex === 'female';
  const w = u * TAU;
  const H = hipHeight(sex);
  /** Un temps = une demi-boucle ; deux rebonds par temps fort. */
  const beat = Math.sin(w * 2);
  const slow = Math.sin(w);
  const bounce = (1 - Math.cos(w * 4)) * 0.5;
  /** Écart des pieds : on danse sur ses appuis, pas en grand écart. */
  const stance = f ? 0.085 : 0.12;
  /** Pas chassé : le pied libre se décolle, rejoint l'autre, puis repart. */
  const step = (right: boolean, wide = 0.05): LegPose => {
    const s = right ? -1 : 1;
    const free = Math.max(0, -s * slow);
    return { ankle: [s * stance + slow * wide * (free > 0 ? 1 : 0.4), 0.084 + free * (1 - free) * 0.16, free * 0.05], knee: [s * 0.2, 0, 1], toeOut: s * 0.18, heel: free * 0.35 };
  };
  if (id === 'dance3') {
    // Ndombolo : genoux souples, buste un peu penché, bassin qui roule, avant-bras devant soi.
    const roll = Math.cos(w * 2);
    const leg = (right: boolean): LegPose => {
      const s = right ? -1 : 1;
      const up = Math.max(0, s * slow);
      return { ankle: [s * (stance + 0.015), 0.084 + up * up * 0.045, 0.02 + up * 0.05], knee: [s * 0.22, 0, 1], toeOut: s * 0.22, heel: up * 0.3 };
    };
    const arm = (right: boolean): HandPose => {
      const s = right ? -1 : 1;
      return side({ wrist: [0.19 + roll * s * 0.03, H + 0.1 + s * beat * 0.05, 0.29 + s * roll * 0.04], elbow: [0.45, -0.55, -0.85], dir: [-0.25, 0.15 + s * beat * 0.15, 0.95], palm: [-0.8, -0.55, 0], curl: 0.5 }, right);
    };
    return {
      hips: [beat * 0.05, H - 0.075 - bounce * 0.02, -0.04 + roll * 0.03],
      pelvis: euler(0.14 + roll * 0.11, 0.1 * beat, -beat * 0.12),
      spine: euler(0.08 - roll * 0.08, -0.08 * beat, beat * 0.13),
      neck: euler(-0.1, 0.05 * beat, -beat * 0.05),
      head: euler(-0.04 + bounce * 0.05, slow * 0.22, -beat * 0.04),
      hands: [arm(false), arm(true)],
      legs: [leg(false), leg(true)],
    };
  }
  if (id === 'dance2') {
    // Une main en l'air qui marque le temps, l'autre reste à la taille.
    const lift = 0.5 + 0.5 * Math.sin(w * 2);
    const high = side({ wrist: [0.25 + slow * 0.04, H + (f ? 0.52 : 0.58) + lift * 0.07, 0.24 - lift * 0.03], elbow: [0.75, -0.75, 0.15], dir: [-0.1 + slow * 0.2, 1, 0.25], palm: [-0.55, -0.1, 0.8], curl: 0.3 }, true);
    const low = side({ wrist: [0.215, H + 0.13 + beat * 0.04, 0.25 + beat * 0.04], elbow: [0.4, -0.5, -0.9], dir: [-0.35, 0.2, 0.9], palm: [-0.9, -0.35, 0], curl: 0.5 }, false);
    return {
      hips: [slow * 0.06, H - 0.035 - bounce * 0.025, 0],
      pelvis: euler(0.03, slow * 0.12, -slow * 0.09),
      spine: euler(-0.01, -slow * 0.12, slow * 0.11 + 0.04),
      neck: euler(-0.03, 0, -slow * 0.05),
      head: euler(-0.05 + bounce * 0.05, slow * 0.2 - 0.1, -slow * 0.06),
      hands: [low, high],
      legs: [step(false, 0.04), step(true, 0.04)],
    };
  }
  if (id === 'dance4') {
    // Frappe des mains en rythme, d'un pied sur l'autre.
    const open = Math.pow(0.5 - 0.5 * Math.cos(w * 4), 0.8);
    const hand = (right: boolean): HandPose => side({ wrist: [0.04 + open * 0.1, H + 0.27 + open * 0.015, 0.3 - open * 0.02], elbow: [0.6, -0.8, -0.5], dir: [0.02 - open * 0.1, 0.72, 0.6], palm: [-1, 0.05, 0], curl: 0.08 }, right);
    return {
      hips: [slow * 0.055, H - 0.03 - bounce * 0.022, 0],
      pelvis: euler(0.03, slow * 0.08, -slow * 0.07),
      spine: euler(0.03 + open * 0.02, -slow * 0.1, slow * 0.08),
      neck: euler(-0.02, slow * 0.06, 0),
      head: euler(bounce * 0.05, slow * 0.25, slow * 0.05),
      hands: [hand(false), hand(true)],
      legs: [step(false, 0.045), step(true, 0.045)],
    };
  }
  if (id === 'dance5') {
    // Balancement tranquille : bras bas et souples, épaules qui répondent aux hanches.
    const arm = (right: boolean): HandPose => {
      const swing = (right ? -1 : 1) * slow;
      return side({ wrist: [(f ? 0.25 : 0.285) - Math.max(0, swing) * 0.06, H + 0.015 + Math.abs(swing) * 0.035, 0.12 + swing * 0.12], elbow: [0.45, -0.1, -1], dir: [-0.2, -0.45 + swing * 0.25, 0.8], palm: [-1, -0.1, -0.1], curl: 0.42 }, right);
    };
    return {
      hips: [slow * 0.065, H - 0.03 - bounce * 0.022, 0],
      pelvis: euler(0.03, beat * 0.07, -slow * 0.1),
      spine: euler(0.03, slow * 0.14, slow * 0.12),
      neck: euler(-0.02, 0, -slow * 0.03),
      head: euler(bounce * 0.05, slow * 0.12 + 0.08, slow * 0.05),
      shrug: [Math.max(0, slow) * 0.05, Math.max(0, -slow) * 0.05],
      hands: [arm(false), arm(true)],
      legs: [step(false), step(true)],
    };
  }
  // Pas chassé : un pied après l'autre, coudes au corps, épaules qui répondent.
  const arm = (right: boolean): HandPose => {
    const s = right ? -1 : 1;
    const swing = s * beat;
    return side({ wrist: [0.215 - swing * 0.035, H + 0.17 + swing * 0.06, 0.255 + swing * 0.07], elbow: [0.4, -0.5, -0.9], dir: [-0.3, 0.3 + swing * 0.2, 0.85], palm: [-0.95, -0.2, 0], curl: 0.55 }, right);
  };
  return {
    hips: [slow * 0.07, H - 0.045 - bounce * 0.03, 0],
    pelvis: euler(0.04, beat * 0.1, -slow * 0.07),
    spine: euler(0.05, -beat * 0.16, slow * 0.09),
    neck: euler(-0.02, beat * 0.05, 0),
    head: euler(bounce * 0.07, slow * 0.15, slow * 0.04),
    shrug: [beat * 0.05, -beat * 0.05],
    hands: [arm(false), arm(true)],
    legs: [step(false, 0.06), step(true, 0.06)],
  };
}

/* ------------------------------------------------------------------ */
/* Du croquis au squelette                                             */
/* ------------------------------------------------------------------ */

export interface AvatarFrame {
  /** Rotation de chaque os par rapport au repos (repère de l'avatar). */
  rotations: Quat[];
  /** Articulation de chaque os (mètres). */
  joints: Vec3[];
}

interface RestHand {
  dir: Vec3;
  palm: Vec3;
}
const restHands = new Map<AvatarSex, [RestHand, RestHand]>();
function restHand(sex: AvatarSex, right: boolean): RestHand {
  let pair = restHands.get(sex);
  if (!pair) {
    const h = AVATAR_SKELETONS[sex].heads;
    const make = (r: boolean): RestHand => {
      const s = r ? 'r' : 'l';
      const wrist = h[BONE[`hand_${s}` as AvatarBone]];
      const index = sub(h[BONE[`index_01_${s}` as AvatarBone]], wrist);
      const pinky = sub(h[BONE[`pinky_01_${s}` as AvatarBone]], wrist);
      const back = r ? cross(pinky, index) : cross(index, pinky);
      return { dir: normalize(sub(h[BONE[`middle_01_${s}` as AvatarBone]], wrist)), palm: normalize(scale(back, -1)) };
    };
    pair = [make(false), make(true)];
    restHands.set(sex, pair);
  }
  return pair[right ? 1 : 0];
}

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;

/** Une image d'une boucle (u de 0 à 1). */
export function avatarFrame(sex: AvatarSex, id: AvatarClipId, u: number): AvatarFrame {
  const clip = avatarClip(id);
  const pose = clip.dance ? dancing(sex, id, u) : CLIPS_BY_SITUATION.standing.includes(id) ? standing(sex, id, u) : seated(sex, id, u);
  const rest = AVATAR_SKELETONS[sex].heads;
  const n = AVATAR_BONES.length;
  const rot: Quat[] = new Array<Quat>(n).fill(QUAT_ID);
  const pos: Vec3[] = rest.map((p) => [...p] as Vec3);
  const place = (b: AvatarBone, q: Quat) => {
    const i = BONE[b];
    const p = AVATAR_BONE_PARENTS[i];
    if (p >= 0) pos[i] = add(pos[p], rotate(rot[p], sub(rest[i], rest[p])));
    rot[i] = q;
  };

  // Bassin : placé pour que le milieu des hanches tombe au point demandé.
  const mid: Vec3 = scale(add(rest[BONE.thigh_l], rest[BONE.thigh_r]), 0.5);
  pos[BONE.pelvis] = add(pose.hips, rotate(pose.pelvis, sub(rest[BONE.pelvis], mid)));
  rot[BONE.pelvis] = pose.pelvis;

  // Dos : la courbure se répartit sur trois vertèbres.
  const third = mixQuat(QUAT_ID, pose.spine, 1 / 3);
  let q = pose.pelvis;
  for (const b of ['spine_01', 'spine_02', 'spine_03'] as const) {
    q = mulQuat(q, third);
    place(b, q);
  }
  const chest = q;
  place('neck_01', mulQuat(chest, pose.neck));
  place('head', mulQuat(rot[BONE.neck_01], pose.head));

  for (const right of [false, true]) {
    const s = right ? 'r' : 'l';
    const sign = right ? -1 : 1;
    const B = (name: string) => `${name}_${s}` as AvatarBone;

    // Bras
    const hand = pose.hands[right ? 1 : 0];
    const shoulder0 = rest[BONE[B('upperarm')]];
    const elbow0 = rest[BONE[B('lowerarm')]];
    const wrist0 = rest[BONE[B('hand')]];
    const upper = length(sub(elbow0, shoulder0));
    const fore = length(sub(wrist0, elbow0));
    const shrug = pose.shrug?.[right ? 1 : 0] ?? 0;
    const reach = (raise: number) => {
      place(B('clavicle'), mulQuat(chest, axisAngle([0, 0, 1], sign * raise)));
      place(B('upperarm'), QUAT_ID);
      return bendJoint(pos[BONE[B('upperarm')]], hand.wrist, upper, fore, hand.elbow);
    };
    // L'épaule accompagne le bras qui se lève : sans elle, la manche se déchirerait à l'aisselle.
    const first = normalize(sub(reach(shrug).joint, pos[BONE[B('upperarm')]]));
    const lifted = Math.acos(Math.max(-1, Math.min(1, -dot(first, rotate(chest, [0, 1, 0])))));
    const { joint: elbow, end: wrist } = reach(shrug + Math.max(0, lifted - 0.7) * 0.3);
    const shoulder = pos[BONE[B('upperarm')]];
    const axis0 = cross(sub(elbow0, shoulder0), sub(wrist0, elbow0));
    const axis1 = cross(sub(elbow, shoulder), sub(wrist, elbow));
    rot[BONE[B('upperarm')]] = alignFrames(sub(elbow0, shoulder0), axis0, sub(elbow, shoulder), axis1);
    const foreRot = alignFrames(sub(wrist0, elbow0), axis0, sub(wrist, elbow), axis1);
    const rh = restHand(sex, right);
    const handRot = alignFrames(rh.dir, rh.palm, hand.dir, hand.palm);
    // La main tourne sur l'avant-bras : la moitié de cette torsion est prise par l'avant-bras.
    const local = mulQuat([-foreRot[0], -foreRot[1], -foreRot[2], foreRot[3]], handRot);
    const along = normalize(sub(wrist0, elbow0));
    let twist = 2 * Math.atan2(dot([local[0], local[1], local[2]], along), local[3]);
    if (twist > Math.PI) twist -= TAU;
    if (twist < -Math.PI) twist += TAU;
    place(B('lowerarm'), mulQuat(foreRot, axisAngle(along, twist * 0.55)));
    pos[BONE[B('lowerarm')]] = elbow;
    place(B('hand'), handRot);
    pos[BONE[B('hand')]] = wrist;
    // Doigts : chaque phalange plie un peu plus que la précédente.
    const knuckles = normalize(cross(rh.dir, rh.palm));
    FINGERS.forEach((name, k) => {
      let g = handRot;
      for (let j = 1; j <= 3; j += 1) {
        const angle = hand.curl * (j === 1 ? 0.95 : j === 2 ? 1.25 : 0.7) * (1 + k * 0.08);
        g = mulQuat(g, axisAngle(knuckles, angle));
        place(B(`${name}_0${j}`), g);
      }
    });
    let g = handRot;
    for (let j = 1; j <= 3; j += 1) {
      g = mulQuat(g, axisAngle(rh.dir, sign * (hand.thumb ?? hand.curl * 0.5) * (j === 1 ? 0.6 : 0.35)));
      place(B(`thumb_0${j}`), g);
    }

    // Jambes
    const leg = pose.legs[right ? 1 : 0];
    const hip0 = rest[BONE[B('thigh')]];
    const knee0 = rest[BONE[B('calf')]];
    const ankle0 = rest[BONE[B('foot')]];
    place(B('thigh'), QUAT_ID);
    const hip = pos[BONE[B('thigh')]];
    const { joint: knee, end: ankle } = bendJoint(hip, leg.ankle, length(sub(knee0, hip0)), length(sub(ankle0, knee0)), leg.knee);
    const pole1 = sub(leg.knee, scale(normalize(sub(ankle, hip)), dot(leg.knee, normalize(sub(ankle, hip)))));
    const hinge0: Vec3 = [1, 0, 0];
    const hinge1 = cross(pole1, sub(ankle, hip));
    const flip = hinge1[0] < 0 ? -1 : 1;
    rot[BONE[B('thigh')]] = alignFrames(sub(knee0, hip0), hinge0, sub(knee, hip), scale(hinge1, flip));
    place(B('calf'), alignFrames(sub(ankle0, knee0), hinge0, sub(ankle, knee), scale(hinge1, flip)));
    pos[BONE[B('calf')]] = knee;
    // Au repos les pieds s'ouvrent déjà un peu : on repart d'un pied droit devant.
    const foot0 = sub(rest[BONE[B('ball')]], ankle0);
    const open0 = Math.atan2(foot0[0], foot0[2]);
    const footRot = mulQuat(axisAngle([0, 1, 0], (leg.toeOut ?? 0) - open0), axisAngle([1, 0, 0], leg.heel ?? 0));
    place(B('foot'), footRot);
    pos[BONE[B('foot')]] = ankle;
    place(B('ball'), mulQuat(footRot, axisAngle([1, 0, 0], -(leg.heel ?? 0) * 0.9)));
  }
  return { rotations: rot.map(normalizeQuat), joints: pos };
}

/** Rotation et déplacement d'un os sous forme de quaternion dual (8 nombres), tel que lu par la carte graphique. */
export function boneDualQuat(frame: AvatarFrame, sex: AvatarSex, bone: number): [Quat, Quat] {
  const r = frame.rotations[bone];
  const t = sub(frame.joints[bone], rotate(r, AVATAR_SKELETONS[sex].heads[bone]));
  const d = mulQuat([t[0] / 2, t[1] / 2, t[2] / 2, 0], r);
  return [r, d];
}

export interface AvatarPoseTable {
  /** 2 texels (8 nombres) par os, une ligne par image. */
  data: Float32Array;
  width: number;
  height: number;
  /** Première ligne de chaque boucle. */
  rowOf: (sex: AvatarSex, id: AvatarClipId) => number;
}

/** Toutes les images de toutes les postures, pour les deux corps. */
export function buildAvatarPoseTable(): AvatarPoseTable {
  const width = AVATAR_BONES.length * 2;
  const perSex = AVATAR_CLIPS.reduce((n, c) => n + c.frames, 0);
  const height = perSex * 2;
  const data = new Float32Array(width * height * 4);
  const rows = new Map<string, number>();
  let row = 0;
  for (const sex of ['female', 'male'] as const) {
    for (const clip of AVATAR_CLIPS) {
      rows.set(`${sex}:${clip.id}`, row);
      let before: AvatarFrame | null = null;
      for (let i = 0; i < clip.frames; i += 1) {
        const frame = avatarFrame(sex, clip.id, i / clip.frames);
        for (let b = 0; b < AVATAR_BONES.length; b += 1) {
          // Même signe d'une image à l'autre : l'interpolation prend toujours le chemin court.
          if (before) {
            const p = before.rotations[b];
            const c = frame.rotations[b];
            if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] * c[3] < 0) frame.rotations[b] = [-c[0], -c[1], -c[2], -c[3]];
          }
          const [r, d] = boneDualQuat(frame, sex, b);
          data.set(r, (row * width + b * 2) * 4);
          data.set(d, (row * width + b * 2 + 1) * 4);
        }
        before = frame;
        row += 1;
      }
    }
  }
  return { data, width, height, rowOf: (sex, id) => rows.get(`${sex}:${id}`) ?? 0 };
}

/** Où sont les yeux et comment est tournée la tête, à l'instant u de la boucle (repère de l'avatar). */
export function avatarEyes(sex: AvatarSex, id: AvatarClipId, u: number): { position: Vec3; rotation: Quat } {
  const frame = avatarFrame(sex, id, ((u % 1) + 1) % 1);
  const head = BONE.head;
  const skeleton = AVATAR_SKELETONS[sex];
  return { position: add(frame.joints[head], rotate(frame.rotations[head], sub(skeleton.eyes, skeleton.heads[head]))), rotation: frame.rotations[head] };
}
