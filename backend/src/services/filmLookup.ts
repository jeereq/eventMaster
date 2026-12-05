/**
 * Recherche d'un film sur le web pour préremplir sa fiche (affiche, résumé, durée, genre,
 * public, bande-annonce).
 *
 * Deux sources :
 *  - TMDB (themoviedb.org) quand TMDB_API_KEY (clé v3) ou TMDB_READ_ACCESS_TOKEN (jeton v4)
 *    est défini : résultats en français, affiches, classification d'âge, bandes-annonces.
 *  - Sinon Wikidata + Wikipédia, sans clé : résumé, durée, genre, bande-annonce YouTube et
 *    affiche quand elle existe.
 *
 * Les fonctions de lecture des réponses sont pures (testées sans réseau) ; les appels réseau
 * ont un délai maximal et un petit cache mémoire.
 */

export type FilmLookupSource = 'tmdb' | 'wikidata';

export interface FilmLookupHit {
  source: FilmLookupSource;
  id: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
}

export interface FilmLookupDetails {
  source: FilmLookupSource;
  id: string;
  title: string;
  synopsis: string | null;
  posterUrl: string | null;
  trailerUrl: string | null;
  durationMin: number | null;
  /** Âge minimum conseillé (0 = tous publics), aligné sur 10 / 12 / 16 / 18. */
  ageRating: number | null;
  genre: string | null;
  year: number | null;
  /** Page de la fiche sur la source, pour vérifier. */
  sourceUrl: string | null;
}

type Json = Record<string, unknown>;

const TIMEOUT_MS = 8000;
const USER_AGENT = 'EventMaster-FilmLookup/1.0';
const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_IMAGE = 'https://image.tmdb.org/t/p/w500';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
/** Q11424 = film ; les recherches Wikidata se limitent aux œuvres de ce type. */
const WIKIDATA_FILM = 'Q11424';

const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const yearOf = (date: unknown): number | null => {
  const m = /(\d{4})/.exec(str(date));
  return m ? Number(m[1]) : null;
};
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function tmdbCredentials(env: NodeJS.ProcessEnv = process.env): { apiKey?: string; token?: string } | null {
  const token = str(env.TMDB_READ_ACCESS_TOKEN);
  const apiKey = str(env.TMDB_API_KEY);
  if (token) return { token };
  if (apiKey) return { apiKey };
  return null;
}

/** Normalise une requête de recherche : 2 à 120 caractères utiles, sinon null. */
export function cleanLookupQuery(q: unknown): string | null {
  const s = str(q).replace(/\s+/g, ' ');
  if (s.length < 2) return null;
  return s.slice(0, 120);
}

// ── Âge ───────────────────────────────────────────────────────────────────────

/** Ramène un âge minimum sur les paliers de la fiche film (0, 10, 12, 16, 18). */
export function snapAge(age: number): number {
  if (age >= 18) return 18;
  if (age >= 16) return 16;
  if (age >= 12) return 12;
  if (age >= 10) return 10;
  return 0;
}

/**
 * Classification d'âge à partir d'une certification TMDB (France d'abord, puis États-Unis).
 * FR : U, 10, 12, 16, 18 ; US : G, PG, PG-13, R, NC-17.
 */
export function ageFromCertification(country: string, cert: string): number | null {
  const c = cert.trim().toUpperCase();
  if (!c) return null;
  if (country === 'US') {
    const us: Record<string, number> = { G: 0, PG: 10, 'PG-13': 12, R: 16, 'NC-17': 18 };
    return c in us ? us[c] : null;
  }
  if (c === 'U' || c === 'TP' || c === 'TOUS PUBLICS') return 0;
  const n = Number(c.replace(/[^0-9]/g, ''));
  return Number.isFinite(n) && n > 0 ? snapAge(n) : null;
}

// ── TMDB ─────────────────────────────────────────────────────────────────────

