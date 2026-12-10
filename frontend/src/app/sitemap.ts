import type { MetadataRoute } from 'next';
import { getMetadataBase } from '@/lib/publicSiteServer';
import { fetchPublicJson } from '@/lib/listingMetadata';
import { PRODUCTS } from '@/content/site/products';
import { USE_CASES } from '@/content/site/usecases';

/**
 * Pages publiques fixes : priorité aux parcours d’acquisition.
 * Pas de `lastModified` ici : une date qui change à chaque lecture du sitemap
 * pousse Google à ignorer toutes les dates du site.
 */
const STATIC_ROUTES: Array<{ path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }> = [
  { path: '/', priority: 1, changeFrequency: 'weekly' },
  { path: '/marketplace', priority: 0.9, changeFrequency: 'daily' },
  { path: '/marketplace/salles', priority: 0.9, changeFrequency: 'daily' },
  { path: '/marketplace/prestataires', priority: 0.8, changeFrequency: 'daily' },
  { path: '/marketplace/locations', priority: 0.7, changeFrequency: 'daily' },
  { path: '/marketplace/boissons', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/marketplace/evenements', priority: 0.9, changeFrequency: 'daily' },
  { path: '/marketplace/films', priority: 0.8, changeFrequency: 'daily' },
  { path: '/simulateur', priority: 0.8, changeFrequency: 'monthly' },
  { path: '/modeles', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/plans-3d', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/tarifs', priority: 0.8, changeFrequency: 'monthly' },
  { path: '/activite', priority: 0.5, changeFrequency: 'daily' },
  { path: '/entreprise', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/a-propos', priority: 0.4, changeFrequency: 'monthly' },
  ...PRODUCTS.map((p) => ({ path: `/fonctionnalites/${p.slug}`, priority: 0.7, changeFrequency: 'monthly' as const })),
  ...USE_CASES.map((u) => ({ path: `/pour-qui/${u.slug}`, priority: 0.7, changeFrequency: 'monthly' as const })),
  { path: '/contact', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/faq', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/guide/invite', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/terms', priority: 0.2, changeFrequency: 'monthly' },
  { path: '/privacy', priority: 0.2, changeFrequency: 'monthly' },
  { path: '/refund', priority: 0.2, changeFrequency: 'monthly' },
];

type Listing = {
  slug?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
  orgSlug?: string | null;
  coverUrl?: string | null;
  photos?: string[] | null;
};
type ServiceRow = Listing & { category?: string | null };
type EventRow = Listing & { date?: string | null };
type FilmRow = Listing & { posterUrl?: string | null };
type BeverageOfferRow = { vendorSlug?: string | null };

function lastModified(...values: Array<string | null | undefined>): Date | undefined {
  for (const value of values) {
    if (!value) continue;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return undefined;
}

function isVideo(url: string): boolean {
  return /\/video\/upload\//.test(url) || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
}

/** Jusqu'à 3 photos par fiche (extension images du sitemap), sans vidéo. */
function imagesOf(...urls: Array<string | null | undefined | string[]>): string[] | undefined {
  const flat = urls.flat().filter((u): u is string => typeof u === 'string' && u.length > 0 && !isVideo(u));
  const unique = Array.from(new Set(flat)).slice(0, 3);
  return unique.length ? unique : undefined;
}

function seg(slug: string): string {
  return encodeURIComponent(slug);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getMetadataBase().toString().replace(/\/$/, '');

  const [venues, services, events, films, beverages] = await Promise.all([
    fetchPublicJson<{ venues?: Listing[] }>('/public/venues'),
    fetchPublicJson<{ services?: ServiceRow[] }>('/public/services'),
    fetchPublicJson<{ events?: EventRow[] }>('/public/events'),
    fetchPublicJson<{ films?: FilmRow[] }>('/public/films'),
    fetchPublicJson<{ offers?: BeverageOfferRow[] }>('/public/beverage-offers'),
  ]);

  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${base}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const vendorSlugs = new Set<string>();

  for (const venue of venues?.venues || []) {
    if (!venue.slug) continue;
    if (venue.orgSlug) vendorSlugs.add(venue.orgSlug);
    entries.push({
      url: `${base}/marketplace/salles/${seg(venue.slug)}`,
      lastModified: lastModified(venue.updatedAt, venue.publishedAt),
      changeFrequency: 'weekly',
      priority: 0.7,
      images: imagesOf(venue.coverUrl, venue.photos || []),
    });
  }

  for (const service of services?.services || []) {
    if (!service.slug) continue;
    if (service.orgSlug) vendorSlugs.add(service.orgSlug);
    const section = service.category?.startsWith('RENTAL_') ? 'locations' : 'prestataires';
    entries.push({
      url: `${base}/marketplace/${section}/${seg(service.slug)}`,
      lastModified: lastModified(service.updatedAt, service.publishedAt),
      changeFrequency: 'weekly',
      priority: 0.6,
      images: imagesOf(service.coverUrl, service.photos || []),
    });
  }

  for (const slug of vendorSlugs) {
    entries.push({
      url: `${base}/marketplace/vitrine/${seg(slug)}`,
      changeFrequency: 'weekly',
      priority: 0.5,
    });
  }

  const beverageVendors = new Set(
    (beverages?.offers || []).map((offer) => offer.vendorSlug).filter((s): s is string => Boolean(s)),
  );
  for (const slug of beverageVendors) {
    entries.push({
      url: `${base}/marketplace/boissons/${seg(slug)}`,
      changeFrequency: 'weekly',
      priority: 0.5,
    });
  }

  // L'API ne liste que les événements à venir ; une séance de cinéma est aussi dans la fiche du film.
  for (const event of events?.events || []) {
    if (!event.slug) continue;
    entries.push({
      url: `${base}/marketplace/evenements/${seg(event.slug)}`,
      lastModified: lastModified(event.updatedAt, event.publishedAt),
      changeFrequency: 'daily',
      priority: 0.7,
      images: imagesOf(event.coverUrl, event.photos || []),
    });
  }

  for (const film of films?.films || []) {
    if (!film.slug) continue;
    entries.push({
      url: `${base}/marketplace/films/${seg(film.slug)}`,
      lastModified: lastModified(film.updatedAt),
      changeFrequency: 'daily',
      priority: 0.7,
      images: imagesOf(film.posterUrl),
    });
  }

  return entries;
}
