import type { RoomType } from '@/lib/roomLayoutUtils';
import {
  mixHex,
  sunAnglesFromPosition,
  sunPositionFromAngles,
  type EnvironmentSettings,
} from './roomOutdoorUtils.ts';

/** Qualité de rendu WebGL. */
export type RenderQuality = 'draft' | 'standard' | 'showcase';

/** Ambiance lumineuse scénique. */
export type LightingPreset =
  | 'auto'
  | 'banquet'
  | 'conference'
  | 'tent'
  | 'neutral'
  | 'day'
  | 'dusk'
  | 'night';

export const renderQualityLabels: Record<RenderQuality, string> = {
  draft: 'Brouillon',
  standard: 'Standard',
  showcase: 'Showcase',
};

export const lightingPresetLabels: Record<LightingPreset, string> = {
  auto: 'Auto (type de salle)',
  day: 'Soleil de midi',
  dusk: 'Crépuscule',
  night: 'Nuit (LED)',
  banquet: 'Banquet chaud',
  conference: 'Conférence neutre',
  tent: 'Tente / extérieur',
  neutral: 'Studio neutre',
};

/** Groupes pour le sélecteur UI. */
export const lightingPresetGroups: { label: string; presets: LightingPreset[] }[] = [
  { label: 'Moment', presets: ['auto', 'day', 'dusk', 'night'] },
  { label: 'Scène', presets: ['banquet', 'conference', 'tent', 'neutral'] },
];


export type RenderQualitySettings = {
  quality: RenderQuality;
  dpr: [number, number];
  shadowMapSize: number;
  contactShadows: boolean;
  contactShadowsOpacity: number;
  contactShadowsBlur: number;
  contactShadowsResolution: number;
  exposure: number;
  softShadows: boolean;
  showHints: boolean;
  fov: number;
  /** Détail des chaises de rangées. */
  rowChairLod: 'instanced' | 'full';
  /** Ombres portées sur chaises de rangée. */
  rowChairShadows: boolean;
  maxChandeliers: number;
  maxUplights: number;
  /** Désactive les pointLights des lustres (perf). */
  chandelierPointLights: boolean;
  /** HDRI / Environment drei. */
  environment: boolean;
  environmentIntensity: number;
  /** Brouillard atmosphérique. */
  fog: boolean;
  fogNear: number;
  fogFar: number;
};

export type ScenicLightSettings = {
  preset: Exclude<LightingPreset, 'auto'>;
  ambient: number;
  keyIntensity: number;
  keyColor: string;
  fillIntensity: number;
  fillColor: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  spotIntensity: number;
  spotColor: string;
  warmPoint: number;
  coolPoint: number;
  background: string;
  /** Position soleil / lune (monde). */
  sunPosition: [number, number, number];
  /** Ciel / extérieur visible. */
  showSky: boolean;
  skyTop: string;
  skyHorizon: string;
  /** Intensité intérieure (lustres / uplights relative). */
  interiorBoost: number;
  /** Exposition appliquée avant la tonalité (Khronos Neutral). */
  exposure: number;
  /** Intensité HDRI Environment. */
  environmentIntensity: number;
  /** Preset drei Environment. */
  environmentPreset: 'apartment' | 'city' | 'dawn' | 'night' | 'warehouse' | 'sunset' | 'lobby';
  /** Rebond sol / bounce light. */
  bounceIntensity: number;
  bounceColor: string;
  /** Paramètres ciel physique (drei Sky). */
  skyTurbidity: number;
  skyRayleigh: number;
  skyMie: number;
  /** Afficher étoiles (nuit). */
  showStars: boolean;
  /** Couleur brouillard atmosphérique. */
  fogColor: string;
  /** Projecteur de face dirigé vers la scène (0 ou absent : aucun). */
  stageLight?: number;
  /** Brouillard réglé à la main (0 → 1) : remplace le brouillard de la qualité de rendu. */
  fogStrength?: number;
};


