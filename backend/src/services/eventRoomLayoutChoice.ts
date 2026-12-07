import { MAIN_LAYOUT_ID, mainLayoutName } from './venueLayoutInput.ts';

/** Identifiant maximal accepté pour une disposition choisie (uuid ou `main`). */
const MAX_LAYOUT_ID_LENGTH = 64;

/**
 * Disposition de la salle choisie pour le plan d'un événement.
 * Sans choix (ancienne interface, valeur vide ou invalide), on reprend la disposition principale.
 */
export function parseEventLayoutChoice(raw: unknown): string {
  if (typeof raw !== 'string') return MAIN_LAYOUT_ID;
  const id = raw.trim();
  if (!id || id.length > MAX_LAYOUT_ID_LENGTH || !/^[A-Za-z0-9_-]+$/.test(id)) return MAIN_LAYOUT_ID;
  return id;
}

export interface EventLayoutSource {
  id: string;
  name: string;
}

/** Origine du plan importé, gardée dans le plan de l'événement pour proposer la même disposition au prochain import. */
export function withLayoutSource<T extends object>(tablePlan: T, source: EventLayoutSource): T & { roomLayoutSource: EventLayoutSource } {
  return { ...tablePlan, roomLayoutSource: { id: source.id, name: source.name } };
}

/** Résumé de la disposition principale pour la liste proposée à l'import. */
export function mainLayoutSource(layoutName: string | null | undefined): EventLayoutSource {
  return { id: MAIN_LAYOUT_ID, name: mainLayoutName(layoutName) };
}

type PlanTable = { id?: unknown; pricingZoneId?: unknown; [key: string]: unknown };

/**
 * Plan importé de la salle, complété par ce que le formulaire de l'événement envoie.
 * Le formulaire ne connaît que des tables simplifiées (nom, forme, position) : elles ne remplacent
 * jamais les tables importées (rangées, chaises, sièges, rotation, images). On ne reprend d'elles
 * que la zone tarifaire choisie par table ; le reste du formulaire (zones, partage des voisins) est gardé.
 */
export function mergeFormPlanIntoImportedPlan<T extends { tables?: unknown }>(
  imported: T,
  formPlan: unknown,
): T & Record<string, unknown> {
  if (!formPlan || typeof formPlan !== 'object' || Array.isArray(formPlan)) return imported;
  const { tables: formTables, ...formRest } = formPlan as { tables?: unknown; [key: string]: unknown };
  const zoneByTable = new Map<string, string>();
  if (Array.isArray(formTables)) {
    for (const table of formTables as PlanTable[]) {
      if (table && typeof table.id === 'string' && typeof table.pricingZoneId === 'string' && table.pricingZoneId) {
        zoneByTable.set(table.id, table.pricingZoneId);
      }
    }
  }
  const importedTables = Array.isArray(imported.tables) ? (imported.tables as PlanTable[]) : [];
  return {
    ...formRest,
    ...imported,
    tables: importedTables.map((table) => {
      const zone = typeof table.id === 'string' ? zoneByTable.get(table.id) : undefined;
      return zone ? { ...table, pricingZoneId: zone } : table;
    }),
  };
}
