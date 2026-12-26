/**
 * Qui éclaire la salle ? Dehors : le soleil et le ciel. Dedans : les lampes posées, et le jour
 * seulement par les ouvertures.
 *
 * - Un toit opaque (ou le plafond, vu de dessous) arrête le soleil et le ciel ; une toile en laisse
 *   passer une partie, une verrière presque tout.
 * - La lumière intérieure suit les lustres, suspensions et guirlandes de la salle : plus il y en a,
 *   plus il fait clair, et là où ils sont. Sans aucun luminaire, des spots encastrés sont allumés.
 *
 * Fonctions pures (sans Three.js) pour être testées.
 */
import { mixHex } from './roomOutdoorUtils.ts';
import { pointInPolygon, polygonArea, type RoofPoint } from './roomRoofGeometry.ts';
import type { ScenicLightSettings } from './roomRenderQuality.ts';
import { opensOutdoors } from './roomWindowView.ts';
import type { RoofStyle } from './roomLayoutUtils.ts';

type Vec3 = [number, number, number];

/** Lampe de la salle : position (m), couleur, intensité (candelas) et portée (m). */
export type RoomLamp = { x: number; y: number; z: number; color: string; intensity: number; reach: number };

/** D'où l'on regarde : dehors sans toit, dehors devant une salle couverte, ou dans la salle. */
export type LightPlace = 'open' | 'outside' | 'inside';

// ───────────────────────── toit et ouvertures ─────────────────────────

/** Part du jour qui traverse chaque toiture. */
const ROOF_DAYLIGHT: Record<RoofStyle, number> = {
  flat: 0,
  coffered: 0,
  gabled: 0,
  dome: 0.03,
  mansard: 0.05,
  barrel: 0.06,
  skylight: 0.16,
  sawtooth: 0.3,
  tentSwag: 0.28,
  pagoda: 0.28,
  fabricStretch: 0.35,
  pergola: 0.6,
  glassCanopy: 0.85,
  clearTent: 0.9,
};

export function roofDaylightShare(style: RoofStyle | null | undefined): number {
  return ROOF_DAYLIGHT[style ?? 'flat'] ?? 0;
}

/** Verrière, tente cristal, pergola : la salle reste baignée de jour, seule la charpente fait de l'ombre. */
export function isRoofOpenToSky(style: RoofStyle | null | undefined): boolean {
  return roofDaylightShare(style) >= 0.5;
}

export type LightWall = {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  heightM: number;
  openings: ReadonlyArray<{ kind: string; t: number; widthM: number; heightM: number; style?: string; material?: string; hasCurtains?: boolean }>;
};

export type DaylightAccess = {
  /** Surface vitrée rapportée à la surface au sol. */
  ratio: number;
  /** Côté d'où vient le jour (vers la fenêtre), nul s'il vient de partout. */
  from: { x: number; z: number } | null;
  /** Côtés vitrés donnant dehors : un soleil bas de ce côté-là entre dans la salle. */
  facing: ReadonlyArray<{ x: number; z: number }>;
};

/** Part vitrée d'une ouverture : une porte pleine n'éclaire pas. */
function glazing(o: LightWall['openings'][number]): number {
  if (o.kind === 'window') return o.hasCurtains ? 0.6 : 1;
  if (o.material === 'glass' || o.style === 'glass') return 0.85;
  return o.style === 'frenchDoor' || o.style === 'atelier' ? 0.65 : 0;
}

