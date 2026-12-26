/** Petite algèbre 3D sans dépendance (vecteurs et quaternions), pour poser les avatars. */

export type Vec3 = [number, number, number];
/** Quaternion x, y, z, w. */
export type Quat = [number, number, number, number];

export const QUAT_ID: Quat = [0, 0, 0, 1];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export function normalize(a: Vec3): Vec3 {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function mulQuat(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function normalizeQuat(q: Quat): Quat {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function rotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}
export function axisAngle(axis: Vec3, angle: number): Quat {
  const a = normalize(axis);
  const s = Math.sin(angle / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2)];
}
/** Rotations successives autour de X (tangage), Y (cap) et Z (roulis), dans l'ordre cap · tangage · roulis. */
export function euler(x: number, y: number, z: number): Quat {
  return mulQuat(mulQuat(axisAngle([0, 1, 0], y), axisAngle([1, 0, 0], x)), axisAngle([0, 0, 1], z));
}
/** Interpolation (proche de la ligne droite, normalisée) : suffisante pour de petits angles. */
export function mixQuat(a: Quat, b: Quat, t: number): Quat {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  return normalizeQuat([a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t]);
}

/** Rotation dont les axes (colonnes) sont x, y, z orthonormés. */
function quatFromAxes(x: Vec3, y: Vec3, z: Vec3): Quat {
  const [m00, m10, m20] = x;
  const [m01, m11, m21] = y;
  const [m02, m12, m22] = z;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

/** Repère porté par une direction et un côté (le côté est redressé à angle droit). */
function frame(dir: Vec3, side: Vec3): [Vec3, Vec3, Vec3] {
  const x = normalize(dir);
  const y = normalize(sub(side, scale(x, dot(side, x))));
  return [x, y, cross(x, y)];
}

/** Rotation qui amène (dir0, côté0) sur (dir1, côté1). */
export function alignFrames(dir0: Vec3, side0: Vec3, dir1: Vec3, side1: Vec3): Quat {
  const [a0, b0, c0] = frame(dir0, side0);
  const [a1, b1, c1] = frame(dir1, side1);
  // R = B1 · B0ᵀ : colonnes de R = images des axes du monde.
  const col = (k: number): Vec3 => [
    a1[0] * a0[k] + b1[0] * b0[k] + c1[0] * c0[k],
    a1[1] * a0[k] + b1[1] * b0[k] + c1[1] * c0[k],
    a1[2] * a0[k] + b1[2] * b0[k] + c1[2] * c0[k],
  ];
  return normalizeQuat(quatFromAxes(col(0), col(1), col(2)));
}

/** Articulation du milieu (coude, genou) d'un membre de longueurs a et b, tournée vers `pole`. */
export function bendJoint(from: Vec3, to: Vec3, a: number, b: number, pole: Vec3): { joint: Vec3; end: Vec3 } {
  const d = sub(to, from);
  const dist = Math.min(Math.max(length(d), Math.abs(a - b) + 1e-3), (a + b) * 0.9995);
  const dir = normalize(d);
  const side = normalize(sub(pole, scale(dir, dot(pole, dir))));
  const cos = (a * a + dist * dist - b * b) / (2 * a * dist);
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  return { joint: add(from, add(scale(dir, a * cos), scale(side, a * sin))), end: add(from, scale(dir, dist)) };
}
