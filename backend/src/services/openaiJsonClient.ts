type HttpError = Error & { status?: number };

function fail(status: number, message: string): never {
  const error: HttpError = new Error(message);
  error.status = status;
  throw error;
}

export function getOpenAiApiKey(): string {
  return String(process.env.OPENAI_API_KEY || '').trim();
}

export function getOpenAiJsonModel(preferred?: string | null): string {
  const custom = String(preferred || '').trim();
  if (custom && (custom.startsWith('gpt-') || custom.includes('luna') || custom.includes('astra'))) {
    return custom;
  }
  return process.env.OPENAI_MODEL || 'gpt-4o';
}

/**
 * Modèles qui acceptent encore une température ≠ 1.
 * gpt-5 / o-series / luna / astra / gpt-4.1+ n’acceptent que la valeur par défaut (1) :
 * on omet alors le champ `temperature` plutôt que d’envoyer 0.2.
 */
export function openAiSupportsCustomTemperature(model: string): boolean {
  const id = model.trim().toLowerCase();
  if (
    id.startsWith('gpt-5') ||
    id.startsWith('gpt-6') ||
    id.startsWith('o1') ||
    id.startsWith('o3') ||
    id.startsWith('o4') ||
    id.includes('luna') ||
    id.includes('astra')
  ) {
    return false;
  }
  return (
    id.startsWith('gpt-4o') ||
    id.startsWith('gpt-4-turbo') ||
    id.startsWith('gpt-3.5') ||
    id === 'gpt-4' ||
    /^gpt-4-\d{4}/.test(id) // ex. gpt-4-0613
  );
}

/** @deprecated Préférer openAiSupportsCustomTemperature (logique inversée plus sûre). */
export function openAiLocksSampling(model: string): boolean {
  return !openAiSupportsCustomTemperature(model);
}

/** Niveau de réflexion demandé à un modèle qui raisonne avant de répondre. */
export type OpenAiEffort = 'low' | 'medium' | 'high' | 'xhigh';

/** Modèles qui raisonnent avant de répondre : le niveau de réflexion s’y règle. */
export function openAiReasons(model: string | undefined): boolean {
  const id = String(model || '').trim().toLowerCase();
  if (id.includes('chat')) return false;
  return /^gpt-[5-9]/.test(id) || /^o[134](-|$)/.test(id) || id.includes('luna') || id.includes('astra');
}

function isEffortUnsupportedError(message: string): boolean {
  return /reasoning[_. ]?effort/i.test(message);
}

/** Panne passagère d’OpenAI (trop de demandes, serveur occupé) : une seule nouvelle tentative. */
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 2500;

function isTemperatureUnsupportedError(message: string): boolean {
  return /temperature/i.test(message) && /unsupported|does not support|only the default/i.test(message);
}

function openAiChatBody(params: {
  model: string;
  system: string;
  userContent: unknown;
  temperature?: number;
  includeTemperature: boolean;
  effort?: OpenAiEffort;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: params.model,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: params.system },
      { role: 'user', content: params.userContent },
    ],
  };
  if (params.includeTemperature && params.temperature !== undefined) {
    body.temperature = params.temperature;
  }
  if (params.effort) body.reasoning_effort = params.effort;
  return body;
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

