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

test('la liste suit celle du générateur', () => {
  const script = readFileSync(new URL('scripts/textures/generate_hd.py', root), 'utf8');
  const block = script.slice(script.indexOf('HD = ['), script.indexOf(']\n', script.indexOf('HD = [')));
  assert.deepEqual([...block.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(), [...HD_TEXTURES].sort());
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
