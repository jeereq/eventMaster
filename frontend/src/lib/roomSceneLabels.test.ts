import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pickSceneLabels, sceneLabelScale, type SceneLabelBox } from './roomSceneLabels.ts';
import { hungOnWall, wallBlocksSight, wallHidesRoom, wallScreen } from './roomSeeThroughWalls.ts';

const label = (over: Partial<SceneLabelBox>): SceneLabelBox => ({ x: 100, y: 100, w: 80, h: 20, distance: 10, priority: 0, ...over });

describe('étiquettes de la vue 3D', () => {
  it('ne grossissent pas de près et rapetissent à peine au loin', () => {
    assert.equal(sceneLabelScale(0.5), 1);
    assert.equal(sceneLabelScale(500), 0.8);
    assert.ok(sceneLabelScale(15) < 1 && sceneLabelScale(15) > 0.8);
  });

  it('de deux étiquettes qui se touchent, la plus proche reste', () => {
    assert.deepEqual([...pickSceneLabels([label({ distance: 12 }), label({ x: 130, distance: 6 }), label({ x: 400 })])].sort(), [1, 2]);
  });

  it('l’objet sélectionné passe devant tout le monde', () => {
    assert.deepEqual([...pickSceneLabels([label({ distance: 3 }), label({ distance: 20, priority: 2 })])], [1]);
  });

  it('celle déjà affichée ne clignote pas pour quelques centimètres', () => {
    assert.deepEqual([...pickSceneLabels([label({ distance: 10 }), label({ distance: 10.5, shown: true })])], [1]);
  });

  it('aucune ne passe sous une barre d’outils', () => {
    assert.equal(pickSceneLabels([label({ y: 30 })], [{ left: 0, right: 300, top: 0, bottom: 50 }]).size, 0);
  });
});

describe('murs qui cachent la salle', () => {
  const room = [{ x: -5, z: -5 }, { x: 5, z: -5 }, { x: 5, z: 5 }, { x: -5, z: 5 }];
  const south = wallScreen({ id: 'bas', x0: -5, z0: 5, x1: 5, z1: 5, topM: 3 }, room);
  const inner = wallScreen({ id: 'cloison', x0: 0, z0: -5, x1: 0, z1: 5, topM: 3 }, room);

  it('le dehors est du bon côté, une cloison n’en a pas', () => {
    assert.equal(south.out?.z, 1);
    assert.equal(inner.out, undefined);
    assert.equal(wallScreen({ id: 'bas', x0: 5, z0: 5, x1: -5, z1: 5, topM: 3 }, room).out?.z, 1);
  });

  it('un mur s’efface vu du dehors, pas vu de la salle ni de haut', () => {
    assert.equal(wallHidesRoom(south, { x: 0, y: 4, z: 14 }), true);
    assert.equal(wallHidesRoom(south, { x: 0, y: 1.6, z: 0 }), false);
    assert.equal(wallHidesRoom(south, { x: 0, y: 1.6, z: 5.2 }), false);
    assert.equal(wallHidesRoom(south, { x: 0, y: 20, z: 12 }), false);
    assert.equal(wallHidesRoom(inner, { x: 9, y: 2, z: 0 }), false);
  });

  it('un mur coupe la vue vers ce qu’il cache, sauf par-dessus', () => {
    const eye = { x: 0, y: 1.6, z: 12 };
    assert.equal(wallBlocksSight(south, eye, { x: 0, y: 1, z: 0 }), true);
    assert.equal(wallBlocksSight(south, { ...eye, y: 14 }, { x: 0, y: 1, z: 0 }), false);
    assert.equal(wallBlocksSight(south, eye, { x: 0, y: 1, z: 8 }), false);
    assert.equal(wallBlocksSight(south, eye, { x: 30, y: 1, z: 0 }), false);
  });

  it('une télévision accrochée suit son mur, un objet au milieu de la salle n’en suit aucun', () => {
    const east = wallScreen({ id: 'droite', x0: 5, z0: -5, x1: 5, z1: 5, topM: 3 }, room);
    const walls = [south, inner, east];
    assert.equal(hungOnWall(walls, { x: 1, z: 4.8, depthM: 0.3 })?.id, 'bas');
    assert.equal(hungOnWall(walls, { x: 4.7, z: 4.9, depthM: 0.3 })?.id, 'bas');
    assert.equal(hungOnWall(walls, { x: 1, z: 2, depthM: 0.3 }), undefined);
    // Une cloison ne s’efface jamais : ce qu’elle porte non plus.
    assert.equal(hungOnWall(walls, { x: 0.1, z: 0, depthM: 0.3 }), undefined);
  });
});
