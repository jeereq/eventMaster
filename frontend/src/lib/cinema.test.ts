import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countPlannedSessions,
  filmPublicHref,
  fillRate,
  formatDuration,
  formatFc,
  groupSessionsByDay,
  joinDuration,
  parseTimesInput,
  sessionsCountLabel,
  splitDuration,
  trailerHost,
} from './cinema.ts';

describe('cinema', () => {
  it('formate la durée', () => {
    assert.equal(formatDuration(105), '1 h 45');
    assert.equal(formatDuration(120), '2 h');
    assert.equal(formatDuration(50), '50 min');
    assert.equal(formatDuration(null), '');
  });

  it('lit les horaires saisis', () => {
    assert.deepEqual(parseTimesInput('20h30, 18:00 18h'), { ok: true, times: ['18:00', '20:30'] });
    assert.equal(parseTimesInput('').ok, false);
    assert.equal(parseTimesInput('25:00').ok, false);
  });

  it('compte les séances prévues', () => {
    // 1er au 7 déc. 2026 : une semaine complète, mardi 1er.
    assert.equal(countPlannedSessions({ from: '2026-12-01', to: '2026-12-07', times: ['18:00', '20:30'], weekdays: [5, 6] }), 4);
    assert.equal(countPlannedSessions({ from: '2026-12-07', to: '2026-12-01', times: ['18:00'], weekdays: [1] }), 0);
  });

  it('regroupe par jour à l’heure de Kinshasa', () => {
    // 23 h 30 UTC le 1er = 0 h 30 le 2 à Kinshasa.
    const groups = groupSessionsByDay([
      { date: '2026-12-01T23:30:00.000Z' },
      { date: '2026-12-01T17:00:00.000Z' },
      { date: '2026-12-02T19:00:00.000Z' },
    ]);
    assert.deepEqual(
      groups.map((g) => [g.day, g.sessions.length]),
      [
        ['2026-12-01', 1],
        ['2026-12-02', 2],
      ],
    );
  });

  it('calcule le remplissage et le montant', () => {
    assert.equal(fillRate({ ticketsTotal: 200, ticketsSold: 50 }), 25);
    assert.equal(fillRate({ ticketsTotal: null, ticketsSold: 5 }), 0);
    assert.equal(formatFc(150000), '150 000 FC');
  });

  it('convertit la durée heures / minutes', () => {
    assert.deepEqual(splitDuration(105), { h: '1', m: '45' });
    assert.deepEqual(splitDuration(null), { h: '', m: '' });
    assert.equal(joinDuration('1', '45'), 105);
    assert.equal(joinDuration('', '50'), 50);
    assert.equal(joinDuration('', ''), null);
  });

  it('reconnaît une bande-annonce YouTube ou Vimeo', () => {
    assert.equal(trailerHost('https://youtu.be/abc'), 'youtube');
    assert.equal(trailerHost('https://www.youtube.com/watch?v=abc'), 'youtube');
    assert.equal(trailerHost('https://vimeo.com/123'), 'vimeo');
    assert.equal(trailerHost('https://example.org/x.mp4'), null);
    assert.equal(trailerHost('pas un lien'), null);
  });

  it('mène à la fiche film de la marketplace', () => {
    assert.equal(filmPublicHref('dune-2'), '/marketplace/films/dune-2');
    assert.equal(sessionsCountLabel(1), '1 séance');
    assert.equal(sessionsCountLabel(12), '12 séances');
    assert.equal(sessionsCountLabel(0), '');
  });
});
