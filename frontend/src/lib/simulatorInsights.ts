import { MIN_AREA_PER_GUEST_M2 } from './roomSafetyNorms.ts';

/* Repères affichés par les simulateurs sans appel à l’IA : répartition du budget,
 * comparaison des formules, taille de salle. Aucun jeton n’est consommé. */

// ─── Budget ────────────────────────────────────────────────────────────────

export type BudgetSplitPart = { key: string; label: string; pct: number; amountFc: number };

/** Répartit un budget selon des parts relatives. Les pourcentages font toujours 100. */
export function splitBudget(
  budgetFc: number,
  parts: Array<{ key: string; label: string; weight: number }>,
): BudgetSplitPart[] {
  const kept = parts.filter((part) => part.weight > 0);
  const total = kept.reduce((sum, part) => sum + part.weight, 0);
  if (!(budgetFc > 0) || total <= 0) return [];
  const exact = kept.map((part) => (part.weight / total) * 100);
  const floors = exact.map(Math.floor);
  let missing = 100 - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, rest: value - floors[index] }))
    .sort((a, b) => b.rest - a.rest);
  for (const { index } of byRemainder) {
    if (missing <= 0) break;
    floors[index] += 1;
    missing -= 1;
  }
  return kept
    .map((part, index) => ({
      key: part.key,
      label: part.label,
      pct: floors[index],
      amountFc: Math.round((budgetFc * exact[index]) / 100),
    }))
    .sort((a, b) => b.amountFc - a.amountFc);
}

type ComparableItem = { slug: string; title: string; category?: string; categoryLabel?: string; estimatedFc: number };
export type ComparablePack = {
  id: string;
  label: string;
  estimatedTotalFc: number;
  venue: ComparableItem | null;
  services: ComparableItem[];
};

/** `amountFc` null : poste absent de la formule. 0 : présent, mais sur devis. */
export type PackComparisonRow = { key: string; label: string; cells: Array<{ amountFc: number; titles: string[] } | null> };

/** Une ligne par poste, une colonne par formule. */
export function comparePacks(packs: ComparablePack[]): PackComparisonRow[] {
  const rows = new Map<string, PackComparisonRow>();
  packs.forEach((pack, column) => {
    const add = (key: string, label: string, item: ComparableItem) => {
      let row = rows.get(key);
      if (!row) {
        row = { key, label, cells: packs.map(() => null) };
        rows.set(key, row);
      }
      const cell = row.cells[column] ?? { amountFc: 0, titles: [] };
      cell.amountFc += Math.max(0, item.estimatedFc || 0);
      cell.titles.push(item.title);
      row.cells[column] = cell;
    };
    if (pack.venue) add('venue', 'Salle', pack.venue);
    for (const item of pack.services) {
      const label = item.categoryLabel || 'Autre';
      add(item.category || label, label, item);
    }
  });
  const weight = (row: PackComparisonRow) => Math.max(...row.cells.map((cell) => cell?.amountFc ?? 0));
  return [...rows.values()].sort((a, b) => {
    if (a.key === 'venue') return -1;
    if (b.key === 'venue') return 1;
    return weight(b) - weight(a);
  });
}

/** Montant court pour un tableau étroit : 2,1 M ou 480 k. */
export function compactFc(amount: number): string {
  if (amount >= 999_500) {
    return `${(amount / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: amount >= 99_500_000 ? 0 : 1 })}\u00a0M`;
  }
  if (amount >= 1000) return `${Math.round(amount / 1000)}\u00a0k`;
  return String(Math.round(amount));
}

// ─── Plan de salle ─────────────────────────────────────────────────────────

export const ROOM_SIDE_MIN_M = 5;
export const ROOM_SIDE_MAX_M = 80;
export const ROOM_GUESTS_MAX = 1000;

const seatedInRows = (roomType: string) => roomType === 'CONFERENCE' || roomType === 'AMPHITHEATER';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/* Cotes du plan type, en mètres : le plan dessiné et les conseils de taille partent des mêmes. */
export const STARTER_TABLE_SEATS = 8;
export const STARTER_SEAT_M = 0.55;
export const STARTER_AISLE_M = 1.4;
/** Table ronde, chaises tirées et passage. */
const TABLE_PITCH_M = 2.9;
const ROW_PITCH_M = 1.1;
const STAGE_TOP_M = 0.5;
const SIDE_MARGIN_M = 1;
const MAX_SEATS_PER_ROW = 40;

export type StarterGrid = {
  stage: { widthM: number; depthM: number; topM: number };
  /** Zone des places, sous la scène. */
  topM: number;
  bottomM: number;
  sideM: number;
  pitchM: number;
  maxColumns: number;
  maxLines: number;
  capacity: number;
};