export function parseTmdbSearch(body: unknown, limit = 6): FilmLookupHit[] {
  return arr(obj(body).results)
    .map(obj)
    .filter((r) => r.id != null && str(r.title || r.original_title))
    .slice(0, limit)
    .map((r) => ({
      source: 'tmdb' as const,
      id: String(r.id),
      title: str(r.title) || str(r.original_title),
      year: yearOf(r.release_date),
      posterUrl: str(r.poster_path) ? `${TMDB_IMAGE}${str(r.poster_path)}` : null,
    }));
}

function tmdbTrailer(videos: unknown): string | null {
  const list = arr(obj(videos).results).map(obj).filter((v) => str(v.site) === 'YouTube' && str(v.key));
  const score = (v: Json) =>
    (str(v.type) === 'Trailer' ? 4 : str(v.type) === 'Teaser' ? 2 : 0) +
    (str(v.iso_639_1) === 'fr' ? 2 : 0) +
    (v.official === true ? 1 : 0);
  const best = list.sort((a, b) => score(b) - score(a))[0];
  return best ? `https://www.youtube.com/watch?v=${str(best.key)}` : null;
}

function tmdbAge(releaseDates: unknown): number | null {
  const byCountry = new Map<string, string[]>();
  for (const r of arr(obj(releaseDates).results).map(obj)) {
    const certs = arr(r.release_dates).map((d) => str(obj(d).certification)).filter(Boolean);
    byCountry.set(str(r.iso_3166_1), certs);
  }
  for (const country of ['FR', 'BE', 'US']) {
    for (const cert of byCountry.get(country) || []) {
      const age = ageFromCertification(country === 'US' ? 'US' : 'FR', cert);
      if (age != null) return age;
    }
  }
  return null;
}

export function parseTmdbDetails(body: unknown): FilmLookupDetails | null {
  const m = obj(body);
  if (m.id == null) return null;
  const title = str(m.title) || str(m.original_title);
  if (!title) return null;
  const runtime = Number(m.runtime);
  const genre = str(obj(arr(m.genres)[0]).name);
  return {
    source: 'tmdb',
    id: String(m.id),
    title,
    synopsis: str(m.overview) ? clip(str(m.overview), 4000) : null,
    posterUrl: str(m.poster_path) ? `${TMDB_IMAGE}${str(m.poster_path)}` : null,
    trailerUrl: tmdbTrailer(m.videos),
    durationMin: Number.isFinite(runtime) && runtime > 0 && runtime <= 600 ? Math.round(runtime) : null,
    ageRating: tmdbAge(m.release_dates),
    genre: genre ? clip(genre, 60) : null,
    year: yearOf(m.release_date),
    sourceUrl: `https://www.themoviedb.org/movie/${String(m.id)}`,
  };
}

// ── Wikidata / Wikipédia ─────────────────────────────────────────────────────

type Claims = Record<string, unknown[]>;

function claimValues(claims: Claims, prop: string): unknown[] {
  return arr(claims[prop])
    .map(obj)
    .filter((c) => str(c.rank) !== 'deprecated')
    .map((c) => obj(obj(c.mainsnak).datavalue).value)
    .filter((v) => v != null);
}

function label(entity: Json): string {
  const labels = obj(entity.labels);
  return str(obj(labels.fr).value) || str(obj(labels.en).value);
}

