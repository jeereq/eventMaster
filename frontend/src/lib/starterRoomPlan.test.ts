import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planRowSeats } from './planRowSeats.ts';
import { calculateBlueprintCapacity, type RoomType } from './roomLayoutUtils.ts';
import { suggestRoomSize } from './simulatorInsights.ts';
import { buildStarterRoomPlan } from './starterRoomPlan.ts';

const SIZES = [10, 25, 50, 100, 150, 250, 500, 1000];

/** Place de chaque fauteuil en mètres, comme le plan 2D et la 3D la calculent. */
function seatPoints(plan: ReturnType<typeof buildStarterRoomPlan>) {
  const { widthM, heightM } = plan.canvas;
  return plan.furniture.flatMap((item) => item.kind === 'row'
    ? planRowSeats({ x: item.x, y: item.y, capacity: item.seatCount, rotation: item.rotation, rowMeta: item as never }, plan.fixtures, widthM, heightM)
      .map((seat) => ({ x: (seat.xPct / 100) * widthM, y: (seat.yPct / 100) * heightM }))
    : []);
}

describe('plan type du simulateur', () => {
  it('place exactement le nombre d’invités à la taille conseillée', () => {
    for (const type of ['BANQUET', 'TENT', 'SIMPLE', 'CONFERENCE', 'AMPHITHEATER'] as RoomType[]) {
      for (const guests of SIZES) {
        assert.equal(calculateBlueprintCapacity(buildStarterRoomPlan(type, guests, suggestRoomSize(type, guests))), guests, `${type} ${guests}`);
      }
    }
  });

  it('garde les fauteuils dans la salle, hors de la scène et sans chevauchement', () => {
    for (const type of ['CONFERENCE', 'AMPHITHEATER'] as RoomType[]) {
      for (const guests of SIZES) {
        const plan = buildStarterRoomPlan(type, guests, suggestRoomSize(type, guests));
        const points = seatPoints(plan);
        const stage = plan.fixtures[0];
        const stageBottom = ((stage.y + stage.h) / 100) * plan.canvas.heightM;
        for (const p of points) {
          assert.ok(p.x > 0.4 && p.x < plan.canvas.widthM - 0.4 && p.y < plan.canvas.heightM - 0.4, `${type} ${guests} dans la salle (${p.x}, ${p.y})`);
          assert.ok(p.y > stageBottom + 0.3, `${type} ${guests} devant la scène`);
        }
        let closest = Infinity;
        points.forEach((a, i) => points.slice(i + 1).forEach((b) => { closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y)); }));
        assert.ok(closest > 0.45, `${type} ${guests} : ${closest.toFixed(2)} m entre deux fauteuils`);
      }
    }
  });

  it('espace les tables et les garde sous la scène', () => {
    for (const guests of SIZES) {
      const plan = buildStarterRoomPlan('BANQUET', guests, suggestRoomSize('BANQUET', guests));
      const { widthM, heightM } = plan.canvas;
      const tables = plan.furniture.map((item) => ({ x: (item.x / 100) * widthM, y: (item.y / 100) * heightM }));
      const stage = plan.fixtures[0];
      tables.forEach((a, i) => {
        assert.ok(a.y - 1.45 >= ((stage.y + stage.h) / 100) * heightM, `${guests} sous la scène`);
        assert.ok(a.x >= 1.45 && a.x <= widthM - 1.45 && a.y <= heightM - 1.45, `${guests} dans la salle`);
        tables.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2.89, `${guests} tables espacées`));
      });
    }
  });

  it('ne dessine pas plus de places que la salle n’en contient', () => {
    const plan = buildStarterRoomPlan('BANQUET', 300, { widthM: 12, heightM: 10 });
    assert.ok(calculateBlueprintCapacity(plan) < 100);
  });
});