/** Par où le jour entre, pour une salle couverte. Sans murs, il entre par tous les côtés. */
export function daylightAccess(outline: readonly RoofPoint[], walls: readonly LightWall[], coverHeightM: number): DaylightAccess {
  const floorM2 = Math.max(1, Math.abs(polygonArea([...outline])));
  if (walls.length === 0) {
    let perimeter = 0;
    const facing = outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      perimeter += len;
      return outward((a.x + b.x) / 2, (a.z + b.z) / 2, (b.z - a.z) / len, -(b.x - a.x) / len, outline);
    });
    return { ratio: (perimeter * coverHeightM) / floorM2, from: null, facing };
  }
  let glazed = 0;
  let sx = 0;
  let sz = 0;
  const facing: Array<{ x: number; z: number }> = [];
  for (const w of walls) {
    const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
    if (len < 0.05) continue;
    for (const o of w.openings) {
      const share = glazing(o);
      if (share <= 0) continue;
      const px = w.x0 + (w.x1 - w.x0) * o.t;
      const pz = w.z0 + (w.z1 - w.z0) * o.t;
      const n = outward(px, pz, (w.z1 - w.z0) / len, -(w.x1 - w.x0) / len, outline);
      if (!opensOutdoors(px, pz, n.x, n.z, walls)) continue;
      const area = Math.min(o.widthM, len) * o.heightM * share;
      glazed += area;
      sx += n.x * area;
      sz += n.z * area;
      facing.push(n);
    }
  }
  const pull = Math.hypot(sx, sz);
  return {
    ratio: glazed / floorM2,
    from: glazed > 0 && pull > glazed * 0.2 ? { x: sx / pull, z: sz / pull } : null,
    facing,
  };
}

/** Normale tournée vers le dehors : un pas dans ce sens doit sortir de la salle. */
function outward(px: number, pz: number, nx: number, nz: number, outline: readonly RoofPoint[]) {
  const pts = [...outline];
  const out = !pointInPolygon(px + nx * 0.4, pz + nz * 0.4, pts);
  const back = !pointInPolygon(px - nx * 0.4, pz - nz * 0.4, pts);
  const flip = out === back ? nx * px + nz * pz < 0 : !out;
  return flip ? { x: -nx, z: -nz } : { x: nx, z: nz };
}

/** Le soleil passe-t-il par une ouverture ? Il faut qu'elle le regarde. */
export function sunReaches(access: DaylightAccess, sun: Vec3): boolean {
  const flat = Math.hypot(sun[0], sun[2]);
  if (flat < 1e-3) return false;
  return access.facing.some((n) => (n.x * sun[0] + n.z * sun[2]) / flat > 0.15);
}

// ───────────────────────── lampes ─────────────────────────

const LAMP_COLORS: Record<string, string> = {
  candle: '#ffb765',
  gold: '#ffcb7d',
  golden: '#ffcb7d',
  rose: '#fda4af',
  night: '#38bdf8',
  cool: '#38bdf8',
  neutral: '#f8fafc',
};

export function lampColor(warmth: string | null | undefined): string {
  return LAMP_COLORS[warmth ?? ''] ?? '#fef3c7';
}

/** Éclairement moyen d'une salle par ses lampes : moitié du flux perdue dans l'air, les murs, le plafond. */
export function lampLevel(lamps: readonly RoomLamp[], floorM2: number): number {
  return (2 * Math.PI * lamps.reduce((s, l) => s + l.intensity, 0)) / Math.max(12, floorM2);
}

/** Hauteur d'une lampe au-dessus des tables, pour juger si deux lampes se confondent. */
const LAMP_DROP_M = 2;

/**
 * Réunit les lampes voisines jusqu'à `max` sources : chaque source est recalculée pour chaque
 * pixel. Une source qui en remplace plusieurs écartées éclaire plus loin et moins fort dessous.
 */
export function mergeLamps(lamps: readonly RoomLamp[], max: number): RoomLamp[] {
  type Cluster = RoomLamp & { spread: number };
  const all: Cluster[] = lamps.filter((l) => l.intensity > 0).map((l) => ({ ...l, spread: 0 }));
  while (all.length > Math.max(1, max)) {
    let best = Infinity;
    let at: [number, number] = [0, 1];
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        const a = all[i];
        const b = all[j];
        const cost = ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2) * ((a.intensity * b.intensity) / (a.intensity + b.intensity));
        if (cost < best) {
          best = cost;
          at = [i, j];
        }
      }
    }
    const [a, b] = [all[at[0]], all[at[1]]];
    const sum = a.intensity + b.intensity;
    const k = b.intensity / sum;
    const gap2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
    const spread = a.spread * (1 - k) + b.spread * k + k * (1 - k) * gap2;
    all.splice(at[1], 1);
    all[at[0]] = {
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      z: a.z + (b.z - a.z) * k,
      color: mixHex(a.color, b.color, k),
      intensity: sum,
      reach: Math.max(a.reach, b.reach) + Math.sqrt(gap2) / 2,
      spread,
    };
  }
  return all.map(({ spread, ...l }) => ({ ...l, intensity: l.intensity * (LAMP_DROP_M ** 2 / (LAMP_DROP_M ** 2 + spread * 0.6)) }));
}