function commonsFile(name: string, width = 500): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/ /g, '_'))}?width=${width}`;
}

/** Durée en minutes depuis P2047 (quantité + unité minute Q7727, heure Q25235 ou seconde Q11574). */
export function wikidataDuration(claims: Claims): number | null {
  for (const v of claimValues(claims, 'P2047').map(obj)) {
    const amount = Number(str(v.amount));
    const unit = str(v.unit);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    let min = amount;
    if (unit.endsWith('/Q25235')) min = amount * 60;
    else if (unit.endsWith('/Q11574')) min = amount / 60;
    min = Math.round(min);
    if (min > 0 && min <= 600) return min;
  }
  return null;
}

/** Ids Wikidata des genres (P136), pour en lire ensuite le libellé français. */
export function wikidataGenreIds(claims: Claims): string[] {
  return claimValues(claims, 'P136')
    .map((v) => str(obj(v).id))
    .filter(Boolean)
    .slice(0, 3);
}

export interface WikidataFilmCore {
  id: string;
  title: string;
  year: number | null;
  durationMin: number | null;
  genreIds: string[];
  ageRating: number | null;
  trailerUrl: string | null;
  /** Affiche sur Wikimedia Commons (P3383), sinon image (P18). */
  posterUrl: string | null;
  frwiki: string | null;
  enwiki: string | null;
}

export function parseWikidataEntity(entity: unknown): WikidataFilmCore | null {
  const e = obj(entity);
  const id = str(e.id);
  if (!id || e.missing != null) return null;
  const title = label(e);
  if (!title) return null;
  const claims = obj(e.claims) as Claims;
  const dates = claimValues(claims, 'P577').map((v) => yearOf(obj(v).time)).filter((y): y is number => y != null);
  const youtube = str(claimValues(claims, 'P1651')[0]);
  const poster = str(claimValues(claims, 'P3383')[0]) || str(claimValues(claims, 'P18')[0]);
  const links = obj(e.sitelinks);
  return {
    id,
    title,
    year: dates.length ? Math.min(...dates) : null,
    durationMin: wikidataDuration(claims),
    genreIds: wikidataGenreIds(claims),
    // Wikidata ne donne pas de classification fiable pour la RDC : l'âge reste à choisir.
    ageRating: null,
    trailerUrl: youtube ? `https://www.youtube.com/watch?v=${encodeURIComponent(youtube)}` : null,
    posterUrl: poster ? commonsFile(poster) : null,
    frwiki: str(obj(links.frwiki).title) || null,
    enwiki: str(obj(links.enwiki).title) || null,
  };
}

/** Résumé et image d'un article Wikipédia (API REST « page/summary »). */
export function parseWikipediaSummary(body: unknown): { extract: string | null; imageUrl: string | null } {
  const b = obj(body);
  if (str(b.type) === 'disambiguation') return { extract: null, imageUrl: null };
  const extract = str(b.extract);
  const imageUrl = str(obj(b.originalimage).source) || str(obj(b.thumbnail).source);
  return { extract: extract ? clip(extract, 4000) : null, imageUrl: imageUrl || null };
}