const QUALITY: Record<RenderQuality, RenderQualitySettings> = {
  draft: {
    quality: 'draft',
    dpr: [1, 1.25],
    shadowMapSize: 1024,
    contactShadows: false,
    contactShadowsOpacity: 0.3,
    contactShadowsBlur: 2,
    contactShadowsResolution: 512,
    exposure: 1.08,
    softShadows: false,
    showHints: true,
    fov: 48,
    rowChairLod: 'instanced',
    rowChairShadows: false,
    maxChandeliers: 1,
    maxUplights: 6,
    chandelierPointLights: false,
    environment: false,
    environmentIntensity: 0.2,
    fog: false,
    fogNear: 20,
    fogFar: 60,
  },
  standard: {
    quality: 'standard',
    dpr: [1, 1.5],
    shadowMapSize: 1024,
    contactShadows: true,
    contactShadowsOpacity: 0.5,
    contactShadowsBlur: 2.6,
    contactShadowsResolution: 512,
    exposure: 1.16,
    softShadows: true,
    showHints: true,
    fov: 44,
    rowChairLod: 'full',
    rowChairShadows: false,
    maxChandeliers: 2,
    maxUplights: 8,
    chandelierPointLights: true,
    environment: true,
    environmentIntensity: 0.28,
    fog: true,
    fogNear: 22,
    fogFar: 70,
  },
  showcase: {
    quality: 'showcase',
    dpr: [1, 1.75],
    shadowMapSize: 2048,
    contactShadows: true,
    contactShadowsOpacity: 0.62,
    contactShadowsBlur: 3.0,
    contactShadowsResolution: 768,
    exposure: 1.22,
    softShadows: true,
    showHints: false,
    fov: 40,
    rowChairLod: 'full',
    rowChairShadows: true,
    maxChandeliers: 3,
    maxUplights: 10,
    chandelierPointLights: true,
    environment: true,
    environmentIntensity: 0.42,
    fog: true,
    fogNear: 18,
    fogFar: 55,
  },
};