export async function requestOpenAiJson(input: {
  system: string;
  userText: string;
  imageUrls?: string[];
  temperature?: number;
  timeoutMs?: number;
  failMessage?: string;
  model?: string;
  /** Nombre d’images envoyées au maximum (4 par défaut). */
  maxImages?: number;
  /** Légende placée juste avant chaque image (« Image 0 »…), pour que l’IA puisse les citer sans se tromper. */
  imageLabels?: string[];
  /** Niveau de réflexion ; ignoré par les modèles qui ne raisonnent pas. */
  effort?: OpenAiEffort;
  /** Nom de l’étape dans le journal : durée et jetons consommés, pour comparer les modèles. */
  step?: string;
}): Promise<unknown> {
  const key = getOpenAiApiKey();
  if (!key) {
    fail(503, 'La génération IA n’est pas configurée (OPENAI_API_KEY).');
  }

  const failMessage = input.failMessage || 'OpenAI n’a pas renvoyé de JSON utilisable.';
  const model = getOpenAiJsonModel(input.model);
  const temperature = input.temperature ?? 0.3;
  const userContent: Array<Record<string, unknown>> = [
    { type: 'text', text: input.userText },
    ...(input.imageUrls || []).slice(0, Math.max(1, input.maxImages ?? 4)).flatMap((url, index) => {
      const image = {
        type: 'image_url',
        image_url: { url: optimizeCloudinaryUrl(url), detail: 'high' as const },
      };
      const label = input.imageLabels?.[index];
      return label ? [{ type: 'text', text: label }, image] : [image];
    }),
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 90_000);

  const startedAt = Date.now();
  let withTemperature = openAiSupportsCustomTemperature(model);
  let effort = openAiReasons(model) ? input.effort : undefined;

  const post = async () => {
    const send = () => fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(
        openAiChatBody({
          model,
          system: input.system,
          userContent,
          temperature,
          includeTemperature: withTemperature,
          effort,
        }),
      ),
    });
    let response = await send();
    if (RETRY_STATUS.has(response.status)) {
      await new Promise((resolve) => { setTimeout(resolve, RETRY_DELAY_MS); });
      response = await send();
    }
    const payload = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
    };
    if (!response.ok) {
      fail(502, payload.error?.message || failMessage);
    }
    if (input.step) {
      const { usage } = payload;
      console.info(`[openaiJson] ${input.step} ${model}${effort ? ` (${effort})` : ''} : ${Math.round((Date.now() - startedAt) / 1000)} s, ${usage?.prompt_tokens ?? '?'} jetons lus, ${usage?.completion_tokens ?? '?'} écrits dont ${usage?.completion_tokens_details?.reasoning_tokens ?? 0} de réflexion`);
    }
    const raw = payload.choices?.[0]?.message?.content || '';
    if (!raw.trim()) fail(502, failMessage);
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') fail(502, failMessage);
    return parsed;
  };

  try {
    // Un réglage refusé par le modèle (température, réflexion) est retiré, puis la demande repart.
    for (;;) {
      try {
        return await post();
      } catch (error) {
        const message = (error as Error)?.message || '';
        if (withTemperature && isTemperatureUnsupportedError(message)) withTemperature = false;
        else if (effort && isEffortUnsupportedError(message)) effort = undefined;
        else if ((error as HttpError)?.status) throw error;
        else fail(502, message || failMessage);
      }
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Transcrit une piste audio (ex. narration d’une vidéo de salle).
 * Best-effort : renvoie une chaîne vide si l’audio est absent ou illisible.
 */
export async function transcribeOpenAiAudio(input: {
  audioUrl: string;
  language?: string;
  prompt?: string;
  timeoutMs?: number;
}): Promise<string> {
  const key = getOpenAiApiKey();
  if (!key) return '';
  const model = String(process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe').trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 90_000);
  try {
    const audio = await fetch(input.audioUrl, { signal: controller.signal });
    if (!audio.ok) return '';
    const bytes = await audio.arrayBuffer();
    // Moins de 2 Ko : pas de piste audio exploitable. Au-delà de 25 Mo, l’API refuse.
    if (bytes.byteLength < 2048 || bytes.byteLength > 25 * 1024 * 1024) return '';
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'audio/mpeg' }), 'narration.mp3');
    form.append('model', model);
    form.append('response_format', 'json');
    if (input.language) form.append('language', input.language);
    if (input.prompt) form.append('prompt', input.prompt.slice(0, 500));
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });
    if (!response.ok) return '';
    const payload = (await response.json().catch(() => ({}))) as { text?: string };
    return typeof payload.text === 'string' ? payload.text.trim().slice(0, 2000) : '';
  } catch (error) {
    console.warn('[openaiTranscribe] skipped:', (error as Error)?.message);
    return '';
  } finally {
    clearTimeout(timer);
  }
}
