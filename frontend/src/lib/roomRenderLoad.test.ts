import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { materialSignature, MAX_SLOW_LEVEL, maxPointLights, pickPointLights, resolvePixelRatio } from './roomRenderLoad.ts';

const mac = { width: 1710, height: 1073, devicePixelRatio: 2, quality: 'standard', touch: false, max: 1.5 } as const;

test('grand écran : la définition respecte le budget de pixels', () => {
  const ratio = resolvePixelRatio(mac);
  assert.ok(ratio >= 1.1 && ratio < 1.25, String(ratio));
  assert.ok(mac.width * mac.height * ratio ** 2 <= 2.65e6);
});

test('petite vue : le plafond de la qualité reste atteint, sans dépasser celui de l’écran', () => {
  assert.equal(resolvePixelRatio({ ...mac, width: 390, height: 700, touch: true, devicePixelRatio: 3 }), 1.5);
  assert.equal(resolvePixelRatio({ ...mac, width: 600, height: 400, devicePixelRatio: 1 }), 1);
});

test('chaque cran d’allègement réduit la définition', () => {
  let last = Infinity;
  for (let level = 0; level <= MAX_SLOW_LEVEL; level += 1) {
    const ratio = resolvePixelRatio({ ...mac, slowLevel: level });
    assert.ok(ratio < last);
    last = ratio;
  }
  assert.ok(last >= 0.6);
});

test('les bougies s’effacent devant les lustres', () => {
  const lights = [...Array.from({ length: 12 }, () => ({ intensity: 0.25, distance: 0.9 })), { intensity: 10, distance: 25 }, { intensity: 0.8, distance: 20 }];
  assert.deepEqual([...pickPointLights(lights, 2)].sort(), [12, 13]);
  assert.equal(pickPointLights(lights, 50).size, lights.length);
  assert.ok(maxPointLights('standard', true) < maxPointLights('standard', false));
});

test('matériaux identiques regroupés, différents séparés', () => {
  const make = (o = {}) => new THREE.MeshPhysicalMaterial({ color: '#aa8866', roughness: 0.4, clearcoat: 0.5, ...o });
  const key = (m: THREE.Material) => materialSignature(m)?.key;
  assert.equal(key(make()), key(make()));
  for (const o of [{ color: '#aa8867' }, { roughness: 0.41 }, { clearcoat: 0.6 }, { side: THREE.DoubleSide }, { emissive: '#111111' }, { map: new THREE.Texture() }]) {
    assert.notEqual(key(make()), key(make(o)), JSON.stringify(Object.keys(o)));
  }
  assert.equal(materialSignature(make({ map: new THREE.Texture() }))?.textured, true);
  assert.equal(materialSignature(make())?.textured, false);
});

test('shaders maison et verre réfractant restent seuls', () => {
  assert.equal(materialSignature(new THREE.ShaderMaterial()), null);
  assert.equal(materialSignature(new THREE.MeshPhysicalMaterial({ transmission: 0.5 })), null);
  const custom = new THREE.MeshStandardMaterial();
  custom.onBeforeCompile = () => undefined;
  assert.equal(materialSignature(custom), null);
});
