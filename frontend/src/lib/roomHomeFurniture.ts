/**
 * Mobilier résidentiel (appartement témoin, suite, loge, chambre d’hôtel…) :
 * un seul type d’élément `homeFurniture`, décliné en styles. Dimensions
 * réelles en mètres ; la face « usage » regarde +Z (vers le bas du plan).
 *
 * Module pur, sans dépendance, pour pouvoir être testé avec `node --test`.
 */

export type HomeFurnitureStyle =
  | 'bed'
  | 'lowBed'
  | 'wardrobe'
  | 'closet'
  | 'clothesRack'
  | 'dresser'
  | 'luggage'
  | 'tvUnit'
  | 'kitchenIsland'
  | 'kitchenRun'
  | 'bathtub'
  | 'bathtubBuiltIn'
  | 'clawfootTub'
  | 'vanity'
  | 'handWash'
  | 'toilet'
  | 'shower'
  | 'towelRail'
  | 'armchair'
  | 'coffeeTable'
  | 'coffeeTableSquare'
  | 'plasticTable'
  | 'nightstand'
  | 'desk'
  | 'rug';

/** Finition de la robinetterie et des métaux de salle de bain. */
export type HomeMetalFinish = 'chrome' | 'brass' | 'black';

export const HOME_METAL_FINISH_LABELS: Record<HomeMetalFinish, string> = {
  chrome: 'Chrome poli',
  brass: 'Laiton brossé',
  black: 'Noir mat',
};

export function isHomeMetalFinish(value: unknown): value is HomeMetalFinish {
  return value === 'chrome' || value === 'brass' || value === 'black';
}

export type HomeFurnitureGroup = 'bedroom' | 'living' | 'kitchen' | 'bathroom';

export interface HomeFurnitureMeta {
  label: string;
  hint: string;
  group: HomeFurnitureGroup;
  widthM: number;
  depthM: number;
  heightM: number;
  /** Teinte dominante (bois clair par défaut, comme une maquette d’architecte). */
  color: string;
}

