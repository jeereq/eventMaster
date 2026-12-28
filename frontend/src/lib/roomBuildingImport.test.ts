import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { activeFootprint, buildingRooms, canJoinSpace, joinImportedSpace, nextRoomName, storySlabs, unionOutline } from './roomBuildingImport.ts';
import { auditRoomNorms, outlineAreaM2 } from './roomSafetyNorms.ts';
import { innerOpenings } from './roomWallPassages.ts';
import type { RoomLayoutBlueprint, RoomWallOpening, RoomWallSegment } from './roomLayoutUtils.ts';

type Door = { t: number; kind?: 'door' | 'window' };
let serial = 0;
const opening = ({ t, kind = 'door' }: Door): RoomWallOpening => ({
  id: `op${serial += 1}`, kind, t, widthM: 1, heightM: 2.1, style: kind === 'door' ? 'single' : 'casement', ...(kind === 'window' ? { sillM: 0.9 } : {}),
}) as RoomWallOpening;
/** Salle filmée : murs sur les bords du plan, dans le sens horaire depuis le coin haut gauche. */
function room(widthM: number, heightM: number, over: { doors?: Partial<Record<'top' | 'right' | 'bottom' | 'left', Door[]>>; color?: string; ceilingM?: number; floor?: string } = {}): RoomLayoutBlueprint {
  const corners = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const walls = (['top', 'right', 'bottom', 'left'] as const).map((side, i): RoomWallSegment => ({
    id: `${side}-${serial += 1}`, start: corners[i], end: corners[(i + 1) % 4], heightM: over.ceilingM ?? 3, thicknessM: 0.2,
    texture: 'plaster', color: over.color ?? '#ffffff', openings: (over.doors?.[side] ?? []).map(opening),
  }));
  return {
    version: 1, roomType: 'CUSTOM' as RoomLayoutBlueprint['roomType'], canvas: { widthM, heightM }, walls, furniture: [], fixtures: [],
    roomOutline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 },
    metadata: { totalSeats: 0, floorType: (over.floor ?? 'parquet') as never },
  };
}
const metres = (plan: RoomLayoutBlueprint, p: { x: number; y: number }) => [
  Math.round(p.x * plan.canvas.widthM) / 100, Math.round(p.y * plan.canvas.heightM) / 100,
];
const rects = (plan: RoomLayoutBlueprint) => buildingRooms(plan).map(({ name, rect }) => [name, ...[rect.x, rect.y, rect.w, rect.h].map((v) => Math.round(v * 100) / 100)]);
/** Portes réelles (hors simples passages), en mètres sur le plan. */
const doors = (plan: RoomLayoutBlueprint) => (plan.walls ?? []).flatMap((w) => (w.openings ?? []).filter((o) => o.kind === 'door' && !o.bare).map((o) => (
  metres(plan, { x: w.start.x + (w.end.x - w.start.x) * o.t, y: w.start.y + (w.end.y - w.start.y) * o.t })
)));

