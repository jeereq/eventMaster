import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HD_TEXTURES, hdTextureUrl, wantsHdTextures } from './roomTextureDetail.ts';

const root = new URL('../../', import.meta.url);

test('chaque texture HD existe en couleur et en relief, à côté de sa version légère', () => {
  for (const name of HD_TEXTURES) {
    for (const suffix of ['', '-normal']) {
      const light = `/floors/gen/${name}${suffix}.jpg`;
      const hd = hdTextureUrl(light);
      assert.equal(hd, `/floors/gen/${name}-2k${suffix}.webp`);
      assert.ok(existsSync(new URL(`public${light}`, root)), light);
      assert.ok(existsSync(new URL(`public${hd}`, root)), String(hd));
    }
  }
});

test('la liste réunit les matières photographiées et les motifs calculés en 2048 px', () => {
  const read = (file: string) => readFileSync(new URL(`scripts/textures/${file}`, root), 'utf8');
  const computed = /^HD = \[([^\]]+)\]/m.exec(read('generate_hd.py'))![1];
  const photos = read('photo_surfaces.py').split('\n').flatMap((line) => {
    const entry = /^ {4}'([^']+)': s\('/.exec(line);
    return entry && !line.includes('hd=False') ? [entry[1]] : [];
  });
  assert.ok(photos.length > 20);
  assert.deepEqual([...[...computed.matchAll(/'([^']+)'/g)].map((m) => m[1]), ...photos].sort(), [...HD_TEXTURES].sort());
});

test('chaque matière photographiée a sa couleur, son relief et sa rugosité', () => {
  const names = [...readFileSync(new URL('scripts/textures/photo_surfaces.py', root), 'utf8').matchAll(/^ {4}'([^']+)': s\('/gm)].map((m) => m[1]);
  for (const name of names) {
    for (const suffix of ['', '-normal', '-rough']) assert.ok(existsSync(new URL(`public/floors/gen/${name}${suffix}.jpg`, root)), name + suffix);
  }
});

test('rugosité, photos et images importées restent sur leur fichier', () => {
  assert.equal(hdTextureUrl('/floors/gen/oak-planks-rough.jpg'), null);
  assert.equal(hdTextureUrl('/floors/gen/wood-amber.jpg'), null);
  assert.equal(hdTextureUrl('https://exemple.test/floors/gen/oak-planks.jpg'), null);
  assert.equal(hdTextureUrl('/floors/damier.svg'), null);
});

test('le 2048 px est réservé aux ordinateurs, hors brouillon', () => {
  const desktop = { quality: 'standard', touchScreen: false, smallScreen: false } as const;
  assert.equal(wantsHdTextures(desktop), true);
  assert.equal(wantsHdTextures({ ...desktop, quality: 'showcase' }), true);
  assert.equal(wantsHdTextures({ ...desktop, quality: 'draft' }), false);
  assert.equal(wantsHdTextures({ ...desktop, touchScreen: true }), false);
  assert.equal(wantsHdTextures({ ...desktop, smallScreen: true }), false);
});
