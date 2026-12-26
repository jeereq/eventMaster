/** Place prise par la barre de commandes de la vue 3D selon la largeur de la scène. */
export type SceneBarLayout = {
  /** stacked : icône au-dessus du nom ; row : icône à côté du nom ; wide : les points de vue sont dépliés. */
  mode: 'stacked' | 'row' | 'wide';
  /** Téléphone : la barre prend toute la largeur et ses menus aussi. */
  full: boolean;
  maxWidth: number | null;
};

const MARGIN = 10;
const GAP = 8;
/** Largeur d'un bouton « icône + nom + flèche » sur une ligne. */
const ROW_CELL = 112;
/** Largeur ajoutée par les points de vue dépliés à la place du menu « Vues ». */
const INLINE_VIEWS = 440;
const PHONE_SCENE = 480;

export function sceneBarLayout({
  width,
  asideWidth = 0,
  cells,
  hasViews,
}: {
  width: number;
  /** Largeur d'une barre déjà posée en haut à droite de la scène. */
  asideWidth?: number;
  cells: number;
  hasViews: boolean;
}): SceneBarLayout {
  const available = width - 2 * MARGIN - (asideWidth > 0 ? asideWidth + GAP : 0);
  const row = cells * ROW_CELL;
  const mode = hasViews && available >= row + INLINE_VIEWS ? 'wide' : available >= row ? 'row' : 'stacked';
  return {
    mode,
    full: mode === 'stacked' && asideWidth === 0 && width < PHONE_SCENE,
    maxWidth: asideWidth > 0 ? available : null,
  };
}
