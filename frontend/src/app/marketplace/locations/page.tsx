import { fetchPublicJson } from '@/lib/listingMetadata';
import type { PublicService } from '@/lib/marketplace';
import { itemListLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import RentalsCatalogueClient from './RentalsCatalogueClient';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Première page rendue côté serveur : cartes et liens vers les fiches présents dans le HTML. */
export default async function MarketplaceRentalsPage({ searchParams }: Props) {
  await searchParams;
  const data = await fetchPublicJson<{ services?: PublicService[] }>('/public/services?group=rental');
  const services = data?.services ?? null;
  return (
    <>
      {services?.length ? (
        <JsonLd
          data={itemListLd(services.map((s) => ({ name: s.title, path: `/marketplace/locations/${s.slug}` })))}
        />
      ) : null}
      <RentalsCatalogueClient initial={services} />
    </>
  );
}
