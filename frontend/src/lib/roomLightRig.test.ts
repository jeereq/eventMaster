import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  blendLightRigs, ceilingDownlights, daylightAccess, indoorDaylight, isRoofOpenToSky, lampLevel, mergeLamps,
  resolveLightRig, roofDaylightShare, sunReaches, type LightWall, type RoomCover, type RoomLamp,
} from './roomLightRig.ts';
import { resolveLightingPreset } from './roomRenderQuality.ts';
import { roomLampSlots, maxPointLights } from './roomRenderLoad.ts';
import { skylightWells } from './roomRoofGeometry.ts';

const outline = [{ x: -8, z: -6 }, { x: 8, z: -6 }, { x: 8, z: 6 }, { x: -8, z: 6 }];
const wall = (x0: number, z0: number, x1: number, z1: number, openings: LightWall['openings'] = []): LightWall => ({ x0, z0, x1, z1, heightM: 4, openings });
const windowAt = (t: number, widthM = 1.6, heightM = 1.6) => ({ kind: 'window', t, widthM, heightM });
/** Fenêtres au sud (z positif) seulement. */
const south = [wall(-8, -6, 8, -6), wall(8, -6, 8, 6), wall(8, 6, -8, 6, [windowAt(0.3), windowAt(0.7)]), wall(-8, 6, -8, -6)];
const blind = [wall(-8, -6, 8, -6), wall(8, -6, 8, 6), wall(8, 6, -8, 6, [{ kind: 'door', t: 0.5, widthM: 1.6, heightM: 2.1, style: 'double', material: 'wood' }]), wall(-8, 6, -8, -6)];

const cover = (over: Partial<RoomCover> = {}): RoomCover => ({ walled: true, covered: true, roofShare: 0, daylight: daylightAccess(outline, south, 4), ...over });
const chandeliers = { level: 1, color: '#ffdfae', placed: true };
const dark = { level: 0, color: '#ffdfae', placed: false };
/** Lumière reçue au milieu de la salle : le soleil arrêté par le toit ne compte pas. */
const received = (r: ReturnType<typeof resolveLightRig>) => (r.key.blocked ? 0 : r.key.intensity) + r.ambient.intensity + r.hemi.intensity + r.fill.intensity;

const day = resolveLightingPreset('day', 'BANQUET');
const night = resolveLightingPreset('night', 'BANQUET');
const banquet = resolveLightingPreset('auto', 'BANQUET');

test('un toit opaque arrête le jour, une toile en laisse passer, une verrière presque tout', () => {
  for (const style of ['flat', 'gabled', 'coffered'] as const) assert.equal(roofDaylightShare(style), 0);
  assert.ok(roofDaylightShare('tentSwag') > 0.1 && roofDaylightShare('tentSwag') < 0.5);
  for (const style of ['glassCanopy', 'clearTent', 'pergola'] as const) assert.equal(isRoofOpenToSky(style), true);
  for (const style of ['flat', 'tentSwag', 'skylight', 'dome'] as const) assert.equal(isRoofOpenToSky(style), false);
});

test('jour : sous le toit, la salle est bien plus sombre que dehors et le soleil est arrêté', () => {
  const open = resolveLightRig(day, cover({ covered: false }), dark, 'open');
  const inside = resolveLightRig(day, cover(), dark, 'inside');
  const outside = resolveLightRig(day, cover(), dark, 'outside');
  assert.equal(open.key.blocked, undefined);
  assert.equal(outside.key.blocked, true);
  assert.equal(outside.key.intensity, open.key.intensity, 'dehors, le toit et le terrain restent au soleil');
  assert.ok(received(inside) < received(open) / 3, `${received(inside)} contre ${received(open)}`);
});

test('le jour entre par les fenêtres et les portes vitrées, pas par une porte pleine', () => {
  const lit = daylightAccess(outline, south, 4);
  const none = daylightAccess(outline, blind, 4);
  assert.ok(lit.ratio > 0.02);
  assert.equal(none.ratio, 0);
  assert.ok(lit.from && lit.from.z > 0.99, 'le jour vient du sud');
  assert.ok(indoorDaylight(cover()) > indoorDaylight(cover({ daylight: none })));
  assert.equal(indoorDaylight(cover({ daylight: none })), 0);
  const glass = [...blind.slice(0, 2), wall(8, 6, -8, 6, [{ kind: 'door', t: 0.5, widthM: 1.6, heightM: 2.1, style: 'glass', material: 'glass' }]), blind[3]];
  assert.ok(daylightAccess(outline, glass, 4).ratio > 0);
  assert.ok(daylightAccess(outline, [], 4).ratio > 0.5, 'sans murs, le jour entre par les côtés');
});