describe('ajouter un espace à côté', () => {
  it('agrandit le plan sans étirer ce qui y est déjà', () => {
    const hall = room(10, 8);
    hall.fixtures = [{ id: 'bar', kind: 'bar', x: 10, y: 50, w: 20, h: 10 }] as never;
    hall.furniture = [{ id: 't1', kind: 'table', name: 'T1', shape: 'round', capacity: 8, chairType: 'CHIAVARI', x: 50, y: 50 }] as never;
    const { blueprint, warnings } = joinImportedSpace(hall, room(6, 5), { where: 'right', name: 'Cuisine' });
    assert.deepEqual(rects(blueprint), [['Salle principale', 0, 0, 10, 8], ['Cuisine', 10.06, 0, 6, 5]]);
    assert.deepEqual(blueprint.canvas, { widthM: 16.06, heightM: 8 });
    const bar = blueprint.fixtures[0];
    assert.deepEqual([...metres(blueprint, bar), ...metres(blueprint, { x: bar.w, y: bar.h })], [1, 4, 2, 0.8]);
    const table = blueprint.furniture.find((f) => f.id === 't1')!;
    assert.deepEqual(metres(blueprint, table), [5, 4]);
    assert.match(warnings.join(), /Aucune porte filmée entre « Salle principale » et « Cuisine »/);
  });

  it('à gauche et derrière, décale tout le plan au lieu de sortir du cadre', () => {
    const left = joinImportedSpace(room(10, 8), room(6, 5), { where: 'left', name: 'A' }).blueprint;
    assert.deepEqual(rects(left), [['Salle principale', 6.06, 0, 10, 8], ['A', 0, 0, 6, 5]]);
    const back = joinImportedSpace(room(10, 8), room(6, 5), { where: 'back', name: 'A' }).blueprint;
    assert.deepEqual(rects(back), [['Salle principale', 0, 5.06, 10, 8], ['A', 0, 0, 6, 5]]);
  });

  it('met les portes face à face et ne pose qu’une porte', () => {
    const hall = room(10, 8, { doors: { right: [{ t: 0.75 }] } });
    const kitchen = room(6, 4, { doors: { left: [{ t: 0.5 }] } });
    const { blueprint, warnings } = joinImportedSpace(hall, kitchen, { where: 'right', name: 'Cuisine' });
    assert.deepEqual(rects(blueprint)[1], ['Cuisine', 10.06, 4, 6, 4]);
    assert.deepEqual(doors(blueprint), [[10, 6]]);
    assert.deepEqual(warnings, []);
  });

  it('tourne l’espace pour que sa porte donne sur la salle voisine', () => {
    const kitchen = room(6, 4, { doors: { bottom: [{ t: 0.5 }] } });
    kitchen.fixtures = [{ id: 'four', kind: 'pizzaOven', x: 0, y: 0, w: 25, h: 25, rotation: 0 }] as never;
    const { blueprint, turns } = joinImportedSpace(room(10, 8, { doors: { right: [{ t: 0.5 }] } }), kitchen, { where: 'right', name: 'Cuisine' });
    assert.equal(turns, 1);
    assert.deepEqual(rects(blueprint)[1], ['Cuisine', 10.06, 1, 4, 6]);
    assert.deepEqual(doors(blueprint), [[10, 4]]);
    // Le four du coin haut gauche passe dans le coin haut droit, sa taille d’origine gardée.
    const oven = blueprint.fixtures[0];
    assert.equal(oven.rotation, 270);
    assert.deepEqual(metres(blueprint, { x: oven.w, y: oven.h }), [1.5, 1]);
    assert.deepEqual(metres(blueprint, { x: oven.x + oven.w / 2, y: oven.y + oven.h / 2 }), [13.56, 1.75]);
  });

  it('garde la rotation choisie à la main', () => {
    const { turns, blueprint } = joinImportedSpace(room(10, 8), room(6, 4), { where: 'right', name: 'A', turns: 3 });
    assert.equal(turns, 3);
    assert.deepEqual(rects(blueprint)[1].slice(3), [4, 6]);
  });
});