/** Ce que la salle peut contenir avec une scène, des passages et aucun chevauchement. */
export function starterGrid(roomType: string, widthM: number, heightM: number): StarterGrid {
  const stage = { widthM: clamp(widthM * 0.45, 2, 9), depthM: clamp(heightM * 0.15, 1.2, 2.6), topM: STAGE_TOP_M };
  const stageBottom = stage.topM + stage.depthM;
  if (seatedInRows(roomType)) {
    // En amphithéâtre, les bouts de rang avancent vers la scène.
    const topM = stageBottom + (roomType === 'AMPHITHEATER' ? 2.1 : 1.4);
    const bottomM = heightM - 1;
    const maxColumns = clamp(
      Math.floor((widthM - 2 * SIDE_MARGIN_M - STARTER_AISLE_M) / STARTER_SEAT_M / 2) * 2, 2, MAX_SEATS_PER_ROW,
    );
    const maxLines = Math.max(1, Math.floor((bottomM - topM) / ROW_PITCH_M + 1e-6) + 1);
    return { stage, topM, bottomM, sideM: SIDE_MARGIN_M, pitchM: ROW_PITCH_M, maxColumns, maxLines, capacity: maxColumns * maxLines };
  }
  const topM = stageBottom + 0.3;
  const bottomM = heightM - 0.5;
  const maxColumns = Math.max(1, Math.floor((widthM - 1) / TABLE_PITCH_M + 1e-6));
  const maxLines = Math.max(1, Math.floor((bottomM - topM) / TABLE_PITCH_M + 1e-6));
  return { stage, topM, bottomM, sideM: 0.5, pitchM: TABLE_PITCH_M, maxColumns, maxLines, capacity: maxColumns * maxLines * STARTER_TABLE_SEATS };
}

function minAreaPerGuest(roomType: string): number {
  return seatedInRows(roomType) ? MIN_AREA_PER_GUEST_M2.row : MIN_AREA_PER_GUEST_M2.table;
}

/** Plus petite salle, un peu plus large que profonde, où le plan type tient à l’aise. */
export function suggestRoomSize(roomType: string, guests: number): { widthM: number; heightM: number } {
  for (let widthM = 7; widthM < ROOM_SIDE_MAX_M; widthM += 1) {
    const heightM = Math.max(6, Math.ceil(widthM * 0.8));
    if (starterGrid(roomType, widthM, heightM).capacity >= guests) return { widthM, heightM };
  }
  return { widthM: ROOM_SIDE_MAX_M, heightM: ROOM_SIDE_MAX_M };
}

/** `maxGuests` : plafond de sécurité. `comfortGuests` : effectif que le plan type peut placer sans chevauchement. */
export type RoomFit = { areaM2: number; maxGuests: number; comfortGuests: number; status: 'over' | 'tight' | 'good' };

export function roomFit(roomType: string, guests: number, widthM: number, heightM: number): RoomFit {
  const areaM2 = Math.round(widthM * heightM);
  const maxGuests = Math.floor((widthM * heightM) / minAreaPerGuest(roomType) + 1e-6);
  const comfortGuests = Math.min(maxGuests, starterGrid(roomType, widthM, heightM).capacity);
  return { areaM2, maxGuests, comfortGuests, status: guests > maxGuests ? 'over' : guests > comfortGuests ? 'tight' : 'good' };
}

/** Lit un côté saisi (« 12,5 »). Null si vide ou hors limites. */
export function parseRoomSide(raw: string): number | null {
  const value = Number(raw.trim().replace(',', '.'));
  if (!raw.trim() || !Number.isFinite(value) || value < ROOM_SIDE_MIN_M || value > ROOM_SIDE_MAX_M) return null;
  return Math.round(value * 10) / 10;
}

const GUESTS_IN_TEXT = /\b(\d+)(\s*(?:personnes|convives|places|invités|invites|guests|seats)\b)/gi;

/** Les exemples de plan sont rédigés en anglais (« for 180 guests »). « tables de 8 places » parle d’une table, pas de la fête. */
function isGuestTotal(count: number, unit: string): boolean {
  return count > 0 && !(/places|seats/i.test(unit) && count <= 24);
}

/** Nombre d’invités écrit dans la description, s’il y en a un. */
export function guestsInBrief(brief: string): number | null {
  for (const match of brief.matchAll(GUESTS_IN_TEXT)) {
    const count = Number(match[1]);
    if (isGuestTotal(count, match[2])) return count;
  }
  return null;
}

/** Aligne la description sur le nombre d’invités choisi, sans rien ajouter si elle n’en parle pas. */
export function replaceGuestsInBrief(brief: string, guests: number): string {
  let done = false;
  return brief.replace(GUESTS_IN_TEXT, (whole, count: string, unit: string) => {
    if (done || !isGuestTotal(Number(count), unit)) return whole;
    done = true;
    return `${guests}${unit}`;
  });
}

/** Description envoyée à l’IA : celle de la personne, complétée par le nombre d’invités. */
export function roomBriefWithGuests(brief: string, guests: number, roomLabel: string): string {
  const text = brief.trim();
  if (!text) return `${roomLabel} pour ${guests} personnes, disposition harmonieuse.`;
  if (guestsInBrief(text) != null) return replaceGuestsInBrief(text, guests);
  return `${text.replace(/[.\s]+$/, '')}, prévu pour ${guests} personnes.`;
}
