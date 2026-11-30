/**
 * Choix de place en deux temps pour les grandes salles : d'abord la zone, puis le siège.
 * Un plan de plusieurs milliers de sièges est illisible sur un téléphone ; on n'affiche
 * que les sièges de la zone choisie.
 */
export const SEAT_ZONE_STEP_MIN_SEATS = 200;

export type ZoneSeatLike = {
  available: boolean;
  priceFc?: number;
  pricingZoneId?: string | null;
  pricingZoneName?: string | null;
};

export type SeatZoneSummary = {
  zoneId: string;
  name: string;
  priceFc: number;
  free: number;
  total: number;
  color?: string;
};

/** Clé de zone d'un siège ; les sièges sans zone sont regroupés. */
export const NO_ZONE_ID = '__none__';

export function seatZoneSummaries(
  seats: ZoneSeatLike[],
  zones: Array<{ id: string; name: string; priceFc: number; color?: string }> = [],
): SeatZoneSummary[] {
  const byId = new Map<string, SeatZoneSummary>();
  for (const seat of seats) {
    const id = seat.pricingZoneId || NO_ZONE_ID;
    let row = byId.get(id);
    if (!row) {
      const zone = zones.find((z) => z.id === id);
      row = {
        zoneId: id,
        name: zone?.name || seat.pricingZoneName || (id === NO_ZONE_ID ? 'Autres places' : 'Zone'),
        priceFc: zone?.priceFc ?? seat.priceFc ?? 0,
        free: 0,
        total: 0,
        color: zone?.color,
      };
      byId.set(id, row);
    }
    row.total += 1;
    if (seat.available) {
      row.free += 1;
      if (seat.priceFc != null && seat.priceFc < row.priceFc) row.priceFc = seat.priceFc;
    }
  }
  // Zones avec des places libres d'abord, puis du moins cher au plus cher.
  return [...byId.values()].sort((a, b) => Number(b.free > 0) - Number(a.free > 0) || a.priceFc - b.priceFc);
}

/** Le choix de zone d'abord n'a de sens qu'avec plusieurs zones et un grand plan. */
export function shouldPickZoneFirst(seats: ZoneSeatLike[]): boolean {
  if (seats.length < SEAT_ZONE_STEP_MIN_SEATS) return false;
  const zones = new Set(seats.map((s) => s.pricingZoneId || NO_ZONE_ID));
  return zones.size >= 2;
}

export function seatsInZone<T extends ZoneSeatLike>(seats: T[], zoneId: string | null): T[] {
  if (!zoneId) return seats;
  return seats.filter((s) => (s.pricingZoneId || NO_ZONE_ID) === zoneId);
}
