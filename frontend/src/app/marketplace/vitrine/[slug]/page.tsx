import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fetchPublicJson, fetchPublicResult, isMissing, vendorMetadata } from '@/lib/listingMetadata';
import type { RatingSummary } from '@/lib/marketplaceReviews';
import { breadcrumbLd, vendorLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import VendorShowcaseClient, { type PublicVendor } from './VendorShowcaseClient';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Aperçu de partage (WhatsApp, SMS, e-mail) de la vitrine d'un prestataire. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return vendorMetadata(slug);
}

/** Vitrine rendue côté serveur (salles, prestations, avis) + JSON-LD LocalBusiness. */
export default async function MarketplaceVendorShowcasePage({ params }: Props) {
  const { slug } = await params;
  const [result, reviews] = await Promise.all([
    fetchPublicResult<PublicVendor>(`/public/vendors/${encodeURIComponent(slug)}`),
    fetchPublicJson<{ summary?: RatingSummary }>(`/public/reviews?kind=vendor&slug=${encodeURIComponent(slug)}`),
  ]);
  if (isMissing(result)) notFound();
  const vendor = result.data;
  const rating = reviews?.summary ?? null;
  const path = `/marketplace/vitrine/${slug}`;
  return (
    <>
      {vendor ? (
        <JsonLd
          data={[
            vendorLd(vendor, path, rating),
            breadcrumbLd([
              { name: 'Marketplace', path: '/marketplace' },
              { name: vendor.displayName, path },
            ]),
          ]}
        />
      ) : null}
      <VendorShowcaseClient initial={vendor ? { vendor, rating } : null} />
    </>
  );
}
