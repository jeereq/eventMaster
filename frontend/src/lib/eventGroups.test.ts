import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eventCoverRotation, filmTitleOf, groupFilmSessions, pickCurrentEvent } from './eventGroups.ts';

describe('eventGroups', () => {
  it('filmTitleOf : garde le titre du film', () => {
    assert.equal(filmTitleOf('Les 4 Fantastiques : Premiers Pas · mar. 1 déc. · 18 h 00'), 'Les 4 Fantastiques : Premiers Pas');
    assert.equal(filmTitleOf('Mariage'), 'Mariage');
  });

  it('groupFilmSessions : une carte par film, à la place de sa première séance', () => {
    const items = groupFilmSessions([
      { id: 'a', title: 'F4 · mar. · 20 h 30', date: '2026-12-01T19:30:00Z', filmId: 'f4' },
      { id: 'm', title: 'Mariage', date: '2026-12-01T10:00:00Z', filmId: null },
      { id: 'b', title: 'F4 · mar. · 18 h 00', date: '2026-12-01T17:00:00Z', filmId: 'f4' },
      { id: 'c', title: 'Charge · mer. · 21 h 00', date: '2026-12-02T20:00:00Z', filmId: 'ch' },
    ]);
    assert.deepEqual(items.map((i) => i.key), ['film-f4', 'm', 'film-ch']);
    const f4 = items[0];
    assert.equal(f4.kind, 'film');
    if (f4.kind === 'film') {
      assert.equal(f4.title, 'F4');
      assert.deepEqual(f4.sessions.map((s) => s.id), ['b', 'a']);
    }
    assert.deepEqual(groupFilmSessions([]), []);
  });

  it('pickCurrentEvent : en cours d’abord, sinon le prochain, toujours avec un visuel', () => {
    const now = new Date('2026-12-01T18:00:00Z');
    const events = [
      { id: 'passe', date: '2026-11-30T10:00:00Z', cover: 'a.jpg' },
      { id: 'encours', date: '2026-12-01T17:00:00Z', endsAt: '2026-12-01T19:00:00Z', cover: 'b.jpg' },
      { id: 'prochain', date: '2026-12-02T10:00:00Z', cover: 'c.jpg' },
      { id: 'sansVisuel', date: '2026-12-01T17:30:00Z', cover: null },
    ];
    assert.equal(pickCurrentEvent(events, now)?.id, 'encours');
    assert.equal(pickCurrentEvent(events.filter((e) => e.id !== 'encours'), now)?.id, 'prochain');
    assert.equal(pickCurrentEvent([{ id: 'x', date: '2026-12-01T13:00:00Z', cover: 'x.jpg' }], now)?.id, 'x');
    assert.equal(pickCurrentEvent([{ id: 'vieux', date: '2026-11-01T10:00:00Z', cover: 'v.jpg' }], now), null);
  });

  it('eventCoverRotation : en cours puis à venir, sans doublon ; les passés seulement à défaut', () => {
    const now = new Date('2026-12-01T18:00:00Z');
    const events = [
      { date: '2026-12-03T10:00:00Z', cover: 'film.jpg' },
      { date: '2026-11-28T10:00:00Z', cover: 'passe.jpg' },
      { date: '2026-12-02T10:00:00Z', cover: 'film.jpg' },
      { date: '2026-12-02T20:00:00Z', cover: 'gala.jpg' },
      { date: '2026-12-01T17:00:00Z', cover: 'encours.jpg' },
      { date: '2026-12-04T10:00:00Z', cover: null },
    ];
    assert.deepEqual(eventCoverRotation(events, now), ['encours.jpg', 'film.jpg', 'gala.jpg']);
    assert.deepEqual(eventCoverRotation(events, now, 2), ['encours.jpg', 'film.jpg']);
    assert.deepEqual(
      eventCoverRotation([
        { date: '2026-11-01T10:00:00Z', cover: 'ancien.jpg' },
        { date: '2026-11-28T10:00:00Z', cover: 'recent.jpg' },
      ], now),
      ['recent.jpg', 'ancien.jpg'],
    );
    assert.deepEqual(eventCoverRotation([], now), []);
  });
});
