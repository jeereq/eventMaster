import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FIELD_SURFACE_COLORS, SPORT_FIELD_LABELS, SPORT_FIELDS, isSportFieldKind, type SportFieldKind } from './roomSportField.ts';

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
      assert.ok(f.areas.length > 0 && f.lines.length > 0, kind);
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
