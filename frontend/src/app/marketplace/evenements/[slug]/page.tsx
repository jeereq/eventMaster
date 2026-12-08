import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { eventMetadata, fetchPublicResult, isMissing } from '@/lib/listingMetadata';
import type { PublicEventCard } from '@/lib/marketplace';
import { breadcrumbLd, eventLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import EventDetailClient from './EventDetailClient';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Aperçu de partage (WhatsApp, SMS, e-mail) : titre, date, lieu, prix des billets et affiche. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return eventMetadata(slug);
}

/** Fiche rendue côté serveur avec son JSON-LD Event (carrousel « Événements » de Google). */
export default async function MarketplaceEventDetailPage({ params }: Props) {
  const { slug } = await params;
  const result = await fetchPublicResult<{ event?: PublicEventCard }>(`/public/events/${encodeURIComponent(slug)}`);
  if (isMissing(result)) notFound();
  const event = result.data?.event ?? null;
  const path = `/marketplace/evenements/${slug}`;
  return (
    <>
      {event ? (
        <JsonLd
          data={[
            eventLd(event, path),
            breadcrumbLd([
              { name: 'Marketplace', path: '/marketplace' },
              { name: 'Événements', path: '/marketplace/evenements' },
              { name: event.title, path },
            ]),
          ]}
        />
      ) : null}
      <EventDetailClient initial={event} />
    </>
  );
}
