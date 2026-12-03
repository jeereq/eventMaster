import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProgramme,
  dayChip,
  directVideoUrl,
  nextSessionLabel,
  wallFilms,
  type OrganizerFilm,
  cancelSummaryText,
  countPlannedSessions,
  defaultRowZones,
  defaultZones,
  expandRowZones,
  rowZonesFromTableZones,
  seatsByZone,
  zoneGridChanged,
  filmPublicHref,
  fillRate,
  formatDuration,
  formatFc,
  groupSessionsByDay,
  joinDuration,
  mpaRating,
  kinshasaDayAndTime,
  parseTimesInput,
  placeArea,
  placeMapLinks,
  sessionsCountLabel,
  splitDuration,
  trailerEmbedUrl,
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

  it('présente le lieu et ses liens de carte', () => {
    assert.equal(placeArea({ city: 'Kinshasa', commune: 'Gombe', neighborhood: null }), 'Gombe, Kinshasa');
    assert.equal(placeArea({ city: 'Kinshasa', commune: 'Kinshasa', neighborhood: 'Socimat' }), 'Socimat, Kinshasa');
    assert.equal(placeArea(null), '');
    const withPoint = placeMapLinks({ location: 'Av. 12', city: 'Kinshasa', latitude: -4.3, longitude: 15.3 });
    assert.equal(withPoint.google, 'https://www.google.com/maps/dir/?api=1&destination=-4.3,15.3');
    assert.equal(withPoint.waze, 'https://waze.com/ul?ll=-4.3,15.3&navigate=yes');
    assert.ok(withPoint.osm?.includes('mlat=-4.3'));
    const noPoint = placeMapLinks({ location: 'Av. 12', city: 'Kinshasa', latitude: null, longitude: null });
    assert.equal(noPoint.google, 'https://www.google.com/maps/search/?api=1&query=Av.%2012%2C%20Kinshasa');
    assert.equal(noPoint.osm, null);
  });

  it('intègre la bande-annonce YouTube ou Vimeo', () => {
    assert.equal(trailerEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0');
    assert.equal(trailerEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=3'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0');
    assert.equal(trailerEmbedUrl('https://youtube.com/shorts/abcdefghijk'), 'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&rel=0');
    assert.equal(trailerEmbedUrl('https://vimeo.com/123456789'), 'https://player.vimeo.com/video/123456789?autoplay=1');
    assert.equal(trailerEmbedUrl('https://example.org/x.mp4'), null);
    assert.equal(trailerEmbedUrl(null), null);
  });

  it('répartit les rangées entre les zones', () => {
    const rows = ['A', 'B', 'C', 'D', 'E', 'F'].map((l, i) => ({ key: `r${i}`, label: l, seats: 10, tableIds: [`t${i}`, `u${i}`] }));
    const zones = defaultZones();
    const auto = defaultRowZones(rows, zones);
    assert.deepEqual(Object.values(auto), ['standard', 'standard', 'standard', 'standard', 'confort', 'confort']);
    const reused = defaultRowZones(rows, zones, { t0: 'confort', u1: 'standard', t2: 'inconnue' });
    assert.equal(reused.r0, 'confort');
    assert.equal(reused.r1, 'standard');
    assert.equal(reused.r2, 'standard');
    assert.deepEqual(expandRowZones(rows.slice(0, 1), { r0: 'confort' }), { t0: 'confort', u0: 'confort' });
    assert.deepEqual(seatsByZone(rows, auto), { standard: 40, confort: 20 });
  });

  it('relit la grille d’une séance et repère un changement', () => {
    const rows = ['A', 'B'].map((l, i) => ({ key: `r${i}`, label: l, seats: 10, tableIds: [`t${i}`, `u${i}`] }));
    const zones = defaultZones();
    const rowZones = rowZonesFromTableZones(rows, { t0: 'confort', u1: 'inconnue' }, zones);
    assert.deepEqual(rowZones, { r0: 'confort', r1: 'standard' });
    const before = { zones, rowZones };
    assert.equal(zoneGridChanged(before, { zones: zones.map((z) => ({ ...z })), rowZones: { ...rowZones } }), false);
    assert.equal(zoneGridChanged(before, { zones, rowZones: { ...rowZones, r1: 'confort' } }), true);
    assert.equal(zoneGridChanged(before, { zones: zones.map((z, i) => (i === 0 ? { ...z, priceFc: '9000' } : z)), rowZones }), true);
  });

  it('wallFilms : films publiés d’abord, brouillons ensuite', () => {
    const films = [
      { id: 'a', isPublished: false },
      { id: 'b', isPublished: true },
      { id: 'c', isPublished: false },
      { id: 'd', isPublished: true },
    ];
    assert.deepEqual(wallFilms(films).map((f) => f.id), ['b', 'd', 'a', 'c']);
  });

  it('nextSessionLabel : prochaine séance à venir, en heure de Kinshasa', () => {
    const now = new Date('2026-12-02T09:00:00Z');
    assert.equal(nextSessionLabel([{ date: '2026-12-02T19:30:00Z' }, { date: '2026-12-02T08:00:00Z' }], now), 'Aujourd’hui 20:30');
    assert.equal(nextSessionLabel([{ date: '2026-12-03T15:00:00Z' }], now), 'Demain 16:00');
    assert.equal(nextSessionLabel([{ date: '2026-12-05T18:00:00Z' }], now), 'sam. 5 déc. 19:00');
    assert.equal(nextSessionLabel([{ date: '2026-12-01T18:00:00Z' }], now), null);
    assert.equal(nextSessionLabel(undefined, now), null);
  });

  it('buildProgramme : range les séances à venir par jour puis par film', () => {
    const session = (id: string, date: string) => ({
      id, slug: null, date, ticketPriceFc: 5000, ticketsTotal: 100, ticketsSold: 0, isPublic: true, room: null,
    });
    const film = (id: string, title: string, dates: string[]): OrganizerFilm => ({
      id, slug: id, title, synopsis: null, posterUrl: null, trailerUrl: null, durationMin: 90, ageRating: null,
      genre: null, isPublished: true, events: dates.map((d, i) => session(`${id}-${i}`, d)), _count: { events: dates.length },
    });
    // Kinshasa = UTC+1 : le 2 décembre à 10 h locales.
    const now = new Date('2026-12-02T09:00:00Z');
    const days = buildProgramme(
      [
        film('a', 'Tard', ['2026-12-02T19:00:00Z', '2026-12-02T16:00:00Z', '2026-12-05T17:00:00Z']),
        film('b', 'Tôt', ['2026-12-02T13:00:00Z', '2026-12-03T13:00:00Z', '2026-12-01T13:00:00Z']),
      ],
      now,
    );
    assert.deepEqual(days.map((d) => d.day), ['2026-12-02', '2026-12-03', '2026-12-05']);
    assert.deepEqual(days.map((d) => d.label), ['Aujourd’hui', 'Demain', 'samedi 5 décembre']);
    assert.deepEqual(days.map((d) => d.short), ['Auj.', 'Dem.', 'sam.']);
    assert.deepEqual(days.map((d) => d.date), ['2 déc.', '3 déc.', '5 déc.']);
    assert.deepEqual(days[0].films.map((f) => f.title), ['Tôt', 'Tard']);
    assert.deepEqual(days[0].films[1].sessions.map((s) => s.id), ['a-1', 'a-0']);
    assert.equal(days[0].sessionCount, 3);
    assert.equal(buildProgramme([film('c', 'Limite', ['2026-12-02T19:00:00Z', '2026-12-03T19:00:00Z'])], now, 1).length, 1);
    assert.deepEqual(buildProgramme([], now), []);
  });

  it('dayChip : aujourd’hui, demain, puis le jour de la semaine', () => {
    const now = new Date('2026-12-02T09:00:00Z');
    assert.deepEqual(dayChip('2026-12-02T19:00:00Z', now), { short: 'Auj.', date: '2 déc.' });
    assert.deepEqual(dayChip('2026-12-03T19:00:00Z', now), { short: 'Dem.', date: '3 déc.' });
    assert.deepEqual(dayChip('2026-12-05T19:00:00Z', now), { short: 'sam.', date: '5 déc.' });
  });

  it('directVideoUrl : seulement un fichier vidéo direct', () => {
    assert.equal(directVideoUrl('http://localhost:3011/videos/a.mp4'), 'http://localhost:3011/videos/a.mp4');
    assert.equal(directVideoUrl('https://cdn.exemple.cd/b.WEBM?v=2'), 'https://cdn.exemple.cd/b.WEBM?v=2');
    assert.equal(directVideoUrl('https://www.youtube.com/watch?v=abcdef123'), null);
    assert.equal(directVideoUrl('javascript:alert(1).mp4'), null);
    assert.equal(directVideoUrl(null), null);
  });
});

