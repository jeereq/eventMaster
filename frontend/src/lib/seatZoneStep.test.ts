import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NO_ZONE_ID, seatZoneSummaries, seatsInZone, shouldPickZoneFirst } from './seatZoneStep.ts';

const make = (n: number, zone: string | null, available = true, priceFc = 10000) =>
  Array.from({ length: n }, () => ({ available, priceFc, pricingZoneId: zone, pricingZoneName: zone }));

describe('seatZoneStep', () => {
  it('ne demande la zone que pour un grand plan à plusieurs zones', () => {
    assert.equal(shouldPickZoneFirst(make(50, 'vip').concat(make(50, 'std'))), false);
    assert.equal(shouldPickZoneFirst(make(300, 'std')), false);
    assert.equal(shouldPickZoneFirst(make(100, 'vip').concat(make(150, 'std'))), true);
  });
  it('résume les zones, celles avec des places libres en premier', () => {
    const seats = [...make(3, 'vip', false, 50000), ...make(4, 'std', true, 10000), ...make(2, null, true, 5000)];
    const rows = seatZoneSummaries(seats, [{ id: 'vip', name: 'VIP', priceFc: 50000 }]);
    assert.deepEqual(
      rows.map((r) => [r.zoneId, r.free, r.total]),
      [
        [NO_ZONE_ID, 2, 2],
        ['std', 4, 4],
        ['vip', 0, 3],
      ],
    );
    assert.equal(rows[2].name, 'VIP');
  });
  it('filtre les sièges de la zone choisie', () => {
    const seats = [...make(2, 'vip'), ...make(3, null)];
    assert.equal(seatsInZone(seats, 'vip').length, 2);
    assert.equal(seatsInZone(seats, NO_ZONE_ID).length, 3);
    assert.equal(seatsInZone(seats, null).length, 5);
  });
});
