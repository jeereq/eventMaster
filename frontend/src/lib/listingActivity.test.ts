import assert from 'node:assert/strict';
import test from 'node:test';
import { listingHasActivity } from './listingActivity.ts';

test('fiche absente : pas de réalisations', () => {
  assert.equal(listingHasActivity(null, 'venue'), false);
  assert.equal(listingHasActivity(undefined, 'service'), false);
});

test('aperçu non fourni par le serveur : l’onglet reste, il charge lui-même', () => {
  assert.equal(listingHasActivity({}, 'venue'), true);
  assert.equal(listingHasActivity({ activityPreview: null }, 'service'), true);
});

test('aperçu vide : l’onglet disparaît', () => {
  assert.equal(listingHasActivity({ activityPreview: [] }, 'venue'), false);
  assert.equal(listingHasActivity({ activityPreview: [], relatedVenues: [] }, 'service'), false);
});

test('aperçu rempli : l’onglet s’affiche', () => {
  assert.equal(listingHasActivity({ activityPreview: [{}] }, 'venue'), true);
});

test('prestataire sans réalisation mais lié à des salles : l’onglet reste', () => {
  assert.equal(listingHasActivity({ activityPreview: [], relatedVenues: [{}] }, 'service'), true);
  assert.equal(listingHasActivity({ activityPreview: [], relatedVenues: [{}] }, 'venue'), false);
});
