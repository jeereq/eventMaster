import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { SURFACE_MEANS } from './roomSurfaceMeans.ts';
import { isNoTint, isWoodStain, keptMaterial, surfaceMean, surfaceTint, surfaceTintCss } from './roomSurfaceTint.ts';

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** Couleur obtenue : teinte moyenne de la texture × facteur, en lumière linéaire. */
const result = (color: string, mean: string) => surfaceTint(color, mean).map((f, i) => f * lin(rgb(mean)[i]));
const near = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

describe('teinte des matières', () => {
  it('connaît la teinte de chaque texture maison', () => {
    const files = readdirSync(new URL('../../public/floors/gen/', import.meta.url))
      .filter((f) => f.endsWith('.jpg') && !/-(normal|rough)\.jpg$/.test(f)).map((f) => f.slice(0, -4));
    assert.deepEqual(files.filter((f) => !SURFACE_MEANS[f]), []);
    assert.equal(surfaceMean('/floors/gen/oak-planks-2k.webp'), SURFACE_MEANS['oak-planks']);
    assert.equal(surfaceMean('/ailleurs/photo.jpg'), undefined);
  });

  it('donne la couleur demandée à une matière déjà colorée', () => {
    for (const [color, mean] of [['#1e3a5f', '#c3c0b9'], ['#b98d5a', SURFACE_MEANS['wall-cladding']], ['#5c4030', SURFACE_MEANS['table-walnut']]]) {
      assert.ok(near(result(color, mean), rgb(color).map(lin), 0.004), `${color} sur ${mean}`);
    }
  });

  it('laisse le bois naturel sous un blanc cassé', () => {
    const oak = SURFACE_MEANS['oak-planks'];
    assert.deepEqual(surfaceTint('#ffffff', oak), [1, 1, 1]);
    assert.ok(surfaceTint('#f5f0e8', oak).every((f) => f <= 1 && f > 0.75));
    assert.equal(keptMaterial('#f5f0e8', oak), 1);
    // Un gris clair laisse une moquette bleu nuit bleue, mais s’applique à une fibre écrue.
    assert.equal(keptMaterial('#a3adbd', SURFACE_MEANS['carpet-navy']), 1);
    assert.equal(keptMaterial('#a3adbd', SURFACE_MEANS['carpet-neutral']), 0);
  });

  it('garde la nuance quand la texture est trop sombre pour la couleur', () => {
    const f = result('#c0a080', '#101010');
    const want = rgb('#c0a080').map(lin);
    assert.ok(Math.abs(f[0] / f[2] - want[0] / want[2]) < 0.01);
    assert.ok(Math.max(...surfaceTint('#c0a080', '#101010')) <= 8.001);
  });

  it('reconnaît une essence de bois, pas une couleur vive', () => {
    assert.equal(isWoodStain('#8b5a2b'), true);
    assert.equal(isWoodStain('#5c4030'), true);
    assert.equal(isWoodStain('#7c3aed'), false);
    assert.equal(isWoodStain('#ea580c'), false);
    assert.equal(isWoodStain('#ffffff'), false);
    assert.equal(isNoTint(undefined), true);
  });

  it('donne la même couleur au plan 2D', () => {
    const mean = SURFACE_MEANS['carpet-neutral'];
    for (const color of ['#6b5a48', '#1e3a5f', '#e8dcc4']) {
      const css = surfaceTintCss(color, mean);
      assert.ok(css);
      const got = rgb(mean).map((v, i) => (v * rgb(css.multiply)[i]) / (1 - rgb(css.dodge)[i]));
      assert.ok(near(got, rgb(color), 0.012), `${color} ${got}`);
    }
    assert.equal(surfaceTintCss('#ffffff', mean), null);
  });
});
