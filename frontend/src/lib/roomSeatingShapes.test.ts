import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seatingModel, type SeatingKind } from '../components/room/seatingGeometry.ts';

const KINDS: SeatingKind[] = [
  'crossback', 'folding', 'wishbone', 'ghost', 'office', 'stool', 'barstool', 'pouf', 'wheelchair', 'panton',
  'scandi', 'theater', 'classic', 'club', 'lounge', 'bergere', 'modern', 'windsor', 'bistro', 'tulip', 'acapulco',
  'throne', 'peacock', 'egg', 'barrel', 'shell', 'ladderBack', 'slatted', 'woven', 'parsons',
];
/** Pièces d'apparat, posées à l'unité : plus grandes ou plus détaillées que les chaises de rangée. */
const LARGE: Partial<Record<SeatingKind, { width?: number; height?: number; triangles?: number }>> = {
  throne: { triangles: 12500 },
  peacock: { width: 0.95 },
};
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
    assert.ok(size.x < (LARGE[kind]?.width ?? 0.8) && size.z < 1.1 && box.max.y < (LARGE[kind]?.height ?? 1.2), `encombrement ${size.x.toFixed(2)} × ${size.z.toFixed(2)} × ${box.max.y.toFixed(2)} m`);
    assert.ok(triangles(list) <= (LARGE[kind]?.triangles ?? 9000), `${triangles(list)} triangles`);
    assert.ok(triangles(pieces(kind, false)) <= triangles(list));
  });
}

/** Volume signé de chaque morceau fermé : négatif = faces retournées, donc invisibles de l'extérieur. */
function volumes(g: THREE.BufferGeometry): number[] {
  const pos = g.attributes.position;
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const root = (a: number): number => (parent[a] === a ? a : (parent[a] = root(parent[a])));
  const node = (i: number) => {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 2e4)).join();
    if (!ids.has(key)) {
      ids.set(key, parent.length);
      parent.push(parent.length);
    }
    return ids.get(key)!;
  };
  const tris = Array.from({ length: g.index!.count / 3 }, (_, t) => [0, 1, 2].map((k) => g.index!.getX(t * 3 + k)));
  for (const [a, b, c] of tris) {
    parent[root(node(b))] = root(node(a));
    parent[root(node(c))] = root(node(a));
  }
  const out = new Map<number, number>();
  const [va, vb, vc] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const [a, b, c] of tris) {
    const r = root(node(a));
    const v = va.fromBufferAttribute(pos, a).dot(vb.fromBufferAttribute(pos, b).cross(vc.fromBufferAttribute(pos, c))) / 6;
    out.set(r, (out.get(r) ?? 0) + v);
  }
  return [...out.values()];
}

// Œuf et paon ont des surfaces ouvertes (doublure, cœur tressé) : le volume n'y a pas de sens.
for (const kind of KINDS.filter((k) => k !== 'egg' && k !== 'peacock')) {
  test(`siège « ${kind} » : aucune pièce retournée`, () => {
    for (const g of pieces(kind, true)) assert.ok(volumes(g).every((v) => v > -2e-5));
  });
}
