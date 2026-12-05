import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pickTrailerScreen, pickVideoScreens, trailerScreenSource } from './screenTrailer.ts';

describe('pickTrailerScreen', () => {
  it('préfère le grand écran de cinéma au mur LED plus large', () => {
    const id = pickTrailerScreen([
      { id: 'led', kind: 'screen', screenKind: 'ledCurvedWall', w: 60 },
      { id: 'cine', kind: 'screen', screenKind: 'cinemaScreen', w: 40 },
    ]);
    assert.equal(id, 'cine');
  });

  it('prend le plus large des écrans allumés, ignore les autres éléments', () => {
    const id = pickTrailerScreen([
      { id: 'table', kind: 'table', w: 90 },
      { id: 'off', kind: 'screen', screenKind: 'videoWall', w: 80, screenPowered: false },
      { id: 'small', kind: 'screen', screenKind: 'tripodScreen', w: 10 },
      { id: 'big', kind: 'screen', screenKind: 'motorizedScreen', w: 30 },
      { id: 'laptop', kind: 'screen', screenKind: 'laptop', w: 99 },
    ]);
    assert.equal(id, 'big');
  });

  it('renvoie null sans écran adapté', () => {
    assert.equal(pickTrailerScreen([{ id: 'tv', kind: 'screen', screenKind: 'wallTv', w: 20 }]), null);
    assert.equal(pickTrailerScreen(null), null);
  });
});

describe('trailerScreenSource', () => {
  it('lit un fichier vidéo directement sur la toile', () => {
    assert.deepEqual(trailerScreenSource('https://cdn.example.com/ba.mp4', true), { kind: 'file', url: 'https://cdn.example.com/ba.mp4' });
  });

  it('YouTube en boucle, sans commandes, muet puis avec le son', () => {
    const muted = trailerScreenSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ', true);
    assert.equal(muted?.kind, 'embed');
    const u = new URL(muted!.url);
    assert.equal(u.hostname, 'www.youtube-nocookie.com');
    assert.equal(u.pathname, '/embed/dQw4w9WgXcQ');
    assert.equal(u.searchParams.get('mute'), '1');
    assert.equal(u.searchParams.get('loop'), '1');
    assert.equal(u.searchParams.get('playlist'), 'dQw4w9WgXcQ');
    assert.equal(u.searchParams.get('controls'), '0');
    const sound = new URL(trailerScreenSource('https://youtu.be/dQw4w9WgXcQ', false)!.url);
    assert.equal(sound.searchParams.get('mute'), '0');
  });

  it('Vimeo reconnu', () => {
    const src = trailerScreenSource('https://vimeo.com/76979871', true);
    assert.equal(src?.kind, 'embed');
    assert.ok(src?.url.startsWith('https://player.vimeo.com/video/76979871?'));
  });

  it('refuse les liens inconnus ou dangereux', () => {
    assert.equal(trailerScreenSource('javascript:alert(1)', true), null);
    assert.equal(trailerScreenSource('https://example.com/film', true), null);
    assert.equal(trailerScreenSource('', true), null);
  });
});

describe('pickVideoScreens', () => {
  it('tous les écrans vidéo allumés, cinéma puis les plus larges, plafonnés', () => {
    const ids = pickVideoScreens([
      { id: 'a', kind: 'screen', screenKind: 'videoWall', w: 20 },
      { id: 'b', kind: 'screen', screenKind: 'ledCurvedWall', w: 40 },
      { id: 'c', kind: 'screen', screenKind: 'cinemaScreen', w: 10 },
      { id: 'd', kind: 'screen', screenKind: 'tvCart', w: 5, screenPowered: false },
      { id: 'e', kind: 'screen', screenKind: 'laptop', w: 50 },
    ], 2);
    assert.deepEqual(ids, ['c', 'b']);
  });
});

describe('trailerScreenSource pour la musique', () => {
  it('reprend le clip où il en est, sans boucle', () => {
    const u = new URL(trailerScreenSource('https://youtu.be/dQw4w9WgXcQ', true, { startSec: 42.7, loop: false })!.url);
    assert.equal(u.searchParams.get('start'), '42');
    assert.equal(u.searchParams.get('loop'), null);
    assert.equal(u.searchParams.get('mute'), '1');
  });
});
