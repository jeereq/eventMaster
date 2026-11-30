import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alreadyCheckedInMessage } from './checkInPolicy.ts';

test('le message de double entrée donne l’heure de Kinshasa et l’agent', () => {
  const msg = alreadyCheckedInMessage(new Date('2026-12-05T18:42:00Z'), 'Agent Porte B');
  assert.match(msg, /Déjà entré à 19:42/);
  assert.match(msg, /Agent Porte B/);
  assert.match(alreadyCheckedInMessage(null, null), /déjà utilisé/);
});
