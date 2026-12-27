import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { audienceFocus, audienceViewPose, isTieredRoom } from './roomAudienceView.ts';
import { enforceRealLayoutClearances, isVenuePlaced } from './roomLayoutClearance.ts';
import { listRoomSpaces } from './roomSpaces.ts';
import { standSeatRows } from './roomImportedSeating.ts';
import { normalizeStand, placeStand, standRowY } from './roomStands.ts';
import type { RoomLayoutBlueprint } from './roomLayoutUtils.ts';

const canvas = { widthM: 120, heightM: 170 };
const lower = normalizeStand({ shape: 'straight', lengthM: 100, rows: 20, rowDepthM: 0.8, riseM: 0.4, baseM: 1, sections: 8, seats: 3000 });
const upper = normalizeStand({ ...lower, baseM: 12, suspended: true, seats: 2500 });
/** Stade : terrain au centre, une tribune basse et un anneau supérieur sur le côté droit. */
const stadium = {
  version: 1, roomType: 'CUSTOM', canvas, roomOutline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 }, walls: [], fixtures: [], metadata: { showWalls: false },
  furniture: [
    { id: 'f', kind: 'zone', zoneKind: 'sport', label: 'Terrain', sportField: 'football', x: 20, y: 16, w: 60, h: 68, color: '#3b7d3b' },
    { id: 'a', kind: 'zone', zoneKind: 'stand', label: 'Tribune basse', stand: lower, color: '#2f6fb0', ...placeStand(lower, { x: 100, y: 85 }, 90, canvas) },
    { id: 'b', kind: 'zone', zoneKind: 'stand', label: 'Tribune haute', stand: upper, color: '#d9b53a', ...placeStand(upper, { x: 108, y: 85 }, 90, canvas) },
  ],
} as unknown as RoomLayoutBlueprint;

describe('stade : vues, espaces et passages', () => {
  it('regarde le centre du terrain depuis la tribune', () => {
    const focus = audienceFocus(stadium);
    assert.ok(focus && Math.abs(focus.x) < 0.5 && Math.abs(focus.z) < 0.5);
    assert.equal(isTieredRoom(stadium), true);
    const top = audienceViewPose(stadium, 'top');
    const middle = audienceViewPose(stadium, 'middle');
    assert.ok(top && middle);
    assert.ok(top.pos[1] > 14 && middle.pos[1] < 8, `${top.pos[1]} ${middle.pos[1]}`);
    assert.ok(top.pos[0] > 45);
  });

  it('liste les tribunes avec leurs places', () => {
    const spaces = listRoomSpaces(stadium);
    assert.ok(spaces.some((s) => /3\s?000 places/.test(s.details) && /20 rangs/.test(s.details)), spaces.map((s) => s.details).join(' / '));
  });

  it('n’écarte jamais une tribune ni les rangs posés dessus', () => {
    assert.equal(isVenuePlaced({ onStand: true }), true);
    assert.equal(isVenuePlaced({ kind: 'table' }), false);
    const next = enforceRealLayoutClearances(stadium);
    stadium.furniture.forEach((f, i) => {
      assert.deepEqual([next.furniture[i].x, next.furniture[i].y], [f.x, f.y]);
    });
  });
});

describe('théâtre à balcon : vues du public', () => {
  const size = { widthM: 40, heightM: 44 };
  const focus = { x: 50, y: 10 };
  const stalls = normalizeStand({ shape: 'arc', sweepDeg: 50, radiusM: 12, rows: 26, rowDepthM: 0.95, riseM: 0.16, baseM: 0, sections: 3, seats: 0 });
  const balcony = normalizeStand({ ...stalls, radiusM: 30, rows: 9, riseM: 0.38, baseM: 6, sections: 5, suspended: true });
  let n = 0;
  const pieces = [
    { id: 'p', stand: stalls, groupId: 'p', ...placeStand(stalls, { x: 20, y: 12 }, 0, size) },
    { id: 'b', stand: balcony, groupId: 'b', ...placeStand(balcony, { x: 20, y: 30 }, 0, size) },
  ].map((z) => ({ kind: 'zone' as const, zoneKind: 'stand', label: z.id, color: '#333', ...z }));
  const theatre = {
    version: 1, roomType: 'CUSTOM', canvas: size, walls: [], metadata: {},
    fixtures: [{ id: 's', kind: 'stage', x: 25, y: 4, w: 50, h: 14 }],
    furniture: [...pieces, ...pieces.flatMap((z) => standSeatRows(z.stand, z as never, size, { id: () => `r${n++}`, focus }))],
  } as unknown as RoomLayoutBlueprint;

  it('monte au dernier rang du balcon, au milieu', () => {
    const top = audienceViewPose(theatre, 'top');
    assert.ok(top);
    assert.ok(Math.abs(top.pos[0]) < 3, String(top.pos[0]));
    assert.ok(Math.abs(top.pos[1] - standRowY(balcony, 8) - 1.75) < 0.1, String(top.pos[1]));
  });

  it('s’assoit au parterre devant le balcon, jamais dessous', () => {
    const middle = audienceViewPose(theatre, 'middle');
    assert.ok(middle);
    assert.ok(middle.pos[1] < 5);
    assert.ok(middle.pos[2] < 30 - 22, String(middle.pos[2]));
    assert.ok(Math.abs(middle.pos[0]) < 3);
  });
});