describe('mur entre deux salles', () => {
  const hall = () => room(10, 8, { color: '#aa0000', doors: { right: [{ t: 0.25 }] } });
  const joined = () => joinImportedSpace(hall(), room(6, 5, { color: '#00aa00' }), { where: 'right', name: 'A' }).blueprint;

  it('chaque salle garde sa peinture : mur en place d’un côté, parement de l’autre', () => {
    const plan = joined();
    const shared = plan.walls!.filter((w) => Math.abs(w.start.x - w.end.x) < 0.01 && metres(plan, w.start)[0] > 9.9 && metres(plan, w.start)[0] < 10.3);
    assert.deepEqual(shared.map((w) => [w.color, w.thicknessM, metres(plan, w.start)[0]]), [['#aa0000', 0.2, 10], ['#00aa00', 0.06, 10.13]]);
  });

  it('le parement est percé là où le mur a une porte', () => {
    const lining = joined().walls!.find((w) => w.thicknessM === 0.06)!;
    assert.deepEqual(lining.openings!.map((o) => [o.kind, o.bare]), [['door', true]]);
    const plan = joined();
    const cut = plan.walls!.find((w) => w.thicknessM === 0.06)!;
    assert.equal(metres(plan, { x: 0, y: cut.start.y + (cut.end.y - cut.start.y) * cut.openings![0].t })[1], 2);
  });

  it('note la face côté salle de chaque mur', () => {
    const plan = joined();
    const side = (color: string, x: number) => plan.walls!.find((w) => w.color === color && metres(plan, w.start)[0] > x - 0.3 && metres(plan, w.end)[0] > x - 0.3 && metres(plan, w.start)[0] < x + 0.3)!;
    // Mur de droite du hall, parcouru vers le bas : sa salle est à gauche du plan, donc à droite du marcheur.
    assert.equal(side('#aa0000', 10).inner, 1);
    // Parement, parcouru vers le haut : sa salle est à droite du plan.
    assert.equal(side('#00aa00', 10.13).inner, 1);
    assert.ok(plan.walls!.every((w) => w.inner));
  });

  it('un mur plus long que la salle voisine garde son reste', () => {
    const plan = joinImportedSpace(room(10, 4), room(6, 9), { where: 'right', name: 'A' }).blueprint;
    const left = plan.walls!.filter((w) => Math.abs(w.start.x - w.end.x) < 0.01 && metres(plan, w.start)[0] > 10.01 && metres(plan, w.start)[0] < 10.3);
    assert.deepEqual(left.map((w) => [w.thicknessM, Math.abs(metres(plan, w.start)[1] - metres(plan, w.end)[1])]).sort(), [[0.06, 4], [0.2, 5]]);
  });

  it('une fresque reste sur le morceau de mur où elle a été vue', () => {
    const added = room(6, 9);
    const wallId = added.walls![3].id;
    const mural = { wallId, art: { id: 'm', kind: 'image', t: 0.1, widthM: 1, heightM: 1 }, frameUrl: '', corners: [] } as never;
    const { blueprint, murals } = joinImportedSpace(room(10, 4), added, { where: 'right', name: 'A' }, { murals: [mural] });
    const wall = blueprint.walls!.find((w) => w.id === murals[0].wallId)!;
    // Mur de gauche parcouru vers le haut : 10 % depuis le bas = 8,1 m, sur le reste non mitoyen.
    assert.equal(wall.thicknessM, 0.2);
    assert.equal(Math.round((wall.start.y + (wall.end.y - wall.start.y) * murals[0].art.t) * blueprint.canvas.heightM) / 100, 8.1);
  });
});

describe('plusieurs espaces', () => {
  it('se posent à la suite sans se chevaucher', () => {
    let plan = joinImportedSpace(room(10, 12), room(6, 5), { where: 'right', name: 'A' }).blueprint;
    const hall = buildingRooms(plan)[0].id;
    assert.equal(buildingRooms(plan).find((r) => r.id === hall)!.name, 'Salle principale');
    plan = joinImportedSpace(plan, room(6, 5), { where: 'right', name: 'B', besideId: hall }).blueprint;
    assert.deepEqual(rects(plan).sort(), [['A', 10.06, 0, 6, 5], ['B', 10.06, 5.06, 6, 5], ['Salle principale', 0, 0, 10, 12]]);
    assert.equal(nextRoomName(plan), 'Salle 4');
  });

  it('le sol suit le contour en L, et un rectangle reste un rectangle', () => {
    const plan = joinImportedSpace(room(10, 8), room(6, 5), { where: 'right', name: 'A' }).blueprint;
    assert.equal(plan.roomOutline!.shape, 'custom');
    assert.equal(plan.roomOutline!.points!.length, 6);
    assert.equal(joinImportedSpace(room(10, 8), room(6, 8), { where: 'right', name: 'A' }).blueprint.roomOutline!.shape, 'rectangle');
    assert.equal(unionOutline([{ x: 0, y: 0, w: 2, h: 2 }, { x: 9, y: 9, w: 2, h: 2 }]), null);
  });

  it('chaque salle garde son sol et son plafond', () => {
    const plan = joinImportedSpace(room(10, 8), room(6, 5, { floor: 'marble', ceilingM: 2.5 }), { where: 'right', name: 'A' }).blueprint;
    const spaces = plan.furniture.flatMap((f) => (f.kind === 'zone' && f.space ? [f.space] : []));
    assert.deepEqual(spaces, [{ ceilingM: 3 }, { floorType: 'marble', floorColor: undefined, ceilingM: 2.5 }]);
  });
});

