/**
 * Teinte de l'onglet Cinéma tirée de l'affiche du film présenté : la couleur dominante
 * de l'affiche, ramenée à un ton profond (fonds en dégradé) et à un ton moyen (boutons).
 * Module sans React ni navigateur pour les calculs, testé par cinemaTint.test.ts.
 */

export interface CinemaTint {
  /** Ton profond pour les fonds en dégradé (texte clair lisible dessus). */
  tint: string;
  /** Ton moyen pour les boutons pleins à texte blanc (contraste 4,5:1 visé). */
  accent: string;
}

/** Affiche sans couleur marquée : gris froid. */
export const NEUTRAL_TINT: CinemaTint = { tint: 'hsl(225 10% 15%)', accent: 'hsl(225 12% 34%)' };

/** Teinte par défaut, quand l'affiche manque ou ne se lit pas : rouge velours. */
export const DEFAULT_CINEMA_TINT: CinemaTint = { tint: 'hsl(350 62% 16%)', accent: 'hsl(350 62% 32%)' };

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

/**
 * Couleur dominante d'une image à partir de ses pixels RGBA : moyenne des teintes pondérée par la
 * saturation, pour que le rouge d'un titre l'emporte sur le blanc du fond. Une affiche surtout grise
 * prend la couleur de ses rares zones colorées (le vert d'une capuche sur un masque d'acier) ;
 * seule une affiche vraiment en noir et blanc reçoit le gris froid. Renvoie null sans pixel lisible.
 */
export function tintFromPixels(data: ArrayLike<number>): CinemaTint | null {
  let x = 0;
  let y = 0;
  let weight = 0;
  let satSum = 0;
  let count = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    count += 1;
    // Les pixels très clairs ou très sombres disent peu de la couleur de l'affiche.
    // Saturation au carré : les zones franchement colorées comptent bien plus que les reflets ternes.
    const w = s * s * (1 - Math.abs(2 * l - 1));
    if (w <= 0) continue;
    const rad = (h * Math.PI) / 180;
    x += Math.cos(rad) * w;
    y += Math.sin(rad) * w;
    weight += w;
    satSum += s * w;
  }
  if (count === 0) return null;
  if (weight < count * 0.002) {
    // Affiche en noir et blanc : gris froid, accordé aux gris neutres de l'onglet Cinéma.
    return NEUTRAL_TINT;
  }
  const hue = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
  const sat = Math.round(Math.min(68, Math.max(30, (satSum / weight) * 85)));
  return { tint: `hsl(${hue} ${sat}% 16%)`, accent: `hsl(${hue} ${sat}% ${accentLightness(hue)}%)` };
}

/** Les jaunes et verts sont plus lumineux à clarté égale : on les fonce davantage sous un texte blanc. */
function accentLightness(hue: number): number {
  return hue >= 40 && hue <= 170 ? 26 : 32;
}
