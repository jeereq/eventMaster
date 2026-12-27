import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { growPattern, matchBackground, rectify, unitToQuad, usableQuad, type Pixels, type Quad } from './roomMuralPixels.ts';
import { muralPixels, planVideoMural } from './roomVideoMurals.ts';

type Rgb = [number, number, number];
const image = (width: number, height: number, color: (x: number, y: number) => Rgb): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([...color(x, y), 255], (y * width + x) * 4);
  return { data, width, height };
};
const at = (p: Pixels, x: number, y: number): Rgb => {
  const i = (y * p.width + x) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2]];
};
const near = (a: Rgb, b: Rgb, tolerance = 12) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);

describe('fresque redressée', () => {
  it('refuse un cadrage trop petit ou croisé', () => {
    assert.equal(usableQuad([[0, 0], [100, 0], [100, 100], [0, 100]]), true);
    assert.equal(usableQuad([[0, 0], [100, 0], [0, 100], [100, 100]]), false);
    assert.equal(usableQuad([[0, 0], [10, 0], [10, 10], [0, 10]]), false);
  });

  it('un mur vu de biais retrouve ses proportions', () => {
    const quad: Quad = [[20, 10], [180, 50], [180, 120], [20, 190]];
    const to = unitToQuad(quad);
    // Moitié gauche rouge, moitié droite bleue, sur le mur et non dans l’image.
    const limit = to(0.5, 0.5)[0];
    const flat = rectify(image(200, 200, (x) => (x < limit ? [200, 0, 0] : [0, 0, 200])), quad, 100, 60);
    assert.ok(near(at(flat, 45, 30), [200, 0, 0]));
    assert.ok(near(at(flat, 55, 30), [0, 0, 200]));
    assert.ok(limit > 105, 'la moitié la plus proche occupe plus de place dans l’image');
  });
});

describe('motif prolongé', () => {
  const stripes = image(80, 60, (x, y) => (Math.floor(x / 8) % 2 ? [220, 160, 40] : [40, 100 + (y % 7), 60]));

  it('remplit toute la surface, avec les seules couleurs de la peinture', () => {
    const wide = growPattern(stripes, 400, 90);
    assert.deepEqual([wide.width, wide.height], [400, 90]);
    let odd = 0;
    for (let y = 0; y < 90; y += 3) {
      for (let x = 0; x < 400; x += 3) {
        assert.equal(wide.data[(y * 400 + x) * 4 + 3], 255);
        const c = at(wide, x, y);
        if (!near(c, [220, 160, 40], 14) && !near(c, [40, 103, 60], 14)) odd += 1;
      }
    }
    // Quelques mélanges seulement, sur les coutures.
    assert.ok(odd / (30 * 134) < 0.12, `${odd} points hors palette`);
  });

  it('de grandes formes gardent leur contour : aucune n’est coupée net', () => {
    // Grandes taches séparées par un trait gris, comme une fresque peinte à la main.
    const cells: Array<[number, number, Rgb]> = [[30, 30, [220, 160, 40]], [110, 20, [30, 120, 200]], [170, 80, [215, 80, 115]], [70, 100, [70, 130, 90]]];
    const wide = growPattern(image(190, 120, (x, y) => {
      const [first, second] = cells.map(([cx, cy, c]) => ({ d: Math.hypot(x - cx, y - cy), c })).sort((p, q) => p.d - q.d);
      return second.d - first.d < 12 ? [110, 110, 120] : first.c;
    }), 900, 200);
    const cellAt = (x: number, y: number) => cells.findIndex(([, , c]) => near(at(wide, x, y), c, 10));
    let cuts = 0;
    for (let y = 0; y < 197; y += 1) {
      for (let x = 0; x < 897; x += 1) {
        const here = cellAt(x, y);
        for (const next of here < 0 ? [] : [cellAt(x + 3, y), cellAt(x, y + 3)]) if (next >= 0 && next !== here) cuts += 1;
      }
    }
    assert.equal(cuts, 0);
  });

  it('donne toujours la même image pour le même mur', () => {
    assert.deepEqual(growPattern(stripes, 200, 70).data, growPattern(stripes, 200, 70).data);
  });
});

describe('fond fondu dans le mur', () => {
  it('un fond uni prend la couleur du mur, le dessin suit', () => {
    const src = image(60, 60, (x, y) => (x > 20 && x < 40 && y > 20 && y < 40 ? [60, 30, 30] : [180, 170, 160]));
    const out = matchBackground(src, '#83878d');
    assert.ok(near(at(out, 1, 1), [0x83, 0x87, 0x8d], 3));
    assert.ok(at(out, 30, 30)[0] < 60);
  });

  it('sans fond uni, ou sans couleur de mur, rien ne change', () => {
    const busy = image(60, 60, (x, y) => ((x + y) % 4 < 2 ? [240, 20, 20] : [20, 20, 240]));
    assert.equal(matchBackground(busy, '#83878d'), busy);
    const plain = image(60, 60, () => [180, 170, 160]);
    assert.equal(matchBackground(plain, undefined), plain);
  });
});

describe('fresque posée sur le mur filmé', () => {
  const corners: Array<[number, number]> = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.8], [0.1, 0.8]];
  const wall = { id: 'm1', lengthM: 10, heightM: 3, color: '#83878d', bands: [{ fromM: 0, toM: 1, color: '#d9d8d2' }] };

  it('garde sa place et sa taille, au-dessus du soubassement', () => {
    const mural = planVideoMural({ t: 0.3, yM: 0.9, widthM: 3, heightM: 1.2, frameUrl: 'https://x.test/8.jpg', corners }, wall)!;
    assert.equal(mural.art.frame, 'none');
    assert.equal(mural.art.widthM, 3);
    assert.equal(mural.art.yM, 1.6);
    assert.equal(mural.repeat, undefined);
    assert.equal(mural.wallColor, '#83878d');
  });

  it('« sur tout le mur » : d’un bout à l’autre, à la taille réelle du motif', () => {
    const mural = planVideoMural({ t: 0.5, widthM: 2, heightM: 1, coversWall: true, frameUrl: 'https://x.test/8.jpg', corners }, wall)!;
    assert.equal(mural.art.widthM, 10);
    assert.equal(mural.art.yM, 2);
    assert.deepEqual(mural.repeat, { x: 5, y: 2 });
    const pixels = muralPixels(image(320, 200, (x, y) => [(x * 3) % 255, (y * 5) % 255, 90]), mural)!;
    assert.ok(Math.abs(pixels.width / pixels.height - 5) < 0.1);
  });

  it('sans image ni coins, il n’y a rien à reprendre', () => {
    assert.equal(planVideoMural({ t: 0.5, widthM: 2 }, wall), null);
    assert.equal(planVideoMural({ t: 0.5, frameUrl: 'https://x.test/8.jpg', corners: corners.slice(0, 3) }, wall), null);
  });
});
