/**
 * Objets vus dans la vidéo sans équivalent dans le catalogue (billard, aquarium, statue…) :
 * l’IA donne l’image où ils sont les plus nets, leur cadre et leur taille ; on les découpe
 * ici et on les recrée en éléments personnalisés, posés à leur place sur le plan.
 */

import {
  averageOpaqueColor,
  keepMainSubject,
  opaqueBounds,
  opaqueRatio,
  removeBackground,
  traceOutline,
  type CustomElementDefinition,
  type CustomElementMode,
  type RgbaImage,
} from '@/lib/roomCustomElements';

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
}

const MAX_SIDE = 768;
/** Marge ajoutée autour du cadre donné par l’IA (souvent un peu serré). */
const BOX_PADDING = 0.06;

function loadImage(url: string, timeoutMs = 20000): Promise<HTMLImageElement> {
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
 * Découpe l’objet dans son image, l’envoie et renvoie l’élément personnalisé prêt à poser.
 * Une découpe dont le détourage échoue (fond chargé) devient un bloc couvert de l’image.
 */
export async function buildCustomElementFromVideoObject(
  obj: RoomPlanVisionCustomObject,
  uploadImage: (file: File) => Promise<string>,
): Promise<CustomElementDefinition> {
  const img = await loadImage(obj.frameUrl);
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

  if (mode === 'cutout') {
    const raw = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const work = new ImageData(new Uint8ClampedArray(raw.data), raw.width, raw.height);
    const rgba: RgbaImage = { width: work.width, height: work.height, data: work.data };
    removeBackground(rgba, 30);
    keepMainSubject(rgba);
    const ratio = opaqueRatio(rgba);
    const bounds = opaqueBounds(rgba);
    // Rien retiré (fond trop chargé) ou presque tout retiré (objet de la couleur du fond).
    if (!bounds || ratio < 0.12 || ratio > 0.97) {
      mode = 'box';
    } else {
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
