import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filmSessionsShareText, sessionLines } from './filmShare.ts';

// Vendredi 5 décembre 2025, 10 h à Kinshasa.
const NOW = new Date('2025-12-05T09:00:00Z');

describe('partage des séances d’un film', () => {
  it('liste les séances jour par jour', () => {
    const { lines } = sessionLines(
      [
        { date: '2025-12-05T19:00:00Z' },
        { date: '2025-12-05T21:30:00Z' },
        { date: '2025-12-06T14:00:00Z' },
        { date: '2025-12-08T17:00:00Z' },
      ],
      NOW,
    );
    assert.deepEqual(lines, ['Aujourd’hui : 20 h, 22 h 30', 'Demain : 15 h', 'Lundi 8 décembre : 18 h']);
  });

  it('ignore les séances passées, masquées ou complètes', () => {
    const { lines } = sessionLines(
      [
        { date: '2025-12-04T19:00:00Z' },
        { date: '2025-12-05T19:00:00Z', hidden: true },
        { date: '2025-12-05T21:00:00Z', remaining: 0 },
        { date: '2025-12-06T19:00:00Z', remaining: 4 },
      ],
      NOW,
    );
    assert.deepEqual(lines, ['Demain : 20 h']);
  });

  it('compose le message et résume les jours en trop', () => {
    const sessions = Array.from({ length: 9 }, (_, i) => ({ date: new Date(NOW.getTime() + (i + 1) * 86_400_000).toISOString() }));
    const text = filmSessionsShareText({ title: 'Kin la nuit', cinema: 'Ciné Palace', place: 'Gombe' }, sessions, NOW);
    assert.match(text, /^🎬 Kin la nuit · Ciné Palace, Gombe\nSéances :/);
    assert.match(text, /• et 2 autres jours de séances/);
    assert.match(text, /Choisissez votre place et payez en ligne :$/);
  });
});
