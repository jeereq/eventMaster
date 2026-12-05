import { fetchPublicJson } from '@/lib/listingMetadata';
import type { PublicService } from '@/lib/marketplace';
import { itemListLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import ServicesCatalogueClient from './ServicesCatalogueClient';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Première page rendue côté serveur : cartes et liens vers les fiches présents dans le HTML. */
export default async function MarketplaceServicesPage({ searchParams }: Props) {
  await searchParams;
  const data = await fetchPublicJson<{ services?: PublicService[] }>('/public/services?group=trade');
  const services = data?.services ?? null;
  return (
    <>
      {services?.length ? (
        <JsonLd
          data={itemListLd(services.map((s) => ({ name: s.title, path: `/marketplace/prestataires/${s.slug}` })))}
        />
      ) : null}
      <ServicesCatalogueClient initial={services} />
    </>
  );
}