describe('à l’étage', () => {
  it('crée un étage au-dessus du plafond, à l’aplomb de la salle', () => {
    const { blueprint } = joinImportedSpace(room(10, 8, { ceilingM: 4 }), room(6, 5), { where: 'story', name: 'Salon VIP' });
    const stories = blueprint.metadata.stories!;
    assert.deepEqual(stories.map((s) => [s.label, s.elevationM]), [['RDC', 0], ['1er étage', 4.3]]);
    assert.equal(blueprint.metadata.activeStoryId, stories[1].id);
    assert.equal(blueprint.walls!.filter((w) => w.storyId === stories[1].id).length, 4);
    assert.deepEqual(blueprint.canvas, { widthM: 10, heightM: 8 });
  });

  it('pose l’escalier du haut sur celui du bas', () => {
    const stairs = (x: number) => [{ id: `s${x}`, kind: 'stairs', x, y: 0, w: 10, h: 20 }] as never;
    const hall = { ...room(10, 8), fixtures: stairs(70) };
    const { blueprint } = joinImportedSpace(hall, { ...room(5, 8), fixtures: stairs(80) }, { where: 'story', name: 'A' });
    const [low, high] = blueprint.fixtures.map((f) => metres(blueprint, { x: f.x + f.w / 2, y: 0 })[0]);
    assert.equal(low, high);
  });
});

it('un plan vide ne propose pas d’ajouter un espace', () => {
  assert.equal(canJoinSpace(room(10, 8)), false);
  assert.equal(canJoinSpace(room(10, 8, { doors: { top: [{ t: 0.5 }] } })), true);
});

