import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { beverageBrandImage } from './beverageBrands.ts';

describe('beverageBrandImage', () => {
  it('garde l’image envoyée par l’administration', () => {
    assert.equal(beverageBrandImage('Primus', 'https://cdn.test/primus.jpg'), 'https://cdn.test/primus.jpg');
  });
  it('rattache la vignette livrée par le nom de la marque', () => {
    assert.equal(beverageBrandImage('Primus'), '/images/boissons/primus.jpg');
    assert.equal(beverageBrandImage('Tembo(Grande)'), '/images/boissons/tembo.jpg');
    assert.equal(beverageBrandImage('Moët & Chandon'), '/images/boissons/moet-chandon.jpg');
    assert.equal(beverageBrandImage('Eau minérale'), '/images/boissons/eau-minerale.jpg');
    assert.equal(beverageBrandImage('Vin rosé'), '/images/boissons/vin-rose.jpg');
  });
  it('ne renvoie rien pour une marque sans vignette', () => {
    assert.equal(beverageBrandImage('Turbo King'), null);
    assert.equal(beverageBrandImage('Skolarship'), null);
    assert.equal(beverageBrandImage(null), null);
  });
});
