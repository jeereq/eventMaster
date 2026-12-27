import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { chiavariChairGeometries } from '../components/room/chairGeometry.ts';
import { loadSimplifier, shadowTriangles } from '../components/room/simplifyGeometry.ts';

before(loadSimplifier);

test('l’ombre d’une chaise demande bien moins de triangles et garde sa taille', () => {
  const { frame } = chiavariChairGeometries({ sw: 0.42, sh: 0.06, sd: 0.42, seatH: 0.45, backH: 0.45 }, { bars: false, piping: true });
  const shadow = shadowTriangles(frame, 0.005);
  assert.ok(shadow && shadow.length < frame.index!.count * 0.4, String(shadow?.length));
  frame.computeBoundingBox();
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const v of shadow) box.expandByPoint(point.fromBufferAttribute(frame.attributes.position, v));
  assert.ok(box.min.distanceTo(frame.boundingBox!.min) < 0.012 && box.max.distanceTo(frame.boundingBox!.max) < 0.012);
});

test('une forme déjà simple garde ses triangles pour son ombre', () => {
  assert.equal(shadowTriangles(new THREE.BoxGeometry(1, 1, 1), 0.005), null);
});
