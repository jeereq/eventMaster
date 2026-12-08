import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fetchPublicResult, isMissing, venueMetadata } from '@/lib/listingMetadata';
import type { PublicVenue } from '@/lib/marketplace';
import { breadcrumbLd, venueLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import VenueDetailClient from './VenueDetailClient';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Aperçu de partage (WhatsApp, SMS, e-mail) : nom, lieu, capacité, prix et photo de la salle. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return venueMetadata(slug);
}

/** Fiche rendue côté serveur (contenu lisible par les moteurs), puis rafraîchie dans le navigateur. */
export default async function MarketplaceVenueDetailPage({ params }: Props) {
  const { slug } = await params;
  const result = await fetchPublicResult<PublicVenue>(`/public/venues/${encodeURIComponent(slug)}`);
  if (isMissing(result)) notFound();
  const venue = result.data;
  const path = `/marketplace/salles/${slug}`;
  return (
    <>
      {venue ? (
        <JsonLd
          data={[
            venueLd(venue, path),
            breadcrumbLd([
              { name: 'Marketplace', path: '/marketplace' },
              { name: 'Salles', path: '/marketplace/salles' },
              { name: (venue.headline || venue.name).trim(), path },
            ]),
          ]}
        />
      ) : null}
      <VenueDetailClient initial={venue} />
    </>
  );
}
