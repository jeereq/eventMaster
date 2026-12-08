import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { outlineFillRatio, outlineToCropPoints, paddedPixelBox, shouldCutWithOutline } from './roomPlanCustomObjects.ts';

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
