import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serviceMetadata } from '@/lib/listingMetadata';
import ServiceDetailServer from './ServiceDetailServer';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Aperçu de partage (WhatsApp, SMS, e-mail) : prestation, métier, zone, prix et photo. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return serviceMetadata(slug, '/marketplace/prestataires');
}

export default async function MarketplaceServiceDetailPage({ params }: Props) {
  const { slug } = await params;
  return (await ServiceDetailServer({ slug, section: 'prestataires' })) ?? notFound();
}
