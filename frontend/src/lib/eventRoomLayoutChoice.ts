const MAIN_LAYOUT_ID = 'main';

/** Disposition d'une salle proposée à l'import dans un événement. */
export interface EventRoomLayoutOption {
  id: string;
  name: string;
  capacityMax: number | null;
  areaM2: number | null;
  thumbnailUrl: string | null;
  /** La disposition principale, c'est-à-dire le plan de la salle. */
  isMain: boolean;
}

/** Disposition à présélectionner : celle déjà importée dans l'événement si elle existe encore, sinon la principale. */
export function initialEventLayoutId(options: EventRoomLayoutOption[], previousId?: string | null): string {
  if (previousId && options.some((o) => o.id === previousId)) return previousId;
  return options.find((o) => o.isMain)?.id ?? options[0]?.id ?? MAIN_LAYOUT_ID;
}

/** Disposition dont le plan de l'événement a été importé (notée par le serveur à chaque import). */
export function eventLayoutSourceId(tablePlan: unknown): string | null {
  if (!tablePlan || typeof tablePlan !== 'object') return null;
  const source = (tablePlan as { roomLayoutSource?: { id?: unknown } }).roomLayoutSource;
  return typeof source?.id === 'string' ? source.id : null;
}

/** Une liste vaut la peine d'être montrée seulement s'il y a plus d'une disposition à choisir. */
export function hasEventLayoutChoice(options: EventRoomLayoutOption[]): boolean {
  return options.length > 1;
}
