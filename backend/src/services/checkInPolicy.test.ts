import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import { alreadyCheckedInMessage, wrongSessionMessage } from './checkInPolicy.ts';

test('le message de double entrée donne l’heure de Kinshasa et l’agent', () => {
  const msg = alreadyCheckedInMessage(new Date('2026-12-05T18:42:00Z'), 'Agent Porte B');
  assert.match(msg, /Déjà entré à 19:42/);
  assert.match(msg, /Agent Porte B/);
  assert.match(alreadyCheckedInMessage(null, null), /déjà utilisé/);
});

describe('wrongSessionMessage', () => {
  it('nomme la bonne séance, son heure de Kinshasa et sa salle', () => {
    const msg = wrongSessionMessage({
      name: 'Ada Mbala',
      isFilmSession: true,
      title: 'Kinshasa Nights',
      date: new Date('2026-12-01T17:00:00Z'),
      room: 'Salle 2',
    });
    assert.match(msg, /^Mauvaise séance : le billet de Ada Mbala est pour « Kinshasa Nights », mardi 1 décembre à 18:00/);
    assert.match(msg, /18:00, Salle 2\. Refusez l'entrée\.$/);
  });
  it('parle d’un autre événement hors cinéma', () => {
    const msg = wrongSessionMessage({ name: 'Ben', isFilmSession: false, title: 'Gala', date: new Date('2026-12-01T17:00:00Z'), room: null });
    assert.match(msg, /^Billet d'un autre événement/);
  });
});