/** Pas des spots encastrés (m). */
const DOWNLIGHT_STEP_M = 2.7;

/**
 * Spots encastrés d'une salle couverte où aucun luminaire n'est posé : une trame régulière sous le
 * plafond, à 60 cm des murs au moins.
 */
export function ceilingDownlights(outline: readonly RoofPoint[], ceilingY: number, max = 60): RoomLamp[] {
  if (outline.length < 3) return [];
  const pts = [...outline];
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const area = Math.abs(polygonArea(pts));
  const step = Math.max(DOWNLIGHT_STEP_M, Math.sqrt(area / max));
  const nx = Math.max(1, Math.round((x1 - x0) / step));
  const nz = Math.max(1, Math.round((z1 - z0) / step));
  const spots: Array<[number, number]> = [];
  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < nz; j += 1) {
      const x = x0 + ((i + 0.5) / nx) * (x1 - x0);
      const z = z0 + ((j + 0.5) / nz) * (z1 - z0);
      const clear = [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([dx, dz]) => pointInPolygon(x + dx, z + dz, pts));
      if (clear) spots.push([x, z]);
    }
  }
  // Ensemble, ils donnent une lumière de service : assez pour lire la salle, moins qu'un vrai lustre.
  const each = spots.length ? (0.8 * area) / (2 * Math.PI * spots.length) : 0;
  // Un spot éclaire vers le bas : sa source est descendue, sinon elle brûlerait le plafond autour de lui.
  return spots.map(([x, z]) => ({ x, y: ceilingY - Math.min(1.3, ceilingY * 0.35), z, color: '#fff1dc', intensity: each, reach: 12 }));
}

// ───────────────────────── réglage de la scène ─────────────────────────

export type RoomCover = {
  /** Murs affichés. */
  walled: boolean;
  /** Toit affiché (ou plafond seul, vu de dessous). */
  covered: boolean;
  /** Part du jour qui traverse la couverture. */
  roofShare: number;
  daylight: DaylightAccess;
};

export type LampSummary = {
  /** Éclairement moyen donné par les lampes. */
  level: number;
  color: string;
  /** Au moins un luminaire posé ou choisi (sinon, spots encastrés). */
  placed: boolean;
};

export type DirectionalSetting = { intensity: number; color: string; position: Vec3 };

export type LightRig = {
  ambient: { intensity: number; color: string };
  hemi: { intensity: number; sky: string; ground: string };
  /**
   * Lumière qui porte les ombres. `sky` : soleil ou lune, `blocked` quand le toit l'arrête (elle
   * n'entre plus que par les ouvertures). `lamps` : elle part du plafond, sous le toit.
   */
  key: DirectionalSetting & { source: 'sky' | 'lamps'; blocked?: boolean };
  fill: DirectionalSetting;
  bounce: DirectionalSetting;
  /** Force des lampes de la salle. */
  lampPower: number;
  /** Part gardée des reflets d'environnement. */
  environment: number;
  /** Lumière renvoyée au plafond intérieur. */
  ceilingGlow: number;
};

/** Lampes en plein jour : à peine visibles sous le soleil, elles ne le sont vraiment que dedans. */
const LAMPS_UNDER_SKY: Record<string, number> = { day: 0.35, tent: 0.6, dusk: 0.8, night: 1 };
/** Contraste d'une tache de soleil dans une salle, pour un œil habitué à la pénombre. */
const SUN_PATCH = 2.4;
const CEILING_GLOW: Record<string, number> = { night: 0.1, dusk: 0.1 };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Jour disponible dehors, de 0 (nuit noire) à 1 (plein soleil). */
function outdoorLevel(lighting: Pick<ScenicLightSettings, 'preset' | 'keyIntensity'>): number {
  return lighting.preset === 'night' ? clamp01(lighting.keyIntensity * 0.07) : clamp01(lighting.keyIntensity / 3.2);
}

