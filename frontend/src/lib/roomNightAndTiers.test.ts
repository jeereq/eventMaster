import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomTemplate, resolveBlueprintWalls, type RoomLayoutBlueprint } from './roomLayoutUtils.ts';
import { clearOfRisers } from './roomAudienceView.ts';
import { isDimmedHouse, resolveLightingPreset } from './roomRenderQuality.ts';
import { resolveWindowView } from './roomWindowView.ts';

const room = (id: string) => applyRoomTemplate(id) as RoomLayoutBlueprint;
// Porte au milieu du mur du fond, derrière les gradins, à hauteur d'yeux.
const backDoor = (bp: RoomLayoutBlueprint) => ({
  pos: [0, 1.6, bp.canvas.heightM * 0.37] as [number, number, number],
  target: [0, 1.15, 0] as [number, number, number],
});
const topRow = (bp: RoomLayoutBlueprint) => Math.max(...bp.furniture.map((f) => (f.kind === 'row' ? f.elevationM ?? 0 : 0)));

describe('salles en gradins', () => {
  it('laisse la place de se tenir debout sous le plafond au dernier rang', () => {
    for (const id of ['amphitheater-small', 'amphitheater-slope', 'modern-auditorium', 'circular-auditorium', 'chairs-cinema']) {
      const bp = room(id);
      assert.ok(resolveBlueprintWalls(bp)[0].heightM >= topRow(bp) + 2.5, id);
    }
  });

  it('garde 3 m dans une salle plate et la hauteur choisie par l’utilisateur', () => {
    assert.equal(resolveBlueprintWalls({ ...room('banquet-honor'), walls: [] })[0].heightM, 3);
    const bp = room('modern-auditorium');
    const own = resolveBlueprintWalls(bp).map((w) => ({ ...w, heightM: 3.2 }));
    assert.equal(resolveBlueprintWalls({ ...bp, walls: own })[0].heightM, 3.2);
  });

  it('entre au-dessus du dernier gradin, sans traverser le plafond', () => {
    for (const id of ['amphitheater-small', 'modern-auditorium', 'circular-auditorium']) {
      const bp = room(id);
      const ceilingM = resolveBlueprintWalls(bp)[0].heightM;
      const pose = clearOfRisers(bp, backDoor(bp), { ceilingM });
      assert.ok(pose.pos[1] >= topRow(bp) + 1.1, `${id} : au-dessus des rangs`);
      assert.ok(pose.pos[1] < ceilingM, `${id} : sous le plafond`);
    }
    // Salle déjà enregistrée avec un plafond trop bas : on descend de quelques rangs.
    const low = room('modern-auditorium');
    assert.ok(clearOfRisers(low, backDoor(low), { ceilingM: 3 }).pos[1] < 3);
  });

  it('ne pose pas de fenêtre derrière le rideau de scène', () => {
    const bp = room('amphitheater-slope');
    const [north] = [...resolveBlueprintWalls(bp)].sort((a, b) => a.start.y + a.end.y - (b.start.y + b.end.y));
    assert.equal((north.openings ?? []).filter((o) => o.kind === 'window').length, 0);
  });
});

describe('lumières', () => {
  it('allume la salle en conférence, garde la pénombre du spectacle en automatique', () => {
    const talk = resolveLightingPreset('conference', 'AMPHITHEATER');
    const show = resolveLightingPreset('auto', 'AMPHITHEATER');
    assert.ok((talk.stageLight ?? 0) > 0 && !isDimmedHouse(talk));
    assert.ok(isDimmedHouse(show));
    assert.equal(resolveWindowView(talk, false), 'day');
    assert.equal(resolveWindowView(show, false), 'dim');
    assert.equal(resolveLightingPreset('conference', 'CONFERENCE').stageLight, undefined);
  });

  it('la nuit reste plus sombre que le crépuscule mais lisible', () => {
    const night = resolveLightingPreset('night', 'BANQUET');
    const day = resolveLightingPreset('day', 'BANQUET');
    const light = (l: typeof night) => (l.keyIntensity + l.hemiIntensity + l.ambient) * l.exposure;
    assert.ok(light(night) > 2 && light(night) < light(day));
  });
});

describe('crépuscule', () => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  it('ne teinte ni la brume ni le ciel en rose : le vert ne tombe jamais sous le bleu et le rouge', () => {
    const dusk = resolveLightingPreset('dusk', 'BANQUET');
    for (const key of ['fogColor', 'hemiSky', 'hemiGround', 'fillColor', 'bounceColor', 'skyHorizon'] as const) {
      const [r, g, b] = rgb(dusk[key]);
      assert.ok(g >= Math.min(r, b), `${key} ${dusk[key]} tire sur le magenta`);
    }
  });

  it('garde un soleil bas qui domine les lumières d’appoint', () => {
    const dusk = resolveLightingPreset('dusk', 'BANQUET');
    const [x, y, z] = dusk.sunPosition;
    const elevation = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
    assert.ok(elevation > 5 && elevation < 20, `${elevation}°`);
    assert.ok(dusk.keyIntensity > dusk.fillIntensity + dusk.hemiIntensity + dusk.bounceIntensity);
  });
});
