/**
 * Fauteuils et canapés posés ou importés : une place par personne assise.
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
  sofaStyle?: string;
  customElement?: { name?: string };
}

/** Au-delà, un siège de salon est un canapé (l’import donne 0,6 à 1,1 m à un fauteuil). */
const ARMCHAIR_MAX_M = 1.1;
const ARMCHAIR_NAME = /^\s*fauteuils?\b(?!\s+roulant)/i;

/** « Canapé 3 places » : le nom dit combien de personnes s’y assoient. */
const SAID_SEATS = /\b([2-9])\s*places?\b/i;

const longestM = (fixture: SeatFixture, canvas?: { widthM?: number; heightM?: number }) => Math.max(
  ((fixture.w ?? 0) / 100) * (canvas?.widthM ?? 0),
  ((fixture.h ?? 0) / 100) * (canvas?.heightM ?? 0),
);

export function isArmchair(fixture: SeatFixture, canvas?: { widthM?: number; heightM?: number }): boolean {
  if (fixture.kind === 'homeFurniture') return fixture.homeStyle === 'armchair';
  if (fixture.kind === 'customElement') return ARMCHAIR_NAME.test(fixture.label || fixture.customElement?.name || '');
  if (fixture.kind !== 'loungeSofa') return false;
  if (ARMCHAIR_NAME.test(fixture.label ?? '')) return true;
  const longest = longestM(fixture, canvas);
  return longest > 0 && longest <= ARMCHAIR_MAX_M && !SAID_SEATS.test(fixture.label ?? '');
}

/** Assises d’un canapé de cette longueur : autant que de coussins dessinés en 3D. */
export function sofaSeatCount(lengthM: number, metalFrame = false): number {
  if (metalFrame) return Math.max(1, Math.min(6, Math.round((lengthM - 0.09) / 0.85)));
  const arm = Math.min(0.2, lengthM * 0.1);
  return Math.max(1, Math.min(8, Math.round((lengthM - arm * 2) / 0.72)));
}

/** Places offertes par un meuble de salon ; 0 pour tout autre objet. */
export function fixtureSeats(fixture: SeatFixture, canvas?: { widthM?: number; heightM?: number }): number {
  if (isArmchair(fixture, canvas)) return 1;
  if (fixture.kind !== 'loungeSofa') return 0;
  const said = SAID_SEATS.exec(fixture.label ?? '');
  if (said) return Number(said[1]);
  const longest = longestM(fixture, canvas);
  return longest > 0 ? sofaSeatCount(longest, fixture.sofaStyle === 'metalFrame') : 0;
}

export function loungeSeats(plan: { fixtures?: SeatFixture[] | null; canvas?: { widthM?: number; heightM?: number } } | null | undefined): number {
  const fixtures = Array.isArray(plan?.fixtures) ? plan.fixtures : [];
  return fixtures.reduce((sum, fixture) => sum + fixtureSeats(fixture, plan?.canvas), 0);
}
