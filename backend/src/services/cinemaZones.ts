/**
 * Billetterie par zone des séances de cinéma : les rangées du plan de la salle sont regroupées
 * de l'écran vers le fond, l'organisateur donne une zone (et donc un prix) à chaque rangée.
 */

export interface PlanTableLite {
  id: string;
  name?: string;
  x: number;
  y: number;
  capacity: number;
}

export interface SeatRow {
  key: string;
  label: string;
  seats: number;
  tableIds: string[];
}

export interface CinemaZone {
  id: string;
  name: string;
  priceFc: number;
  color: string;
}

const ZONE_COLORS = ['#2563eb', '#d97706', '#7c3aed', '#059669', '#dc2626', '#0891b2'];
const ROW_TOLERANCE = 1.5;

/** Rangées du plan, de l'écran (haut du plan) vers le fond : les éléments à la même hauteur forment une rangée. */
export function seatRowsFromTables(tables: PlanTableLite[]): SeatRow[] {
  const seated = tables.filter((t) => t && typeof t.id === 'string' && Number(t.capacity) > 0);
  const sorted = [...seated].sort((a, b) => Number(a.y) - Number(b.y) || Number(a.x) - Number(b.x));
  const groups: PlanTableLite[][] = [];
  for (const t of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(Number(t.y) - Number(last[0].y)) <= ROW_TOLERANCE) last.push(t);
    else groups.push([t]);
  }
  return groups.map((group, i) => {
    const named = group.length === 1 && group[0].name && group[0].name !== 'Siège' ? group[0].name : null;
    return {
      key: group[0].id,
      label: named ? String(named) : `Rangée ${i + 1}`,
      seats: group.reduce((s, t) => s + Math.max(0, Number(t.capacity) || 0), 0),
      tableIds: group.map((t) => t.id),
    };
  });
}

/**
 * Valide les zones envoyées par le formulaire et la zone de chaque élément du plan.
 * Un élément sans zone prend la première zone.
 */
export function parseCinemaZones(
  rawZones: unknown,
  rawTableZones: unknown,
  tables: PlanTableLite[],
): { ok: true; zones: CinemaZone[]; tableZones: Record<string, string> } | { ok: false; error: string } {
  const list = Array.isArray(rawZones) ? rawZones.slice(0, 8) : [];
  const zones: CinemaZone[] = [];
  const seen = new Set<string>();
  for (const [i, z] of list.entries()) {
    if (!z || typeof z !== 'object') continue;
    const raw = z as Record<string, unknown>;
    const id = String(raw.id || '').trim().slice(0, 60) || `zone-${i + 1}`;
    const name = String(raw.name || '').trim().slice(0, 40);
    const priceFc = Math.round(Number(raw.priceFc));
    if (!name) return { ok: false, error: `Donnez un nom à la zone ${i + 1}.` };
    if (!Number.isFinite(priceFc) || priceFc <= 0) return { ok: false, error: `Indiquez le prix de la zone « ${name} ».` };
    if (seen.has(id)) continue;
    seen.add(id);
    const color = typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : ZONE_COLORS[zones.length % ZONE_COLORS.length];
    zones.push({ id, name, priceFc, color });
  }
  if (zones.length < 2) return { ok: false, error: 'Créez au moins deux zones, ou passez au prix unique.' };
  const map = rawTableZones && typeof rawTableZones === 'object' ? (rawTableZones as Record<string, unknown>) : {};
  const tableZones: Record<string, string> = {};
  for (const t of tables) {
    const wanted = String(map[t.id] || '');
    tableZones[t.id] = seen.has(wanted) ? wanted : zones[0].id;
  }
  const used = new Set(Object.values(tableZones));
  const empty = zones.find((z) => !used.has(z.id));
  if (empty) return { ok: false, error: `Aucune rangée n’est dans la zone « ${empty.name} ».` };
  return { ok: true, zones, tableZones };
}

