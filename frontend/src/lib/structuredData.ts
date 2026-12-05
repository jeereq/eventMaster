/**
 * Données structurées schema.org (JSON-LD) des pages publiques.
 *
 * Objectif : résultats enrichis Google (carrousel « Événements », séances de cinéma,
 * fiches lieux) et meilleure compréhension par Bing et les moteurs IA.
 * Module sans dépendance client : utilisable dans les composants serveur.
 * Valider avec https://search.google.com/test/rich-results après déploiement.
 */
import { getMetadataBase } from '@/lib/publicSiteServer';

export type JsonLdObject = Record<string, unknown>;

const COUNTRY = 'CD';
const CURRENCY = 'CDF';

export function siteOrigin(): string {
  return getMetadataBase().toString().replace(/\/$/, '');
}

function absolute(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${siteOrigin()}${path.startsWith('/') ? '' : '/'}${path}`;
}

function clean<T extends JsonLdObject>(obj: T): T {
  const out: JsonLdObject = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out as T;
}

function text(value: string | null | undefined, max = 500): string | undefined {
  const t = (value || '').replace(/\s+/g, ' ').trim();
  if (!t) return undefined;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function uniqueJoin(parts: Array<string | null | undefined>): string | undefined {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const part of parts) {
    const t = (part || '').trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    kept.push(t);
  }
  return kept.length ? kept.join(', ') : undefined;
}

function isVideo(url: string): boolean {
  return /\/video\/upload\//.test(url) || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
}

function images(...lists: Array<Array<string | null | undefined> | null | undefined>): string[] {
  const all = lists.flatMap((list) => list || []).filter((u): u is string => Boolean(u) && !isVideo(u as string));
  return Array.from(new Set(all)).slice(0, 6);
}

type PlaceInput = {
  name?: string | null;
  address?: string | null;
  neighborhood?: string | null;
  commune?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

function postalAddress(place: PlaceInput): JsonLdObject {
  return clean({
    '@type': 'PostalAddress',
    streetAddress: uniqueJoin([place.address, place.neighborhood, place.commune]),
    addressLocality: place.city || place.commune || undefined,
    addressCountry: COUNTRY,
  });
}

function geo(place: PlaceInput): JsonLdObject | undefined {
  if (place.latitude == null || place.longitude == null) return undefined;
  return { '@type': 'GeoCoordinates', latitude: place.latitude, longitude: place.longitude };
}

/* ------------------------------------------------------------------ */
/* Site                                                                */
/* ------------------------------------------------------------------ */

export function organizationLd(name: string, description: string): JsonLdObject {
  return clean({
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${siteOrigin()}/#organization`,
    name,
    url: `${siteOrigin()}/`,
    logo: absolute('/apple-icon'),
    description: text(description),
    areaServed: { '@type': 'Country', name: 'République démocratique du Congo', identifier: COUNTRY },
  });
}

export function websiteLd(name: string): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${siteOrigin()}/#website`,
    name,
    url: `${siteOrigin()}/`,
    inLanguage: 'fr',
    publisher: { '@id': `${siteOrigin()}/#organization` },
  };
}

export function breadcrumbLd(items: Array<{ name: string; path: string }>): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absolute(item.path),
    })),
  };
}

/** Liste des fiches d'une page catalogue (liens vers les fiches, dans l'ordre affiché). */
export function itemListLd(items: Array<{ name: string; path: string }>): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: items.slice(0, 50).map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: absolute(item.path),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Salles                                                              */
/* ------------------------------------------------------------------ */

type VenueInput = PlaceInput & {
  slug: string;
  name: string;
  headline?: string | null;
  description?: string | null;
  capacity?: number | null;
  priceFromFc?: number | null;
  coverUrl?: string | null;
  photos?: string[] | null;
  orgName?: string | null;
};

