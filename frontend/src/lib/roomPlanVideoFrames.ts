/**
 * Extraction des images clés d’une vidéo de salle, directement dans le navigateur.
 *
 * Pourquoi : envoyer 6 à 12 photos légères (≈ 150 Ko chacune) est bien plus fiable sur
 * les données mobiles qu’une vidéo entière, et l’IA lit ces images sans dépendre des
 * transformations vidéo du serveur. Pour chaque instant, on garde l’image la plus nette
 * parmi trois voisines : une vidéo tournée en marchant est souvent floue.
 */

export const ROOM_VIDEO_FRAMES_MIN = 8;
export const ROOM_VIDEO_FRAMES_MAX = 12;
const MAX_SECONDS = 90;
const FRAME_MAX_SIDE = 1024;
const FRAME_QUALITY = 0.82;
/** Écart (s) entre les images voisines comparées pour garder la plus nette. */
const NEIGHBOUR_OFFSETS = [-0.5, -0.25, 0, 0.25, 0.5];
/** En dessous de cette luminosité moyenne (0–255), l’image est éclaircie avant l’envoi. */
const DARK_BRIGHTNESS = 85;

export type RoomVideoFrame = {
  /** Instant dans la vidéo, en secondes. */
  t: number;
  dataUrl: string;
  /** Netteté relative (plus haut = plus net). */
  sharpness: number;
};

/** Instants des images clés : une toutes les ~2 s (vidéos courtes et bougées), 8 à 12 images, sur les 90 premières secondes. */
export function roomVideoFrameTimes(durationS: number): number[] {
  const duration = Math.min(MAX_SECONDS, Math.max(1, Number.isFinite(durationS) && durationS > 0 ? durationS : 1));
  const count = Math.min(ROOM_VIDEO_FRAMES_MAX, Math.max(ROOM_VIDEO_FRAMES_MIN, Math.round(duration / 2)));
  const start = Math.min(0.5, duration / 4);
  const end = Math.max(start, duration - 0.5);
  const step = (end - start) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round((start + step * i) * 100) / 100);
}

function waitFor(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener(event, onOk);
      video.removeEventListener('error', onError);
      resolve(ok);
    };
    const onOk = () => finish(true);
    const onError = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    video.addEventListener(event, onOk);
    video.addEventListener('error', onError);
  });
}

async function seek(video: HTMLVideoElement, t: number): Promise<boolean> {
  if (Math.abs(video.currentTime - t) < 0.01) return true;
  const done = waitFor(video, 'seeked', 8000);
  video.currentTime = t;
  return done;
}

/** Netteté (contraste du laplacien) et luminosité moyenne, mesurées sur une vignette. */
function measure(source: HTMLCanvasElement, probe: HTMLCanvasElement): { sharpness: number; brightness: number } {
  const w = probe.width;
  const h = probe.height;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { sharpness: 0, brightness: 0 };
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < w * h; i += 1) {
    const g = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    gray[i] = g;
    sum += g;
  }
  let lap = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      lap += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]);
    }
  }
  return { sharpness: lap / ((w - 2) * (h - 2)), brightness: sum / (w * h) };
}

/**
 * Éclaircit une image sombre (salle le soir, éclairage tamisé) par une courbe gamma,
 * pour que l’IA distingue le mobilier. Sans effet sur une image déjà claire.
 */
function brighten(canvas: HTMLCanvasElement, brightness: number) {
  if (brightness >= DARK_BRIGHTNESS) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const target = 105;
  // gamma tel que brightness → target : (b/255)^g = target/255
  const gamma = Math.max(0.6, Math.min(1, Math.log(target / 255) / Math.log(Math.max(1, brightness) / 255)));
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) lut[v] = Math.round(255 * Math.pow(v / 255, gamma));
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
  ctx.putImageData(image, 0, 0);
}

async function readDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  // Certaines vidéos (WebM enregistrées) annoncent une durée infinie tant qu’on n’a pas cherché la fin.
  const done = waitFor(video, 'seeked', 6000);
  video.currentTime = 1e7;
  await done;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : video.currentTime;
  return duration > 0 ? duration : 0;
}

/**
 * Extrait les images clés de la vidéo. Renvoie une liste vide si le navigateur ne sait pas
 * lire la vidéo (ex. HEVC sur un ordinateur) : le serveur extraira alors lui-même les images.
 */
export async function extractRoomVideoFrames(
  file: File,
  options: { onProgress?: (done: number, total: number) => void } = {},
): Promise<{ frames: RoomVideoFrame[]; durationS: number }> {
  if (typeof document === 'undefined') return { frames: [], durationS: 0 };
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  try {
    const loaded = waitFor(video, 'loadeddata', 15000);
    video.src = url;
    video.load();
    if (!(await loaded) || !video.videoWidth || !video.videoHeight) return { frames: [], durationS: 0 };

    const durationS = await readDuration(video);
    if (!durationS) return { frames: [], durationS: 0 };

    const scale = Math.min(1, FRAME_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { frames: [], durationS };
    const probe = document.createElement('canvas');
    const probeScale = 160 / Math.max(canvas.width, canvas.height);
    probe.width = Math.max(8, Math.round(canvas.width * probeScale));
    probe.height = Math.max(8, Math.round(canvas.height * probeScale));

    const times = roomVideoFrameTimes(durationS);
    const lastT = Math.min(durationS, MAX_SECONDS) - 0.05;
    const frames: RoomVideoFrame[] = [];
    for (let index = 0; index < times.length; index += 1) {
      let best: RoomVideoFrame | null = null;
      for (const offset of NEIGHBOUR_OFFSETS) {
        const t = Math.min(lastT, Math.max(0, times[index] + offset));
        if (!(await seek(video, t))) continue;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const { sharpness, brightness } = measure(canvas, probe);
        // Image presque noire (début de vidéo, objectif caché) : on l’écarte.
        if (brightness < 12) continue;
        if (!best || sharpness > best.sharpness) {
          brighten(canvas, brightness);
          best = { t, sharpness, dataUrl: canvas.toDataURL('image/jpeg', FRAME_QUALITY) };
        }
      }
      if (best) frames.push(best);
      options.onProgress?.(index + 1, times.length);
    }
    return { frames, durationS };
  } catch {
    return { frames: [], durationS: 0 };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Exécute les tâches avec au plus `limit` en parallèle, en gardant l’ordre des résultats. */
export async function mapWithLimit<T, R>(items: T[], limit: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}
