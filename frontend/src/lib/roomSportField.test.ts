import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FIELD_SURFACE_COLORS, SPORT_FIELD_LABELS, SPORT_FIELDS, fieldAreaOutline, isRoundField, isSportFieldKind, type SportFieldKind } from './roomSportField.ts';

const KINDS = Object.keys(SPORT_FIELDS) as SportFieldKind[];

describe('terrains de sport', () => {
  it('garde les dimensions officielles', () => {
    assert.ok(SPORT_FIELDS.football.widthM >= 68 && SPORT_FIELDS.football.lengthM >= 105);
    // Une piste de 400 m entoure largement le terrain.
    assert.ok(SPORT_FIELDS.footballTrack.lengthM > 170 && SPORT_FIELDS.footballTrack.widthM > 85);
    assert.ok(SPORT_FIELDS.basketball.lengthM >= 28);
  });

  it('a un nom, des surfaces connues et des lignes dans son emprise', () => {
    for (const kind of KINDS) {
      const f = SPORT_FIELDS[kind];
      assert.ok(SPORT_FIELD_LABELS[kind]);
      assert.ok(f.areas.length > 0, kind);
      // Une arène de sable ou une orchestre n’a pas de marquage au sol.
      if (!isRoundField(kind)) assert.ok(f.lines.length > 0, kind);
      for (const a of f.areas) assert.ok(FIELD_SURFACE_COLORS[a.surface], kind);
      for (const line of f.lines) {
        for (const [x, y] of line.points) {
          assert.ok(Math.abs(x) <= f.widthM / 2 + 0.01 && Math.abs(y) <= f.lengthM / 2 + 0.01, `${kind} ${x} ${y}`);
        }
      }
    }
  });

  it('refuse un sport inconnu', () => {
    assert.equal(isSportFieldKind('footballTrack'), true);
    assert.equal(isSportFieldKind('pétanque'), false);
    assert.equal(isSportFieldKind(undefined), false);
  });
});

describe('pistes rondes et ovales', () => {
  it('trace un ovale fermé et sans angle', () => {
    const [area] = SPORT_FIELDS.sandArena.areas;
    // Deux arcs voisins partagent leur point de raccord : on ne le compte qu’une fois.
    const pts = fieldAreaOutline(area, 48).filter(([x, y], i, all) => Math.hypot(x - all[(i + 1) % all.length][0], y - all[(i + 1) % all.length][1]) > 0.01);
    const turn = pts.map(([x, y], i) => {
      const [px, py] = pts[(i + pts.length - 1) % pts.length];
      const [nx, ny] = pts[(i + 1) % pts.length];
      const a = Math.atan2(y - py, x - px);
      const b = Math.atan2(ny - y, nx - x);
      return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    });
    assert.ok(Math.max(...turn) < 0.25, `angle de ${Math.max(...turn)}`);
    assert.ok(Math.abs(Math.max(...pts.map((p) => p[1])) - area.lengthM / 2) < 0.05);
    assert.ok(Math.abs(Math.max(...pts.map((p) => p[0])) - area.widthM / 2) < 0.05);
  });
});
