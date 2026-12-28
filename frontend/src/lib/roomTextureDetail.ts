/**
 * Versions 2048 px des grandes surfaces (sols et murs) : `x.jpg` → `x-2k.webp`.
 *
 * Même dessin et mêmes teintes que les fichiers 1024 px, avec le détail fin en plus
 * (scripts/textures/photo_surfaces.py et generate_hd.py). Seules les matières posées à 1,6 m ou plus par
 * répétition en ont une : les autres sont déjà assez fines à hauteur d'œil.
 */

/** Une entrée par fichier `-2k.webp` de public/floors/gen (vérifié par le test). */
export const HD_TEXTURES: ReadonlySet<string> = new Set([
  'parquet-oak-herringbone', 'oak-planks', 'wood-rustic', 'wood-blonde', 'wood-charcoal',
  'herringbone-honey', 'herringbone-grey', 'herringbone-greige',
  'parquet-chevron-oak', 'parquet-versailles', 'parquet-mosaic', 'deck-ipe',
  'marble-veined', 'marble-calacatta', 'marble-gold-shard', 'marble-checker', 'epoxy-grey',
  'terrazzo-classic', 'terrazzo-venetian', 'concrete', 'concrete-polished',
  'travertine', 'limestone-slabs', 'stone-tile', 'flagstone', 'brick-pavers', 'pavers-fan',
  'carpet-navy', 'carpet-red', 'carpet-neutral',
  'sand', 'dirt',
  'wall-plaster', 'wall-limewash', 'wall-tadelakt', 'wall-concrete', 'wall-stone', 'wall-slate',
  'wall-cladding', 'wall-brick', 'wall-brick-painted', 'wall-board-concrete', 'wall-corrugated',
]);

/**
 * Fichier 2048 px d'une texture générée (couleur ou relief), ou null si elle n'en a pas.
 * La rugosité reste en 512 px : ses variations sont larges.
 */
export function hdTextureUrl(url: string): string | null {
  const match = /^\/floors\/gen\/(.+?)(-normal)?\.jpg$/.exec(url);
  if (!match || !HD_TEXTURES.has(match[1])) return null;
  return `/floors/gen/${match[1]}-2k${match[2] ?? ''}.webp`;
}

/**
 * Le 2048 px prend environ quatre fois plus de mémoire graphique : réservé aux ordinateurs,
 * hors brouillon. Téléphones et tablettes gardent les fichiers 1024 px.
 */
export function wantsHdTextures(options: { quality: 'draft' | 'standard' | 'showcase'; touchScreen: boolean; smallScreen: boolean }): boolean {
  return options.quality !== 'draft' && !options.touchScreen && !options.smallScreen;
}
