import { fetchPublicJson } from '@/lib/listingMetadata';
import type { PublicEventCard } from '@/lib/marketplace';
import { itemListLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import EventsCatalogueClient from './EventsCatalogueClient';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Première page rendue côté serveur : cartes et liens vers les fiches présents dans le HTML. */
export default async function MarketplaceEventsPage({ searchParams }: Props) {
  await searchParams;
  const data = await fetchPublicJson<{ events?: PublicEventCard[] }>('/public/events');
  const events = data?.events ?? null;
  return (
    <>
      {events?.length ? (
        <JsonLd
          data={itemListLd(
            events
              .filter((e) => e.slug)
              .map((e) => ({ name: e.title, path: `/marketplace/evenements/${e.slug}` })),
          )}
        />
      ) : null}
      <EventsCatalogueClient initial={events} />
    </>
  );
}
