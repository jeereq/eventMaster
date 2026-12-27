/**
 * Étiquettes posées sur les objets de la vue 3D : lesquelles montrer quand elles se gênent.
 * Elles gardent une taille d’écran lisible ; de près, elles ne grossissent plus au point de cacher l’objet.
 */

export interface SceneLabelBox {
  /** Centre de l’étiquette à l’écran (pixels). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Distance à la caméra (mètres). */
  distance: number;
  /** Plus haut = passe avant les autres (objet sélectionné). */
  priority: number;
  /** Déjà affichée : elle garde un léger avantage, sinon deux étiquettes proches clignotent. */
  shown?: boolean;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP_PX = 3;
const KEEP_SHOWN = 0.8;
const NEAR_M = 9;
const FAR_M = 28;
const FAR_SCALE = 0.8;

/** 1 près de la caméra, un peu plus petit au loin pour garder l’idée de profondeur. */
export function sceneLabelScale(distance: number): number {
  const t = Math.max(0, Math.min(1, (distance - NEAR_M) / (FAR_M - NEAR_M)));
  return 1 - t * (1 - FAR_SCALE);
}

const overlaps = (a: ScreenRect, b: ScreenRect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * Rang des étiquettes à montrer : la plus prioritaire puis la plus proche d’abord ; une étiquette
 * qui en toucherait une autre, ou une barre d’outils, est masquée.
 */
export function pickSceneLabels(boxes: SceneLabelBox[], blocked: ScreenRect[] = []): Set<number> {
  const order = boxes
    .map((box, index) => ({ box, index, rank: box.distance * (box.shown ? KEEP_SHOWN : 1) }))
    .sort((a, b) => b.box.priority - a.box.priority || a.rank - b.rank);
  const kept: ScreenRect[] = [...blocked];
  const shown = new Set<number>();
  for (const { box, index } of order) {
    const rect = {
      left: box.x - box.w / 2 - GAP_PX,
      right: box.x + box.w / 2 + GAP_PX,
      top: box.y - box.h / 2 - GAP_PX,
      bottom: box.y + box.h / 2 + GAP_PX,
    };
    if (kept.some((other) => overlaps(rect, other))) continue;
    kept.push(rect);
    shown.add(index);
  }
  return shown;
}
