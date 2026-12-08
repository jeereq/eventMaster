/**
 * Métadonnées serveur des fiches publiques (salles, prestataires, matériel, boissons, événements).
 *
 * Objectif : un lien partagé par WhatsApp, SMS ou e-mail affiche l’aperçu de la fiche
 * (titre, description, photo) au lieu du titre générique du site.
 *
 * Module serveur uniquement : aucune dépendance aux helpers client (`lib/api`, `lib/marketplace`).
 */
import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { apiBaseUrl, fetchPublicSiteSnapshot } from '@/lib/publicSiteServer';

const FETCH_TIMEOUT_MS = 4000;
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const DESCRIPTION_MAX = 180;

/**
 * Durée de cache des données publiques côté serveur (secondes). Les pages restent servies vite
 * même si l'API dort ; la fiche se met à jour dans le navigateur juste après l'affichage.
 */
export const PUBLIC_DATA_REVALIDATE = 120;

export type PublicFetchResult<T> = { data: T | null; status: number };

/**
 * GET JSON sur l’API publique, avec le statut HTTP (0 = réseau ou délai dépassé).
 * Mémorisé pour la requête : `generateMetadata` et la page partagent le même appel.
 */
export const fetchPublicResult = cache(async function fetchPublicResult<T>(
  path: string,
): Promise<PublicFetchResult<T>> {
  try {
    const res = await fetch(`${apiBaseUrl()}${path}`, {
      next: { revalidate: PUBLIC_DATA_REVALIDATE },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return { data: null, status: res.status };
    return { data: (await res.json()) as T, status: res.status };
  } catch {
    return { data: null, status: 0 };
  }
}) as <T>(path: string) => Promise<PublicFetchResult<T>>;

/** GET JSON sur l’API publique. Renvoie `null` en cas d’erreur (jamais d’exception). */
export async function fetchPublicJson<T>(path: string): Promise<T | null> {
  return (await fetchPublicResult<T>(path)).data;
}

/** Vrai seulement quand l'API confirme que la fiche n'existe pas (pas sur un délai dépassé). */
export function isMissing(result: PublicFetchResult<unknown>): boolean {
  return result.status === 404 || result.status === 410;
}

function clip(value: string | null | undefined, max = DESCRIPTION_MAX): string {
  const text = (value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function formatFc(amount: number | null | undefined): string | null {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FC`;
}

function locationLine(parts: Array<string | null | undefined>): string {
  const seen = new Set<string>();
  return parts
    .filter((part): part is string => Boolean(part && part.trim()))
    .filter((part) => {
      const key = part.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(' · ');
}

/** « Ngaliema, Kinshasa » ; une seule fois quand la commune porte le nom de la ville. */
export function placeLabel(commune?: string | null, city?: string | null): string {
  const c = (commune || '').trim();
  const v = (city || '').trim();
  if (c && v && c.toLowerCase() !== v.toLowerCase()) return `${c}, ${v}`;
  return v || c;
}

function isVideoUrl(url: string): boolean {
  return /\/video\/upload\//.test(url) || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
}

/** Choisit la première image (pas de vidéo) et la redimensionne au format d’aperçu 1200×630. */
export function shareImageUrl(
  coverUrl: string | null | undefined,
  photos: string[] | null | undefined,
): string | null {
  const candidates = [coverUrl, ...(photos || [])].filter((url): url is string => Boolean(url));
  const image = candidates.find((url) => !isVideoUrl(url));
  if (!image) return null;

  if (image.includes('res.cloudinary.com/') && image.includes('/image/upload/')) {
    return image.replace(
      '/image/upload/',
      `/image/upload/c_fill,g_auto,w_${OG_WIDTH},h_${OG_HEIGHT},f_jpg,q_auto/`,
    );
  }
  if (image.includes('images.unsplash.com')) {
    try {
      const url = new URL(image);
      url.searchParams.set('w', String(OG_WIDTH));
      url.searchParams.set('h', String(OG_HEIGHT));
      url.searchParams.set('fit', 'crop');
      url.searchParams.set('fm', 'jpg');
      url.searchParams.set('q', '75');
      return url.toString();
    } catch {
      return image;
    }
  }
  return image;
}

type ListingMetadataInput = {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  noIndex?: boolean;
};

async function buildListingMetadata({
  title,
  description,
  path,
  image,
  noIndex,
}: ListingMetadataInput): Promise<Metadata> {
  const site = await fetchPublicSiteSnapshot();
  const fullTitle = `${title} — ${site.platformName}`;
  const desc = clip(description) || site.description;
  // Sans photo : image de partage générique du site (sinon WhatsApp n'affiche aucun visuel).
  const images = [
    image
      ? { url: image, width: OG_WIDTH, height: OG_HEIGHT, alt: title }
      : { url: '/opengraph-image', width: OG_WIDTH, height: OG_HEIGHT, alt: site.platformName },
  ];

  return {
    title: fullTitle,
    description: desc,
    alternates: { canonical: path },
    robots: noIndex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: 'website',
      locale: 'fr_FR',
      siteName: site.platformName,
      url: path,
      title: fullTitle,
      description: desc,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: desc,
      images: images.map((img) => img.url),
    },
  };
}

/**
 * Fiche absente ou API injoignable.
 * - L'API confirme l'absence (404) : vraie page 404 (`notFound()`), que les moteurs retirent de l'index.
 * - Délai dépassé ou erreur serveur (API en veille) : métadonnées génériques SANS noindex,
 *   pour ne jamais désindexer une fiche valide à cause d'un démarrage lent de l'API.
 */
function notFoundMetadata(label: string, path: string, status = 404): Promise<Metadata> {
  if (status === 404 || status === 410) notFound();
  return buildListingMetadata({
    title: label,
    description: 'Salles, prestataires, matériel et événements en RDC sur le marketplace EventMaster.',
    path,
  });
}

/* ------------------------------------------------------------------ */
/* Salles                                                              */
/* ------------------------------------------------------------------ */

type VenueShare = {
  name: string;
  headline?: string | null;
  description?: string | null;
  city?: string | null;
  commune?: string | null;
  neighborhood?: string | null;
  capacity?: number | null;
  priceFromFc?: number | null;
  priceUnitLabel?: string | null;
  coverUrl?: string | null;
  photos?: string[];
};

export async function venueMetadata(slug: string): Promise<Metadata> {
  const path = `/marketplace/salles/${slug}`;
  const { data: venue, status } = await fetchPublicResult<VenueShare>(`/public/venues/${encodeURIComponent(slug)}`);
  if (!venue?.name) return notFoundMetadata('Salle', path, status);

  const price = formatFc(venue.priceFromFc);
  const facts = locationLine([
    locationLine([venue.commune, venue.city]),
    venue.capacity ? `${venue.capacity} personnes` : null,
    price ? `dès ${price}${venue.priceUnitLabel ? ` ${venue.priceUnitLabel}` : ''}` : null,
  ]);

  // Même nom que le titre affiché sur la fiche (accroche), puis le lieu : « Salle Show Buzz à Ngaliema, Kinshasa ».
  const displayName = (venue.headline || venue.name).trim();
  const where = placeLabel(venue.commune, venue.city);
  return buildListingMetadata({
    title: where ? `${displayName} à ${where}` : displayName,
    description: [facts, clip(venue.description, 110)].filter(Boolean).join('. '),
    path,
    image: shareImageUrl(venue.coverUrl, venue.photos),
  });
}

/* ------------------------------------------------------------------ */
/* Prestataires & matériel                                             */
/* ------------------------------------------------------------------ */

type ServiceShare = {
  title: string;
  description?: string | null;
  category?: string | null;
  categoryLabel?: string | null;
  city?: string | null;
  commune?: string | null;
  priceFromFc?: number | null;
  promoPriceFc?: number | null;
  promoActive?: boolean;
  priceUnitLabel?: string | null;
  orgName?: string | null;
  coverUrl?: string | null;
  photos?: string[];
};

export async function serviceMetadata(
  slug: string,
  basePath: '/marketplace/prestataires' | '/marketplace/locations',
): Promise<Metadata> {
  const { data: service, status } = await fetchPublicResult<ServiceShare>(`/public/services/${encodeURIComponent(slug)}`);
  const isRental = Boolean(service?.category?.startsWith('RENTAL_'));
  const canonicalBase = service ? (isRental ? '/marketplace/locations' : '/marketplace/prestataires') : basePath;
  const path = `${canonicalBase}/${slug}`;
  if (!service?.title) return notFoundMetadata(isRental ? 'Offre' : 'Prestation', path, status);

  const amount = service.promoActive && service.promoPriceFc ? service.promoPriceFc : service.priceFromFc;
  const price = formatFc(amount);
  const facts = locationLine([
    service.categoryLabel,
    locationLine([service.commune, service.city]),
    price ? `dès ${price}${service.priceUnitLabel ? ` ${service.priceUnitLabel}` : ''}` : null,
  ]);

  // Intitulé réduit au métier (« Traiteur ») : on ajoute le nom du prestataire, sinon toutes
  // les fiches d'un même métier auraient le même titre dans Google.
  const name = service.title.trim();
  const generic = Boolean(service.categoryLabel && name.toLowerCase() === service.categoryLabel.trim().toLowerCase());
  const label = generic && service.orgName ? `${name} ${service.orgName.trim()}` : name;
  return buildListingMetadata({
    title: service.city ? `${label} à ${service.city}` : label,
    description: [
      facts,
      service.orgName ? `Par ${service.orgName}` : null,
      clip(service.description, 100),
    ].filter(Boolean).join('. '),
    path,
    image: shareImageUrl(service.coverUrl, service.photos),
  });
}

/* ------------------------------------------------------------------ */
/* Événements publics                                                  */
/* ------------------------------------------------------------------ */

type EventShare = {
  title: string;
  description?: string | null;
  date?: string | null;
  location?: string | null;
  city?: string | null;
  ticketingEnabled?: boolean;
  paid?: boolean;
  priceFromFc?: number | null;
  ticketPriceFc?: number | null;
  soldOut?: boolean;
  coverUrl?: string | null;
  photos?: string[];
};

function formatEventDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kinshasa',
  }).format(date);
}

export async function eventMetadata(slug: string): Promise<Metadata> {
  const path = `/marketplace/evenements/${slug}`;
  const { data, status } = await fetchPublicResult<{ event?: EventShare }>(`/public/events/${encodeURIComponent(slug)}`);
  const event = data?.event;
  if (!event?.title) return notFoundMetadata('Événement', path, status);

  const price = formatFc(event.priceFromFc ?? event.ticketPriceFc);
  const ticketLine = event.soldOut
    ? 'Complet'
    : event.ticketingEnabled && event.paid && price
      ? `Billets dès ${price}, paiement Mobile Money ou carte`
      : event.ticketingEnabled
        ? 'Entrée libre sur inscription'
        : null;
  const facts = locationLine([formatEventDate(event.date), event.location || event.city]);

  return buildListingMetadata({
    title: event.title,
    description: [facts, ticketLine, clip(event.description, 90)].filter(Boolean).join('. '),
    path,
    image: shareImageUrl(event.coverUrl, event.photos),
  });
}

/* ------------------------------------------------------------------ */
/* Boissons (vitrine vendeur)                                          */
/* ------------------------------------------------------------------ */

type BeverageVendorShare = {
  vendor?: { displayName?: string | null; city?: string | null; bio?: string | null };
  offers?: Array<{ imageUrl?: string | null }>;
};

export async function beverageVendorMetadata(slug: string): Promise<Metadata> {
  const path = `/marketplace/boissons/${slug}`;
  const { data, status } = await fetchPublicResult<BeverageVendorShare>(
    `/public/beverage-vendors/${encodeURIComponent(slug)}`,
  );
  const vendor = data?.vendor;
  if (!vendor?.displayName) return notFoundMetadata('Vendeur', path, status);

  const offerCount = data?.offers?.length ?? 0;
  const facts = locationLine([
    vendor.city,
    offerCount ? `${offerCount} boisson${offerCount > 1 ? 's' : ''} disponible${offerCount > 1 ? 's' : ''}` : null,
  ]);
  const firstPhoto = data?.offers?.map((offer) => offer.imageUrl).find(Boolean) || null;

  return buildListingMetadata({
    title: `Boissons · ${vendor.displayName}`,
    description: [facts, clip(vendor.bio, 110) || 'Commande livrée pour votre réception.'].filter(Boolean).join('. '),
    path,
    image: shareImageUrl(firstPhoto, null),
  });
}

/* ------------------------------------------------------------------ */
/* Vitrine d'un prestataire                                            */
/* ------------------------------------------------------------------ */

type VendorShare = {
  displayName: string;
  city?: string | null;
  bio?: string | null;
  services?: Array<{ coverUrl?: string | null; photos?: string[]; categoryLabel?: string | null }>;
  venues?: Array<{ coverUrl?: string | null; photos?: string[] }>;
};

/** Aperçu de partage de la vitrine : nom, ville, métiers et première photo. */
export async function vendorMetadata(slug: string): Promise<Metadata> {
  const path = `/marketplace/vitrine/${slug}`;
  const { data: vendor, status } = await fetchPublicResult<VendorShare>(`/public/vendors/${encodeURIComponent(slug)}`);
  if (!vendor?.displayName) return notFoundMetadata('Prestataire', path, status);
  const trades = Array.from(new Set((vendor.services || []).map((s) => s.categoryLabel).filter(Boolean))).slice(0, 3);
  const facts = locationLine([
    trades.length ? trades.join(', ') : null,
    (vendor.venues || []).length ? `${vendor.venues!.length} salle${vendor.venues!.length > 1 ? 's' : ''}` : null,
    vendor.city,
  ]);
  const first = vendor.venues?.[0] || vendor.services?.[0];
  return buildListingMetadata({
    title: vendor.displayName,
    description: [facts, clip(vendor.bio, 110)].filter(Boolean).join('. '),
    path,
    image: shareImageUrl(first?.coverUrl, first?.photos),
  });
}

/* ------------------------------------------------------------------ */
/* Films                                                               */
/* ------------------------------------------------------------------ */

type FilmShare = {
  film?: {
    title: string;
    synopsis?: string | null;
    posterUrl?: string | null;
    durationMin?: number | null;
    genre?: string | null;
    cinema?: string | null;
    place?: { city?: string | null; commune?: string | null } | null;
  };
  sessions?: Array<{ date?: string | null; priceFc?: number | null; remaining?: number | null }>;
};

/** Aperçu de partage d'un film : titre, cinéma, ville, prochaine séance, prix et affiche. */
export async function filmMetadata(slug: string): Promise<Metadata> {
  const path = `/marketplace/films/${slug}`;
  const { data, status } = await fetchPublicResult<FilmShare>(`/public/films/${encodeURIComponent(slug)}`);
  const film = data?.film;
  if (!film?.title) return notFoundMetadata('Film', path, status);

  const city = film.place?.city || null;
  // Titre saisi en minuscules (« sintel ») : majuscule initiale dans les résultats de recherche.
  const filmTitle = film.title.trim().charAt(0).toLocaleUpperCase('fr-FR') + film.title.trim().slice(1);
  const sessions = data?.sessions || [];
  const next = sessions.find((s) => s.remaining !== 0) || sessions[0] || null;
  const prices = sessions.map((s) => s.priceFc || 0).filter((n) => n > 0);
  const price = formatFc(prices.length ? Math.min(...prices) : null);
  const facts = locationLine([
    film.cinema,
    placeLabel(film.place?.commune, city),
    next?.date ? `Prochaine séance ${formatEventDate(next.date)}` : null,
    price ? `billets dès ${price}` : null,
  ]);
  const extras = locationLine([film.genre, film.durationMin ? `${film.durationMin} min` : null]);

  return buildListingMetadata({
    title: city ? `${filmTitle} au cinéma à ${city}` : `${filmTitle} au cinéma`,
    description: [facts, extras, clip(film.synopsis, 90)].filter(Boolean).join('. '),
    path,
    image: shareImageUrl(film.posterUrl, null),
  });
}
