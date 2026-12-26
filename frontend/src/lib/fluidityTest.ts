/**
 * Test de fluidité de la vue 3D : mesures d'images par seconde et rapport à copier.
 * Fonctions pures (sans React ni Three.js) pour être testées.
 */

export type FluidityScene = { id: string; name: string; hint: string };

/** Du plus léger au plus lourd : si le téléphone abandonne, les premières mesures sont acquises. */
export const FLUIDITY_SCENES: readonly FluidityScene[] = [
  { id: 'banquet-honor', name: 'Banquet', hint: 'salle fermée, 66 places' },
  { id: 'night-banquet-edison', name: 'Dîner de nuit', hint: 'plein air, guirlandes, 52 places' },
  { id: 'amphitheater-slope', name: 'Amphithéâtre', hint: '180 places' },
  { id: 'beach-wedding', name: 'Mariage à la plage', hint: 'végétation, 64 places' },
  { id: 'grand-hall-classical', name: 'Grand hall', hint: 'colonnades, 96 places' },
];

export type FluidityMeasure = {
  /** Images par seconde en moyenne. */
  fps: number;
  /** Images par seconde pendant les 5 % de temps les plus lents. */
  slowFps: number;
  /** Plus long arrêt entre deux images, en millisecondes. */
  longestMs: number;
};

export type FluidityResult = { sceneId: string; loadS: number } & ({
  ok: true;
  measure: FluidityMeasure;
  /** Définition calculée à la fin de la mesure : elle baisse sur un appareil lent. */
  drawn?: string;
} | { ok: false; reason: string });

/** `frames` : durées entre deux images, en millisecondes. */
export function summarizeFrames(frames: readonly number[]): FluidityMeasure | null {
  const valid = frames.filter((ms) => Number.isFinite(ms) && ms > 0);
  if (valid.length < 2) return null;
  const total = valid.reduce((sum, ms) => sum + ms, 0);
  // Les 5 % de temps (et non d'images) les plus lents : c'est ce que l'œil perçoit comme une saccade.
  const slowest = [...valid].sort((a, b) => b - a);
  let time = 0;
  let count = 0;
  while (count < slowest.length && time < total * 0.05) {
    time += slowest[count];
    count += 1;
  }
  return {
    fps: Math.round((valid.length / total) * 10000) / 10,
    slowFps: Math.round((count / time) * 10000) / 10,
    longestMs: Math.round(slowest[0]),
  };
}

export type FluidityVerdict = 'smooth' | 'fair' | 'jerky' | 'slow';

export const FLUIDITY_VERDICT_LABELS: Record<FluidityVerdict, string> = {
  smooth: 'Fluide',
  fair: 'Correct',
  jerky: 'Saccadé',
  slow: 'Trop lent',
};

export function fluidityVerdict({ fps, slowFps }: Pick<FluidityMeasure, 'fps' | 'slowFps'>): FluidityVerdict {
  if (fps >= 50 && slowFps >= 25) return 'smooth';
  if (fps >= 28 && slowFps >= 12) return 'fair';
  if (fps >= 15) return 'jerky';
  return 'slow';
}

/** Toutes les scènes calées sur 30 images/s : un plafond du téléphone (économie d'énergie), pas une limite de la 3D. */
export function looksCappedAt30(results: readonly FluidityResult[]): boolean {
  const measures = results.flatMap((r) => (r.ok ? [r.measure] : []));
  return measures.length >= 2 && measures.every((m) => m.fps >= 28.5 && m.fps <= 31 && m.slowFps >= 25);
}

export type DeviceSummary = {
  userAgent: string;
  gpu: string;
  screen: string;
  reducedMotion: boolean;
};

const oneDecimal = (n: number) => n.toFixed(1).replace('.', ',');

/** Texte brut à coller dans un message. */
export function fluidityReport(results: readonly FluidityResult[], device: DeviceSummary): string {
  const lines = results.map((r) => {
    const name = FLUIDITY_SCENES.find((s) => s.id === r.sceneId)?.name ?? r.sceneId;
    if (!r.ok) return `- ${name} : échec (${r.reason})`;
    const { fps, slowFps, longestMs } = r.measure;
    return `- ${name} : ${oneDecimal(fps)} images/s, ${oneDecimal(slowFps)} au plus lent, pause max ${longestMs} ms, chargement ${oneDecimal(r.loadS)} s${r.drawn ? `, image ${r.drawn}` : ''} (${FLUIDITY_VERDICT_LABELS[fluidityVerdict(r.measure)].toLowerCase()})`;
  });
  return [
    'Test de fluidité 3D EventMaster',
    ...lines,
    `Écran : ${device.screen}`,
    `Puce graphique : ${device.gpu}`,
    ...(device.reducedMotion ? ['Animations réduites : oui'] : []),
    `Navigateur : ${device.userAgent}`,
  ].join('\n');
}