// Rapport lumière principale / appoints : la lumière principale porte les ombres. Quand
// ambiante, hémisphérique et reflets d'environnement valaient presque autant qu'elle, les ombres
// des chaises et des tables disparaissaient et la salle paraissait plate. Ambiances intérieures :
// lumière principale ≈ 2,5 × la somme des appoints.
const LIGHTING: Record<Exclude<LightingPreset, 'auto'>, ScenicLightSettings> = {
  // 1. Soleil de midi — lumière haute et intense, ombres franches. Le soleil reste à 60° et non au
  // zénith : à la verticale, aucune face debout (nappe, fleurs, dossiers) n'est éclairée et tout
  // ce qui est blanc paraît gris.
  day: {
    preset: 'day',
    ambient: 0.08,
    keyIntensity: 3.4,
    keyColor: '#fffdf5',
    fillIntensity: 0.3,
    fillColor: '#cfe8ff',
    hemiSky: '#b4d6ee',
    hemiGround: '#b8a990',
    hemiIntensity: 0.5,
    spotIntensity: 0,
    spotColor: '#ffffff',
    warmPoint: 0,
    coolPoint: 0.08,
    background: '#87b8dc',
    sunPosition: [14, 42, 20],
    showSky: true,
    skyTop: '#1d7fd1',
    skyHorizon: '#d7ecfa',
    interiorBoost: 0.15,
    exposure: 1.12,
    environmentIntensity: 0.45,
    environmentPreset: 'city',
    bounceIntensity: 0.18,
    bounceColor: '#efe2c8',
    skyTurbidity: 1.4,
    skyRayleigh: 0.95,
    skyMie: 0.003,
    showStars: false,
    fogColor: '#b9d4ea',
  },
  // 2. Crépuscule — soleil bas et doré d'un côté, ombres bleutées par le ciel de l'autre. Le doré ne
  // vient que du soleil et de l'horizon : appliqué partout, il teintait l'herbe et les arbres en rose.
  dusk: {
    preset: 'dusk',
    ambient: 0.16,
    keyIntensity: 2.1,
    keyColor: '#ffbe85',
    fillIntensity: 0.45,
    fillColor: '#a9bfe4',
    hemiSky: '#9db2d6',
    hemiGround: '#8d7c68',
    hemiIntensity: 0.7,
    spotIntensity: 0.15,
    spotColor: '#ffd6b8',
    warmPoint: 0.2,
    coolPoint: 0.25,
    background: '#5d6684',
    sunPosition: [34, 9, 12],
    showSky: true,
    skyTop: '#33507f',
    skyHorizon: '#ecbf94',
    interiorBoost: 0.45,
    exposure: 1.12,
    environmentIntensity: 0.42,
    environmentPreset: 'sunset',
    bounceIntensity: 0.3,
    bounceColor: '#ffd6ac',
    skyTurbidity: 12,
    skyRayleigh: 3.2,
    skyMie: 0.018,
    showStars: false,
    fogColor: '#cdae90',
  },
  // 3. Nuit — ciel étoilé, clair de lune froid et lueur chaude des guirlandes / lustres.
  // Assez de lune pour lire le plan (tables, allées), sans perdre l’ambiance nocturne.
  night: {
    preset: 'night',
    ambient: 0.3,
    keyIntensity: 1.15,
    keyColor: '#b3c6ec',
    fillIntensity: 0.12,
    fillColor: '#1e293b',
    hemiSky: '#4d66a3',
    hemiGround: '#3a3230',
    hemiIntensity: 0.8,
    spotIntensity: 0.25,
    spotColor: '#ffd9a0',
    warmPoint: 0.6,
    coolPoint: 0,
    background: '#0d1424',
    sunPosition: [-18, 30, -12],
    showSky: true,
    skyTop: '#070c1a',
    skyHorizon: '#2c3850',
    interiorBoost: 0.55,
    // La tonalité Neutral resserre les tons sombres : exposition relevée pour lire le plan.
    exposure: 1.7,
    environmentIntensity: 0.3,
    environmentPreset: 'night',
    bounceIntensity: 0.18,
    bounceColor: '#f59e0b',
    skyTurbidity: 1,
    skyRayleigh: 0.2,
    skyMie: 0.001,
    showStars: true,
    fogColor: '#2c3850',
  },
  // Salle de réception : spots chauds, ambiance chandelier
  banquet: {
    preset: 'banquet',
    ambient: 0.09,
    keyIntensity: 2.5,
    keyColor: '#fff4e0',
    fillIntensity: 0.26,
    fillColor: '#f5deb3',
    hemiSky: '#cfc6a4',
    hemiGround: '#c2ac90',
    hemiIntensity: 0.42,
    spotIntensity: 0.78,
    spotColor: '#fff7ed',
    warmPoint: 0.65,
    coolPoint: 0.04,
    background: '#120f0c',
    sunPosition: [10, 18, 6],
    showSky: false,
    skyTop: '#1a1410',
    skyHorizon: '#292524',
    interiorBoost: 1.2,
    exposure: 1.08,
    environmentIntensity: 0.24,
    environmentPreset: 'lobby',
    bounceIntensity: 0.34,
    bounceColor: '#e8d4b8',
    skyTurbidity: 2,
    skyRayleigh: 1,
    skyMie: 0.005,
    showStars: false,
    fogColor: '#1a1410',
  },
  conference: {
    preset: 'conference',
    ambient: 0.12,
    keyIntensity: 2.2,
    keyColor: '#f8fafc',
    fillIntensity: 0.4,
    fillColor: '#e2e8f0',
    hemiSky: '#b8bfc8',
    hemiGround: '#b4b9bf',
    hemiIntensity: 0.4,
    spotIntensity: 0.38,
    spotColor: '#f1f5f9',
    warmPoint: 0.12,
    coolPoint: 0.28,
    background: '#0b1220',
    sunPosition: [8, 20, 5],
    showSky: false,
    skyTop: '#0f172a',
    skyHorizon: '#1e293b',
    interiorBoost: 0.95,
    exposure: 1.08,
    environmentIntensity: 0.28,
    environmentPreset: 'warehouse',
    bounceIntensity: 0.22,
    bounceColor: '#cbd5e1',
    skyTurbidity: 2,
    skyRayleigh: 1,
    skyMie: 0.005,
    showStars: false,
    fogColor: '#0c1220',
  },
  tent: {
    preset: 'tent',
    ambient: 0.13,
    keyIntensity: 3,
    keyColor: '#fff8e7',
    fillIntensity: 0.45,
    fillColor: '#bae6fd',
    hemiSky: '#7dd3fc',
    hemiGround: '#92700c',
    hemiIntensity: 0.34,
    spotIntensity: 0.22,
    spotColor: '#fef9c3',
    warmPoint: 0.35,
    coolPoint: 0.3,
    background: '#0a3a52',
    sunPosition: [18, 24, 12],
    showSky: true,
    skyTop: '#38bdf8',
    skyHorizon: '#fef3c7',
    interiorBoost: 0.65,
    exposure: 1.08,
    environmentIntensity: 0.36,
    environmentPreset: 'dawn',
    bounceIntensity: 0.4,
    bounceColor: '#fde68a',
    skyTurbidity: 3.5,
    skyRayleigh: 1.4,
    skyMie: 0.006,
    showStars: false,
    fogColor: '#6ba3c4',
  },
  neutral: {
    preset: 'neutral',
    ambient: 0.12,
    keyIntensity: 2.25,
    keyColor: '#ffffff',
    fillIntensity: 0.36,
    fillColor: '#cbd5e1',
    hemiSky: '#cacccf',
    hemiGround: '#bcb5ab',
    hemiIntensity: 0.4,
    spotIntensity: 0.32,
    spotColor: '#ffffff',
    warmPoint: 0.18,
    coolPoint: 0.18,
    background: '#121212',
    sunPosition: [8, 20, 8],
    showSky: false,
    skyTop: '#171717',
    skyHorizon: '#27272a',
    interiorBoost: 1,
    exposure: 1.05,
    environmentIntensity: 0.25,
    environmentPreset: 'apartment',
    bounceIntensity: 0.2,
    bounceColor: '#a8a29e',
    skyTurbidity: 2,
    skyRayleigh: 1,
    skyMie: 0.005,
    showStars: false,
    fogColor: '#121212',
  },
};