export const HOME_FURNITURE_META: Record<HomeFurnitureStyle, HomeFurnitureMeta> = {
  bed: { label: 'Lit double', hint: 'Lit 160 × 200 avec tête de lit capitonnée et linge.', group: 'bedroom', widthM: 1.8, depthM: 2.15, heightM: 1.05, color: '#d8b98c' },
  lowBed: { label: 'Lit bas sur palettes', hint: 'Matelas posé sur des palettes de bois, sans tête de lit.', group: 'bedroom', widthM: 1.4, depthM: 2, heightM: 0.55, color: '#d9cdb8' },
  nightstand: { label: 'Chevet', hint: 'Petit chevet bois avec lampe.', group: 'bedroom', widthM: 0.5, depthM: 0.42, heightM: 0.75, color: '#c9a273' },
  wardrobe: { label: 'Dressing ouvert', hint: 'Penderie bois avec vêtements suspendus et étagères.', group: 'bedroom', widthM: 2.4, depthM: 0.62, heightM: 2.3, color: '#c9a273' },
  closet: { label: 'Armoire', hint: 'Armoire fermée à portes battantes.', group: 'bedroom', widthM: 1.5, depthM: 0.6, heightM: 2.1, color: '#c9a273' },
  clothesRack: { label: 'Portant à vêtements', hint: 'Portant métallique avec chemises sur cintres.', group: 'bedroom', widthM: 1.2, depthM: 0.5, heightM: 1.65, color: '#2b2c30' },
  dresser: { label: 'Commode', hint: 'Commode à tiroirs.', group: 'bedroom', widthM: 1, depthM: 0.48, heightM: 0.85, color: '#c9a273' },
  luggage: { label: 'Valises et sacs', hint: 'Valises debout, sac de voyage et carton empilés.', group: 'bedroom', widthM: 1.1, depthM: 0.55, heightM: 0.85, color: '#33475b' },
  desk: { label: 'Bureau', hint: 'Plateau bois, chaise et lampe.', group: 'bedroom', widthM: 1.4, depthM: 0.7, heightM: 0.76, color: '#c9a273' },
  tvUnit: { label: 'Mur TV', hint: 'Meuble bas bois et écran plat mural.', group: 'living', widthM: 2.6, depthM: 0.45, heightM: 1.6, color: '#c9a273' },
  armchair: { label: 'Fauteuil', hint: 'Fauteuil enveloppant en bouclette.', group: 'living', widthM: 0.85, depthM: 0.85, heightM: 0.8, color: '#e8dcc6' },
  coffeeTable: { label: 'Table basse', hint: 'Table basse ronde en bois.', group: 'living', widthM: 1, depthM: 1, heightM: 0.4, color: '#c9a273' },
  coffeeTableSquare: { label: 'Table basse carrée', hint: 'Table basse de lounge : cadre bois et plateau sombre encastré.', group: 'living', widthM: 1, depthM: 1, heightM: 0.45, color: '#b07a48' },
  plasticTable: { label: 'Table de jardin en plastique', hint: 'Table carrée en plastique moulé, pieds évasés.', group: 'living', widthM: 0.8, depthM: 0.8, heightM: 0.72, color: '#22b5a5' },
  rug: { label: 'Tapis', hint: 'Grand tapis tissé sous le salon.', group: 'living', widthM: 2.8, depthM: 2, heightM: 0.02, color: '#e9e0cf' },
  kitchenIsland: { label: 'Îlot de cuisine', hint: 'Îlot plan de travail pierre avec tabourets.', group: 'kitchen', widthM: 2.4, depthM: 1, heightM: 0.92, color: '#d8b98c' },
  kitchenRun: { label: 'Cuisine linéaire', hint: 'Meubles bas et hauts, évier, plaque et four.', group: 'kitchen', widthM: 3.6, depthM: 0.65, heightM: 2.2, color: '#d8b98c' },
  bathtub: { label: 'Baignoire îlot', hint: 'Baignoire ovale creuse posée au sol, avec mitigeur sur pied.', group: 'bathroom', widthM: 1.7, depthM: 0.8, heightM: 0.6, color: '#f4f1ea' },
  bathtubBuiltIn: { label: 'Baignoire encastrée', hint: 'Cuve ovale creuse dans un coffrage avec tablier.', group: 'bathroom', widthM: 1.7, depthM: 0.75, heightM: 0.56, color: '#f4f1ea' },
  clawfootTub: { label: 'Baignoire sur pieds', hint: 'Baignoire rétro laquée sur pieds griffes, robinet col de cygne.', group: 'bathroom', widthM: 1.65, depthM: 0.75, heightM: 0.75, color: '#1f3a4d' },
  vanity: { label: 'Meuble vasque', hint: 'Plan bois, vasque à poser creuse et miroir.', group: 'bathroom', widthM: 1.2, depthM: 0.5, heightM: 1.8, color: '#c9a273' },
  handWash: { label: 'Lave-mains', hint: 'Seau à robinet sur trépied et cuvette, à l’entrée d’un restaurant ou d’une terrasse.', group: 'bathroom', widthM: 0.5, depthM: 0.5, heightM: 1.15, color: '#6b7075' },
  toilet: { label: 'WC', hint: 'WC au sol avec réservoir et abattant.', group: 'bathroom', widthM: 0.38, depthM: 0.65, heightM: 0.8, color: '#f8f6f1' },
  shower: { label: 'Douche à l’italienne', hint: 'Receveur extra-plat, paroi vitrée, pomme de pluie et mitigeur.', group: 'bathroom', widthM: 1.2, depthM: 0.9, heightM: 2.1, color: '#d9d4cb' },
  towelRail: { label: 'Sèche-serviettes', hint: 'Échelle murale avec serviette pliée.', group: 'bathroom', widthM: 0.5, depthM: 0.15, heightM: 1.35, color: '#e8dcc6' },
};

export const HOME_FURNITURE_ORDER: HomeFurnitureStyle[] = [
  'bed', 'lowBed', 'nightstand', 'wardrobe', 'closet', 'clothesRack', 'dresser', 'luggage', 'desk',
  'tvUnit', 'armchair', 'coffeeTable', 'coffeeTableSquare', 'plasticTable', 'rug',
  'kitchenIsland', 'kitchenRun',
  'bathtub', 'bathtubBuiltIn', 'clawfootTub', 'vanity', 'handWash', 'toilet', 'shower', 'towelRail',
];

