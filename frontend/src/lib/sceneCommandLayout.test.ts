import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sceneBarLayout } from './sceneCommandLayout.ts';

describe('sceneBarLayout', () => {
  it('téléphone : toute la largeur, noms sous les icônes', () => {
    assert.deepEqual(sceneBarLayout({ width: 360, cells: 5, hasViews: true }), { mode: 'stacked', full: true, maxWidth: null });
  });
  it('tablette : une ligne avec des menus', () => {
    assert.equal(sceneBarLayout({ width: 820, cells: 5, hasViews: true }).mode, 'row');
  });
  it('ordinateur : points de vue dépliés', () => {
    assert.equal(sceneBarLayout({ width: 1440, cells: 5, hasViews: true }).mode, 'wide');
  });
  it('sans points de vue (plan 2D), rien à déplier', () => {
    assert.equal(sceneBarLayout({ width: 1440, cells: 2, hasViews: false }).mode, 'row');
  });
  it('éditeur : s’arrête avant la barre posée en haut à droite', () => {
    const layout = sceneBarLayout({ width: 668, asideWidth: 300, cells: 4, hasViews: true });
    assert.deepEqual(layout, { mode: 'stacked', full: false, maxWidth: 340 });
  });
});
