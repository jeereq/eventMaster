import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guestSexFromAnswers } from './guestSex.ts';

test('la réponse « Genre » du formulaire décide', () => {
  assert.equal(guestSexFromAnswers({ customFields: { genre: 'Femme' } }), 'female');
  assert.equal(guestSexFromAnswers({ customFields: { Genre: ' homme ' } }), 'male');
  assert.equal(guestSexFromAnswers({ sexe: 'Féminin' }), 'female');
  assert.equal(guestSexFromAnswers({ rsvpFormData: [null, { analyticsKey: 'genre', label: 'Vous êtes', value: 'Homme' }] }), 'male');
});

test('« Autre » reste neutre, même avec une civilité', () => {
  assert.equal(guestSexFromAnswers({ customFields: { genre: 'Autre' } }, 'Mme Ilunga'), null);
});

test('sans réponse, seule une civilité écrite compte, jamais le prénom', () => {
  assert.equal(guestSexFromAnswers(null, 'Mme Ilunga'), 'female');
  assert.equal(guestSexFromAnswers({}, 'M. Kabeya'), 'male');
  assert.equal(guestSexFromAnswers({}, 'Marie Ilunga'), null);
  assert.equal(guestSexFromAnswers({}, 'Mr'), null);
  assert.equal(guestSexFromAnswers(undefined, null), null);
  assert.equal(guestSexFromAnswers({ customFields: ['Femme'] }), null);
});