export function resolveRenderQuality(
  quality?: RenderQuality | null,
  opts?: { preview?: boolean },
): RenderQualitySettings {
  if (quality && QUALITY[quality]) return QUALITY[quality];
  return opts?.preview ? QUALITY.showcase : QUALITY.standard;
}

export function lightingFromRoomType(roomType: RoomType): Exclude<LightingPreset, 'auto'> {
  if (roomType === 'BANQUET') return 'banquet';
  if (roomType === 'CONFERENCE' || roomType === 'AMPHITHEATER') return 'conference';
  if (roomType === 'TENT') return 'tent';
  return 'neutral';
}

/**
 * Retouches propres au type de salle, appliquées seulement en éclairage « Auto » :
 * une ambiance choisie à la main n'est jamais modifiée.
 */
const ROOM_TYPE_LIGHTING: Partial<Record<RoomType, Partial<ScenicLightSettings>>> = {
  // Salle polyvalente : lumière blanche, douce et homogène.
  SIMPLE: {
    ambient: 0.16,
    keyIntensity: 2.1,
    keyColor: '#fffaf2',
    hemiSky: '#d6d8da',
    hemiGround: '#bfb8ad',
    hemiIntensity: 0.42,
    bounceColor: '#e4ded4',
  },
  // Amphithéâtre : gradins dans la pénombre, scène éclairée par des projecteurs de face.
  AMPHITHEATER: {
    ambient: 0.12,
    keyIntensity: 0.95,
    keyColor: '#ffe9cf',
    fillIntensity: 0.14,
    fillColor: '#c7d2e5',
    hemiIntensity: 0.32,
    environmentIntensity: 0.18,
    bounceIntensity: 0.3,
    stageLight: 2.4,
  },
};

export type CeilingFinish = 'paint' | 'tiles' | 'dark';

