import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeConversationMessages } from './marketplaceConversation.ts';

const m = (id: string, minute: number) => ({ id, createdAt: `2026-12-08T10:${String(minute).padStart(2, '0')}:00.000Z` });

test('mergeConversationMessages : pas de doublon quand le message envoyé revient du serveur', () => {
  const sent = m('b', 2);
  const current = [m('a', 1), sent];
  const merged = mergeConversationMessages(current, [m('a', 1), m('b', 2)]);
  assert.equal(merged, current);
});

test('mergeConversationMessages : un relevé ancien ne fait pas disparaître le message envoyé', () => {
  const current = [m('a', 1), m('b', 2)];
  assert.equal(mergeConversationMessages(current, [m('a', 1)]), current);
});

test('mergeConversationMessages : ajoute la réponse reçue dans l’ordre', () => {
  const merged = mergeConversationMessages([m('a', 1), m('c', 3)], [m('b', 2)]);
  assert.deepEqual(merged.map((x) => x.id), ['a', 'b', 'c']);
});

test('mergeConversationMessages : liste vide reçue = rien ne change', () => {
  const current = [m('a', 1)];
  assert.equal(mergeConversationMessages(current, []), current);
});
