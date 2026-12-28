/**
 * Extraction des images clés d’une vidéo de salle, directement dans le navigateur.
 *
 * Pourquoi : envoyer 8 à 16 photos légères (≈ 250 Ko chacune) est bien plus fiable sur
 * les données mobiles qu’une vidéo entière, et l’IA lit ces images sans dépendre des
 * transformations vidéo du serveur.
 *
 * La vidéo est d’abord parcourue en vignettes, puis on garde les images nettes qui montrent
 * chacune une autre partie de la salle. Une image à intervalle fixe gardait deux fois le même
 * plan quand la personne s’arrête, et sautait un côté entier quand elle tourne vite.
 */

export const ROOM_VIDEO_FRAMES_MIN = 8;
export const ROOM_VIDEO_FRAMES_MAX = 16;
const MAX_SECONDS = 90;
/** Assez fin pour compter des carreaux au sol et lire un petit meuble au fond : les IA récentes voient ces détails. */
const FRAME_MAX_SIDE = 1440;
const FRAME_QUALITY = 0.8;
/** Écart (s) visé entre deux vignettes parcourues, et leur nombre maximal. */
const SCAN_STEP_S = 0.3;
const SCAN_MAX = 90;
/** Au-delà de ce temps moyen par vignette, l’appareil est lent : on en parcourt deux fois moins. */
const SLOW_SEEK_MS = 200;
/** Deux images gardées sont espacées d’au moins ce temps. */
const MIN_GAP_S = 0.45;
/** En dessous de cet écart, une image ne montre rien de nouveau (écart-type de la vignette). */
const MIN_NOVELTY = 0.7;
/** Image presque noire (début de vidéo, objectif caché). */
const MIN_BRIGHTNESS = 12;
/** En dessous de cette luminosité moyenne (0–255), l’image est éclaircie avant l’envoi. */
const DARK_BRIGHTNESS = 85;

export type RoomVideoFrame = {
  /** Instant dans la vidéo, en secondes. */
  t: number;
  dataUrl: string;
  /** Netteté relative (plus haut = plus net). */
  sharpness: number;
};

/** Vignette parcourue : ce qu’il faut pour choisir les images, sans les garder toutes. */
export type RoomVideoCandidate = {
  t: number;
  sharpness: number;
  brightness: number;
  /** Contenu résumé en 9 × 16 gris, centré et réduit (indépendant de la luminosité). */
  signature: number[];
};

/** Instants des vignettes à parcourir, sur les 90 premières secondes. */
export function roomVideoScanTimes(durationS: number): number[] {
  const duration = Math.min(MAX_SECONDS, Math.max(1, Number.isFinite(durationS) && durationS > 0 ? durationS : 1));
  const end = Math.max(0, duration - 0.05);
  const count = Math.min(SCAN_MAX, Math.max(ROOM_VIDEO_FRAMES_MIN, Math.floor(end / SCAN_STEP_S) + 1));
  return Array.from({ length: count }, (_, i) => Math.round((end * i * 100) / (count - 1)) / 100);
}

const SIGNATURE_W = 9;
const SIGNATURE_H = 16;

/** Résumé 9 × 16 d’une vignette grise : moyenne par case, puis centrée et réduite. */
export function frameSignature(gray: ArrayLike<number>, w: number, h: number): number[] {
  const cells: number[] = [];
  for (let cy = 0; cy < SIGNATURE_H; cy += 1) {
    const y0 = Math.floor((cy * h) / SIGNATURE_H);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * h) / SIGNATURE_H));
    for (let cx = 0; cx < SIGNATURE_W; cx += 1) {
      const x0 = Math.floor((cx * w) / SIGNATURE_W);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * w) / SIGNATURE_W));
      let sum = 0;
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) sum += gray[y * w + x];
      cells.push(sum / ((y1 - y0) * (x1 - x0)));
    }
  }
  const mean = cells.reduce((a, v) => a + v, 0) / cells.length;
  const std = Math.sqrt(cells.reduce((a, v) => a + (v - mean) ** 2, 0) / cells.length);
  // + 4 : une image unie (plafond, mur) ne devient pas du bruit amplifié.
  return cells.map((v) => (v - mean) / (std + 4));
}

