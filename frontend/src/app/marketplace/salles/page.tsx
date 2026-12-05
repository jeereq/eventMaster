import { fetchPublicJson } from '@/lib/listingMetadata';
import type { PublicVenue } from '@/lib/marketplace';
import { itemListLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import VenuesCatalogueClient from './VenuesCatalogueClient';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Première page rendue côté serveur : cartes et liens vers les fiches présents dans le HTML. */
export default async function MarketplaceVenuesPage({ searchParams }: Props) {
  await searchParams; // rendu à la requête : les filtres d'URL sont lus par le catalogue dès le serveur
  const data = await fetchPublicJson<{ venues?: PublicVenue[] }>('/public/venues');
  const venues = data?.venues ?? null;
  return (
    <>
      {venues?.length ? (
        <JsonLd
          data={itemListLd(
            venues.map((v) => ({ name: (v.headline || v.name).trim(), path: `/marketplace/salles/${v.slug}` })),
          )}
        />
      ) : null}
      <VenuesCatalogueClient initial={venues} />
    </>
  );
}
