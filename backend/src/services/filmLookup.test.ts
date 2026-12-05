import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ageFromCertification,
  cleanLookupQuery,
  parseTmdbDetails,
  parseTmdbSearch,
  parseWikidataEntity,
  parseWikipediaSummary,
  tidyGenre,
  tmdbCredentials,
  wikidataDuration,
} from './filmLookup.ts';

describe('filmLookup', () => {
  it('nettoie la requête', () => {
    assert.equal(cleanLookupQuery('  Le   Fleuve '), 'Le Fleuve');
    assert.equal(cleanLookupQuery('a'), null);
    assert.equal(cleanLookupQuery(undefined), null);
    assert.equal(cleanLookupQuery('x'.repeat(300))?.length, 120);
  });

  it('choisit le jeton TMDB avant la clé', () => {
    assert.deepEqual(tmdbCredentials({ TMDB_API_KEY: 'k', TMDB_READ_ACCESS_TOKEN: 't' }), { token: 't' });
    assert.deepEqual(tmdbCredentials({ TMDB_API_KEY: 'k' }), { apiKey: 'k' });
    assert.equal(tmdbCredentials({}), null);
  });

  it('convertit les classifications', () => {
    assert.equal(ageFromCertification('FR', 'U'), 0);
    assert.equal(ageFromCertification('FR', '12'), 12);
    assert.equal(ageFromCertification('FR', '-16'), 16);
    assert.equal(ageFromCertification('US', 'PG-13'), 12);
    assert.equal(ageFromCertification('US', 'R'), 16);
    assert.equal(ageFromCertification('US', 'NR'), null);
    assert.equal(ageFromCertification('FR', ''), null);
  });

  it('lit une recherche TMDB', () => {
    const hits = parseTmdbSearch({
      results: [
        { id: 27205, title: 'Inception', release_date: '2010-07-15', poster_path: '/p.jpg' },
        { id: 1, original_title: 'Sans titre FR', release_date: '' },
        { title: 'sans id' },
      ],
    });
    assert.equal(hits.length, 2);
    assert.deepEqual(hits[0], { source: 'tmdb', id: '27205', title: 'Inception', year: 2010, posterUrl: 'https://image.tmdb.org/t/p/w500/p.jpg' });
    assert.equal(hits[1].title, 'Sans titre FR');
    assert.equal(hits[1].posterUrl, null);
  });

  it('lit une fiche TMDB complète', () => {
    const film = parseTmdbDetails({
      id: 27205,
      title: 'Inception',
      overview: 'Dom Cobb est un voleur.',
      runtime: 148,
      poster_path: '/p.jpg',
      release_date: '2010-07-15',
      genres: [{ id: 28, name: 'Action' }, { id: 878, name: 'Science-Fiction' }],
      videos: {
        results: [
          { site: 'YouTube', key: 'teaser', type: 'Teaser', iso_639_1: 'en' },
          { site: 'YouTube', key: 'frtrailer', type: 'Trailer', iso_639_1: 'fr' },
          { site: 'Vimeo', key: 'x', type: 'Trailer', iso_639_1: 'fr' },
        ],
      },
      release_dates: {
        results: [
          { iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] },
          { iso_3166_1: 'FR', release_dates: [{ certification: '' }, { certification: 'U' }] },
        ],
      },
    });
    assert.ok(film);
    assert.equal(film.durationMin, 148);
    assert.equal(film.genre, 'Action');
    assert.equal(film.trailerUrl, 'https://www.youtube.com/watch?v=frtrailer');
    assert.equal(film.ageRating, 0);
    assert.equal(film.year, 2010);
    assert.equal(film.synopsis, 'Dom Cobb est un voleur.');
  });

  it('retombe sur la classification américaine', () => {
    const film = parseTmdbDetails({ id: 1, title: 'X', release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }] } });
    assert.equal(film?.ageRating, 16);
    assert.equal(film?.trailerUrl, null);
    assert.equal(film?.durationMin, null);
  });

  it('lit la durée Wikidata en minutes, heures ou secondes', () => {
    const q = (amount: string, unit: string) => ({ P2047: [{ rank: 'normal', mainsnak: { datavalue: { value: { amount, unit } } } }] });
    assert.equal(wikidataDuration(q('+148', 'http://www.wikidata.org/entity/Q7727')), 148);
    assert.equal(wikidataDuration(q('+2', 'http://www.wikidata.org/entity/Q25235')), 120);
    assert.equal(wikidataDuration(q('+5400', 'http://www.wikidata.org/entity/Q11574')), 90);
    assert.equal(wikidataDuration({}), null);
  });

  it('lit une entité Wikidata de film', () => {
    const snak = (value: unknown) => [{ rank: 'normal', mainsnak: { datavalue: { value } } }];
    const film = parseWikidataEntity({
      id: 'Q25188',
      labels: { fr: { value: 'Inception' }, en: { value: 'Inception' } },
      claims: {
        P577: [...snak({ time: '+2010-07-16T00:00:00Z' }), ...snak({ time: '+2010-07-08T00:00:00Z' })],
        P1651: snak('YoHD9XEInc0'),
        P3383: snak('Inception poster.jpg'),
        P136: snak({ id: 'Q471839' }),
      },
      sitelinks: { frwiki: { title: 'Inception (film)' }, enwiki: { title: 'Inception' } },
    });
    assert.ok(film);
    assert.equal(film.year, 2010);
    assert.equal(film.trailerUrl, 'https://www.youtube.com/watch?v=YoHD9XEInc0');
    assert.equal(film.posterUrl, 'https://commons.wikimedia.org/wiki/Special:FilePath/Inception_poster.jpg?width=500');
    assert.deepEqual(film.genreIds, ['Q471839']);
    assert.equal(film.frwiki, 'Inception (film)');
    assert.equal(parseWikidataEntity({ id: 'Q1', missing: '' }), null);
  });

  it('lit un résumé Wikipédia et ignore les homonymies', () => {
    assert.deepEqual(parseWikipediaSummary({ extract: 'Un film.', thumbnail: { source: 'https://t' } }), { extract: 'Un film.', imageUrl: 'https://t' });
    assert.deepEqual(parseWikipediaSummary({ type: 'disambiguation', extract: 'x' }), { extract: null, imageUrl: null });
  });

  it('range le libellé de genre', () => {
    assert.equal(tidyGenre('film de science-fiction'), 'Science-fiction');
    assert.equal(tidyGenre('film dramatique'), 'Dramatique');
    assert.equal(tidyGenre('comédie'), 'Comédie');
    assert.equal(tidyGenre('film'), null);
  });
});