function difference(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum / Math.max(1, a.length));
}

/**
 * Choisit les images à envoyer : la plus nette, puis, à chaque fois, celle qui montre le plus
 * de nouveau en restant nette. S’arrête quand il ne reste que des vues déjà montrées.
 */
export function pickRoomVideoFrames(
  candidates: RoomVideoCandidate[],
  max = ROOM_VIDEO_FRAMES_MAX,
  min = ROOM_VIDEO_FRAMES_MIN,
): RoomVideoCandidate[] {
  const usable = candidates.filter((c) => c.brightness >= MIN_BRIGHTNESS);
  if (usable.length === 0) return [];
  const sorted = usable.map((c) => c.sharpness).sort((a, b) => a - b);
  const median = Math.max(0.01, sorted[Math.floor(sorted.length / 2)]);
  const quality = usable.map((c) => {
    // Nette parmi ses voisines (bougé), et nette pour cette vidéo (flou général, sujet uni).
    const around = Math.max(...usable.filter((o) => Math.abs(o.t - c.t) <= 0.75).map((o) => o.sharpness), 0.01);
    return (c.sharpness / around) * Math.min(1, c.sharpness / median);
  });
  const first = usable.reduce((best, c, i) => (c.sharpness > usable[best].sharpness ? i : best), 0);
  const picked = [first];
  const novelty = usable.map((c) => difference(c.signature, usable[first].signature));
  while (picked.length < max) {
    let best = -1;
    let bestScore = -1;
    usable.forEach((c, i) => {
      if (picked.some((j) => Math.abs(usable[j].t - c.t) < MIN_GAP_S)) return;
      const score = quality[i] ** 1.5 * novelty[i];
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0 || (picked.length >= min && novelty[best] < MIN_NOVELTY)) break;
    picked.push(best);
    usable.forEach((c, i) => {
      novelty[i] = Math.min(novelty[i], difference(c.signature, usable[best].signature));
    });
  }
  return picked.map((i) => usable[i]).sort((a, b) => a.t - b.t);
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

/** Netteté (contraste du laplacien), luminosité moyenne et contenu, mesurés sur une vignette. */
function measure(source: HTMLVideoElement, probe: HTMLCanvasElement): Omit<RoomVideoCandidate, 't'> | null {
  const w = probe.width;
  const h = probe.height;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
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
  return { sharpness: lap / ((w - 2) * (h - 2)), brightness: sum / (w * h), signature: frameSignature(gray, w, h) };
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

    // 1) Parcours en vignettes.
    const times = roomVideoScanTimes(durationS);
    const candidates: RoomVideoCandidate[] = [];
    const startedAt = performance.now();
    let step = 1;
    for (let index = 0; index < times.length; index += step) {
      if (await seek(video, times[index])) {
        const measured = measure(video, probe);
        if (measured) candidates.push({ t: times[index], ...measured });
      }
      if (index === 8 && (performance.now() - startedAt) / 9 > SLOW_SEEK_MS) step = 2;
      options.onProgress?.(Math.min(index + 1, times.length) * 0.8, times.length);
    }

    // 2) Les images retenues, en pleine définition.
    const picked = pickRoomVideoFrames(candidates);
    const frames: RoomVideoFrame[] = [];
    for (const [index, { t, sharpness, brightness }] of picked.entries()) {
      if (!(await seek(video, t))) continue;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      brighten(canvas, brightness);
      frames.push({ t, sharpness, dataUrl: canvas.toDataURL('image/jpeg', FRAME_QUALITY) });
      options.onProgress?.(0.8 + (0.2 * (index + 1)) / picked.length, 1);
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
