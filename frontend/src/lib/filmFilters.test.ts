import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_FILM_FILTERS,
  filmFacets,
  filmFiltersFromParams,
  filmFiltersToParams,
  filterFilms,
  splitGenres,
  weekendDays,
  type FilterableFilm,
} from './filmFilters.ts';

// Mercredi 3 décembre 2025, 10 h à Kinshasa (UTC+1).
const NOW = new Date('2025-12-03T09:00:00Z');

function film(over: Partial<FilterableFilm> & { title: string }): FilterableFilm {
  return { genre: null, ageRating: null, cinema: 'Ciné Kin', place: { city: 'Kinshasa', commune: 'Gombe', neighborhood: null }, sessions: [], ...over };
}

const FILMS = [
  film({
    title: 'Bêtes de nuit',
    genre: 'Horreur, Thriller',
    ageRating: 16,
    sessions: [
      { date: '2025-12-03T20:00:00Z', priceFc: 10000 }, // mer. 21 h
      { date: '2025-12-06T19:00:00Z', priceFc: 10000, currency: 'USD', rate: 2800 }, // sam. 20 h
    ],
  }),
  film({
    title: 'Aventure au fleuve',
    genre: 'Animation / aventure',
    ageRating: null,
    cinema: 'Salle Lemba',
    place: { city: 'Kinshasa', commune: 'Lemba', neighborhood: null },
    sessions: [
      { date: '2025-12-04T13:00:00Z', priceFc: 3000, currency: 'CDF' }, // jeu. 14 h
      { date: '2025-12-05T13:00:00Z', priceFc: 0 }, // ven. 14 h
    ],
  }),
  film({ title: 'Comédie du jeudi', genre: 'Comédie', ageRating: 12, sessions: [{ date: '2025-12-04T18:00:00Z', priceFc: 5000 }] }),
];

const titles = (rows: Array<{ film: FilterableFilm }>) => rows.map((r) => r.film.title);

describe('filtres des films à l’affiche', () => {
  it('découpe les genres', () => {
    assert.deepEqual(splitGenres('Animation / aventure'), ['Animation', 'Aventure']);
    assert.deepEqual(splitGenres('Drame, drame'), ['Drame']);
    assert.deepEqual(splitGenres(null), []);
  });

  it('trie par prochaine séance par défaut', () => {
    assert.deepEqual(titles(filterFilms(FILMS, EMPTY_FILM_FILTERS, NOW)), ['Bêtes de nuit', 'Aventure au fleuve', 'Comédie du jeudi']);
  });

  it('filtre par jour et garde les séances de ce jour', () => {
    const rows = filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, day: '2025-12-04' }, NOW);
    assert.deepEqual(titles(rows), ['Aventure au fleuve', 'Comédie du jeudi']);
    assert.equal(rows[0].sessions.length, 1);
  });

  it('week-end : du vendredi au dimanche', () => {
    assert.deepEqual(weekendDays(NOW), ['2025-12-05', '2025-12-06', '2025-12-07']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, day: 'weekend' }, NOW)), ['Aventure au fleuve', 'Bêtes de nuit']);
  });

  it('filtre par moment, genre, public, prix et devise', () => {
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, moment: 'afternoon' }, NOW)), ['Aventure au fleuve']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, genre: 'thriller' }, NOW)), ['Bêtes de nuit']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, audience: 'family' }, NOW)), ['Aventure au fleuve']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, audience: 'adult' }, NOW)), ['Bêtes de nuit']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, price: 'free' }, NOW)), ['Aventure au fleuve']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, price: '5000' }, NOW)), ['Aventure au fleuve', 'Comédie du jeudi']);
    // Sans devise imposée, la séance accepte les deux.
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, currency: 'USD' }, NOW)), ['Bêtes de nuit', 'Comédie du jeudi', 'Aventure au fleuve']);
    const usd = filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, currency: 'USD', area: 'lemba' }, NOW);
    assert.equal(usd[0].sessions.length, 1);
  });

  it('recherche sans accents, tri par titre et par prix', () => {
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, q: 'betes' }, NOW)), ['Bêtes de nuit']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, sort: 'title' }, NOW)), ['Aventure au fleuve', 'Bêtes de nuit', 'Comédie du jeudi']);
    assert.deepEqual(titles(filterFilms(FILMS, { ...EMPTY_FILM_FILTERS, sort: 'price' }, NOW))[0], 'Aventure au fleuve');
  });

  it('propose les valeurs présentes', () => {
    const facets = filmFacets(FILMS, NOW);
    assert.deepEqual(facets.days.map((d) => d.value), ['2025-12-03', '2025-12-04', '2025-12-05', '2025-12-06']);
    assert.ok(facets.hasWeekend);
    assert.deepEqual(facets.cinemas.map((c) => c.value), ['Ciné Kin', 'Salle Lemba']);
    assert.deepEqual(facets.currencies, ['CDF', 'USD']);
  });

  it('lit et écrit les filtres dans l’adresse', () => {
    const f = { ...EMPTY_FILM_FILTERS, day: 'weekend', genre: 'Drame', price: '10000' as const };
    const back = filmFiltersFromParams(filmFiltersToParams(f));
    assert.deepEqual(back, f);
    assert.equal(filmFiltersFromParams(new URLSearchParams('price=999&day=hier&sort=x')).price, '');
    assert.equal(filmFiltersToParams(EMPTY_FILM_FILTERS).toString(), '');
  });
});
