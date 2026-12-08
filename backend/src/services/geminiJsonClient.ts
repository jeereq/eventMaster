type HttpError = Error & { status?: number };

const GEMINI_TEXT_MODEL_DEFAULT = 'gemini-3.1-pro-preview';
const GEMINI_RETIRED_TEXT_MODELS = new Set([
  'gemini-2.5-pro',
  'gemini-2.5-pro-preview',
  'gemini-2.0-pro',
  'gemini-1.5-pro',
]);
const GEMINI_IMAGE_FETCH_MAX_BYTES = 8 * 1024 * 1024;

function fail(status: number, message: string): never {
  const error: HttpError = new Error(message);
  error.status = status;
  throw error;
}

export function getGeminiApiKey(): string | null {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_AI_API_KEY ||
    process.env.NANO_BANANA_API_KEY ||
    ''
  ).trim();
  return key || null;
}

export function requireGeminiApiKey(): string {
  const key = getGeminiApiKey();
  if (!key) {
    fail(503, 'L’IA n’est pas configurée sur ce serveur (GEMINI_API_KEY manquante).');
  }
  return key;
}

export function getGeminiTextModel(): string {
  const raw = (
    process.env.GEMINI_PLAN_MODEL ||
    process.env.GEMINI_TEXT_MODEL ||
    process.env.GEMINI_MODEL ||
    GEMINI_TEXT_MODEL_DEFAULT
  ).trim();
  const model = raw.replace(/^models\//, '');
  if (!model || GEMINI_RETIRED_TEXT_MODELS.has(model)) return GEMINI_TEXT_MODEL_DEFAULT;
  return model;
}

export function parseGeminiJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonText = (fenced?.[1] || trimmed).trim();
  return JSON.parse(jsonText);
}

function parseDataImage(url: string): { mimeType: string; base64: string } | null {
  const trimmed = url.trim();
  const match = trimmed.match(/^data:([^;,]+)(?:;[^,]+)*;base64,(.+)$/is);
  if (!match?.[1] || !match[2]) return null;
  const rawMime = match[1].trim().toLowerCase();
  const mimeType = rawMime.startsWith('image/') ? rawMime : 'image/jpeg';
  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64) return null;
  return { mimeType, base64: cleanBase64 };
}

function optimizeCloudinaryUrl(url: string): string {
  if (!url || typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (trimmed.includes('res.cloudinary.com') && trimmed.includes('/image/upload/')) {
    if (
      !trimmed.includes('/image/upload/f_') &&
      !trimmed.includes('/image/upload/c_') &&
      !trimmed.includes('/image/upload/w_') &&
      !trimmed.includes('/image/upload/q_')
    ) {
      return trimmed.replace('/image/upload/', '/image/upload/f_auto,q_auto:best,w_2048,c_limit/');
    }
  }
  return trimmed;
}

export async function loadGeminiInlineImage(
  imageUrl: string,
  failMessage = 'Impossible de télécharger l’image pour l’analyse.',
): Promise<{ inline_data: { mime_type: string; data: string } }> {
  const embedded = parseDataImage(imageUrl);
  if (embedded) {
    return { inline_data: { mime_type: embedded.mimeType, data: embedded.base64 } };
  }

  const targetUrl = optimizeCloudinaryUrl(imageUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(targetUrl, { signal: controller.signal });
    if (!response.ok) fail(502, failMessage);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength < 80) fail(502, 'L’image est invalide ou trop petite.');
    if (buffer.byteLength > GEMINI_IMAGE_FETCH_MAX_BYTES) {
      fail(413, 'L’image est trop lourde pour Gemini (max 8 Mo).');
    }
    const header = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mimeType = header.startsWith('image/') ? header : 'image/jpeg';
    return { inline_data: { mime_type: mimeType, data: buffer.toString('base64') } };
  } finally {
    clearTimeout(timer);
  }
}

