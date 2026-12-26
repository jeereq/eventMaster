/**
 * Effets de lumière réservés aux ordinateurs en qualité standard : reflets des sols brillants,
 * halo doux autour des lampes, lustres automatiques qui éclairent vraiment.
 * Téléphones, tablettes et brouillon gardent leur rendu.
 */
import type { RenderQuality } from './roomRenderQuality.ts';

export type LightingEffects = {
  /** Reflets de la salle sur les sols brillants. */
  floorReflections: boolean;
  /** Une image de reflet sur N quand la caméra bouge, puis quand elle est immobile. */
  reflectionEvery: { moving: number; still: number };
  /** Halo doux autour des lampes (qualité standard ; la vitrine a le sien). */
  glow: boolean;
  /** Intensité (candelas) et nombre des lampes des lustres automatiques ; absent : réglage de la qualité. */
  chandelierLamps?: { intensity: number; max: number };
};

/** Au-delà, redessiner la salle dans le sol coûterait trop : pas de reflets en standard. */
export const REFLECTION_MAX_SEATS = 200;

export function resolveLightingEffects(options: {
  quality: RenderQuality;
  /** Ordinateur : ni écran tactile, ni petit écran. */
  desktop: boolean;
  seats: number;
  reduceMotion: boolean;
  /** Ordinateur mesuré trop lent : on revient au rendu simple. */
  tooSlow: boolean;
}): LightingEffects {
  const { quality, desktop, seats, reduceMotion, tooSlow } = options;
  if (quality === 'showcase') {
    return { floorReflections: !reduceMotion, reflectionEvery: { moving: 1, still: 1 }, glow: false };
  }
  const enabled = quality === 'standard' && desktop && !tooSlow;
  return {
    floorReflections: enabled && !reduceMotion && seats <= REFLECTION_MAX_SEATS,
    reflectionEvery: { moving: 2, still: 6 },
    glow: enabled && !reduceMotion,
    // Gardées même sur un ordinateur lent : changer le nombre de lampes refait tous les matériaux et
    // figeait la page (près de 10 s sur un Mac M3).
    chandelierLamps: quality === 'standard' && desktop ? { intensity: 10, max: 3 } : undefined,
  };
}

/** Images par seconde sous lesquelles les effets sont coupés. */
export const SLOW_FPS = 28;
const WARM_UP_S = 5;
const WINDOW_S = 2;
const SLOW_WINDOWS = 2;
/** Au-delà, ce n'est pas de la lenteur mais un onglet masqué ou un chargement. */
const GAP_S = 0.5;
/** Mais autant d'images de suite entre ces deux durées, c'est un appareil dépassé. */
const VERY_SLOW_S = 2;
const VERY_SLOW_FRAMES = 6;

/**
 * Surveille la fluidité : `sample(delta)` renvoie vrai une seule fois, après deux fenêtres de
 * deux secondes trop lentes de suite. Les premières secondes (chargement des textures,
 * compilation des matériaux) et les longs arrêts ne comptent pas.
 */
export function createSlownessWatch() {
  let elapsed = 0;
  let time = 0;
  let frames = 0;
  let slow = 0;
  let verySlow = 0;
  let done = false;
  return {
    sample(delta: number): boolean {
      if (done || delta <= 0) return false;
      if (delta > GAP_S) {
        time = 0;
        frames = 0;
        verySlow = delta < VERY_SLOW_S ? verySlow + 1 : 0;
        done = verySlow >= VERY_SLOW_FRAMES;
        return done;
      }
      verySlow = 0;
      elapsed += delta;
      if (elapsed < WARM_UP_S) return false;
      time += delta;
      frames += 1;
      if (time < WINDOW_S) return false;
      slow = frames / time < SLOW_FPS ? slow + 1 : 0;
      time = 0;
      frames = 0;
      done = slow >= SLOW_WINDOWS;
      return done;
    },
  };
}