/** Plan de la séance avec ses zones tarifaires et la zone de chaque rangée. */
export function applyCinemaZones<T extends { tables?: Array<{ id: string }> }>(
  tablePlan: T,
  zones: CinemaZone[],
  tableZones: Record<string, string>,
): T & { pricingZones: CinemaZone[] } {
  return {
    ...tablePlan,
    pricingZones: zones,
    tables: (tablePlan.tables || []).map((t) => (tableZones[t.id] ? { ...t, pricingZoneId: tableZones[t.id] } : t)),
  };
}

/** Zones et affectation d'une séance déjà créée, pour reprendre la même grille de prix. */
export function zonesFromSessionPlan(tablePlan: unknown): { zones: CinemaZone[]; tableZones: Record<string, string> } | null {
  if (!tablePlan || typeof tablePlan !== 'object') return null;
  const plan = tablePlan as { pricingZones?: unknown; tables?: Array<{ id?: unknown; pricingZoneId?: unknown }> };
  if (!Array.isArray(plan.pricingZones) || plan.pricingZones.length === 0) return null;
  const zones = plan.pricingZones
    .filter((z): z is Record<string, unknown> => Boolean(z) && typeof z === 'object')
    .map((z, i) => ({
      id: String(z.id),
      name: String(z.name || `Zone ${i + 1}`),
      priceFc: Math.max(0, Math.round(Number(z.priceFc) || 0)),
      color: typeof z.color === 'string' ? z.color : ZONE_COLORS[i % ZONE_COLORS.length],
    }));
  const tableZones: Record<string, string> = {};
  for (const t of plan.tables || []) {
    if (t && typeof t.id === 'string' && typeof t.pricingZoneId === 'string') tableZones[t.id] = t.pricingZoneId;
  }
  return { zones, tableZones };
}

/**
 * Nouvelle grille de prix pour une séance déjà créée : zones et zone de chaque rangée remplacées,
 * le reste du plan (sièges déjà pris, positions) reste tel quel. Le prix affiché « à partir de »
 * de la séance devient celui de la zone la moins chère.
 */
export function rezoneSessionPlan(
  tablePlan: unknown,
  rawZones: unknown,
  rawTableZones: unknown,
): { ok: true; plan: Record<string, unknown>; minPriceFc: number } | { ok: false; error: string } {
  if (!tablePlan || typeof tablePlan !== 'object') return { ok: false, error: 'Le plan de cette séance est introuvable.' };
  const plan = tablePlan as { tables?: Array<Record<string, unknown>> };
  const tables = (Array.isArray(plan.tables) ? plan.tables : []).filter(
    (t): t is Record<string, unknown> & { id: string } => Boolean(t) && typeof t.id === 'string',
  );
  const lite: PlanTableLite[] = tables.map((t) => ({
    id: t.id,
    name: typeof t.name === 'string' ? t.name : undefined,
    x: Number(t.x) || 0,
    y: Number(t.y) || 0,
    capacity: Number(t.capacity) || 0,
  }));
  const zoning = parseCinemaZones(rawZones, rawTableZones, lite);
  if (!zoning.ok) return zoning;
  const next = applyCinemaZones({ ...(tablePlan as Record<string, unknown>), tables } as { tables: Array<{ id: string }> }, zoning.zones, zoning.tableZones);
  return { ok: true, plan: next as unknown as Record<string, unknown>, minPriceFc: Math.min(...zoning.zones.map((z) => z.priceFc)) };
}

/** Même plan de salle (mêmes éléments) : la grille d'une séance peut être reprise telle quelle par l'autre. */
export function samePlanTables(a: unknown, b: unknown): boolean {
  const ids = (p: unknown) => {
    const list = p && typeof p === 'object' ? (p as { tables?: Array<{ id?: unknown }> }).tables : null;
    return (Array.isArray(list) ? list : []).map((t) => String(t?.id ?? '')).sort().join('|');
  };
  const left = ids(a);
  return left.length > 0 && left === ids(b);
}