/** Met une majuscule au genre (« film dramatique » → « Film dramatique »), retire « film ». */
export function tidyGenre(raw: string): string | null {
  let g = raw.trim();
  g = g.replace(/^(film|cinéma)(\s+(de\s+|d['’]\s*)?|$)/i, '').trim();
  if (!g) return null;
  return clip(g.charAt(0).toUpperCase() + g.slice(1), 60);
}

// ── Appels réseau ────────────────────────────────────────────────────────────

const cache = new Map<string, { at: number; value: unknown }>();
const CACHE_TTL_MS = 30 * 60_000;
const CACHE_MAX = 300;

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...headers },
      signal: controller.signal,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new FilmLookupError(`Source indisponible (${res.status}).`, res.status === 401 ? 'auth' : 'upstream');
    const value = await res.json();
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(url, { at: Date.now(), value });
    return value;
  } catch (err) {
    if (err instanceof FilmLookupError) throw err;
    throw new FilmLookupError('La recherche sur le web n’a pas répondu. Réessayez.', 'upstream');
  } finally {
    clearTimeout(timer);
  }
}

export class FilmLookupError extends Error {
  readonly kind: 'auth' | 'upstream';
  constructor(message: string, kind: 'auth' | 'upstream') {
    super(message);
    this.kind = kind;
  }
}

function tmdbUrl(path: string, params: Record<string, string>, creds: { apiKey?: string }) {
  const q = new URLSearchParams(params);
  if (creds.apiKey) q.set('api_key', creds.apiKey);
  return `${TMDB_API}${path}?${q.toString()}`;
}

function tmdbHeaders(creds: { token?: string }): Record<string, string> {
  return creds.token ? { Authorization: `Bearer ${creds.token}` } : {};
}

function wikidataUrl(params: Record<string, string>) {
  return `${WIKIDATA_API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString()}`;
}

async function wikidataEntities(ids: string[], props: string): Promise<Json> {
  if (!ids.length) return {};
  const body = await getJson(
    wikidataUrl({ action: 'wbgetentities', ids: ids.join('|'), props, languages: 'fr|en', sitefilter: 'frwiki|enwiki' }),
  );
  return obj(obj(body).entities);
}

async function wikipediaSummary(lang: 'fr' | 'en', title: string) {
  const body = await getJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`).catch(
    () => null,
  );
  return parseWikipediaSummary(body);
}

export async function searchFilms(query: string): Promise<{ source: FilmLookupSource; results: FilmLookupHit[] }> {
  const creds = tmdbCredentials();
  if (creds) {
    const body = await getJson(
      tmdbUrl('/search/movie', { query, language: 'fr-FR', include_adult: 'false', page: '1' }, creds),
      tmdbHeaders(creds),
    );
    return { source: 'tmdb', results: parseTmdbSearch(body) };
  }
  const search = await getJson(
    wikidataUrl({ action: 'query', list: 'search', srsearch: `${query} haswbstatement:P31=${WIKIDATA_FILM}`, srlimit: '6' }),
  );
  const ids = arr(obj(obj(search).query).search)
    .map((r) => str(obj(r).title))
    .filter((t) => /^Q\d+$/.test(t));
  const entities = await wikidataEntities(ids, 'labels|claims');
  const results = ids
    .map((id) => parseWikidataEntity(entities[id]))
    .filter((f): f is WikidataFilmCore => f != null)
    .map((f) => ({ source: 'wikidata' as const, id: f.id, title: f.title, year: f.year, posterUrl: f.posterUrl }));
  return { source: 'wikidata', results };
}

export async function filmDetails(source: FilmLookupSource, id: string): Promise<FilmLookupDetails | null> {
  if (source === 'tmdb') {
    const creds = tmdbCredentials();
    if (!creds || !/^\d{1,10}$/.test(id)) return null;
    const body = await getJson(
      tmdbUrl(
        `/movie/${id}`,
        { language: 'fr-FR', append_to_response: 'videos,release_dates', include_video_language: 'fr,en,null' },
        creds,
      ),
      tmdbHeaders(creds),
    );
    const details = parseTmdbDetails(body);
    // Pas de résumé en français : on reprend celui en anglais plutôt que rien.
    if (details && !details.synopsis) {
      const en = parseTmdbDetails(await getJson(tmdbUrl(`/movie/${id}`, { language: 'en-US' }, creds), tmdbHeaders(creds)).catch(() => null));
      details.synopsis = en?.synopsis || null;
    }
    return details;
  }

  if (!/^Q\d{1,12}$/.test(id)) return null;
  const entities = await wikidataEntities([id], 'labels|claims|sitelinks');
  const core = parseWikidataEntity(entities[id]);
  if (!core) return null;

  const [genres, fr, en] = await Promise.all([
    core.genreIds.length ? wikidataEntities(core.genreIds, 'labels').catch(() => ({}) as Json) : Promise.resolve({} as Json),
    core.frwiki ? wikipediaSummary('fr', core.frwiki) : Promise.resolve({ extract: null, imageUrl: null }),
    core.enwiki ? wikipediaSummary('en', core.enwiki) : Promise.resolve({ extract: null, imageUrl: null }),
  ]);
  const genreLabel = core.genreIds.map((g) => label(obj((genres as Json)[g]))).find(Boolean) || '';

  return {
    source: 'wikidata',
    id: core.id,
    title: core.title,
    synopsis: fr.extract || en.extract,
    // L'article anglais porte souvent l'affiche d'exploitation, absente de Commons.
    posterUrl: core.posterUrl || en.imageUrl || fr.imageUrl,
    trailerUrl: core.trailerUrl,
    durationMin: core.durationMin,
    ageRating: core.ageRating,
    genre: genreLabel ? tidyGenre(genreLabel) : null,
    year: core.year,
    sourceUrl: core.frwiki
      ? `https://fr.wikipedia.org/wiki/${encodeURIComponent(core.frwiki.replace(/ /g, '_'))}`
      : `https://www.wikidata.org/wiki/${core.id}`,
  };
}
