import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rgbToHsl, tintFromPixels } from './cinemaTint.ts';

/** Image d'une seule couleur, en pixels RGBA. */
function solid(r: number, g: number, b: number, n = 16): number[] {
  return Array.from({ length: n }, () => [r, g, b, 255]).flat();
}

describe('cinemaTint', () => {
  it('rgbToHsl : teinte des couleurs primaires', () => {
    assert.equal(Math.round(rgbToHsl(255, 0, 0).h), 0);
    assert.equal(Math.round(rgbToHsl(0, 255, 0).h), 120);
    assert.equal(Math.round(rgbToHsl(0, 0, 255).h), 240);
    assert.equal(rgbToHsl(128, 128, 128).s, 0);
  });

  it('tintFromPixels : suit la couleur de l’affiche', () => {
    assert.match(tintFromPixels(solid(30, 160, 60))!.tint, /^hsl\(13\d /);
    assert.match(tintFromPixels(solid(40, 80, 200))!.tint, /^hsl\(22\d /);
    assert.match(tintFromPixels(solid(200, 30, 40))!.tint, /^hsl\(35\d /);
  });

  it('tintFromPixels : la couleur l’emporte sur un fond blanc', () => {
    const pixels = [...solid(255, 255, 255, 60), ...solid(30, 160, 60, 20)];
    assert.match(tintFromPixels(pixels)!.tint, /^hsl\(13\d /);
  });

  it('tintFromPixels : ton neutre pour une affiche en noir et blanc, null sans pixel', () => {
    assert.equal(tintFromPixels([...solid(20, 20, 20, 30), ...solid(230, 230, 230, 30)])!.tint, 'hsl(225 10% 15%)');
    assert.equal(tintFromPixels([0, 0, 0, 0]), null);
    assert.equal(tintFromPixels([]), null);
  });

  it('tintFromPixels : bouton plus foncé pour les verts et jaunes', () => {
    assert.match(tintFromPixels(solid(30, 160, 60))!.accent, / 26%\)$/);
    assert.match(tintFromPixels(solid(40, 80, 200))!.accent, / 32%\)$/);
  });

  it('tintFromPixels : une affiche grise prend la couleur de ses rares zones colorées', () => {
    const pixels = [...solid(110, 110, 112, 80), ...solid(15, 15, 15, 60), ...solid(20, 90, 40, 10)];
    assert.match(tintFromPixels(pixels)!.tint, /^hsl\(1[0-6]\d /);
  });
});
