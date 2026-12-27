import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STAND_BOOKABLE_MAX, bookableStandSeats, createStandZone, editStand, looseRowCount, placeStandCopy, resizeVenueCanvas,
  standBlockSeats, standFrontDistanceM, standRowsOf, standZones, venueFocusRect, venueSpacing, type StandZone,
} from './roomStandEdit.ts';
import { normalizeStand, standPlanPoint } from './roomStands.ts';
import type { RoomLayoutBlueprint } from './roomLayoutUtils.ts';

let n = 0;
const id = () => `r${(n += 1)}`;
const base = { id: 'g1', kind: 'zone' as const, label: 'Parterre', color: '#1e2f4d' };

/** Salle de 40 × 50 m, scène en haut, un gradin courbe réservable. */
function hall(): RoomLayoutBlueprint {
  const bp = {
    version: 1, roomType: 'CUSTOM', canvas: { widthM: 40, heightM: 50 },
    roomOutline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 },
    walls: [{ id: 'w', start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, heightM: 14, thicknessM: 0.2, texture: 'plaster', openings: [] }],
    fixtures: [{ id: 'sc', kind: 'stage', x: 25, y: 2, w: 50, h: 16 }],
    furniture: [], metadata: {},
  } as unknown as RoomLayoutBlueprint;
  const zone = createStandZone(bp, 'arc', base as never);
  return editStand({ ...bp, furniture: [zone] }, 'g1', { bookable: true }, id);
}
const zone = (bp: RoomLayoutBlueprint, zid = 'g1') => standZones(bp).find((z) => z.id === zid) as StandZone;
const nose = (bp: RoomLayoutBlueprint, z = zone(bp)) => standPlanPoint(normalizeStand(z.stand), z, 0.5, 0, bp.canvas);
const check = (bp: RoomLayoutBlueprint, key: string) => venueSpacing(bp).find((c) => c.id === key);

describe('réglage des blocs de places', () => {
  it('crée un bloc face à la scène, avec ses rangées sur les marches', () => {
    const bp = hall();
    assert.equal(venueFocusRect(bp)?.kind, 'stage');
    assert.ok(Math.abs((standFrontDistanceM(bp, zone(bp)) ?? 0) - 3) < 0.05);
    const rows = standRowsOf(bp, zone(bp));
    assert.equal(rows.length, zone(bp).stand.rows * zone(bp).stand.sections);
    assert.ok(rows.every((r) => r.groupId === zone(bp).groupId));
    assert.equal(standBlockSeats(bp, zone(bp)), rows.reduce((t, r) => t + r.seatCount, 0));
  });

  it('ajoute des rangs vers l’arrière, le premier rang ne bouge pas', () => {
    const bp = hall();
    const next = editStand(bp, 'g1', { rows: zone(bp).stand.rows + 4 }, id);
    assert.ok(standBlockSeats(next, zone(next)) > standBlockSeats(bp, zone(bp)));
    assert.ok(Math.hypot(nose(next).x - nose(bp).x, nose(next).y - nose(bp).y) < 0.05);
    assert.equal(new Set(next.furniture.map((f) => f.id)).size, next.furniture.length);
  });

  it('recule ou tourne tout le bloc d’un seul réglage', () => {
    const bp = hall();
    const far = editStand(bp, 'g1', { distanceM: 6 }, id);
    assert.ok(Math.abs((standFrontDistanceM(far, zone(far)) ?? 0) - 6) < 0.05);
    const turned = editStand(bp, 'g1', { rotation: 30 }, id);
    assert.equal(zone(turned).rotation, 30);
    assert.ok(Math.hypot(nose(turned).x - nose(bp).x, nose(turned).y - nose(bp).y) < 0.05);
  });

  it('passe d’un placement au fauteuil à un placement par bloc, et retour', () => {
    const bp = hall();
    const seats = standBlockSeats(bp, zone(bp));
    const block = editStand(bp, 'g1', { bookable: false }, id);
    assert.equal(standRowsOf(block, zone(block)).length, 0);
    assert.ok(standBlockSeats(block, zone(block)) > 0);
    const back = editStand(block, 'g1', { bookable: true }, id);
    assert.equal(standBlockSeats(back, zone(back)), seats);
  });

  it('ne compte pas les rangs des gradins dans la limite des rangées libres', () => {
    const bp = hall();
    assert.equal(looseRowCount(bp.furniture), 0);
    const seats = bookableStandSeats(bp.furniture);
    assert.ok(seats > 0 && seats <= STAND_BOOKABLE_MAX);
    assert.equal(looseRowCount([...bp.furniture, { id: 'x', kind: 'row', seatCount: 10 } as never]), 1);
  });
});

