import Anthropic from '@anthropic-ai/sdk';
import { loadGeminiInlineImage } from './geminiJsonClient.ts';

type HttpError = Error & { status?: number };

function fail(status: number, message: string): never {
  const error: HttpError = new Error(message);
  error.status = status;
  throw error;
}

/** Niveau de réflexion demandé à Claude avant sa réponse. */
export type AnthropicEffort = 'low' | 'medium' | 'high' | 'xhigh';

const DEFAULT_MODEL = 'claude-opus-5-6';
/** Réflexion et réponse comprises ; un plafond, pas une cible. */
const MAX_TOKENS = 48_000;
/** Une demande refusée à tort par les filtres est reprise par un autre modèle Claude, dans le même appel. */
const REFUSAL_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export function getAnthropicApiKey(): string {
  return String(process.env.ANTHROPIC_API_KEY || '').trim();
}

export function getAnthropicJsonModel(preferred?: string | null): string {
  const custom = String(preferred || '').trim();
  return custom.startsWith('claude-') ? custom : process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
}

/** Les modèles Haiku ne connaissent pas la reprise automatique après un refus. */
const canFallBack = (model: string) => !model.includes('haiku');

/** Largeur et hauteur (px) lues dans l’en-tête d’une image JPEG, PNG ou WebP. */
export function imagePixelSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length > 30 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    const chunk = bytes.toString('latin1', 12, 16);
    if (chunk === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = bytes.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
    return null;
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // SOF0 à SOF15, sauf les tables (C4, C8, CC) : c’est là que se trouve la taille.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

export interface AnthropicImage {
  mediaType: ImageType;
  data: string;
  /** Taille réelle de l’image : Claude donne ses repères en pixels. */
  size: { width: number; height: number } | null;
}

/** Charge une image (adresse https ou data URL) au format attendu par Claude. */
export async function loadAnthropicImage(url: string): Promise<AnthropicImage> {
  const { inline_data: image } = await loadGeminiInlineImage(url, 'Impossible de lire l’image.');
  const mediaType = IMAGE_TYPES.find((type) => type === image.mime_type) ?? 'image/jpeg';
  return { mediaType, data: image.data, size: imagePixelSize(Buffer.from(image.data, 'base64')) };
}

/**
 * Pose une question à Claude et renvoie sa réponse JSON.
 *
 * Avec des images, l’ordre est celui conseillé par Anthropic : les images d’abord, chacune précédée de son nom,
 * puis la consigne. `reuseImages` garde les images en mémoire côté Anthropic (5 min) : les lectures suivantes
 * de la même vidéo ne les paient presque plus.
 */
export async function requestAnthropicJson(input: {
  system: string;
  userText: string;
  images?: AnthropicImage[];
  imageLabels?: string[];
  reuseImages?: boolean;
  timeoutMs?: number;
  failMessage?: string;
  model?: string;
  effort?: AnthropicEffort;
  /** Nom de l’étape dans le journal : durée et jetons consommés, pour comparer les modèles. */
  step?: string;
}): Promise<unknown> {
  const apiKey = getAnthropicApiKey();
  if (!apiKey) fail(503, 'La génération IA n’est pas configurée (ANTHROPIC_API_KEY).');
  const failMessage = input.failMessage || 'Claude n’a pas renvoyé de JSON utilisable.';
  const model = getAnthropicJsonModel(input.model);
  const images = input.images ?? [];

  const content: Anthropic.Beta.BetaContentBlockParam[] = images.flatMap((image, index) => {
    const label = input.imageLabels?.[index];
    const block: Anthropic.Beta.BetaImageBlockParam = {
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: image.data },
      ...(input.reuseImages && index === images.length - 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
    };
    return label ? [{ type: 'text' as const, text: label }, block] : [block];
  });
  // Les images ne sont réutilisables que si tout ce qui les précède est identique : la consigne passe après.
  const instructionsLast = Boolean(input.reuseImages && images.length);
  content.push({ type: 'text', text: instructionsLast ? `${input.system}\n\n${input.userText}` : input.userText });

  const client = new Anthropic({ apiKey });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 90_000);
  const startedAt = Date.now();
  try {
    const message = await client.beta.messages
      .stream(
        {
          model,
          max_tokens: MAX_TOKENS,
          system: instructionsLast
            ? 'You read images of venues and answer with one valid JSON object, without any other text. The instructions follow the images.'
            : `${input.system}\n\nAnswer with one valid JSON object, without any other text.`,
          messages: [{ role: 'user', content }],
          ...(input.effort ? { output_config: { effort: input.effort } } : {}),
          ...(canFallBack(model) ? { betas: [REFUSAL_FALLBACK_BETA], fallbacks: 'default' as const } : {}),
        },
        { signal: controller.signal },
      )
      .finalMessage();
    if (input.step) {
      const { usage } = message;
      console.info(`[anthropicJson] ${input.step} ${message.model}${input.effort ? ` (${input.effort})` : ''} : ${Math.round((Date.now() - startedAt) / 1000)} s, ${usage.input_tokens} jetons lus, ${usage.cache_read_input_tokens ?? 0} repris, ${usage.cache_creation_input_tokens ?? 0} gardés, ${usage.output_tokens} écrits`);
    }
    if (message.stop_reason === 'refusal') fail(502, 'Claude a refusé d’analyser ces images.');
    if (message.stop_reason === 'max_tokens') fail(502, 'La réponse de Claude est trop longue et a été coupée.');
    const raw = message.content.map((block) => (block.type === 'text' ? block.text : '')).join('').trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) fail(502, failMessage);
    try {
      return JSON.parse(raw.slice(start, end + 1)) as unknown;
    } catch {
      return fail(502, failMessage);
    }
  } catch (error) {
    if (controller.signal.aborted) fail(504, 'Claude n’a pas répondu à temps.');
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      fail(503, 'La clé Anthropic du serveur est refusée (ANTHROPIC_API_KEY).');
    }
    if (error instanceof Anthropic.RateLimitError) fail(429, 'Claude reçoit trop de demandes. Réessayez dans une minute.');
    if (error instanceof Anthropic.APIError) {
      console.warn(`[anthropicJson] ${model}:`, error.message);
      fail(502, failMessage);
    }
    if ((error as HttpError)?.status) throw error;
    return fail(502, (error as Error)?.message || failMessage);
  } finally {
    clearTimeout(timer);
  }
}