export const HOME_FURNITURE_GROUP_LABELS: Record<HomeFurnitureGroup, string> = {
  bedroom: 'Chambre',
  living: 'Séjour',
  kitchen: 'Cuisine',
  bathroom: 'Salle de bain',
};

export function isHomeFurnitureStyle(value: unknown): value is HomeFurnitureStyle {
  return typeof value === 'string' && value in HOME_FURNITURE_META;
}

/** Empreinte en % du plan pour un style donné (dimensions réelles). */
export function homeFurnitureFootprintPct(style: HomeFurnitureStyle, widthM: number, depthM: number) {
  const meta = HOME_FURNITURE_META[style];
  const clampPct = (v: number) => Math.max(1, Math.min(90, v));
  return {
    w: clampPct((meta.widthM / Math.max(1, widthM)) * 100),
    h: clampPct((meta.depthM / Math.max(1, depthM)) * 100),
  };
}

/** Meubles dont le dos est un petit côté (tête de lit, réservoir) ; les autres s’adossent par leur long côté. */
const END_ON_STYLES = new Set<HomeFurnitureStyle>(['bed', 'lowBed', 'toilet']);
/** Au-delà, le meuble n’est adossé à rien : l’orientation donnée compte davantage que le mur. */
const BACKED_M = 0.8;

/** Angle de l’éditeur pour un avant tourné vers ce côté du plan. */
const FACING_DEG = { bottom: 0, right: 90, top: 180, left: 270 } as const;

type PlanBox = { x: number; y: number; w: number; h: number };

/**
 * Meuble vu sur une photo ou une vidéo : l’emprise est droite sur le plan, il reste à trouver son dos.
 * C’est le côté le plus proche d’un mur, tête de lit comprise. Renvoie la taille locale et l’angle.
 */
export function orientHomeFurniture(
  style: HomeFurnitureStyle,
  box: PlanBox,
  canvas: { widthM: number; heightM: number },
  rotation?: number,
  faces?: 'top' | 'right' | 'bottom' | 'left',
): PlanBox & { rotation: number } {
  const given = rotation == null || !Number.isFinite(rotation) ? null : ((rotation % 360) + 360) % 360;
  const quarter = given == null ? null : Math.round(given / 90) * 90;
  // Meuble vraiment de biais : l’angle lu fait foi.
  if (given != null && Math.abs(given - quarter!) > 5) return { ...box, rotation: Math.round(given) };
  const wM = (box.w / 100) * canvas.widthM;
  const hM = (box.h / 100) * canvas.heightM;
  const gaps = [
    { angle: 0, gap: (box.y / 100) * canvas.heightM },
    { angle: 90, gap: (box.x / 100) * canvas.widthM },
    { angle: 180, gap: ((100 - box.y - box.h) / 100) * canvas.heightM },
    { angle: 270, gap: ((100 - box.x - box.w) / 100) * canvas.widthM },
  ];
  const ratio = Math.max(wM, hM) / Math.max(0.01, Math.min(wM, hM));
  // Dos en haut ou en bas du plan : le meuble est large, sauf un lit, qui est alors long.
  const upright = END_ON_STYLES.has(style) ? hM >= wM : wM >= hM;
  const fits = ratio < 1.15 ? gaps : gaps.filter(({ angle }) => (angle % 180 === 0) === upright);
  const nearest = [...fits].sort((a, b) => a.gap - b.gap)[0];
  // Côté vu par l’IA : gardé, sauf si l’avant du meuble donnait dans le mur qui le touche.
  const seen = faces ? fits.find(({ angle }) => angle === FACING_DEG[faces]) : undefined;
  const front = seen ? gaps.find(({ angle }) => angle === (seen.angle + 180) % 360)!.gap : 0;
  const hinted = fits.find(({ angle }) => angle === (quarter ?? -1) % 360);
  const angle = seen && (front >= 0.3 || seen.gap <= front + 0.3)
    ? seen.angle
    : hinted && nearest.gap > BACKED_M ? hinted.angle : nearest.angle;
  if (angle % 180 === 0) return { ...box, rotation: angle };
  const w = (hM / canvas.widthM) * 100;
  const h = (wM / canvas.heightM) * 100;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h, rotation: angle };
}