describe('bâtiment assemblé : ce qui se compte et se dessine', () => {
  it('une porte passe avant une fenêtre du mur mitoyen, sinon la salle serait sans accès', () => {
    const hall = room(10, 4, { doors: { right: [{ t: 0.5, kind: 'window' }] } });
    const { blueprint, warnings } = joinImportedSpace(hall, room(6, 4, { doors: { left: [{ t: 0.5 }] } }), { where: 'right', name: 'Cuisine' });
    assert.deepEqual(doors(blueprint), [[10, 2]]);
    assert.equal(blueprint.walls!.flatMap((w) => w.openings).filter((o) => o.kind === 'window').length, 0);
    assert.deepEqual(warnings, []);
  });

  it('une porte vue d’un seul côté s’ouvre à côté des fenêtres et des meubles du mur voisin', () => {
    const hall = room(10, 8, { doors: { right: [{ t: 0.25, kind: 'window' }] } });
    hall.fixtures = [
      { id: 'tapis', kind: 'carpet', x: 90, y: 40, w: 10, h: 20 },
      { id: 'tele', kind: 'screen', x: 96, y: 40, w: 4, h: 15 },
    ] as never;
    const { blueprint } = joinImportedSpace(hall, room(6, 3, { doors: { left: [{ t: 0.5 }] } }), { where: 'right', name: 'Cuisine' });
    const [[, y]] = doors(blueprint);
    // Fenêtre de 1,5 à 2,5 m, télé de 3,2 à 4,4 m.
    assert.equal(y >= 4.4 + 0.55, true, `porte à ${y} m`);
    assert.equal(blueprint.walls!.flatMap((w) => w.openings).filter((o) => o.kind === 'window').length, 1);
  });

  it('garde les murs d’un plan qui les déduit de son contour', () => {
    const base = { ...room(20, 10), walls: undefined, roomOutline: { shape: 'rectangle', x: 5, y: 10, w: 90, h: 80 } } as RoomLayoutBlueprint;
    const { blueprint } = joinImportedSpace(base, room(6, 4), { where: 'right', name: 'Cuisine' });
    assert.equal(blueprint.walls!.filter((w) => !w.id.match(/^(top|right|bottom|left)-/)).length, 4);
    assert.deepEqual(rects(blueprint)[0], ['Salle principale', 1, 1, 18, 8]);
    assert.equal(rects(blueprint)[1][1] as number > 19, true);
  });

  it('reprend le nom donné à la première salle', () => {
    const { blueprint } = joinImportedSpace(room(10, 8), room(6, 4), { where: 'right', name: 'Cuisine', firstName: 'Hall' });
    assert.deepEqual(buildingRooms(blueprint).map((r) => r.name), ['Hall', 'Cuisine']);
  });

  it('une porte entre deux salles n’est pas une sortie', () => {
    const hall = room(10, 8, { doors: { right: [{ t: 0.5 }], bottom: [{ t: 0.5 }] } });
    const { blueprint } = joinImportedSpace(hall, room(6, 8, { doors: { left: [{ t: 0.5 }] } }), { where: 'right', name: 'Cuisine' });
    assert.equal(innerOpenings(blueprint.walls, blueprint.canvas).size, 2);
    blueprint.metadata.totalSeats = 10;
    assert.match(auditRoomNorms(blueprint as never).find((c) => c.id === 'exits')!.detail, /^1 issue/);
    assert.equal(Math.round(outlineAreaM2(blueprint as never)), 128);
  });

  it('l’étage a sa propre dalle, le contour reste celui du rez-de-chaussée', () => {
    const { blueprint } = joinImportedSpace(room(10, 8), room(5, 4), { where: 'story', name: 'Bureau' });
    assert.equal(blueprint.roomOutline?.shape, 'rectangle');
    const [ground, up] = blueprint.metadata.stories!;
    assert.equal(blueprint.metadata.activeStoryId, up.id);
    const footprint = activeFootprint(blueprint)!;
    assert.equal(footprint.shape, 'custom');
    assert.deepEqual(footprint.points!.map((p) => metres(blueprint, p)), [[0, 0], [5.1, 0], [5.1, 4.1], [0, 4.1]]);
    assert.equal(storySlabs(blueprint, ground.id).length, 1);
    assert.equal(storySlabs(blueprint, up.id).length, 1);
    assert.equal(Math.round(outlineAreaM2(blueprint as never)), 100);
  });

  it('une deuxième salle à l’étage rejoint le premier étage, sans chevaucher l’autre', () => {
    const hall = joinImportedSpace(room(10, 8), room(6, 8), { where: 'right', name: 'Salon' }).blueprint;
    const [main, salon] = buildingRooms(hall);
    const first = joinImportedSpace(hall, room(5, 4), { where: 'story', besideId: main.id, name: 'Bureau' });
    assert.match(first.warnings.join(), /Aucun escalier filmé/);
    const second = joinImportedSpace(first.blueprint, room(5, 4), { where: 'story', besideId: salon.id, name: 'Chambre' }).blueprint;
    const third = joinImportedSpace(second, room(4, 4), { where: 'story', besideId: main.id, name: 'Bain' }).blueprint;
    assert.equal(third.metadata.stories!.length, 2);
    assert.deepEqual(rects(third).slice(2), [['Bureau', 0, 0, 5, 4], ['Chambre', 10.06, 0, 5, 4], ['Bain', 5.06, 0, 4, 4]]);
    // À côté d’une salle du bas : on reste en bas, même si l’étage est affiché.
    const yard = joinImportedSpace(third, room(4, 4), { where: 'left', besideId: main.id, name: 'Cour' }).blueprint;
    assert.equal(buildingRooms(yard).at(-1)!.storyId, yard.metadata.stories![0].id);
  });

  it('propose un nom d’après l’usage filmé', () => {
    const { blueprint } = joinImportedSpace(room(10, 8), room(6, 4), { where: 'right', name: 'Chambre' });
    assert.equal(nextRoomName(blueprint, 'bedroom'), 'Chambre 2');
    assert.equal(nextRoomName(blueprint, 'kitchen'), 'Cuisine');
    assert.equal(nextRoomName(blueprint, 'other'), 'Salle 3');
  });

  it('masque le toit d’un bâtiment à étages et le dit', () => {
    const base = room(10, 8);
    base.metadata.showRoof = true;
    const { blueprint, warnings } = joinImportedSpace(base, room(5, 4), { where: 'story', name: 'Bureau' });
    assert.equal(blueprint.metadata.showRoof, false);
    assert.match(warnings.join(), /toit a été masqué/);
  });
});
