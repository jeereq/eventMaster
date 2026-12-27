/**
 * Modèles de salles de la vitrine 2D / 3D (/plans-3d et tableau de bord Super Admin) :
 * catégories, chiffres clés d’un modèle, recherche, filtres et ordre d’affichage.
 *
 * Module pur, testé avec `node --test`.
 */

import { loungeSeats, type SeatFixture } from './roomLoungeSeats.ts';

export type ShowcaseCategoryId = 'wedding' | 'banquet' | 'pro' | 'cocktail' | 'outdoor' | 'residence' | 'other';

export const SHOWCASE_CATEGORIES: { id: ShowcaseCategoryId; label: string; long: string }[] = [
  { id: 'wedding', label: 'Mariages', long: 'Mariages & Fêtes' },
  { id: 'banquet', label: 'Banquets', long: 'Banquets & Réceptions' },
  { id: 'pro', label: 'Entreprise', long: 'Conférences & Entreprise' },
  { id: 'cocktail', label: 'Cocktails', long: 'Cocktails & Debout' },
  { id: 'outdoor', label: 'Plein air', long: 'Plein air & Jardins' },
  { id: 'residence', label: 'Résidences', long: 'Résidences & Appartements' },
  { id: 'other', label: 'Autres', long: 'Autre agencement' },
];

export function showcaseCategoryLabel(id: string | undefined, long = false): string {
  const found = SHOWCASE_CATEGORIES.find((c) => c.id === id);
  if (!found) return long ? 'Autre agencement' : 'Autres';
  return long ? found.long : found.label;
}

const OUTLINE_LABELS: Record<string, string> = {
  rectangle: 'Rectangulaire',
  square: 'Carrée',
  circle: 'Circulaire',
  ellipse: 'Ovale',
  octagon: 'Octogonale',
  lShape: 'En L',
  uShape: 'En U',
  tShape: 'En T',
};

export function outlineShapeLabel(shape: string | undefined): string {
  return OUTLINE_LABELS[shape ?? ''] ?? 'Rectangulaire';
}

/** Ce qu’il faut d’un modèle pour l’afficher, le chercher et le classer. */
export interface ShowcasePlanLike {
  id?: string;
  name: string;
  label?: string;
  category?: string;
  description?: string;
  outlineShape?: string;
  isPublished?: boolean;
  order?: number;
  updatedAt?: string;
  blueprint?: {
    canvas?: { widthM?: number; heightM?: number };
    roomOutline?: { shape?: string };
    furniture?: Array<{ kind?: string; capacity?: number; seatCount?: number; hiddenSeatIndices?: number[] }>;
    fixtures?: SeatFixture[];
  } | null;
}

export interface ShowcasePlanFacts {
  seats: number;
  tables: number;
  rows: number;
  widthM: number;
  heightM: number;
  areaM2: number;
  shape: string;
  shapeLabel: string;
}

/** Places assises (tables, rangées, chaises isolées, fauteuils et canapés), comme `calculateBlueprintCapacity`. */
export function showcasePlanFacts(plan: ShowcasePlanLike): ShowcasePlanFacts {
  const bp = plan.blueprint;
  let seats = loungeSeats(bp);
  let tables = 0;
  let rows = 0;
  for (const item of bp?.furniture ?? []) {
    if (item.kind === 'table') {
      tables += 1;
      seats += Math.max(0, (item.capacity ?? 0) - (item.hiddenSeatIndices?.length ?? 0));
    } else if (item.kind === 'row') {
      rows += 1;
      seats += Math.max(0, item.seatCount ?? 0);
    } else if (item.kind === 'chair') {
      seats += 1;
    }
  }
  const widthM = Math.round((bp?.canvas?.widthM ?? 0) * 10) / 10;
  const heightM = Math.round((bp?.canvas?.heightM ?? 0) * 10) / 10;
  const shape = bp?.roomOutline?.shape ?? plan.outlineShape ?? 'rectangle';
  return {
    seats,
    tables,
    rows,
    widthM,
    heightM,
    areaM2: Math.round(widthM * heightM),
    shape,
    shapeLabel: outlineShapeLabel(shape),
  };
}

export type CapacityBucket = 'all' | 'small' | 'medium' | 'large';

export const CAPACITY_BUCKETS: { id: CapacityBucket; label: string }[] = [
  { id: 'all', label: 'Toutes tailles' },
  { id: 'small', label: 'Moins de 50' },
  { id: 'medium', label: '50 à 150' },
  { id: 'large', label: 'Plus de 150' },
];

export function matchesCapacity(seats: number, bucket: CapacityBucket): boolean {
  switch (bucket) {
    case 'all':
      return true;
    case 'small':
      return seats < 50;
    case 'medium':
      return seats >= 50 && seats <= 150;
    case 'large':
      return seats > 150;
  }
}

/** Minuscules sans accents, pour chercher « fete » et trouver « Fête ». */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export type PublicationFilter = 'all' | 'published' | 'hidden';

export interface ShowcaseFilter {
  query?: string;
  category?: string;
  capacity?: CapacityBucket;
  publication?: PublicationFilter;
}

export function sortShowcasePlans<T extends ShowcasePlanLike>(plans: T[]): T[] {
  return [...plans].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function filterShowcasePlans<T extends ShowcasePlanLike>(plans: T[], filter: ShowcaseFilter): T[] {
  const words = normalizeSearch(filter.query ?? '').split(/\s+/).filter(Boolean);
  return plans.filter((plan) => {
    if (filter.category && filter.category !== 'all' && (plan.category || 'other') !== filter.category) return false;
    if (filter.publication === 'published' && plan.isPublished === false) return false;
    if (filter.publication === 'hidden' && plan.isPublished !== false) return false;
    if (filter.capacity && filter.capacity !== 'all' && !matchesCapacity(showcasePlanFacts(plan).seats, filter.capacity)) return false;
    if (words.length === 0) return true;
    const haystack = normalizeSearch(
      [plan.name, plan.label, plan.description, showcaseCategoryLabel(plan.category, true)].filter(Boolean).join(' '),
    );
    return words.every((w) => haystack.includes(w));
  });
}

/** Nombre de modèles par catégorie (clé `all` : total). */
export function countByCategory(plans: ShowcasePlanLike[]): Record<string, number> {
  const counts: Record<string, number> = { all: plans.length };
  for (const plan of plans) {
    const key = plan.category || 'other';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Déplace un modèle d’un cran et renumérote l’ordre (1, 2, 3…). */
export function moveShowcasePlan<T extends ShowcasePlanLike>(plans: T[], id: string, direction: -1 | 1): T[] {
  const sorted = sortShowcasePlans(plans);
  const index = sorted.findIndex((p) => p.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= sorted.length) return sorted;
  const copy = [...sorted];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy.map((p, i) => ({ ...p, order: i + 1 }));
}

/** Nom libre pour une copie : « Banquet (copie) », puis « Banquet (copie 2) »… */
export function copyName(name: string, existing: string[]): string {
  const base = name.replace(/\s*\(copie(?: \d+)?\)$/, '');
  const taken = new Set(existing.map((n) => n.trim()));
  let candidate = `${base} (copie)`;
  let n = 2;
  while (taken.has(candidate)) {
    candidate = `${base} (copie ${n})`;
    n += 1;
  }
  return candidate;
}
