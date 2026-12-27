/**
 * Terrain peint dans une seule image : piste, herbe tondue en bandes et lignes blanches.
 * Des lignes de 5 à 12 cm posées en relief clignotaient vues du haut d’un stade de 300 m ;
 * dans une image filtrée, elles restent nettes de la pelouse au dernier rang.
 */
import * as THREE from 'three';
import { FIELD_SURFACE_COLORS, fieldAreaOutline, SPORT_FIELDS, type FieldArea, type FieldPoint, type SportFieldKind } from '@/lib/roomSportField';

/** Grain de chaque surface, posé par-dessus sa teinte. */
const GRAIN: Record<FieldArea['surface'], { url: string; tileM: number; alpha: number }> = {
  grass: { url: '/floors/gen/turf-synthetic.jpg', tileM: 6, alpha: 0.55 },
  track: { url: '/floors/gen/concrete.jpg', tileM: 5, alpha: 0.35 },
  parquet: { url: '/floors/gen/oak-planks.jpg', tileM: 1.8, alpha: 1 },
  court: { url: '/floors/gen/epoxy-grey.jpg', tileM: 5, alpha: 0.2 },
  sand: { url: '/floors/gen/sand.jpg', tileM: 3, alpha: 0.55 },
  kerb: { url: '/floors/gen/travertine.jpg', tileM: 2, alpha: 0.6 },
};

const images = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(url: string) {
  let img = images.get(url);
  if (!img) {
    img = new Promise((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = url;
    });
    images.set(url, img);
  }
  return img;
}

function trace(ctx: CanvasRenderingContext2D, points: readonly FieldPoint[], closed: boolean) {
  ctx.beginPath();
  points.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
  if (closed) ctx.closePath();
}

/** Sable piétiné : plages claires et plus sombres, toujours aux mêmes endroits. */
function sandPatches(ctx: CanvasRenderingContext2D, widthM: number, lengthM: number) {
  for (let i = 0; i < 46; i += 1) {
    const f = (k: number) => { const v = Math.sin((i + 1) * k) * 43758.5453; return v - Math.floor(v); };
    const [x, y, r] = [(f(12.9898) - 0.5) * widthM, (f(78.233) - 0.5) * lengthM, (0.05 + 0.13 * f(37.719)) * Math.min(widthM, lengthM)];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = i % 2 ? '96,66,32' : '255,236,196';
    g.addColorStop(0, `rgba(${tone},0.13)`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

function paint(canvas: HTMLCanvasElement, kind: SportFieldKind, color: string | undefined, grains: Map<string, HTMLImageElement>) {
  const field = SPORT_FIELDS[kind];
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = canvas.height / field.lengthM;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  for (const area of field.areas) {
    // La couleur choisie teinte la piste ou le dégagement ; l’herbe garde la sienne.
    const own = area.surface === 'grass' || (area.surface === 'kerb' && kind !== 'circusRing') || (kind === 'circusRing' && area.surface === 'sand') || (area.surface === 'parquet' && field.areas.length > 1);
    ctx.save();
    trace(ctx, fieldAreaOutline(area, 48), true);
    ctx.clip();
    ctx.fillStyle = own ? FIELD_SURFACE_COLORS[area.surface] : color ?? (kind === 'circusRing' ? '#a3262a' : FIELD_SURFACE_COLORS[area.surface]);
    ctx.fillRect(-field.widthM / 2, -field.lengthM / 2, field.widthM, field.lengthM);
    const grain = GRAIN[area.surface];
    const img = grains.get(grain.url);
    const pattern = img ? ctx.createPattern(img, 'repeat') : null;
    if (img && pattern) {
      const k = grain.tileM / img.width;
      pattern.setTransform(new DOMMatrix().scale(k, k));
      ctx.globalAlpha = grain.alpha;
      ctx.globalCompositeOperation = area.surface === 'parquet' && !color ? 'source-over' : area.surface === 'track' ? 'multiply' : area.surface === 'sand' ? 'soft-light' : 'overlay';
      ctx.fillStyle = pattern;
      ctx.fillRect(-field.widthM / 2, -field.lengthM / 2, field.widthM, field.lengthM);
      if (area.surface === 'sand') {
        // Second grain, tourné et bien plus large : la répétition des tuiles ne se voit plus.
        pattern.setTransform(new DOMMatrix().rotate(37).scale(k * 5.3, k * 5.3));
        ctx.globalAlpha = 0.3;
        ctx.fillRect(-field.widthM / 2, -field.lengthM / 2, field.widthM, field.lengthM);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (area.surface === 'sand') sandPatches(ctx, area.widthM, area.lengthM);
    if (area.surface === 'grass') {
      // Bandes de tonte, dans la largeur du terrain, prolongées sur les dégagements.
      const step = 105 / 20;
      const n = Math.ceil(area.lengthM / step / 2) + 1;
      for (let i = -n; i <= n; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(214,236,150,0.13)' : 'rgba(10,50,20,0.10)';
        ctx.fillRect(-area.widthM / 2, i * step, area.widthM, step);
      }
    }
    ctx.restore();
  }
  ctx.lineJoin = 'round';
  for (const line of field.lines) {
    trace(ctx, line.points, Boolean(line.closed));
    ctx.strokeStyle = line.color;
    ctx.lineWidth = Math.max(line.widthM, 1.6 / scale);
    ctx.stroke();
  }
}

const cache = new Map<string, THREE.CanvasTexture>();

/** Image du terrain ; `onReady` redessine la vue quand le grain des surfaces est chargé. */
export function sportFieldTexture(kind: SportFieldKind, color: string | undefined, maxPx: number, onReady: () => void): THREE.CanvasTexture {
  const key = `${kind}|${color ?? ''}|${maxPx}`;
  const known = cache.get(key);
  if (known) return known;
  const field = SPORT_FIELDS[kind];
  const canvas = document.createElement('canvas');
  // Un terrain de basket n’a pas besoin de la même image qu’un stade : 90 px par mètre suffisent.
  canvas.height = Math.round(Math.min(maxPx, field.lengthM * 90));
  canvas.width = Math.round((canvas.height * field.widthM) / field.lengthM);
  paint(canvas, kind, color, new Map());
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  cache.set(key, texture);
  const urls = [...new Set(field.areas.map((a) => GRAIN[a.surface].url))];
  void Promise.all(urls.map(async (url) => [url, await loadImage(url)] as const)).then((loaded) => {
    paint(canvas, kind, color, new Map(loaded.flatMap(([url, img]) => (img ? [[url, img] as const] : []))));
    texture.needsUpdate = true;
    onReady();
  });
  return texture;
}
