import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seatingModel, type SeatingKind } from '../components/room/seatingGeometry.ts';

const KINDS: SeatingKind[] = [
  'crossback', 'folding', 'wishbone', 'ghost', 'office', 'stool', 'barstool', 'pouf', 'wheelchair', 'panton',
  'scandi', 'theater', 'classic', 'club', 'lounge', 'bergere', 'modern', 'windsor', 'bistro', 'tulip', 'acapulco',
];
const dims = { sw: 0.42, sh: 0.06, sd: 0.4, seatH: 0.44, backH: 0.55 };

function pieces(kind: SeatingKind, fine: boolean) {
  const m = seatingModel(kind, dims, fine);
  return [m.frame, m.upholstery, m.accent].filter((g): g is THREE.BufferGeometry => Boolean(g?.attributes.position));
}
const triangles = (list: THREE.BufferGeometry[]) => list.reduce((n, g) => n + g.index!.count / 3, 0);

for (const kind of KINDS) {
  test(`siège « ${kind} » : pièces valides, posé au sol, poids maîtrisé`, () => {
    const list = pieces(kind, true);
    assert.ok(list.length > 0);
    const box = new THREE.Box3();
    for (const g of list) {
      for (const [name, attr] of Object.entries(g.attributes)) {
        assert.ok(Array.from(attr.array).every(Number.isFinite), `${name} contient une valeur invalide`);
      }
      box.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute));
    }
    assert.ok(box.min.y > -0.03 && box.min.y < 0.03, `pieds à ${box.min.y.toFixed(3)} m du sol`);
    assert.ok(Math.abs(box.min.x + box.max.x) < 0.02, 'siège non centré');
    const size = box.getSize(new THREE.Vector3());
    assert.ok(size.x < 0.8 && size.z < 1.1 && box.max.y < 1.2, `encombrement ${size.x.toFixed(2)} × ${size.z.toFixed(2)} × ${box.max.y.toFixed(2)} m`);
    assert.ok(triangles(list) <= 9000, `${triangles(list)} triangles`);
    assert.ok(triangles(pieces(kind, false)) <= triangles(list));
  });
}
