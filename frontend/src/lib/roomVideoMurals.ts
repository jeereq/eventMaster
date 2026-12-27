/**
 * Murs peints vus dans une vidéo : la partie filmée est redressée puis posée à sa place sur le mur,
 * ou prolongée quand la fresque court d’un bout à l’autre.
 */

import {
  growPattern,
  insetQuad,
  matchBackground,
  rectifiedWidth,
  rectify,
  resizePixels,
  usableQuad,
  type Pixels,
  type Quad,
} from './roomMuralPixels.ts';
import { clampWallArt, createWallArt, type RoomWallArt } from './roomWallArt.ts';
import { wallFieldM, type RoomWallBand } from './roomWallPaint.ts';

export interface VideoMural {
  wallId: string;
  /** Élément mural déjà placé, sans son image. */
  art: RoomWallArt;
  frameUrl: string;
  /** Coins de la partie peinte dans l’image (0 → 1), sens horaire depuis le haut gauche. */
  corners: Array<[number, number]>;
  /** Fresque sur tout le mur : combien de fois la partie filmée tient en largeur et en hauteur. */
  repeat?: { x: number; y: number };
  /** Couleur du mur, pour y fondre le fond de la fresque. */
  wallColor?: string;
}

export interface SeenWallArt {
  t: number;
  yM?: number;
  widthM?: number;
  heightM?: number;
  face?: 'inside' | 'outside';
  coversWall?: boolean;
  frameUrl?: string;
  corners?: Array<[number, number]>;
}

const DEFAULT_MURAL_M = { width: 2, height: 1.3 };

/** Place une fresque vue sur son mur ; null si l’image ne permet pas de la reprendre. */
export function planVideoMural(
  seen: SeenWallArt,
  wall: { id: string; lengthM: number; heightM: number; color?: string; bands?: RoomWallBand[] },
): VideoMural | null {
  if (!seen.frameUrl || seen.corners?.length !== 4) return null;
  const partW = Math.max(0.2, seen.widthM ?? DEFAULT_MURAL_M.width);
  const partH = Math.max(0.2, seen.heightM ?? (seen.widthM ? seen.widthM / 1.5 : DEFAULT_MURAL_M.height));
  const field = wallFieldM(wall.bands, wall.heightM);
  const fieldH = field.toM - field.fromM;
  const face = seen.face === 'outside' ? 'outside' : 'inside';
  const base = { ...createWallArt('image', { wallLengthM: wall.lengthM, wallHeightM: wall.heightM }), frame: 'none' as const, face } satisfies RoomWallArt;
  const source = { wallId: wall.id, frameUrl: seen.frameUrl, corners: seen.corners, ...(wall.color ? { wallColor: wall.color } : {}) };
  if (seen.coversWall) {
    return {
      ...source,
      art: { ...base, t: 0.5, yM: (field.fromM + field.toM) / 2, widthM: wall.lengthM, aspect: wall.lengthM / fieldH },
      repeat: { x: wall.lengthM / partW, y: fieldH / partH },
    };
  }
  // Une fresque plus haute que la partie libre du mur est ramenée à celle-ci, sans la déformer.
  const scale = Math.min(1, fieldH / partH, wall.lengthM / partW);
  const heightM = partH * scale;
  return {
    ...source,
    art: clampWallArt({
      ...base,
      t: seen.t,
      yM: Math.min(field.toM - heightM / 2, Math.max(field.fromM + heightM / 2, seen.yM ?? (field.fromM + field.toM) / 2)),
      widthM: partW * scale,
      aspect: partW / partH,
    }, wall.lengthM, wall.heightM),
  };
}

const MAX_MURAL_PX = 2048;
/** Fresque sur tout le mur : marge laissée au bord de la partie filmée. */
const PATTERN_INSET = 0.04;

/** Pixels de la fresque à partir de l’image filmée ; null si la partie peinte est trop petite ou mal cadrée. */
export function muralPixels(frame: Pixels, mural: Pick<VideoMural, 'corners' | 'repeat' | 'art' | 'wallColor'>): Pixels | null {
  const quad = mural.corners.map(([x, y]) => [x * frame.width, y * frame.height]) as Quad;
  if (!usableQuad(quad)) return null;
  const { repeat, art } = mural;
  if (!repeat) {
    const width = rectifiedWidth(quad, art.aspect);
    return matchBackground(rectify(frame, quad, width, Math.max(16, Math.round(width / art.aspect))), mural.wallColor);
  }
  const partAspect = (art.aspect * repeat.y) / repeat.x;
  const inner = insetQuad(quad, PATTERN_INSET);
  const keep = 1 - PATTERN_INSET * 2;
  // Échelle réelle : la partie filmée garde sa taille en mètres sur le mur.
  const width = Math.min(MAX_MURAL_PX, Math.round(rectifiedWidth(inner, partAspect) / keep * Math.max(1, repeat.x)));
  const height = Math.max(16, Math.round(width / art.aspect));
  const partW = Math.max(16, Math.round((width / repeat.x) * keep));
  const part = rectify(frame, inner, partW, Math.max(16, Math.round(partW / partAspect)));
  return repeat.x <= 1.1 && repeat.y <= 1.1 ? resizePixels(part, width, height) : growPattern(part, width, height);
}
