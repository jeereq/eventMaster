/** Modèles d’IA proposés pour lire une salle (photo, vidéo, description), et ce que chacun fait d’une vidéo. */

export type RoomPlanProvider = 'google' | 'openai' | 'anthropic';

export type RoomPlanModel = {
  id: string;
  label: string;
  provider: RoomPlanProvider;
  /** Étiquette courte à côté du titre. */
  badge: string;
  /** Comment ce modèle lit une vidéo de salle. */
  video: string;
  cost: 'faible' | 'moyen' | 'élevé';
};

const STEPS = 'Vidéo lue en petites étapes : mesures, murs, inventaire, placement, puis vérification des objets et de leur sens.';
const LEAN_APART = 'Vidéo lue en trois passages (salle, mobilier, vérification), avec un contrôle à part du sens des meubles.';
const LEAN = 'Vidéo lue en trois passages (salle, mobilier, vérification du plan et du sens des meubles).';
const GEMINI = 'Vidéo regardée directement, avec le son, puis vérifiée image par image.';

export const DEFAULT_ROOM_PLAN_MODEL = 'gemini-3.1-pro-preview';

export const ROOM_PLAN_MODELS: RoomPlanModel[] = [
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (précis)', provider: 'google', badge: 'Google', video: GEMINI, cost: 'moyen' },
  { id: 'gemini-3-flash', label: 'Gemini 3 Flash (rapide)', provider: 'google', badge: 'Google', video: GEMINI, cost: 'faible' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (précis)', provider: 'google', badge: 'Google', video: GEMINI, cost: 'moyen' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (standard)', provider: 'google', badge: 'Google', video: GEMINI, cost: 'faible' },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra (avancé)', provider: 'openai', badge: 'OpenAI', video: LEAN, cost: 'élevé' },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra (visuel)', provider: 'openai', badge: 'OpenAI', video: LEAN_APART, cost: 'moyen' },
  { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna (économique)', provider: 'openai', badge: 'OpenAI', video: STEPS, cost: 'faible' },
  { id: 'gpt-4o', label: 'GPT-4o (ancien)', provider: 'openai', badge: 'OpenAI', video: LEAN, cost: 'moyen' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (avancé)', provider: 'anthropic', badge: 'Anthropic', video: LEAN, cost: 'élevé' },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (équilibré)', provider: 'anthropic', badge: 'Anthropic', video: LEAN_APART, cost: 'moyen' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (économique)', provider: 'anthropic', badge: 'Anthropic', video: STEPS, cost: 'faible' },
];

export const ROOM_PLAN_PROVIDERS: Array<{ id: RoomPlanProvider; label: string; key: string; relays: RoomPlanProvider[] }> = [
  { id: 'google', label: 'Google Gemini', key: 'GEMINI_API_KEY', relays: ['openai', 'anthropic'] },
  { id: 'openai', label: 'OpenAI', key: 'OPENAI_API_KEY', relays: ['google'] },
  { id: 'anthropic', label: 'Anthropic Claude', key: 'ANTHROPIC_API_KEY', relays: ['openai', 'google'] },
];

export function roomPlanModel(id: string | undefined): RoomPlanModel {
  return ROOM_PLAN_MODELS.find((model) => model.id === id) ?? ROOM_PLAN_MODELS[0];
}

/** Alerte quand la clé du modèle choisi manque sur le serveur ; `configured` absent = serveur trop ancien pour le dire. */
export function missingModelKey(id: string | undefined, configured: Partial<Record<RoomPlanProvider, boolean>> | undefined): string | null {
  const provider = ROOM_PLAN_PROVIDERS.find((entry) => entry.id === roomPlanModel(id).provider)!;
  if (!configured || configured[provider.id] !== false) return null;
  const relay = provider.relays.map((name) => ROOM_PLAN_PROVIDERS.find((entry) => entry.id === name)!).find((entry) => configured[entry.id]);
  return relay
    ? `Clé ${provider.key} absente du serveur : en attendant, ${relay.label} répond à la place de ce modèle.`
    : `Clé ${provider.key} absente du serveur : la lecture des salles ne fonctionnera pas.`;
}
