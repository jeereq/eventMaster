/**
 * Objets vus dans la vidéo sans équivalent dans le catalogue (billard, aquarium, statue…) :
 * l’IA donne l’image où ils sont les plus nets, leur cadre et leur taille ; on les découpe
 * ici et on les recrée en éléments personnalisés, posés à leur place sur le plan.
 */

import {
  averageOpaqueColor,
  cutoutWithPrior,
  ellipsePrior,
  keepMainSubject,
  polygonMask,
  opaqueBounds,
  opaqueRatio,
  removeBackground,
  traceOutline,
  type CustomElementDefinition,
  type CustomElementMode,
  type RgbaImage,
} from './roomCustomElements.ts';

export type RoomPlanCustomObjectShape = 'cutout' | 'panel' | 'box' | 'cylinder';

export interface RoomPlanVisionCustomObject {
  name: string;
  frameUrl: string;
  box: { x: number; y: number; w: number; h: number };
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  widthM: number;
  depthM: number;
  heightM: number;
  elevationM?: number;
  shape: RoomPlanCustomObjectShape;
  /** Silhouette tracée par l’IA dans l’image (0 → 1), pour détourer les objets fins. */
  outline?: Array<[number, number]>;
}

const MAX_SIDE = 768;
/** Marge ajoutée autour du cadre donné par l’IA (souvent un peu serré). */
const BOX_PADDING = 0.06;

export function loadCorsImage(url: string, timeoutMs = 20000): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => reject(new Error('timeout')), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('image'));
    };
    img.src = url;
  });
}

/** Cadre en pixels, élargi de la marge et borné à l’image. */
export function paddedPixelBox(
  box: RoomPlanVisionCustomObject['box'],
  width: number,
  height: number,
  padding = BOX_PADDING,
) {
  const padX = box.w * padding;
  const padY = box.h * padding;
  const x0 = Math.max(0, box.x - padX);
  const y0 = Math.max(0, box.y - padY);
  const x1 = Math.min(1, box.x + box.w + padX);
  const y1 = Math.min(1, box.y + box.h + padY);
  return {
    x: Math.round(x0 * width),
    y: Math.round(y0 * height),
    w: Math.max(1, Math.round((x1 - x0) * width)),
    h: Math.max(1, Math.round((y1 - y0) * height)),
  };
}

/** Silhouette de l’IA (fractions de l’image) ramenée en pixels du recadrage. */
export function outlineToCropPoints(
  outline: Array<[number, number]>,
  crop: { x: number; y: number },
  imageWidth: number,
  imageHeight: number,
  scale: number,
): Array<[number, number]> {
  return outline.map(([x, y]) => [(x * imageWidth - crop.x) * scale, (y * imageHeight - crop.y) * scale]);
}

/** Part de son cadre qu’occupe une silhouette (1 = rectangle plein, ~0,3 = objet fin). */
export function outlineFillRatio(points: Array<[number, number]>): number {
  if (points.length < 3) return 1;
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    area += x0 * y1 - x1 * y0;
  }
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const boxArea = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  return boxArea > 0 ? Math.min(1, Math.abs(area) / 2 / boxArea) : 1;
}

/**
 * Une silhouette de l’IA sert à détourer une découpe, ou un « cylindre » qui est en fait
 * un objet fin (narguilé, lampe) : un vrai fût remplit presque tout son cadre.
 */
export function shouldCutWithOutline(obj: Pick<RoomPlanVisionCustomObject, 'shape' | 'outline'>): boolean {
  if (!obj.outline || obj.outline.length < 3) return false;
  if (obj.shape === 'cutout') return true;
  return obj.shape === 'cylinder' && outlineFillRatio(obj.outline) < 0.65;
}

function canvasToFile(canvas: HTMLCanvasElement, name: string, type: 'image/png' | 'image/jpeg'): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('blob'));
        return;
      }
      const ext = type === 'image/png' ? 'png' : 'jpg';
      resolve(new File([blob], `${name.slice(0, 40) || 'objet'}.${ext}`, { type }));
    }, type, 0.9);
  });
}

/**
 * Détoure l’objet dans son recadrage (modifie la transparence de `img`).
 * 1. Silhouette tracée par l’IA, affinée au pixel près par les couleurs de l’objet et du fond.
 * 2. Sinon, retrait du fond uni (photo propre).
 * 3. Sinon, même affinage en partant d’une ellipse au centre du cadre.
 * Sur un narguilé filmé de nuit, l’ancien détourage par couleur n’en gardait que 3 %.
 */
