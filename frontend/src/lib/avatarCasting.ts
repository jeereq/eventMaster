/**
 * Quel corps, quelle tenue, quelle tête et quelle posture pour chaque invité simulé.
 * Module pur et déterministe : le même invité garde toujours le même visage.
 */
import { AVATAR_CLIPS, CLIPS_BY_SITUATION, type AvatarClipId } from './avatarPoses.ts';
import type { SimulatedGuest } from './roomGuestSimulation.ts';

export type AvatarBody = 'f-robe' | 'f-evasee' | 'f-tunique' | 'f-tailleur' | 'f-boubou' | 'm-costume' | 'm-smoking' | 'm-boubou';
export type AvatarHead =
  | 'f-naturel' | 'f-afro' | 'f-carre' | 'f-long' | 'f-chignon' | 'f-tresses' | 'f-foulard'
  | 'm-ras' | 'm-barbe' | 'm-boucles' | 'm-mur' | 'm-ancien' | 'm-toque';

export interface AvatarCasting {
  body: AvatarBody;
  head: AvatarHead;
  clip: AvatarClipId;
  /** Décalage dans la boucle (0 à 1) : les voisins ne bougent pas ensemble. */
  phase: number;
  /** Teintes : peau, tenue, bas, accent (cravate, broderie, chaussures de femme). */
  bodyTints: [string, string, string, string];
  /** Teintes : peau, cheveux, foulard ou toque, bijoux. */
  headTints: [string, string, string, string];
  /** Gabarit (0 à 1, 0,5 = moyen) : largeur du visage, mâchoire, corpulence. */
  build: [number, number, number];
  /** Ses lèvres bougent. */
  talking: boolean;
}

/** Trait stable d'un invité (0 à 1), indépendant des autres traits. */
export function guestTrait(id: string, k: number): number {
  let h = 2166136261 ^ Math.imul(k + 1, 0x9e3779b1);
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];

const TIES = ['#7a1f2b', '#1f2a44', '#c8a24a', '#b8b8c0', '#0f5c4d', '#5b2a86', '#a63d2f', '#2f3e57'] as const;
const EMBROIDERY = ['#d4af37', '#f1ead6', '#c8a24a', '#e6d3a1'] as const;
const HEELS = ['#141216', '#c8a24a', '#d9c2a3', '#7a1f2b', '#b8b8c0', '#f1ead6'] as const;
/** Seconde teinte des pagnes : toujours bien visible sur la première. */
const PRINT_LIGHT = ['#f4e3b2', '#ffd166', '#f4f1de', '#f2a65a'] as const;
const PRINT_DARK = ['#3b1d4f', '#7a1f2b', '#12394a', '#5a2a12', '#0f4a3c'] as const;

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/** Postures où l'on parle à son voisin. */
const TALKING: ReadonlySet<AvatarClipId> = new Set(['talk', 'talk2', 'chat']);

export function castGuest(g: SimulatedGuest): AvatarCasting {
  const t = (k: number) => guestTrait(g.id, k);
  const female = g.sex === 'female';
  let body: AvatarBody;
  let accent: string;
  if (female) {
    if (g.style === 'suit') {
      body = 'f-tailleur';
      accent = pick(PRINT_LIGHT, t(1));
    } else if (g.style === 'boubou') {
      body = t(2) < 0.72 ? 'f-boubou' : 'f-tunique';
      accent = pick(luminance(g.outfit) > 0.55 ? PRINT_DARK : PRINT_LIGHT, t(1));
    } else {
      const r = t(2);
      body = r < 0.42 ? 'f-robe' : r < 0.74 ? 'f-evasee' : 'f-tunique';
      accent = body === 'f-robe' ? pick(HEELS, t(1)) : pick(luminance(g.outfit) > 0.55 ? PRINT_DARK : PRINT_LIGHT, t(1));
    }
  } else if (g.style === 'boubou') {
    body = 'm-boubou';
    accent = luminance(g.outfit) > 0.75 ? '#c8a24a' : pick(EMBROIDERY, t(1));
  } else {
    body = t(2) < 0.66 ? 'm-costume' : 'm-smoking';
    accent = body === 'm-smoking' ? pick(['#141216', '#141216', '#7a1f2b'], t(1)) : pick(TIES, t(1));
  }

  let head: AvatarHead;
  if (female) {
    head = g.headwrap ? 'f-foulard' : pick(['f-carre', 'f-naturel', 'f-tresses', 'f-long', 'f-chignon', 'f-afro'] as const, t(3));
  } else if (g.style === 'boubou' && !g.photoUrl && t(4) < 0.55) {
    head = 'm-toque';
  } else {
    const r = t(3);
    head = r < 0.3 ? 'm-ras' : r < 0.54 ? 'm-barbe' : r < 0.72 ? 'm-boucles' : r < 0.9 ? 'm-mur' : 'm-ancien';
  }
  const hair = head === 'm-ancien' ? '#a3a09b' : g.hair;

  const situation = g.pose === 'seated' ? (g.atTable ? 'seatedAtTable' : 'seated') : g.pose;
  const clip = pick(CLIPS_BY_SITUATION[situation], t(5));
  return {
    body,
    head,
    clip,
    phase: g.phase / (Math.PI * 2) - Math.floor(g.phase / (Math.PI * 2)),
    bodyTints: [g.skin, g.outfit, g.bottom, accent],
    headTints: [g.skin, hair, g.headwrap ?? g.outfit, t(6) < 0.7 ? '#d4af37' : '#d8d8de'],
    // Une photo garde les proportions du visage de la personne, et ses lèvres restent closes.
    build: g.photoUrl ? [0.5, 0.5, t(9)] : [t(7), t(8), t(9)],
    talking: !g.photoUrl && TALKING.has(clip),
  };
}

/** Instant (0 à 1) dans la boucle d'un invité, pour une horloge donnée en secondes. */
export function clipMoment(casting: Pick<AvatarCasting, 'clip' | 'phase'>, seconds: number): number {
  const clip = AVATAR_CLIPS.find((c) => c.id === casting.clip)!;
  const u = casting.phase + seconds / clip.seconds;
  return u - Math.floor(u);
}