export async function requestGeminiJson(input: {
  system: string;
  userText: string;
  imageUrls?: string[];
  temperature?: number;
  timeoutMs?: number;
  failMessage?: string;
  model?: string;
  /** Nombre d’images envoyées au maximum (4 par défaut). */
  maxImages?: number;
  /** Parties déjà prêtes (vidéo inline ou fichier Gemini), placées avant le texte. */
  mediaParts?: Array<Record<string, unknown>>;
  /** Légende placée juste avant chaque image (« Image 0 »…), pour que l’IA puisse les citer sans se tromper. */
  imageLabels?: string[];
}): Promise<unknown> {
  const key = requireGeminiApiKey();
  const model = input.model?.trim() || getGeminiTextModel();
  const failMessage = input.failMessage || 'L’IA Gemini n’a pas renvoyé de JSON utilisable.';
  const parts: Array<Record<string, unknown>> = [{ text: input.userText }];
  const imageParts: Array<Record<string, unknown>> = [];
  const imageUrls = (input.imageUrls || []).slice(0, Math.max(1, input.maxImages ?? 4));
  let validImages = 0;

  for (const [index, url] of imageUrls.entries()) {
    try {
      const img = await loadGeminiInlineImage(url);
      const label = input.imageLabels?.[index];
      if (label) imageParts.push({ text: label });
      imageParts.push(img);
      validImages += 1;
    } catch (error) {
      console.warn('[geminiJson] skip image:', (error as Error)?.message);
    }
  }

  if (imageUrls.length > 0 && validImages === 0) {
    fail(400, 'Impossible de charger l’image pour l’analyse IA. Vérifiez que le format est valide (JPEG, PNG, WebP) et réessayez.');
  }

  // Images dans l’ordre reçu (chronologique pour une vidéo), puis la consigne.
  parts.unshift(...imageParts);
  if (input.mediaParts?.length) {
    parts.unshift(...input.mediaParts);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 90_000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.system }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: input.temperature ?? 0.3,
            responseMimeType: 'application/json',
          },
        }),
      },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    if (!response.ok) {
      fail(502, payload.error?.message || failMessage);
    }
    const raw = (payload.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || '')
      .join('')
      .trim();
    if (!raw) fail(502, failMessage);
    try {
      return parseGeminiJson(raw);
    } catch {
      fail(502, failMessage);
    }
  } catch (error) {
    if ((error as HttpError)?.status) throw error;
    fail(502, (error as Error)?.message || failMessage);
  } finally {
    clearTimeout(timer);
  }
}

const GEMINI_API_ROOT = 'https://generativelanguage.googleapis.com';

/**
 * Envoie un fichier (vidéo) à l’API Fichiers de Gemini et attend qu’il soit prêt.
 * Gemini garde le fichier 48 h ; on renvoie aussi son nom pour le supprimer après usage.
 */
export async function uploadGeminiFile(input: {
  buffer: Buffer;
  mimeType: string;
  displayName: string;
  timeoutMs?: number;
}): Promise<{ name: string; uri: string; mimeType: string }> {
  const key = requireGeminiApiKey();
  const deadline = Date.now() + (input.timeoutMs ?? 180_000);
  const start = await fetch(`${GEMINI_API_ROOT}/upload/v1beta/files?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(input.buffer.byteLength),
      'X-Goog-Upload-Header-Content-Type': input.mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: input.displayName.slice(0, 120) } }),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) fail(502, 'Impossible d’envoyer la vidéo à l’IA.');

  const finished = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(input.buffer.byteLength),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: new Uint8Array(input.buffer),
  });
  const uploaded = (await finished.json().catch(() => ({}))) as {
    file?: { name?: string; uri?: string; state?: string; mimeType?: string };
  };
  let file = uploaded.file;
  if (!finished.ok || !file?.name || !file.uri) fail(502, 'Impossible d’envoyer la vidéo à l’IA.');

  while (file?.state === 'PROCESSING') {
    if (Date.now() > deadline) fail(504, 'La vidéo met trop de temps à être préparée. Réessayez avec une vidéo plus courte.');
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    const poll = await fetch(`${GEMINI_API_ROOT}/v1beta/${file.name}?key=${encodeURIComponent(key)}`);
    const next = (await poll.json().catch(() => ({}))) as { name?: string; uri?: string; state?: string; mimeType?: string };
    if (!poll.ok) fail(502, 'Impossible de suivre la préparation de la vidéo.');
    file = { ...file, ...next };
  }
  if (file?.state === 'FAILED') fail(422, 'L’IA n’a pas pu lire cette vidéo. Essayez un autre format (MP4).');
  return { name: file!.name!, uri: file!.uri!, mimeType: file!.mimeType || input.mimeType };
}

/** Suppression best-effort d’un fichier Gemini (sinon il expire seul après 48 h). */
export async function deleteGeminiFile(name: string): Promise<void> {
  const key = getGeminiApiKey();
  if (!key || !name) return;
  try {
    await fetch(`${GEMINI_API_ROOT}/v1beta/${name}?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
  } catch {
    /* expire seul */
  }
}
