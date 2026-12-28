import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyRoomPlanVideoReview,
  arrangeVideoSpacing,
  parseRoomPlanVisionDraft,
  roomPlanVideoSystemPrompt,
  videoBanquettesAsSofas,
  type RoomPlanVisionItem,
} from './roomPlanAiService.ts';

const parse = (items: Array<Record<string, unknown>>) => (
  parseRoomPlanVisionDraft({ canvas: { widthM: 10, heightM: 10 }, items }, { widthM: 10, heightM: 10 })
);
const box = { x: 40, y: 40, w: 20, h: 9 };

describe('côté regardé par chaque meuble', () => {
  it('garde le côté lu, et laisse tomber un angle droit au sens ambigu', () => {
    const [bar, bed, stairs] = parse([
      { kind: 'bar', ...box, faces: 'left', rotation: 90 },
      { kind: 'homeFurniture', homeStyle: 'bed', ...box, faces: 'top' },
      { kind: 'stairs', ...box, facing: 'right' },
    ]).items;
    assert.deepEqual([bar.faces, bar.rotation], ['left', undefined]);
    assert.equal(bed.faces, 'top');
    assert.equal(stairs.faces, 'right');
  });

  it('ignore un côté inconnu et garde un vrai angle de biais', () => {
    const [odd, oblique] = parse([
      { kind: 'bar', ...box, faces: 'nord', rotation: 90 },
      { kind: 'bar', ...box, faces: 'left', rotation: 35 },
    ]).items;
    assert.deepEqual([odd.faces, odd.rotation], [undefined, 90]);
    assert.deepEqual([oblique.faces, oblique.rotation], [undefined, 35]);
  });

  it('donne au canapé un angle, que les étapes suivantes savent corriger', () => {
    const turned = (faces: string) => parse([{ kind: 'loungeSofa', ...box, faces }]).items[0];
    assert.deepEqual(['bottom', 'right', 'top', 'left'].map((side) => turned(side).rotation), [0, 90, 180, 270]);
    assert.equal(turned('left').faces, undefined);
  });

  it('retourne un canapé qui regardait le mur auquel il est adossé', () => {
    const draft = parse([{ kind: 'loungeSofa', x: 40, y: 8, w: 22, h: 9, faces: 'top' }]);
    const sofa = arrangeVideoSpacing(draft).items[0];
    assert.equal(sofa.rotation, 0);
  });

  it('accepte la correction du côté à la relecture', () => {
    const draft = parse([{ kind: 'bar', ...box, faces: 'left' }, { kind: 'loungeSofa', ...box, faces: 'left' }]);
    const checked = applyRoomPlanVideoReview(draft, [], {
      checks: [
        { id: 'i0', verdict: 'fix', fix: { faces: 'right' } },
        { id: 'i1', verdict: 'fix', fix: { faces: 'top' } },
      ],
    }, []);
    const [bar, sofa] = checked.draft.items;
    assert.equal(bar.faces, 'right');
    assert.equal(sofa.rotation, 180);
  });

  it('une banquette devenue canapé ne garde pas deux sens contraires', () => {
    const row: RoomPlanVisionItem = { kind: 'row', x: 20, y: 0, w: 60, h: 6, anchor: 'box', label: 'Banquette', faces: 'top' };
    const sofa = videoBanquettesAsSofas({ ...parse([]), items: [row] }).items[0];
    assert.deepEqual([sofa.kind, sofa.rotation, sofa.faces], ['loungeSofa', 0, undefined]);
  });

  it('explique à l’IA ce qu’est l’avant de chaque meuble', () => {
    const prompt = roomPlanVideoSystemPrompt(true);
    assert.match(prompt, /"faces" = the side of the PLAN/);
    assert.match(prompt, /while going UP/);
  });
});
