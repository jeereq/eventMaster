import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  coconutFrondGeometry,
  daisyGeometry,
  lavenderGeometry,
  leafGeometry,
  leafSprigGeometry,
  orchidGeometry,
  palmFrondGeometry,
  rayFlowerGeometry,
  roseGeometry,
  tulipGeometry,
} from '../components/room/botanyGeometry.ts';
import { beddingGeometry, channelPanelGeometry, joineryBox, pillowGeometry, puffBox, sofaGeometries } from '../components/room/upholsteryGeometry.ts';
import { drapedRectSkirtGeometry } from '../components/room/furnitureGeometry.ts';

const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const bounds = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);

/** Une puissance fractionnaire d'un nombre négatif donne NaN : la pièce s'affiche noire ou trouée. */
function assertClean(name: string, g: THREE.BufferGeometry) {
  for (const [key, attr] of Object.entries(g.attributes)) {
    assert.ok(Array.from(attr.array).every(Number.isFinite), `${name} : ${key} contient une valeur invalide`);
  }
}

test('fleurs et feuilles : formes valides, à l’échelle 1 et légères', () => {
  const shapes: Array<[string, THREE.BufferGeometry, number]> = [
    ['rose', roseGeometry(), 500],
    ['rose légère', roseGeometry(true), 220],
    ['tulipe', tulipGeometry(), 300],
    ['tournesol', rayFlowerGeometry(), 450],
    ['orchidée', orchidGeometry(), 250],
    ['lavande', lavenderGeometry(), 400],
    ['feuille', leafGeometry(), 60],
    ['palme', palmFrondGeometry(), 350],
  ];
  for (const [name, g, max] of shapes) {
    assertClean(name, g);
    assert.ok(triangles(g) <= max, `${name} : ${triangles(g)} triangles`);
    const size = bounds(g).getSize(new THREE.Vector3());
    // La palme arquée mesure 1 le long du rachis, moins à vol d'oiseau.
    assert.ok(Math.max(size.x, size.y, size.z) > 0.6 && Math.max(size.x, size.y, size.z) < 2.2, `${name} : échelle`);
    // Sans couleur par sommet, l'instance s'afficherait en noir.
    assert.ok(g.attributes.color, `${name} : ombrage par sommet`);
  }
});

test('canapés : la garniture reste dans l’emprise du plan', () => {
  for (const [w, depth, seats] of [[2.6, 0.95, 3], [0.9, 0.9, 1], [5, 0.95, 6]] as const) {
    const { fabric, piping } = sofaGeometries({ w, depth, arm: 0.19, seats, baseY: 0.12 });
    assertClean('canapé', fabric);
    assertClean('passepoil', piping);
    const box = bounds(fabric);
    assert.ok(box.max.x - box.min.x <= w + 0.02);
    assert.ok(box.max.z - box.min.z <= depth + 0.04);
    assert.ok(box.min.y > 0.1 && box.max.y < 1);
  }
});

test('literie, coussins et menuiserie : formes valides', () => {
  assertClean('pavé', puffBox(0.6, 0.15, 0.7, { radius: 0.05, crown: 0.03, belly: 0.01, crease: 0.006 }));
  assertClean('oreiller', pillowGeometry(0.6, 0.18, 0.4, 3));
  assertClean('tête de lit', channelPanelGeometry(1.8, 1, 0.12));
  assertClean('socle', joineryBox(1.8, 0.24, 2));
  const duvet = beddingGeometry({ w: 1.7, len: 1.3, drop: 0.26, loft: 0.04, foot: true });
  assertClean('couette', duvet);
  const box = bounds(duvet);
  assert.ok(box.min.y < -0.15 && box.min.y > -0.32, 'la couette retombe sans atteindre le sol');
});

test('juponnage de buffet : plissé jusqu’au sol, sans déborder', () => {
  const g = drapedRectSkirtGeometry(3, 0.9, 0.88, 0.04, 0.016);
  assertClean('jupon', g);
  const box = bounds(g);
  assert.ok(Math.abs(box.min.y + 0.88) < 1e-6);
  assert.ok(box.max.x < 1.58);
});

test('feuillages d’extérieur : semés par centaines, ils restent très légers', () => {
  for (const kind of ['broad', 'olive', 'conifer', 'boxwood'] as const) {
    const g = leafSprigGeometry(kind);
    assertClean(kind, g);
    assert.ok(triangles(g) <= 20, `${kind} : ${triangles(g)} triangles`);
    // Normales vers l'extérieur de la couronne (+Y) : sinon la moitié des feuilles paraît noire.
    const normals = g.attributes.normal;
    for (let i = 0; i < normals.count; i += 1) assert.ok(normals.getY(i) > 0.5, `${kind} : normale tournée vers l’intérieur`);
  }
  assertClean('fleur des champs', daisyGeometry());
  assert.ok(triangles(daisyGeometry()) <= 40);
  assertClean('palme de cocotier', coconutFrondGeometry());
  assert.ok(triangles(coconutFrondGeometry()) <= 350, `palme : ${triangles(coconutFrondGeometry())} triangles`);
});
