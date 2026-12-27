/** Image d’une fresque filmée : redressée dans le navigateur, puis envoyée comme une photo murale. */

import { loadCorsImage } from './roomPlanCustomObjects.ts';
import { muralPixels, type VideoMural } from './roomVideoMurals.ts';

export async function buildVideoMuralImage(mural: VideoMural, upload: (file: File) => Promise<string>): Promise<string | null> {
  const img = await loadCorsImage(mural.frameUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !canvas.width || !canvas.height) return null;
  ctx.drawImage(img, 0, 0);
  const pixels = muralPixels(ctx.getImageData(0, 0, canvas.width, canvas.height), mural);
  if (!pixels) return null;
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const out = ctx.createImageData(pixels.width, pixels.height);
  out.data.set(pixels.data);
  ctx.putImageData(out, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.9); });
  return blob ? upload(new File([blob], 'fresque.jpg', { type: 'image/jpeg' })) : null;
}
