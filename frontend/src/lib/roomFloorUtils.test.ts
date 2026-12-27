import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { FLOOR_TEXTURE_REPEAT_M, FLOOR_TYPE_PICKER_ORDER, floorTextureUrl, floorTypeLabels, getFloorAsset, resolveFloorTopViewStyle } from './roomFloorUtils.ts';

const room = { widthM: 20, heightM: 10 };

describe('sols', () => {
  it('a un nom, une taille et une image pour chaque sol du sélecteur', () => {
    for (const type of FLOOR_TYPE_PICKER_ORDER) {
      assert.ok(floorTypeLabels[type], type);
      assert.ok((FLOOR_TEXTURE_REPEAT_M[type] ?? 0) > 0, type);
      const { url } = getFloorAsset(type);
      assert.ok(url.startsWith('/') && existsSync(new URL(`../../public${url}`, import.meta.url)), `${type} ${url}`);
    }
  });

  it('part de la fibre écrue quand une moquette est teintée', () => {
    assert.match(floorTextureUrl('moquette', '#6b5a48'), /carpet-neutral/);
    assert.match(floorTextureUrl('moquette'), /carpet-navy/);
    // Gris clair des anciens modèles : la moquette bleu nuit reste bleu nuit.
    assert.match(floorTextureUrl('moquette', '#a3adbd'), /carpet-navy/);
    assert.match(floorTextureUrl('moquetteUnie', '#a3adbd'), /carpet-neutral/);
    assert.match(floorTextureUrl('bois', '#6b5a48'), /oak-planks|wood/);
  });

  it('teinte le plan 2D en gardant l’image et son échelle', () => {
    const plain = resolveFloorTopViewStyle({ floorType: 'moquetteUnie', ...room });
    assert.equal(plain.backgroundBlendMode, undefined);
    const dyed = resolveFloorTopViewStyle({ floorType: 'moquetteUnie', floorColor: '#6b5a48', ...room });
    assert.equal(dyed.backgroundBlendMode, 'color-dodge, multiply, normal');
    assert.match(String(dyed.backgroundImage), /carpet-neutral/);
    assert.equal(String(dyed.backgroundSize), 'auto, auto, 10% 20%');
  });

  it('garde un plan importé en photo tel quel', () => {
    const style = resolveFloorTopViewStyle({ floorType: 'custom', floorImageUrl: '/x.jpg', floorImageFit: 'cover', ...room });
    assert.match(String(style.backgroundImage), /x\.jpg/);
    assert.equal(style.backgroundSize, '100% 100%');
  });
});
