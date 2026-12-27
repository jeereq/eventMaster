/**
 * Groupes des éléments importés d’une photo ou d’une vidéo.
 * Chaque objet importé est indépendant : cliquer une table ne prend qu’elle. Seules les rangées d’un
 * même gradin restent ensemble, car elles partagent leurs marches et leur garde-corps.
 */

type ImportedItem = {
  id: string;
  kind: string;
  groupId?: string;
  storyId?: string;
  rotation?: number;
  tier?: number;
  elevationM?: number;
  onStand?: boolean;
};

const BANK_PREFIX = 'ai-import-gradin';
/** Imports antérieurs : un seul groupe par type d’objet (« ai-import-table », « ai-import-column »…). */
const KIND_GROUP = /^ai-import-(?!stand-\d|field$|gradin)/;

/** Rangées en gradins, par bloc : même étage et même orientation, première marche au sol comprise. */
export function importedBankGroups(items: readonly ImportedItem[]): Map<string, string> {
  const banks = new Map<string, ImportedItem[]>();
  for (const row of items) {
    if (row.kind !== 'row' || row.onStand) continue;
    const key = `${BANK_PREFIX}-${row.storyId ?? '0'}-${Math.round(row.rotation ?? 0)}`;
    banks.set(key, [...(banks.get(key) ?? []), row]);
  }
  const groups = new Map<string, string>();
  for (const [key, rows] of banks) {
    if (rows.length < 2 || !rows.some((row) => (row.tier ?? 0) > 0 || (row.elevationM ?? 0) > 0.05)) continue;
    rows.forEach((row) => groups.set(row.id, key));
  }
  return groups;
}

const released = new WeakMap<object, unknown>();

/**
 * Défait les groupes par type des salles déjà importées. Rend la même liste quand rien n’est à défaire,
 * et toujours le même résultat pour une même liste (elle est relue à chaque affichage).
 */
export function releaseImportedGroups<T extends { id: string; kind: string; groupId?: string }>(items: T[]): T[] {
  const known = released.get(items);
  if (known) return known as T[];
  const linked = items.filter((item) => item.groupId && KIND_GROUP.test(item.groupId));
  let next = items;
  if (linked.length) {
    const banks = importedBankGroups(linked);
    const ids = new Set(linked.map((item) => item.id));
    next = items.map((item) => (ids.has(item.id) ? { ...item, groupId: banks.get(item.id) } : item));
  }
  released.set(items, next);
  return next;
}
