export interface AiStudioModelsSettings {
  invitationModel: string;
  roomPlanModel: string;
  /** Modèle principal de la recherche de prix en ligne (web, Facebook, Instagram). */
  priceResearchModel: string;
}

export const DEFAULT_AI_STUDIO_MODELS: AiStudioModelsSettings = {
  invitationModel: 'gemini-3-pro-image',
  roomPlanModel: 'gemini-3.1-pro-preview',
  priceResearchModel: 'gemini-3.1-pro-preview',
};

export const AVAILABLE_INVITATION_MODELS = [
  { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image (Nano Banana Pro · Haute Fidélité 2K)', badge: '2K Pro', provider: 'google' },
  { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image (Nano Banana Flash · Rendu rapide)', badge: 'Ultra-rapide', provider: 'google' },
  { id: 'imagen-3.0-generate-002', label: 'Google Imagen 3.0 (Photoréaliste standard)', badge: 'Photoréaliste', provider: 'google' },
  { id: 'imagen-3.0-fast-generate-001', label: 'Google Imagen 3.0 Fast (Économique & rapide)', badge: 'Éco rapide', provider: 'google' },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra (OpenAI · Agent image + raisonnement)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna (OpenAI · Agent image + références)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-image-2', label: 'GPT Image 2 (OpenAI · Images API photoréaliste)', badge: 'OpenAI', provider: 'openai' },
] as const;

export const AVAILABLE_ROOM_PLAN_MODELS = [
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Raisonnement spatial & agencement coté)', badge: 'Spatial Pro', provider: 'google' },
  { id: 'gemini-3-flash', label: 'Gemini 3 Flash (Génération agile & rapide)', badge: 'Agile & Rapide', provider: 'google' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Haute précision textuelle)', badge: 'Précision', provider: 'google' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Standard stable)', badge: 'Stable', provider: 'google' },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra (OpenAI · Raisonnement spatial avancé)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra (OpenAI · Raisonnement visuel)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna (OpenAI · Raisonnement spatial)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-4o', label: 'GPT-4o (OpenAI · Vision & plans de salle)', badge: 'OpenAI', provider: 'openai' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (Anthropic · Raisonnement visuel avancé)', badge: 'Anthropic', provider: 'anthropic' },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (Anthropic · Équilibre précision et coût)', badge: 'Anthropic', provider: 'anthropic' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (Anthropic · Rapide et économique)', badge: 'Anthropic', provider: 'anthropic' },
] as const;

/** Modèles texte capables de chercher sur internet (Google Search pour Gemini, recherche web pour OpenAI). */
export const AVAILABLE_PRICE_RESEARCH_MODELS = [
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Recherche Google approfondie)', badge: 'Précis', provider: 'google' },
  { id: 'gemini-3-flash', label: 'Gemini 3 Flash (Recherche Google rapide)', badge: 'Rapide', provider: 'google' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Recherche Google)', badge: 'Stable', provider: 'google' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recherche Google économique)', badge: 'Éco', provider: 'google' },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra (OpenAI · Recherche web avancée)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna (OpenAI · Recherche web)', badge: 'OpenAI', provider: 'openai' },
  { id: 'gpt-4o', label: 'GPT-4o (OpenAI · Recherche web)', badge: 'OpenAI', provider: 'openai' },
] as const;

export function isOpenAiStudioModel(model?: string | null): boolean {
  const id = String(model || '').trim().toLowerCase();
  if (!id) return false;
  return id.startsWith('gpt-') || id.includes('openai') || id.includes('luna') || id.includes('astra');
}

export function isAnthropicStudioModel(model?: string | null): boolean {
  return String(model || '').trim().toLowerCase().startsWith('claude-');
}

export function sanitizeAiStudioModels(raw: unknown): AiStudioModelsSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const validInv = AVAILABLE_INVITATION_MODELS.map((m) => m.id as string);
  const validRoom = AVAILABLE_ROOM_PLAN_MODELS.map((m) => m.id as string);
  const validResearch = AVAILABLE_PRICE_RESEARCH_MODELS.map((m) => m.id as string);

  const inv = typeof src.invitationModel === 'string' && validInv.includes(src.invitationModel)
    ? src.invitationModel
    : DEFAULT_AI_STUDIO_MODELS.invitationModel;

  const room = typeof src.roomPlanModel === 'string' && validRoom.includes(src.roomPlanModel)
    ? src.roomPlanModel
    : DEFAULT_AI_STUDIO_MODELS.roomPlanModel;

  const research = typeof src.priceResearchModel === 'string' && validResearch.includes(src.priceResearchModel)
    ? src.priceResearchModel
    : DEFAULT_AI_STUDIO_MODELS.priceResearchModel;

  return { invitationModel: inv, roomPlanModel: room, priceResearchModel: research };
}
