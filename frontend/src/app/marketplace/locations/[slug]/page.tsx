import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serviceMetadata } from '@/lib/listingMetadata';
import ServiceDetailServer from '../../prestataires/[slug]/ServiceDetailServer';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Matériel & Équipements : même fiche que les prestataires, aperçu de partage dédié. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return serviceMetadata(slug, '/marketplace/locations');
}

export default async function MarketplaceRentalDetailPage({ params }: Props) {
  const { slug } = await params;
  return (await ServiceDetailServer({ slug, section: 'locations' })) ?? notFound();
}
