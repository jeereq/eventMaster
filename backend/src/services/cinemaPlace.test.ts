import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { coordinatesFromMapsLink, googleMapsHref, isShortMapsLink, parseCinemaPlace, resolveShortMapsLink } from './cinemaPlace.ts';

describe('cinemaPlace', () => {
  it('valide le lieu du cinéma', () => {
    assert.deepEqual(parseCinemaPlace(null), { ok: true, place: null });
    assert.deepEqual(parseCinemaPlace({ location: ' ' }), { ok: true, place: null });
    const ok = parseCinemaPlace({ location: 'Av. du Commerce 12', city: 'Kinshasa', commune: 'Gombe', latitude: '-4.3101', longitude: '15.3123' });
    assert.ok(ok.ok && ok.place);
    if (ok.ok && ok.place) {
      assert.equal(ok.place.latitude, -4.3101);
      assert.equal(ok.place.neighborhood, null);
    }
    assert.equal(parseCinemaPlace({ city: 'Kinshasa' }).ok, false);
    assert.equal(parseCinemaPlace({ location: 'X', latitude: 5 }).ok, false);
    assert.equal(parseCinemaPlace({ location: 'X', latitude: 95, longitude: 15 }).ok, false);
  });

  it('lit le point d’un lien de carte', () => {
    assert.deepEqual(
      coordinatesFromMapsLink('https://www.google.com/maps/place/Cin%C3%A9ma/@-4.3050,15.3100,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d-4.3051234!4d15.3112345'),
      { latitude: -4.305123, longitude: 15.311235 },
    );
    assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/@-4.3217,15.3125,15z'), { latitude: -4.3217, longitude: 15.3125 });
    assert.deepEqual(coordinatesFromMapsLink('https://maps.google.com/?q=-4.32,15.31'), { latitude: -4.32, longitude: 15.31 });
    assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/search/?api=1&query=-4.32%2C15.31'), { latitude: -4.32, longitude: 15.31 });
    assert.deepEqual(coordinatesFromMapsLink('https://www.openstreetmap.org/?mlat=-4.33&mlon=15.30#map=16/-4.33/15.30'), { latitude: -4.33, longitude: 15.3 });
    assert.deepEqual(coordinatesFromMapsLink('https://www.openstreetmap.org/#map=17/-11.6609/27.4794'), { latitude: -11.6609, longitude: 27.4794 });
    assert.deepEqual(coordinatesFromMapsLink('-4.3217, 15.3125'), { latitude: -4.3217, longitude: 15.3125 });
    assert.equal(coordinatesFromMapsLink('https://maps.app.goo.gl/abc123'), null);
    assert.equal(coordinatesFromMapsLink('Gombe'), null);
  });

  it('ne suit que les liens courts Google Maps', async () => {
    assert.equal(isShortMapsLink('https://maps.app.goo.gl/abc'), true);
    assert.equal(isShortMapsLink('http://maps.app.goo.gl/abc'), false);
    assert.equal(isShortMapsLink('https://evil.example/abc'), false);
    const fakeFetch = (async () =>
      new Response(null, { status: 302, headers: { location: 'https://www.google.com/maps/place/X/@-4.31,15.31,17z' } })) as typeof fetch;
    assert.equal(await resolveShortMapsLink('https://maps.app.goo.gl/abc', fakeFetch), 'https://www.google.com/maps/place/X/@-4.31,15.31,17z');
    const badFetch = (async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } })) as typeof fetch;
    assert.equal(await resolveShortMapsLink('https://maps.app.goo.gl/abc', badFetch), null);
    assert.equal(await resolveShortMapsLink('https://evil.example/abc', fakeFetch), null);
  });

  it('construit le lien Google Maps', () => {
    assert.equal(
      googleMapsHref({ location: 'X', city: null, latitude: -4.3, longitude: 15.3 }),
      'https://www.google.com/maps/search/?api=1&query=-4.3,15.3',
    );
    assert.equal(
      googleMapsHref({ location: 'Av. 12', city: 'Kinshasa', latitude: null, longitude: null }),
      'https://www.google.com/maps/search/?api=1&query=Av.%2012%2C%20Kinshasa',
    );
  });
});
