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
