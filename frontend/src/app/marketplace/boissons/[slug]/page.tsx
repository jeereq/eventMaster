import type { Metadata } from 'next';
import { beverageVendorMetadata } from '@/lib/listingMetadata';
import BeverageVendorDetailClient from './BeverageVendorDetailClient';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Aperçu de partage (WhatsApp, SMS, e-mail) : vendeur, ville et boissons disponibles. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return beverageVendorMetadata(slug);
}

export default function VendorDrinksPage() {
  return <BeverageVendorDetailClient />;
}