describe('copie d’un bloc', () => {
  it('pose un bloc central derrière lui-même, avec un passage', () => {
    const bp = hall();
    const copy = { ...zone(bp), ...placeStandCopy(bp, zone(bp)), id: 'g2', groupId: 'g2', label: 'Copie' } as StandZone;
    const both = { ...bp, furniture: [...bp.furniture, copy] };
    assert.equal(check(both, 'overlap')?.ok, true);
    assert.ok(nose(both, copy).y > nose(bp).y);
  });

  it('passe un bloc de côté en face', () => {
    const bp = hall();
    const side = editStand(bp, 'g1', { shape: 'straight', lengthM: 10, rows: 3, rotation: -60 }, id);
    const moved = { ...side, furniture: side.furniture.map((f) => (f.id === 'g1' ? { ...f, x: 2 } : f)) } as RoomLayoutBlueprint;
    const copy = placeStandCopy(moved, zone(moved));
    assert.equal(copy.rotation, 60);
    const twin = nose(moved, { ...zone(moved), ...copy } as StandZone);
    assert.ok(Math.abs(twin.x + nose(moved).x - 100) < 0.1);
    assert.ok(Math.abs(twin.y - nose(moved).y) < 0.1);
  });

  it('monte la copie d’un balcon d’un étage, public debout dessous', () => {
    const bp = hall();
    const balcony = createStandZone(bp, 'balcony', { ...base, id: 'b1', label: 'Balcon' } as never);
    const withB = { ...bp, furniture: [...bp.furniture, balcony] };
    const copy = placeStandCopy(withB, balcony);
    assert.ok(copy.stand.baseM - balcony.stand.baseM >= 2.4);
    assert.equal(copy.x, balcony.x);
  });
});

describe('passages mesurés', () => {
  it('pose un bloc de plus à côté de la scène ou derrière, jamais sur un bloc en place', () => {
    let bp = hall();
    for (const zid of ['g2', 'g3']) {
      const more = createStandZone(bp, 'straight', { ...base, id: zid, label: zid, groupId: zid } as never);
      bp = { ...bp, furniture: [...bp.furniture, more] };
      assert.equal(check(bp, 'overlap')?.ok ?? true, true, zid);
      assert.ok(more.x >= -1 && more.y >= -1 && more.x + more.w <= 101 && more.y + more.h <= 101, `${zid} ${JSON.stringify(more)}`);
    }
    const spots = standZones(bp).map((z) => `${z.rotation ?? 0}/${Math.round(nose(bp, z).x)}/${Math.round(nose(bp, z).y)}`);
    assert.equal(new Set(spots).size, 3, spots.join(' '));
  });

  it('entoure un terrain de quatre tribunes', () => {
    let bp = {
      version: 1, roomType: 'CUSTOM', canvas: { widthM: 60, heightM: 70 }, walls: [], fixtures: [], metadata: {},
      furniture: [{ id: 'f', kind: 'zone', zoneKind: 'sport', label: 'Terrain', color: '#333', sportField: 'basketball', x: 37.5, y: 30, w: 25, h: 40 }],
    } as unknown as RoomLayoutBlueprint;
    for (const zid of ['a', 'b', 'c', 'd']) {
      bp = { ...bp, furniture: [...bp.furniture, createStandZone(bp, 'bleacher', { ...base, id: zid, label: zid } as never)] };
      assert.equal(check(bp, 'overlap')?.ok ?? true, true, zid);
    }
    assert.deepEqual(standZones(bp).map((z) => z.rotation ?? 0).sort((p, q) => p - q), [-90, 0, 90, 180]);
  });

  it('accepte une salle bien réglée et signale un premier rang collé à la scène', () => {
    const bp = hall();
    assert.equal(check(bp, 'front')?.ok, true);
    assert.equal(check(bp, 'ceiling')?.ok, true);
    const tight = editStand(bp, 'g1', { distanceM: 0.5, aisleM: 0.8 }, id);
    assert.equal(check(tight, 'front')?.ok, false);
    assert.equal(check(tight, 'aisle')?.ok, false);
    assert.match(check(tight, 'aisle')?.value ?? '', /0,8/);
  });

  it('signale un rang au-dessus du plafond et un bloc qui sort des murs', () => {
    const bp = hall();
    assert.equal(check(editStand(bp, 'g1', { baseM: 13 }, id), 'ceiling')?.ok, false);
    const out = editStand(bp, 'g1', { rows: 60 }, id);
    assert.equal(check(out, 'walls')?.ok, false);
    assert.match(check(out, 'walls')?.value ?? '', /dépasse/);
  });

  it('n’affiche rien pour une salle sans gradin', () => {
    assert.deepEqual(venueSpacing({ ...hall(), furniture: [] }), []);
  });
});

describe('taille de la salle', () => {
  it('garde les gradins en mètres quand la salle s’agrandit', () => {
    const bp = hall();
    const big = resizeVenueCanvas(bp, { widthM: 60, heightM: 70 });
    const wide = (b: RoomLayoutBlueprint) => (zone(b).w / 100) * b.canvas.widthM;
    assert.ok(Math.abs(wide(big) - wide(bp)) < 0.02);
    const mid = nose(big);
    assert.ok(Math.abs((mid.x / 100) * 60 - ((nose(bp).x / 100) * 40 + 10)) < 0.05);
    // Les rangées suivent leurs marches.
    const [a] = standRowsOf(bp, zone(bp));
    const [b] = standRowsOf(big, zone(big));
    assert.ok(Math.abs((b.y / 100) * 70 - (a.y / 100) * 50) < 0.05);
  });
});