describe('mpaRating', () => {
  it('convertit les âges de la fiche film en classification américaine', () => {
    assert.equal(mpaRating(10), 'PG');
    assert.equal(mpaRating(12), 'PG-13');
    assert.equal(mpaRating(16), 'R');
    assert.equal(mpaRating(18), 'NC-17');
  });
  it('ne renvoie rien pour un film tous publics', () => {
    assert.equal(mpaRating(null), null);
    assert.equal(mpaRating(0), null);
  });

  it('prépare la modification et résume l’annulation', () => {
    // 19:30 UTC = 20:30 à Kinshasa
    assert.deepEqual(kinshasaDayAndTime('2026-12-05T19:30:00.000Z'), { day: '2026-12-05', time: '20:30' });
    assert.deepEqual(kinshasaDayAndTime('2026-12-05T23:30:00.000Z'), { day: '2026-12-06', time: '00:30' });
    assert.equal(cancelSummaryText({ orders: 0, mobileMoney: 0, manual: 0, failed: 0 }, 'all'), 'Séance annulée. Aucun billet n’était vendu.');
    assert.equal(
      cancelSummaryText({ orders: 3, mobileMoney: 2, manual: 1, failed: 0 }, 'all'),
      'Séance annulée : 2 remboursements Mobile Money en cours, 1 à rembourser par EventMaster.',
    );
    assert.equal(cancelSummaryText({ orders: 2, mobileMoney: 0, manual: 0, failed: 0 }, 'none'), 'Séance annulée. 2 acheteurs prévenus, sans remboursement.');
  });
});
