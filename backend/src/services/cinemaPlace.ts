/**
 * Lieu d'un cinéma : adresse, ville, commune, quartier et point GPS, repris par toutes ses séances.
 * Le point vient de la carte ou d'un lien Google Maps / OpenStreetMap collé par l'organisateur.
 */

export interface CinemaPlace {
  location: string;
  city: string | null;
  commune: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
}

const MAX_TEXT = 200;

function text(value: unknown): string | null {
  const s = typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '';
  return s || null;
}

function coordinate(value: unknown, limit: number): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n) || Math.abs(n) > limit) return 'invalid';
  return Math.round(n * 1e6) / 1e6;
}

/** Valide le lieu envoyé par le formulaire. `null` quand rien n'est saisi. */
export function parseCinemaPlace(raw: unknown): { ok: true; place: CinemaPlace | null } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: true, place: null };
  const body = raw as Record<string, unknown>;
  const latitude = coordinate(body.latitude, 90);
  const longitude = coordinate(body.longitude, 180);
  if (latitude === 'invalid' || longitude === 'invalid') return { ok: false, error: 'Position sur la carte invalide.' };
  if ((latitude === null) !== (longitude === null)) return { ok: false, error: 'Placez le repère du cinéma sur la carte.' };
  const location = text(body.location);
  const city = text(body.city);
  if (!location && !city && latitude === null) return { ok: true, place: null };
  if (!location) return { ok: false, error: 'Indiquez l’adresse du cinéma (ex. avenue, numéro, repère).' };
  return {
    ok: true,
    place: { location, city, commune: text(body.commune), neighborhood: text(body.neighborhood), latitude, longitude },
  };
}

function pair(lat: string, lng: string): { latitude: number; longitude: number } | null {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude: Math.round(latitude * 1e6) / 1e6, longitude: Math.round(longitude * 1e6) / 1e6 };
}

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';

/**
 * Point GPS d'un lien de carte (Google Maps, OpenStreetMap) ou de coordonnées collées
 * telles quelles (« -4.3217, 15.3125 »). Les liens courts maps.app.goo.gl sont d'abord
 * dépliés par `resolveShortMapsLink`.
 */
export function coordinatesFromMapsLink(input: string): { latitude: number; longitude: number } | null {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const plain = new RegExp(`^${NUM}\\s*[,;\\s]\\s*${NUM}$`).exec(raw);
  if (plain) return pair(plain[1], plain[2]);
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* lien partiellement encodé : on garde le texte brut */
  }
  const patterns = [
    // Repère exact d'un lieu Google : !3d<lat>!4d<lng>
    new RegExp(`!3d${NUM}!4d${NUM}`),
    // Paramètres ?q= / query= / destination= / ll= / center=
    new RegExp(`[?&](?:q|query|destination|daddr|ll|center|sll)=${NUM}\\s*,\\s*${NUM}`),
    // OpenStreetMap ?mlat=..&mlon=..
    new RegExp(`[?&]mlat=${NUM}&mlon=${NUM}`),
    // Vue de carte /@lat,lng,zoom
    new RegExp(`@${NUM},${NUM}`),
    // OpenStreetMap #map=zoom/lat/lng
    new RegExp(`#map=\\d+(?:\\.\\d+)?/${NUM}/${NUM}`),
  ];
  for (const re of patterns) {
    const m = re.exec(decoded);
    if (m) {
      const p = pair(m[1], m[2]);
      if (p) return p;
    }
  }
  return null;
}

const SHORT_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl']);

/** Lien court Google Maps (maps.app.goo.gl/…) : seul cas où le serveur suit une redirection. */
export function isShortMapsLink(input: string): boolean {
  try {
    const url = new URL(String(input).trim());
    return url.protocol === 'https:' && SHORT_HOSTS.has(url.hostname) && (url.hostname !== 'goo.gl' || url.pathname.startsWith('/maps'));
  } catch {
    return false;
  }
}

/** Déplie un lien court Google Maps (au plus 3 redirections, hôtes Google uniquement). */
export async function resolveShortMapsLink(input: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  if (!isShortMapsLink(input)) return null;
  let current = String(input).trim();
  for (let hop = 0; hop < 3; hop += 1) {
    const res = await fetchImpl(current, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(5000) });
    const next = res.headers.get('location');
    if (!next) return current;
    const url = new URL(next, current);
    if (url.protocol !== 'https:' || !/(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$/.test(url.hostname)) return null;
    current = url.toString();
    if (coordinatesFromMapsLink(current)) return current;
  }
  return current;
}

/** Lien Google Maps vers le point (ou l'adresse à défaut). */
export function googleMapsHref(place: Pick<CinemaPlace, 'location' | 'city' | 'latitude' | 'longitude'>): string {
  if (place.latitude != null && place.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`;
  }
  const q = [place.location, place.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