export function venueLd(venue: VenueInput, path: string): JsonLdObject {
  return clean({
    '@context': 'https://schema.org',
    '@type': 'EventVenue',
    '@id': `${absolute(path)}#venue`,
    name: (venue.headline || venue.name).trim(),
    alternateName: venue.headline && venue.name !== venue.headline ? venue.name : undefined,
    description: text(venue.description),
    url: absolute(path),
    image: images([venue.coverUrl], venue.photos),
    address: postalAddress(venue),
    geo: geo(venue),
    maximumAttendeeCapacity: venue.capacity || undefined,
    priceRange: venue.priceFromFc ? `À partir de ${Math.round(venue.priceFromFc)} ${CURRENCY}` : undefined,
    containedInPlace: venue.orgName ? { '@type': 'Place', name: venue.orgName } : undefined,
  });
}

/* ------------------------------------------------------------------ */
/* Prestataires et matériel                                            */
/* ------------------------------------------------------------------ */

type ServiceInput = {
  slug: string;
  title: string;
  description?: string | null;
  categoryLabel?: string | null;
  city?: string | null;
  commune?: string | null;
  priceFromFc?: number | null;
  promoPriceFc?: number | null;
  promoActive?: boolean;
  priceUnitLabel?: string | null;
  coverUrl?: string | null;
  photos?: string[] | null;
  orgName?: string | null;
  orgSlug?: string | null;
};

export function serviceLd(service: ServiceInput, path: string): JsonLdObject {
  const amount = service.promoActive && service.promoPriceFc ? service.promoPriceFc : service.priceFromFc;
  return clean({
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${absolute(path)}#service`,
    name: service.title,
    serviceType: service.categoryLabel || undefined,
    description: text(service.description),
    url: absolute(path),
    image: images([service.coverUrl], service.photos),
    areaServed: service.city ? { '@type': 'City', name: service.city } : undefined,
    provider: service.orgName
      ? clean({
          '@type': 'LocalBusiness',
          name: service.orgName,
          url: service.orgSlug ? absolute(`/marketplace/vitrine/${service.orgSlug}`) : undefined,
          address: postalAddress({ city: service.city, commune: service.commune }),
        })
      : undefined,
    offers: amount
      ? clean({
          '@type': 'Offer',
          price: Math.round(amount),
          priceCurrency: CURRENCY,
          url: absolute(path),
          description: service.priceUnitLabel ? `À partir de, ${service.priceUnitLabel}` : undefined,
        })
      : undefined,
  });
}

/* ------------------------------------------------------------------ */
/* Vitrine d'un professionnel                                          */
/* ------------------------------------------------------------------ */

export function vendorLd(
  vendor: { displayName: string; city?: string | null; bio?: string | null; logoUrl?: string | null },
  path: string,
  rating?: { average?: number | null; count?: number | null } | null,
): JsonLdObject {
  return clean({
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${absolute(path)}#business`,
    name: vendor.displayName,
    description: text(vendor.bio),
    url: absolute(path),
    image: vendor.logoUrl || undefined,
    address: postalAddress({ city: vendor.city }),
    aggregateRating:
      rating?.average && rating?.count
        ? { '@type': 'AggregateRating', ratingValue: Number(rating.average.toFixed(1)), reviewCount: rating.count }
        : undefined,
  });
}

/* ------------------------------------------------------------------ */
/* Événements                                                          */
/* ------------------------------------------------------------------ */

type EventInput = PlaceInput & {
  slug: string | null;
  title: string;
  description?: string | null;
  date: string;
  location?: string | null;
  orgName?: string | null;
  ticketingEnabled?: boolean;
  paid?: boolean;
  priceFromFc?: number | null;
  ticketPriceFc?: number | null;
  soldOut?: boolean;
  coverUrl?: string | null;
  photos?: string[] | null;
  film?: { slug: string; title: string; durationMin: number | null; posterUrl?: string | null } | null;
};

function addMinutes(iso: string, minutes: number | null | undefined): string | undefined {
  if (!minutes) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return new Date(d.getTime() + minutes * 60_000).toISOString();
}