export function detourVideoObject(
  img: RgbaImage,
  outlinePoints?: Array<[number, number]>,
): { ok: boolean; method?: 'outline' | 'background' | 'ellipse' } {
  const original = new Uint8ClampedArray(img.data);
  const restore = () => img.data.set(original);
  if (outlinePoints && outlinePoints.length >= 3) {
    cutoutWithPrior(img, polygonMask(img.width, img.height, outlinePoints), 0.08);
    if (opaqueRatio(img) > 0.02) return { ok: true, method: 'outline' };
    restore();
  }
  removeBackground(img, 30);
  keepMainSubject(img);
  let ratio = opaqueRatio(img);
  // Rien retiré (fond trop chargé) ou presque tout retiré (objet de la couleur du fond).
  if (ratio >= 0.12 && ratio <= 0.97) return { ok: true, method: 'background' };
  restore();
  cutoutWithPrior(img, ellipsePrior(img.width, img.height), 0.12);
  ratio = opaqueRatio(img);
  if (ratio >= 0.12 && ratio <= 0.9) return { ok: true, method: 'ellipse' };
  restore();
  return { ok: false };
}

/**
 * Découpe l’objet dans son image, l’envoie et renvoie l’élément personnalisé prêt à poser.
 * Une découpe dont le détourage échoue (fond chargé) devient un bloc couvert de l’image.
 */
export async function buildCustomElementFromVideoObject(
  obj: RoomPlanVisionCustomObject,
  uploadImage: (file: File) => Promise<string>,
): Promise<CustomElementDefinition> {
  const img = await loadCorsImage(obj.frameUrl);
  const crop = paddedPixelBox(obj.box, img.naturalWidth, img.naturalHeight);
  const k = Math.min(1, MAX_SIDE / Math.max(crop.w, crop.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(crop.w * k));
  canvas.height = Math.max(1, Math.round(crop.h * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);

  let mode: CustomElementMode = obj.shape;
  let out = canvas;
  let outline: number[] | undefined;
  let edgeColor: string | undefined;

  const wantsCut = mode === 'cutout' || shouldCutWithOutline(obj);
  if (wantsCut) {
    const raw = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const rgba: RgbaImage = { width: raw.width, height: raw.height, data: new Uint8ClampedArray(raw.data) };
    const points = obj.outline && obj.outline.length >= 3
      ? outlineToCropPoints(obj.outline, crop, img.naturalWidth, img.naturalHeight, k)
      : undefined;
    const result = detourVideoObject(rgba, points);
    const bounds = result.ok ? opaqueBounds(rgba) : null;
    if (bounds) {
      const work = new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height);
      const cut = document.createElement('canvas');
      cut.width = bounds.w;
      cut.height = bounds.h;
      const cctx = cut.getContext('2d', { willReadFrequently: true });
      if (!cctx) throw new Error('canvas');
      cctx.putImageData(work, -bounds.x, -bounds.y);
      const cropped = cctx.getImageData(0, 0, bounds.w, bounds.h);
      const croppedImg: RgbaImage = { width: bounds.w, height: bounds.h, data: cropped.data };
      outline = traceOutline(croppedImg) ?? undefined;
      edgeColor = averageOpaqueColor(croppedImg);
      out = cut;
      mode = 'cutout';
    } else if (mode === 'cutout') {
      // Détourage impossible : un bloc couvert de l’image vaut mieux qu’une forme fausse.
      mode = 'box';
    }
  }

  if (!edgeColor) {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    edgeColor = averageOpaqueColor({ width: data.width, height: data.height, data: data.data });
  }

  const file = await canvasToFile(out, obj.name, mode === 'cutout' ? 'image/png' : 'image/jpeg');
  const imageUrl = await uploadImage(file);
  const widthM = obj.widthM;
  return {
    name: obj.name,
    mode,
    imageUrl,
    ...(mode === 'cutout' && outline ? { outline } : {}),
    aspect: out.width / out.height,
    widthM,
    heightM: obj.heightM,
    depthM: mode === 'cylinder' ? widthM : mode === 'cutout' ? Math.min(obj.depthM, 0.3) : obj.depthM,
    ...(obj.elevationM ? { elevationM: obj.elevationM } : {}),
    edgeColor,
  };
}
