import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionDates, parseFilmInput, parseSessionUpdate, sessionEnd, sessionFieldsFromFilm, sessionLabel } from './cinemaSchedule.ts';

const now = new Date('2026-12-01T08:00:00Z');

describe('cinemaSchedule', () => {
  it('crée chaque jour les séances aux heures de Kinshasa', () => {
    const r = buildSessionDates({ from: '2026-12-01', to: '2026-12-03', times: ['18:00', '21:00'] }, now);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.dates.length, 6);
    assert.equal(r.dates[0].toISOString(), '2026-12-01T17:00:00.000Z');
    assert.equal(r.dates[5].toISOString(), '2026-12-03T20:00:00.000Z');
  });
  it('ne garde que les jours choisis et ignore les séances passées', () => {
    const r = buildSessionDates({ from: '2026-11-30', to: '2026-12-06', times: ['20:00'], weekdays: [5, 6] }, now);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(r.dates.map((d) => d.toISOString().slice(0, 10)), ['2026-12-04', '2026-12-05']);
  });
  it('refuse une saisie invalide ou trop longue', () => {
    assert.equal(buildSessionDates({ from: '2026-12-05', to: '2026-12-01', times: ['18:00'] }, now).ok, false);
    assert.equal(buildSessionDates({ from: '2026-12-01', to: '2026-12-02', times: ['25:00'] }, now).ok, false);
    assert.equal(buildSessionDates({ from: '2026-12-01', to: '2027-03-01', times: ['18:00'] }, now).ok, false);
    assert.equal(buildSessionDates({ from: '2026-12-01', to: '2026-12-02', times: [] }, now).ok, false);
  });
  it('affiche l’heure locale et estime la fin', () => {
    assert.match(sessionLabel(new Date('2026-12-01T17:00:00Z')), /18 h 00$/);
    assert.equal(sessionEnd(new Date('2026-12-01T17:00:00Z'), 100)?.toISOString(), '2026-12-01T19:00:00.000Z');
    assert.equal(sessionEnd(new Date(), null), null);
  });
  it('valide la fiche film', () => {
    assert.equal(parseFilmInput({ title: ' ' }).ok, false);
    assert.equal(parseFilmInput({ title: 'X', trailerUrl: 'javascript:alert(1)' }).ok, false);
    const r = parseFilmInput({ title: ' Kinshasa Nights ', durationMin: '110', ageRating: 12, isPublished: true });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.film.title, 'Kinshasa Nights');
    assert.equal(r.film.durationMin, 110);
    assert.equal(r.film.isPublished, true);
  });
  it('recopie le film sur la séance (titre, résumé, affiche, fin)', () => {
    const date = new Date('2026-12-04T17:00:00Z');
    const f = sessionFieldsFromFilm({ title: 'Le Fleuve', synopsis: 'Un récit.', posterUrl: 'https://x.org/a.jpg', durationMin: 100 }, date);
    assert.equal(f.title, `Le Fleuve · ${sessionLabel(date)}`);
    assert.equal(f.description, 'Un récit.');
    assert.deepEqual(f.photos, ['https://x.org/a.jpg']);
    assert.equal(f.endsAt?.toISOString(), '2026-12-04T19:00:00.000Z');
    assert.deepEqual(sessionFieldsFromFilm({ title: 'X', synopsis: null, posterUrl: null, durationMin: null }, date).photos, []);
  });

  it('lit la modification d’une séance', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    const ok = parseSessionUpdate({ day: '2026-12-05', time: '20:30', priceFc: '12000', isPublic: false }, now);
    assert.ok(ok.ok);
    if (ok.ok) {
      // 20:30 à Kinshasa = 19:30 UTC
      assert.equal(ok.date?.toISOString(), '2026-12-05T19:30:00.000Z');
      assert.equal(ok.priceFc, 12000);
      assert.equal(ok.isPublic, false);
    }
    const none = parseSessionUpdate({}, now);
    assert.deepEqual(none, { ok: true, date: null, priceFc: null, isPublic: null });
    assert.equal(parseSessionUpdate({ day: '2026-11-30', time: '20:00' }, now).ok, false);
    assert.equal(parseSessionUpdate({ day: '2026-12-05', time: '25:00' }, now).ok, false);
    assert.equal(parseSessionUpdate({ priceFc: -5 }, now).ok, false);
  });
});