/** Plafond par défaut : dalles techniques en conférence, sombre en amphithéâtre, peint ailleurs. */
export function ceilingFinishFromRoomType(roomType: RoomType): CeilingFinish {
  if (roomType === 'CONFERENCE') return 'tiles';
  if (roomType === 'AMPHITHEATER') return 'dark';
  return 'paint';
}

export function resolveLightingPreset(
  preset: LightingPreset | undefined | null,
  roomType: RoomType,
): ScenicLightSettings {
  if (!preset || preset === 'auto') {
    return { ...LIGHTING[lightingFromRoomType(roomType)], ...ROOM_TYPE_LIGHTING[roomType] };
  }
  // Gradins sombres vus de dos depuis l'entrée : lumière de salle allumée, qui prend aussi le dos
  // des sièges, et projecteurs de face sur la scène.
  if (preset === 'conference' && roomType === 'AMPHITHEATER') {
    return { ...LIGHTING.conference, ambient: 0.2, hemiIntensity: 0.8, bounceIntensity: 0.9, stageLight: 1.4, exposure: 1.3 };
  }
  return LIGHTING[preset] ?? LIGHTING.neutral;
}

/** Salle de spectacle plongée dans la pénombre : seuls les projecteurs de scène éclairent. */
export function isDimmedHouse(lighting: Pick<ScenicLightSettings, 'stageLight' | 'keyIntensity'>): boolean {
  return Boolean(lighting.stageLight) && lighting.keyIntensity < 1.5;
}

/**
 * Applique les réglages libres de l’environnement (soleil, température, ciel, brouillard)
 * par-dessus le préréglage d’éclairage choisi.
 */
export function applyEnvironmentLighting(
  lighting: ScenicLightSettings,
  env: EnvironmentSettings | null | undefined,
): ScenicLightSettings {
  if (!env || Object.keys(env).length === 0) return lighting;
  const next: ScenicLightSettings = { ...lighting };
  if (env.sunElevation !== undefined || env.sunAzimuth !== undefined) {
    const current = sunAnglesFromPosition(lighting.sunPosition);
    const dist = Math.max(20, Math.hypot(...lighting.sunPosition));
    next.sunPosition = sunPositionFromAngles(env.sunElevation ?? current.elevation, env.sunAzimuth ?? current.azimuth, dist);
  }
  if (env.sunIntensity !== undefined) {
    next.keyIntensity = lighting.keyIntensity * env.sunIntensity;
    next.fillIntensity = lighting.fillIntensity * (0.5 + env.sunIntensity * 0.5);
  }
  if (env.warmth) {
    const t = Math.abs(env.warmth);
    const target = env.warmth > 0 ? '#ffb066' : '#9fc0ff';
    next.keyColor = mixHex(lighting.keyColor, target, t * 0.65);
    next.hemiSky = mixHex(lighting.hemiSky, target, t * 0.35);
    next.bounceColor = mixHex(lighting.bounceColor, target, t * 0.3);
  }
  if (env.exposure !== undefined) next.exposure = lighting.exposure * env.exposure;
  if (env.haze !== undefined) {
    next.skyTurbidity = lighting.skyTurbidity + (14 - lighting.skyTurbidity) * env.haze;
    next.skyMie = lighting.skyMie + (0.03 - lighting.skyMie) * env.haze;
  }
  if (env.fog !== undefined) next.fogStrength = env.fog;
  return next;
}

/** Alias pour le programme événement (day/dusk/night…). */
export function resolveLightingFromPresetKey(
  key: Exclude<LightingPreset, 'auto'> | undefined | null,
  roomType: RoomType,
): ScenicLightSettings {
  if (key && LIGHTING[key]) return LIGHTING[key];
  return resolveLightingPreset('auto', roomType);
}

/** Qualité d’export PNG (multiplicateur de résolution canvas). */
export function exportPixelRatio(quality: RenderQuality): number {
  if (quality === 'showcase') return 2;
  if (quality === 'draft') return 1;
  return 1.5;
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