function eventOffer(event: EventInput, path: string): JsonLdObject | undefined {
  if (!event.ticketingEnabled) return undefined;
  const price = event.paid ? event.priceFromFc ?? event.ticketPriceFc ?? 0 : 0;
  return clean({
    '@type': 'Offer',
    url: absolute(path),
    price: Math.round(price || 0),
    priceCurrency: CURRENCY,
    availability: event.soldOut ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
  });
}

export function eventLd(event: EventInput, path: string): JsonLdObject {
  const isScreening = Boolean(event.film);
  const locationName = (event.location || '').split(' — ')[0] || event.city || undefined;
  return clean({
    '@context': 'https://schema.org',
    '@type': isScreening ? 'ScreeningEvent' : 'Event',
    '@id': `${absolute(path)}#event`,
    name: event.title,
    description: text(event.description),
    url: absolute(path),
    startDate: event.date,
    endDate: addMinutes(event.date, event.film?.durationMin),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    image: images([event.coverUrl, event.film?.posterUrl], event.photos),
    location: clean({
      '@type': isScreening ? 'MovieTheater' : 'Place',
      name: locationName,
      address: postalAddress({ ...event, address: event.location }),
      geo: geo(event),
    }),
    organizer: event.orgName ? { '@type': 'Organization', name: event.orgName } : undefined,
    offers: eventOffer(event, path),
    workPresented: event.film
      ? clean({
          '@type': 'Movie',
          name: event.film.title,
          url: absolute(`/marketplace/films/${encodeURIComponent(event.film.slug)}`),
          image: event.film.posterUrl || undefined,
          duration: event.film.durationMin ? `PT${event.film.durationMin}M` : undefined,
        })
      : undefined,
    inLanguage: 'fr',
  });
}

/* ------------------------------------------------------------------ */
/* Films                                                               */
/* ------------------------------------------------------------------ */

type FilmInput = {
  slug: string;
  title: string;
  synopsis?: string | null;
  posterUrl?: string | null;
  trailerUrl?: string | null;
  durationMin?: number | null;
  ageRating?: number | null;
  genre?: string | null;
  cinema?: string | null;
  place?: (PlaceInput & { location?: string | null }) | null;
};

type FilmSessionInput = {
  slug: string | null;
  date: string;
  room?: string | null;
  priceFc?: number | null;
  remaining?: number | null;
};

/** Film + ses séances (ScreeningEvent), chacune avec son lien de réservation. */
export function filmLd(film: FilmInput, sessions: FilmSessionInput[], path: string): JsonLdObject[] {
  const movieId = `${absolute(path)}#movie`;
  const movie = clean({
    '@context': 'https://schema.org',
    '@type': 'Movie',
    '@id': movieId,
    name: film.title,
    description: text(film.synopsis),
    url: absolute(path),
    image: film.posterUrl || undefined,
    duration: film.durationMin ? `PT${film.durationMin}M` : undefined,
    genre: film.genre || undefined,
    contentRating: film.ageRating ? `${film.ageRating}+` : undefined,
  });

  const place = film.place || null;
  const theater = clean({
    '@type': 'MovieTheater',
    name: film.cinema || place?.location || undefined,
    address: place ? postalAddress({ ...place, address: place.location }) : undefined,
    geo: place ? geo(place) : undefined,
  });

  const screenings = sessions.slice(0, 20).map((session) => {
    const sessionPath = session.slug ? `/marketplace/evenements/${session.slug}` : path;
    return clean({
      '@context': 'https://schema.org',
      '@type': 'ScreeningEvent',
      name: `${film.title}${film.cinema ? ` — ${film.cinema}` : ''}`,
      url: absolute(sessionPath),
      startDate: session.date,
      endDate: addMinutes(session.date, film.durationMin),
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      image: film.posterUrl || undefined,
      location: theater,
      workPresented: { '@id': movieId },
      offers: clean({
        '@type': 'Offer',
        url: absolute(sessionPath),
        price: Math.round(session.priceFc || 0),
        priceCurrency: CURRENCY,
        availability: session.remaining === 0 ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      }),
    });
  });

  return [movie, ...screenings];
}
