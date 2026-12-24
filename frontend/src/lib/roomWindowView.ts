/**
 * Vue derrière les fenêtres d'une salle fermée : quelle ambiance de ciel montrer, et par quels
 * murs. Sans elle, une fenêtre donne sur le fond noir de la scène.
 * Fonctions pures (sans Three.js) pour être testées.
 */

export type WindowViewMood = 'day' | 'golden' | 'dim';

/** `null` : le dehors réel est déjà affiché (parc, crépuscule, nuit étoilée), rien à simuler. */
export function resolveWindowView(
  lighting: { showSky: boolean; preset: string; stageLight?: number; keyIntensity?: number },
  hasSurroundings: boolean,
): WindowViewMood | null {
  // De jour sans abords, il n'y a que le ciel nu : le paysage peint reste préférable.
  if (lighting.showSky) return lighting.preset === 'day' && !hasSurroundings ? 'day' : null;
  // Gradins dans la pénombre : stores baissés, un simple reste de jour.
  if (lighting.stageLight && (lighting.keyIntensity ?? 0) < 1.5) return 'dim';
  return lighting.preset === 'banquet' ? 'golden' : 'day';
}

type Segment = { x0: number; z0: number; x1: number; z1: number };

/**
 * Un point de mur donne-t-il dehors ? On part de ce point vers l'extérieur : si un autre mur
 * coupe la ligne, la fenêtre donne sur une autre pièce (cloison, cour intérieure).
 */
export function opensOutdoors(px: number, pz: number, outX: number, outZ: number, walls: readonly Segment[]): boolean {
  return !walls.some((w) => {
    const ex = w.x1 - w.x0;
    const ez = w.z1 - w.z0;
    const det = ex * outZ - ez * outX;
    if (Math.abs(det) < 1e-6) return false;
    const rx = w.x0 - px;
    const rz = w.z0 - pz;
    const along = (ex * rz - ez * rx) / det;
    const t = (outX * rz - outZ * rx) / det;
    return along > 0.25 && t >= -0.001 && t <= 1.001;
  });
}
