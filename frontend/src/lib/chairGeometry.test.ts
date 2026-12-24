import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { banquetChairGeometries, chiavariChairGeometries, medallionChairGeometries, paddedPanelGeometry } from '../components/room/chairGeometry.ts';

const dims = { sw: 0.44, sh: 0.07, sd: 0.42, seatH: 0.45, backH: 0.52 };

test('les pièces fusionnées gardent les cotes de la chaise', () => {
  const sets = [
    banquetChairGeometries(dims, { legR: 0.02, cushion: true, arms: false, piping: true }),
    chiavariChairGeometries(dims, { bars: true, piping: true }),
    medallionChairGeometries(dims, { legR: 0.022, stretch: 1.3, crest: false, piping: true }),
  ];
  for (const { frame, upholstery } of sets) {
    const box = new THREE.Box3().setFromBufferAttribute(frame.attributes.position as THREE.BufferAttribute);
    assert.ok(Math.abs(box.min.y) < 0.01, 'les pieds touchent le sol');
    assert.ok(box.max.y > 0.85 && box.max.y < 1.15);
    assert.ok(box.max.x - box.min.x < 0.55);
    assert.ok(![...upholstery.attributes.normal.array].some(Number.isNaN));
  }
});

test('le panneau garni est bombé et tourné vers l’extérieur', () => {
  const g = paddedPanelGeometry(0.4, 0.5, 0.06, 0.32);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i += 1) {
    assert.ok(p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i) >= -1e-6);
  }
});

test('sans coutures, la garniture compte moins de triangles', () => {
  const o = { legR: 0.02, cushion: true, arms: false };
  const fine = banquetChairGeometries(dims, { ...o, piping: true }).upholstery.index!.count;
  const light = banquetChairGeometries(dims, { ...o, piping: false }).upholstery.index!.count;
  assert.ok(light < fine);
});