test('le soleil ne passe que par une fenêtre qui le regarde', () => {
  const access = daylightAccess(outline, south, 4);
  assert.equal(sunReaches(access, [0, 20, 30]), true);
  assert.equal(sunReaches(access, [0, 20, -30]), false);
  const facing = resolveLightRig({ ...day, sunPosition: [0, 20, 30] }, cover(), chandeliers, 'inside');
  const away = resolveLightRig({ ...day, sunPosition: [0, 20, -30] }, cover(), chandeliers, 'inside');
  assert.deepEqual([facing.key.source, facing.key.blocked], ['sky', true]);
  assert.equal(away.key.source, 'lamps');
});

test('les lampes comptent : plus il y en a, plus la salle est claire, de jour comme de nuit', () => {
  for (const lighting of [day, night]) {
    const levels = [0, 0.4, 1].map((level) => received(resolveLightRig(lighting, cover({ daylight: daylightAccess(outline, blind, 4) }), { ...chandeliers, level }, 'inside')));
    assert.ok(levels[0] < levels[1] && levels[1] < levels[2], levels.join(' < '));
  }
  const weak = resolveLightRig(banquet, cover(), { ...chandeliers, level: 0.1 }, 'inside');
  const strong = resolveLightRig(banquet, cover(), { ...chandeliers, level: 1.2 }, 'inside');
  assert.ok(weak.key.intensity < strong.key.intensity);
});

test('ambiance de salle : la lumière part du plafond, avec ou sans toit, vue de partout', () => {
  for (const place of ['open', 'outside', 'inside'] as const) {
    const rig = resolveLightRig(banquet, cover(), chandeliers, place);
    assert.equal(rig.key.source, 'lamps');
    assert.equal(rig.lampPower, 1);
  }
  // Sans luminaire, les spots encastrés sont déjà comptés dans la lumière principale.
  assert.equal(resolveLightRig(banquet, cover(), dark, 'inside').lampPower, 0);
});

test('plein air et vue ouverte : rien ne change', () => {
  const rig = resolveLightRig(day, cover({ walled: false, covered: false }), dark, 'open');
  assert.equal(rig.key.intensity, day.keyIntensity);
  assert.equal(rig.hemi.intensity, day.hemiIntensity);
  assert.equal(rig.environment, 1);
});

test('lampes réunies : le nombre est respecté, la plus proche voisine d’abord', () => {
  const lamp = (x: number, z: number, intensity = 10): RoomLamp => ({ x, y: 3, z, color: '#ffffff', intensity, reach: 10 });
  const merged = mergeLamps([lamp(-6, 0), lamp(-5.6, 0), lamp(0, 0), lamp(6, 0)], 3);
  assert.equal(merged.length, 3);
  assert.ok(merged.some((l) => Math.abs(l.x + 5.8) < 0.01 && l.intensity > 19 && l.intensity <= 20));
  assert.equal(mergeLamps([lamp(0, 0, 0)], 3).length, 0, 'une lampe éteinte n’éclaire pas');
  const far = mergeLamps([lamp(-6, 0), lamp(6, 0)], 1)[0];
  assert.ok(far.intensity < 10, 'deux lampes éloignées ne font pas une tache deux fois plus vive au milieu');
});

test('spots encastrés : sous le plafond, dans la salle, et d’un éclairage constant', () => {
  const small = ceilingDownlights(outline, 4);
  const big = ceilingDownlights(outline.map((p) => ({ x: p.x * 4, z: p.z * 4 })), 6);
  assert.ok(small.length >= 12 && big.length <= 70);
  assert.ok(small.every((s) => Math.abs(s.x) < 7.5 && Math.abs(s.z) < 5.5 && s.y < 4));
  assert.ok(Math.abs(lampLevel(small, 192) - 0.8) < 0.01);
  assert.ok(Math.abs(lampLevel(big, 192 * 16) - 0.8) < 0.01);
});

test('passage dehors → dedans : l’ancienne lumière s’éteint avant que l’autre s’allume', () => {
  const a = resolveLightRig(day, cover(), chandeliers, 'open');
  const b = resolveLightRig(day, cover(), chandeliers, 'inside');
  assert.deepEqual(blendLightRigs(a, b, 1).key.blocked, b.key.blocked);
  assert.ok(blendLightRigs(a, b, 0.5).key.intensity < 0.01);
  assert.ok(Math.abs(blendLightRigs(a, b, 0).hemi.intensity - a.hemi.intensity) < 1e-9);
  assert.ok(Math.abs(blendLightRigs(a, b, 1).hemi.intensity - b.hemi.intensity) < 1e-9);
});

test('les luminaires laissent de la place aux autres lampes', () => {
  for (const q of ['draft', 'standard', 'showcase'] as const) {
    for (const touch of [true, false]) assert.ok(roomLampSlots(q, touch) <= maxPointLights(q, touch));
  }
});

test('puits de lumière : deux ouvertures dans l’emprise du toit', () => {
  const wells = skylightWells(outline);
  assert.equal(wells.length, 2);
  assert.ok(wells.every((w) => w.minX > -8 && w.maxX < 8 && w.minZ > -6 && w.maxZ < 6));
  assert.ok(wells[0].maxX < wells[1].minX);
});
