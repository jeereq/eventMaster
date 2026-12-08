import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detourVideoObject, outlineFillRatio, outlineToCropPoints, paddedPixelBox, shouldCutWithOutline } from './roomPlanCustomObjects.ts';

describe('objets de la vidéo détourés par leur silhouette', () => {
  const rect: Array<[number, number]> = [[0.2, 0.1], [0.6, 0.1], [0.6, 0.9], [0.2, 0.9]];
  // Narguilé : tête étroite, plateau large, tige fine, pied.
  const hookah: Array<[number, number]> = [
    [0.27, 0.17], [0.49, 0.17], [0.42, 0.29], [0.68, 0.39], [0.57, 0.52], [0.45, 0.55],
    [0.47, 0.8], [0.54, 0.86], [0.44, 0.89], [0.33, 0.88], [0.38, 0.8], [0.41, 0.55],
    [0.2, 0.47], [0.17, 0.4], [0.37, 0.29],
  ];

  it('mesure la part du cadre occupée par la silhouette', () => {
    assert.equal(outlineFillRatio(rect), 1);
    assert.ok(outlineFillRatio(hookah) < 0.5);
  });

  it('détoure une découpe, ou un « cylindre » qui est en fait un objet fin', () => {
    assert.equal(shouldCutWithOutline({ shape: 'cutout', outline: rect }), true);
    assert.equal(shouldCutWithOutline({ shape: 'cylinder', outline: hookah }), true);
    // Un vrai fût remplit son cadre : il reste un cylindre habillé de l’image.
    assert.equal(shouldCutWithOutline({ shape: 'cylinder', outline: rect }), false);
    assert.equal(shouldCutWithOutline({ shape: 'box', outline: hookah }), false);
    assert.equal(shouldCutWithOutline({ shape: 'cutout' }), false);
  });

  it('ramène la silhouette dans les pixels du recadrage', () => {
    const crop = paddedPixelBox({ x: 0.1, y: 0.1, w: 0.5, h: 0.8 }, 400, 800, 0);
    assert.deepEqual(crop, { x: 40, y: 80, w: 200, h: 640 });
    const points = outlineToCropPoints([[0.1, 0.1], [0.6, 0.9]], crop, 400, 800, 0.5);
    assert.deepEqual(points, [[0, 0], [100, 320]]);
  });
});

describe('détourage d’un objet filmé', () => {
  // Fond chargé (sol beige à gauche, canapé bleu à droite) et objet doré au centre.
  const W = 80;
  const H = 120;
  const scene = () => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const i = (y * W + x) * 4;
        const inObject = Math.abs(x - 40) < 9 && y > 15 && y < 105;
        const [r, g, b] = inObject ? [200, 150, 40] : x < 40 ? [205, 190, 165] : [50, 70, 120];
        const noise = ((x * 7 + y * 13) % 9) - 4;
        data[i] = r + noise; data[i + 1] = g + noise; data[i + 2] = b + noise; data[i + 3] = 255;
      }
    }
    return { width: W, height: H, data };
  };
  const alphaAt = (img: { data: Uint8ClampedArray }, x: number, y: number) => img.data[(y * W + x) * 4 + 3];

  it('suit la silhouette de l’IA même approximative, et colle aux vrais bords', () => {
    const img = scene();
    // Silhouette un peu trop large (±14 px au lieu de ±9).
    const result = detourVideoObject(img, [[26, 12], [54, 12], [54, 108], [26, 108]]);
    assert.deepEqual(result, { ok: true, method: 'outline' });
    assert.ok(alphaAt(img, 40, 60) > 200, 'objet gardé');
    assert.equal(alphaAt(img, 28, 60), 0, 'sol retiré dans la marge de la silhouette');
    assert.equal(alphaAt(img, 52, 60), 0, 'canapé retiré dans la marge de la silhouette');
    assert.equal(alphaAt(img, 5, 5), 0);
  });

  it('sans silhouette, part du centre du cadre', () => {
    const img = scene();
    const result = detourVideoObject(img);
    assert.equal(result.ok, true);
    assert.ok(alphaAt(img, 40, 60) > 200);
    assert.equal(alphaAt(img, 70, 60), 0);
  });
});
