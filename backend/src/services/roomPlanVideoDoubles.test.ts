import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.DATABASE_URL ??= 'postgres://test';

import type { RoomPlanVisionCustomObject, RoomPlanVisionItem } from './roomPlanAiService.ts';
import { tidyVideoReading } from './roomPlanVideoDoubles.ts';
import { ROOM_PLAN_VIDEO_INVENTORY_SYSTEM } from './roomPlanVideoReading.ts';

const canvas = { widthM: 12, heightM: 12 };
const at = (cx: number, cy: number, w: number, h: number) => ({
  x: ((cx - w / 2) / 12) * 100, y: ((cy - h / 2) / 12) * 100, w: (w / 12) * 100, h: (h / 12) * 100, anchor: 'box' as const,
});
const item = (kind: RoomPlanVisionItem['kind'], label: string, box: ReturnType<typeof at>, extra: Partial<RoomPlanVisionItem> = {}): RoomPlanVisionItem => ({ kind, label, ...box, ...extra });
const object = (name: string, box: ReturnType<typeof at>, heightM = 1): RoomPlanVisionCustomObject => ({
  name, x: box.x, y: box.y, w: box.w, h: box.h, frameUrl: 'https://x/0.jpg', box: { x: 0, y: 0, w: 1, h: 1 }, widthM: 1, depthM: 1, heightM, shape: 'cutout',
});

describe('sol lu deux fois', () => {
  const grass = item('zone', 'Gazon synthétique', at(6, 3.8, 11, 7.4), { material: 'grass', color: '#2f6b4a' });

  it('ne pose pas un tapis sur le gazon déjà relevé', () => {
    const again = item('carpet', 'Gazon synthétique', at(6, 3.7, 11.8, 7.2), { color: '#2f6b4a' });
    const { items } = tidyVideoReading([grass, again], [], canvas);
    assert.deepEqual(items, [grass]);
  });

  it('un gazon listé seul comme tapis devient un sol en gazon', () => {
    const { items } = tidyVideoReading([item('carpet', 'Gazon synthétique', at(6, 3.7, 11.8, 7.2), { color: '#2f6b4a' })], [], canvas);
    assert.equal(items[0].kind, 'zone');
    assert.equal(items[0].material, 'grass');
    assert.equal(items[0].color, '#2f6b4a');
  });

  it('garde un vrai tapis posé sur le sol, et le sol d’à côté', () => {
    const rug = item('carpet', 'Tapis', at(6, 4, 3, 2), { color: '#8a2030' });
    const paving = item('zone', 'Pavés', at(6, 9.7, 11.8, 4.4), { material: 'brick' });
    const dance = item('zone', 'Piste de danse', at(6, 3.8, 10.8, 7.2), { zoneKind: 'dance' });
    const { items } = tidyVideoReading([grass, rug, paving, dance], [], canvas);
    assert.deepEqual(items, [grass, rug, paving, dance]);
  });
});

describe('étagères du bar', () => {
  const bar = item('bar', 'Bar', at(6, 1.95, 3.8, 0.7), { faces: 'bottom' });

  it('les étagères lues à part rejoignent le bar', () => {
    const shelf = item('displayCase', 'Étagère à bouteilles', at(4.2, 0.35, 3, 0.4));
    const { items } = tidyVideoReading([bar, shelf], [], canvas);
    assert.deepEqual(items, [{ ...bar, barBack: true }]);
    const asObject = tidyVideoReading([bar], [object('Étagère à bouteilles', at(4.2, 0.35, 3, 0.4))], canvas);
    assert.deepEqual(asObject, { items: [{ ...bar, barBack: true }], customObjects: [] });
  });

  it('une étagère loin du bar, ou sans bouteilles, reste à sa place', () => {
    const far = item('displayCase', 'Étagère à bouteilles', at(6, 11, 3, 0.4));
    const books = item('displayCase', 'Étagère', at(4.2, 0.35, 3, 0.4));
    const { items } = tidyVideoReading([bar, far, books], [], canvas);
    assert.deepEqual(items, [bar, far, books]);
  });
});

describe('objets du catalogue', () => {
  it('un lave-mains n’est un bac à shampoing que dans un salon de coiffure', () => {
    const basin = item('washBasin', 'Lave-mains', at(10.5, 8.8, 0.55, 0.55));
    const [seen] = tidyVideoReading([basin], [], canvas).items;
    assert.equal(seen.kind, 'homeFurniture');
    assert.equal(seen.homeStyle, 'handWash');
    const salon = [basin, item('stylingStation', 'Poste de coiffage', at(2, 2, 1, 1))];
    assert.deepEqual(tidyVideoReading(salon, [], canvas).items, salon);
    const bowl = item('washBasin', 'Bac à shampoing', at(10.5, 8.8, 0.8, 1.4));
    assert.deepEqual(tidyVideoReading([bowl], [], canvas).items, [bowl]);
  });

  it('un sapin découpé dans l’image devient le sapin du catalogue, à sa hauteur', () => {
    const { items, customObjects } = tidyVideoReading([], [object('Sapin de Noël', at(7.7, 11.4, 1, 1), 2.3), object('Ventilateur mural', at(11, 1, 0.6, 0.3))], canvas);
    assert.deepEqual(items.map((i) => [i.kind, i.label, i.heightM]), [['landscape', 'Sapin de Noël', 2.3]]);
    assert.deepEqual(customObjects.map((o) => o.name), ['Ventilateur mural']);
  });

  it('un sapin listé des deux côtés ne compte qu’une fois', () => {
    const tree = item('landscape', 'Sapin de Noël', at(7.7, 11.4, 1, 1));
    const out = tidyVideoReading([tree], [object('Sapin de Noël', at(7.8, 11.3, 1, 1), 2.3)], canvas);
    assert.deepEqual(out, { items: [tree], customObjects: [] });
  });
});

it('la liste demandée à l’IA laisse les sols et les étagères du bar où ils sont déjà', () => {
  assert.match(ROOM_PLAN_VIDEO_INVENTORY_SYSTEM, /every floor covering: tiles, artificial grass/);
  assert.match(ROOM_PLAN_VIDEO_INVENTORY_SYSTEM, /never a line of their own/);
  assert.match(ROOM_PLAN_VIDEO_INVENTORY_SYSTEM, /"handWash"/);
});