/** Part du jour qui arrive dans la salle : toiture plus fenêtres. */
export function indoorDaylight(cover: Pick<RoomCover, 'roofShare' | 'daylight'>): number {
  return clamp01(cover.roofShare * 2 + (1 - Math.exp(-6 * cover.daylight.ratio)));
}

export function resolveLightRig(
  lighting: ScenicLightSettings,
  cover: RoomCover,
  lamps: LampSummary,
  place: LightPlace,
): LightRig {
  const [sx, sy, sz] = lighting.sunPosition;
  const night = lighting.preset === 'night';
  const dusk = lighting.preset === 'dusk';
  const open: LightRig = {
    ambient: { intensity: lighting.ambient, color: night ? '#5a6f9f' : dusk ? '#fff0e2' : '#ffffff' },
    hemi: { intensity: lighting.hemiIntensity, sky: lighting.hemiSky, ground: lighting.hemiGround },
    key: { intensity: lighting.keyIntensity, color: lighting.keyColor, position: [sx, sy, sz], source: 'sky' },
    fill: {
      intensity: night ? 0 : lighting.fillIntensity,
      color: lighting.fillColor,
      position: dusk ? [-sx * 0.2, 5, -sz * 0.4] : [-sx * 0.5, Math.max(5, sy * 0.25), -sz * 0.5],
    },
    bounce: { intensity: night ? 0 : lighting.bounceIntensity, color: lighting.bounceColor, position: [sx * 0.15, 0.8, sz * 0.15] },
    lampPower: lighting.showSky ? LAMPS_UNDER_SKY[lighting.preset] ?? 1 : 1,
    environment: 1,
    ceilingGlow: CEILING_GLOW[lighting.preset] ?? (lighting.stageLight && lighting.keyIntensity < 1.5 ? 0.12 : 0.36),
  };

  // Ambiances de salle fermée : la lumière principale est celle du plafond, jamais du soleil.
  if (!lighting.showSky) {
    if (!cover.walled && !cover.covered) return open;
    const share = lamps.placed ? 0.35 + 0.35 * clamp01(lamps.level / 1.2) : 0.95;
    return {
      ...open,
      key: {
        intensity: lighting.keyIntensity * share,
        color: lamps.placed ? mixHex(lighting.keyColor, lamps.color, 0.35) : lighting.keyColor,
        position: [sx * 0.7, sy, sz * 0.7],
        source: 'lamps',
      },
      // Les spots encastrés sont déjà dans la lumière principale : pas de double compte.
      lampPower: lamps.placed ? 1 : 0,
    };
  }

  if (place === 'open') return open;

  // Dehors devant une salle couverte : le soleil s'arrête au toit, le ciel n'éclaire plus l'intérieur.
  if (place === 'outside') {
    return {
      ...open,
      key: { ...open.key, blocked: true },
      ambient: { ...open.ambient, intensity: open.ambient.intensity * 0.7 },
      hemi: { ...open.hemi, intensity: open.hemi.intensity * 0.6 },
      fill: { ...open.fill, intensity: open.fill.intensity * 0.45 },
      bounce: { ...open.bounce, intensity: open.bounce.intensity * 0.5 },
      environment: 0.75,
      lampPower: 1,
    };
  }

  // L'œil s'habitue à la salle : l'exposition d'une vue en plein soleil rendrait une salle aveugle
  // plus sombre de jour que de nuit. Avec de grandes fenêtres, il reste réglé sur le jour.
  const windows = outdoorLevel(lighting) * indoorDaylight(cover);
  const eye = 1 + (Math.max(1, Math.min(1.6, 1.7 / lighting.exposure)) - 1) * (1 - windows);
  const day = windows * eye;
  const lit = Math.min(1.6, lamps.level) * eye * (1 - 0.5 * windows);
  const sunIn = !night && sunReaches(cover.daylight, lighting.sunPosition);
  const side = cover.daylight.from;
  // La lumière d'une salle prend la couleur de ce qui l'éclaire : ciel aux fenêtres, ampoules le soir.
  const warm = lit / (lit + day * 2.2 + 0.05);
  const sky = mixHex(mixHex(lighting.hemiSky, '#ffffff', 0.35), lamps.color, warm * 0.8);
  return {
    // Les murs clairs renvoient les lampes de tous les côtés : sans cela, les visages restent dans l'ombre.
    ambient: { intensity: (night ? 0.05 : 0.1) * eye + 0.15 * day + (night ? 0.5 : 0.25) * lit, color: sky },
    hemi: {
      intensity: (night ? 0.12 : 0.22 * eye) + (sunIn ? 0.75 : 1.15) * day + 0.75 * lit,
      sky,
      ground: mixHex(lighting.hemiGround, '#b8a58c', 0.5),
    },
    key: sunIn
      // Une tache de soleil est bien plus vive que la salle autour d'elle.
      ? { ...open.key, intensity: open.key.intensity * SUN_PATCH, blocked: true }
      : { intensity: 1.05 * Math.min(1.4 * eye, lit), color: lamps.color, position: [6, 20, 4], source: 'lamps' },
    // Le jour des fenêtres vient de leur côté ; sous une toile, il tombe d'en haut.
    fill: {
      intensity: (sunIn ? 0.7 : 1.1) * day,
      color: mixHex(lighting.hemiSky, '#ffffff', 0.5),
      position: side && cover.roofShare < 0.2 ? [side.x * 10, 4, side.z * 10] : [3, 10, 4],
    },
    bounce: { intensity: 0.1 + 0.2 * day + 0.2 * lit, color: mixHex(lighting.bounceColor, lamps.color, warm * 0.5), position: open.bounce.position },
    // Les lampes pâlissent quand le jour entre à flots.
    lampPower: 1.2 * eye * (1 - 0.5 * windows),
    environment: clamp01(0.3 + 0.5 * day + 0.2 * Math.min(1, lit)),
    ceilingGlow: (night ? 0.5 : 1) * (0.08 + 0.2 * day + 0.16 * Math.min(1, lit)),
  };
}

