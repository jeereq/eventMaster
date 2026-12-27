/**
 * Fauteuils posés ou importés : chacun compte pour une place assise.
 *
 * Même règle que le serveur (`venueLayoutStats.ts`), testée avec `node --test`.
 */

export interface SeatFixture {
  kind?: string;
  label?: string;
  /** Emprise, en pour cent de la salle. */
  w?: number;
  h?: number;
  homeStyle?: string;
  customElement?: { name?: string };
}

/** Au-delà, un siège de salon est un canapé (l’import donne 0,6 à 1,1 m à un fauteuil). */
const ARMCHAIR_MAX_M = 1.1;
const ARMCHAIR_NAME = /^\s*fauteuils?\b(?!\s+roulant)/i;

export function isArmchair(fixture: SeatFixture, canvas?: { widthM?: number; heightM?: number }): boolean {
  if (fixture.kind === 'homeFurniture') return fixture.homeStyle === 'armchair';
  if (fixture.kind === 'customElement') return ARMCHAIR_NAME.test(fixture.label || fixture.customElement?.name || '');
  if (fixture.kind !== 'loungeSofa') return false;
  if (ARMCHAIR_NAME.test(fixture.label ?? '')) return true;
  const longest = Math.max(((fixture.w ?? 0) / 100) * (canvas?.widthM ?? 0), ((fixture.h ?? 0) / 100) * (canvas?.heightM ?? 0));
  return longest > 0 && longest <= ARMCHAIR_MAX_M;
}

export function armchairSeats(plan: { fixtures?: SeatFixture[] | null; canvas?: { widthM?: number; heightM?: number } } | null | undefined): number {
  const fixtures = Array.isArray(plan?.fixtures) ? plan.fixtures : [];
  return fixtures.filter((fixture) => isArmchair(fixture, plan?.canvas)).length;
}
