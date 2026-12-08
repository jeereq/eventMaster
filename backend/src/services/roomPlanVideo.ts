/**
 * Outils de la lecture IA d’une vidéo de salle : contrôle de l’URL, version allégée
 * de la vidéo et images clés, toutes produites par transformation d’URL Cloudinary
 * (aucun outil vidéo à installer sur le serveur).
 */

type HttpError = Error & { status?: number };

/** Au-delà, la vidéo est coupée : un tour de salle tient en 90 secondes. */
export const ROOM_PLAN_VIDEO_MAX_SECONDS = 90;
export const ROOM_PLAN_VIDEO_DEFAULT_SECONDS = 60;
export const ROOM_PLAN_VIDEO_FRAMES_MIN = 6;
export const ROOM_PLAN_VIDEO_FRAMES_MAX = 12;
/** Au-dessus, la vidéo passe par l’API Fichiers de Gemini plutôt qu’en ligne dans la requête. */
export const ROOM_PLAN_VIDEO_INLINE_MAX_BYTES = 18 * 1024 * 1024;
export const ROOM_PLAN_VIDEO_FETCH_MAX_BYTES = 80 * 1024 * 1024;

const VIDEO_UPLOAD_SEGMENT = '/video/upload/';
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|3gp)$/i;

function fail(status: number, message: string): never {
  const error: HttpError = new Error(message);
  error.status = status;
  throw error;
}

/**
 * Accepte seulement une vidéo déjà importée sur le Cloudinary de la plateforme
 * (https, `/video/upload/`, et le bon compte quand il est connu).
 */
export function normalizeRoomPlanVideoUrl(raw: unknown, cloudName = process.env.CLOUDINARY_CLOUD_NAME || ''): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) fail(400, 'Ajoutez une vidéo de la salle.');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    fail(400, 'Lien de vidéo invalide. Importez la vidéo depuis le Studio IA.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com' || !parsed.pathname.includes(VIDEO_UPLOAD_SEGMENT)) {
    fail(400, 'La vidéo doit d’abord être importée depuis le Studio IA.');
  }
  const cloud = cloudName.trim();
  if (cloud && !parsed.pathname.startsWith(`/${cloud}/`)) {
    fail(400, 'La vidéo doit d’abord être importée depuis le Studio IA.');
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

/**
 * Images clés extraites dans le navigateur puis importées : seulement des images
 * du Cloudinary de la plateforme, 12 au plus. Les autres entrées sont ignorées.
 */
export function normalizeRoomPlanFrameUrls(raw: unknown, cloudName = process.env.CLOUDINARY_CLOUD_NAME || ''): string[] {
  if (!Array.isArray(raw)) return [];
  const cloud = cloudName.trim();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string' || out.length >= ROOM_PLAN_VIDEO_FRAMES_MAX) continue;
    try {
      const url = new URL(entry.trim());
      if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') continue;
      if (!url.pathname.includes('/image/upload/')) continue;
      if (cloud && !url.pathname.startsWith(`/${cloud}/`)) continue;
      url.search = '';
      url.hash = '';
      out.push(url.toString());
    } catch {
      /* entrée ignorée */
    }
  }
  return out;
}

/** Durée utile en secondes : celle déclarée par l’upload, bornée à 90 s. */
export function clampRoomPlanVideoSeconds(raw: unknown): number {
  const value = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : ROOM_PLAN_VIDEO_DEFAULT_SECONDS;
  return Math.min(ROOM_PLAN_VIDEO_MAX_SECONDS, Math.max(1, value));
}

function withTransformation(videoUrl: string, transformation: string, ext: string): string {
  const index = videoUrl.indexOf(VIDEO_UPLOAD_SEGMENT);
  if (index < 0) return videoUrl;
  const head = videoUrl.slice(0, index + VIDEO_UPLOAD_SEGMENT.length);
  const tail = videoUrl.slice(index + VIDEO_UPLOAD_SEGMENT.length);
  const base = VIDEO_EXT.test(tail) ? tail.replace(VIDEO_EXT, '') : tail;
  return `${head}${transformation}/${base}.${ext}`;
}

/** MP4 allégé (720 px, son gardé pour les dimensions dites à voix haute), coupé à 90 s. */
export function roomPlanCompactVideoUrl(videoUrl: string): string {
  return withTransformation(videoUrl, `c_limit,w_720,h_720,q_auto:low,vc_h264,du_${ROOM_PLAN_VIDEO_MAX_SECONDS}`, 'mp4');
}

/** Piste audio en MP3 (narration), coupée à 90 s, pour la transcription. */
export function roomPlanVideoAudioUrl(videoUrl: string): string {
  return withTransformation(videoUrl, `du_${ROOM_PLAN_VIDEO_MAX_SECONDS}`, 'mp3');
}

/** Image JPEG extraite à la seconde donnée. */
export function roomPlanVideoFrameUrl(videoUrl: string, seconds: number, width = 1280): string {
  const offset = Math.max(0, Math.round(seconds * 10) / 10);
  return withTransformation(videoUrl, `so_${offset},c_limit,w_${width},h_${width},q_auto`, 'jpg');
}

/** Instants des images clés, répartis sur la vidéo (6 à 12 images, une toutes les ~6 s). */
export function roomPlanVideoKeyframeTimes(durationS: number): number[] {
  const duration = clampRoomPlanVideoSeconds(durationS);
  const count = Math.min(
    ROOM_PLAN_VIDEO_FRAMES_MAX,
    Math.max(ROOM_PLAN_VIDEO_FRAMES_MIN, Math.round(duration / 6)),
  );
  const start = Math.min(0.5, duration / 4);
  const end = Math.max(start, duration - 0.5);
  if (count === 1) return [start];
  const step = (end - start) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round((start + step * i) * 10) / 10);
}

export function roomPlanVideoKeyframeUrls(videoUrl: string, durationS: number): string[] {
  return roomPlanVideoKeyframeTimes(durationS).map((t) => roomPlanVideoFrameUrl(videoUrl, t));
}

/** Image de couverture (historique du Studio IA). */
export function roomPlanVideoPosterUrl(videoUrl: string, durationS: number): string {
  const duration = clampRoomPlanVideoSeconds(durationS);
  return roomPlanVideoFrameUrl(videoUrl, Math.min(2, duration / 3), 640);
}

/** Télécharge la version allégée de la vidéo (Cloudinary la prépare au premier appel). */
export async function fetchRoomPlanCompactVideo(videoUrl: string, timeoutMs = 120_000): Promise<{ buffer: Buffer; mimeType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(roomPlanCompactVideoUrl(videoUrl), { signal: controller.signal });
    if (!response.ok) fail(502, 'Impossible de préparer la vidéo pour l’analyse.');
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > ROOM_PLAN_VIDEO_FETCH_MAX_BYTES) fail(413, 'La vidéo est trop lourde (max 80 Mo).');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength < 1024) fail(502, 'La vidéo est vide ou illisible.');
    if (buffer.byteLength > ROOM_PLAN_VIDEO_FETCH_MAX_BYTES) fail(413, 'La vidéo est trop lourde (max 80 Mo).');
    return { buffer, mimeType: 'video/mp4' };
  } finally {
    clearTimeout(timer);
  }
}