/** Passage progressif d'un éclairage à l'autre (k de 0 à 1). */
export function blendLightRigs(a: LightRig, b: LightRig, k: number): LightRig {
  const mix = (x: number, y: number) => x + (y - x) * k;
  const lamp = (x: DirectionalSetting, y: DirectionalSetting): DirectionalSetting => ({
    intensity: mix(x.intensity, y.intensity),
    color: mixHex(x.color, y.color, k),
    position: x.position.map((v, i) => mix(v, y.position[i])) as Vec3,
  });
  const same = a.key.source === b.key.source && Boolean(a.key.blocked) === Boolean(b.key.blocked)
    && a.key.position.every((v, i) => Math.abs(v - b.key.position[i]) < 1e-6);
  // Une autre lumière, d'une autre direction : l'ancienne s'éteint, puis la nouvelle s'allume.
  const key = same
    ? { ...b.key, intensity: mix(a.key.intensity, b.key.intensity), color: mixHex(a.key.color, b.key.color, k) }
    : k < 0.5
      ? { ...a.key, intensity: a.key.intensity * (1 - 2 * k) }
      : { ...b.key, intensity: b.key.intensity * (2 * k - 1) };
  return {
    ambient: { intensity: mix(a.ambient.intensity, b.ambient.intensity), color: mixHex(a.ambient.color, b.ambient.color, k) },
    hemi: {
      intensity: mix(a.hemi.intensity, b.hemi.intensity),
      sky: mixHex(a.hemi.sky, b.hemi.sky, k),
      ground: mixHex(a.hemi.ground, b.hemi.ground, k),
    },
    key,
    fill: lamp(a.fill, b.fill),
    bounce: lamp(a.bounce, b.bounce),
    lampPower: mix(a.lampPower, b.lampPower),
    environment: mix(a.environment, b.environment),
    ceilingGlow: mix(a.ceilingGlow, b.ceilingGlow),
  };
}
