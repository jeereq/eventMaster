/**
 * Sols dessinés au canvas (miroir noir, piste LED).
 * Les mêmes fonctions servent à la texture 3D et au plan 2D, pour que le sol
 * soit identique dans les deux vues.
 *
 * Module sans three.js.
 */

export type ProceduralFloorType = 'miroirNoir' | 'dancefloorLed';
type Draw = (ctx: CanvasRenderingContext2D, size: number) => void;

export const PROCEDURAL_FLOOR_DRAW: Record<ProceduralFloorType, Draw> = {
  miroirNoir: (ctx, size) => {
    ctx.fillStyle = '#08080a';
    ctx.fillRect(0, 0, size, size);
    // Joints fins biseautés de dalles miroir
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.02)';
    ctx.lineWidth = 1;
    ctx.strokeRect(size * 0.08, size * 0.08, size * 0.84, size * 0.84);
    const g = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.1, size * 0.5, size * 0.5, size * 0.7);
    g.addColorStop(0, 'rgba(28,28,38,0.4)');
    g.addColorStop(1, 'rgba(4,4,6,0.9)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  },
  dancefloorLed: (ctx, size) => {
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, size, size);
    const cols = 4;
    const step = size / cols;
    ctx.strokeStyle = 'rgba(212,175,55,0.4)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke();
    }
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < cols; r++) {
        const cx = c * step;
        const cy = r * step;
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx + 4, cy + 4, step - 8, step - 8);
        for (let dx = 0.22; dx < 0.9; dx += 0.28) {
          for (let dy = 0.22; dy < 0.9; dy += 0.28) {
            const lx = cx + dx * step;
            const ly = cy + dy * step;
            const rad = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 6);
            rad.addColorStop(0, '#ffffff');
            rad.addColorStop(0.35, 'rgba(240,230,200,0.85)');
            rad.addColorStop(1, 'rgba(250,204,21,0)');
            ctx.fillStyle = rad;
            ctx.beginPath();
            ctx.arc(lx, ly, 6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  },
};

export function isProceduralFloor(type: string | undefined): type is ProceduralFloorType {
  return type === 'miroirNoir' || type === 'dancefloorLed';
}

const dataUrlCache = new Map<ProceduralFloorType, string>();

/** Image (data URL) du sol dessiné, pour le plan 2D. Navigateur uniquement. */
export function proceduralFloorDataUrl(type: ProceduralFloorType, size = 512): string | null {
  const cached = dataUrlCache.get(type);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  PROCEDURAL_FLOOR_DRAW[type](ctx, size);
  const url = canvas.toDataURL('image/jpeg', 0.86);
  dataUrlCache.set(type, url);
  return url;
}
