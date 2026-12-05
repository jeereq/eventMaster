import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/pageMetadata';
import FaqPageClient from './FaqPageClient';

export const metadata: Metadata = publicPageMetadata(
  'Questions fréquentes',
  'Questions fréquentes sur EventMaster : forfaits, billetterie Mobile Money, invitations, protocole QR, facturation et marketplace en RDC.',
  '/faq',
);

export default function FaqPage() {
  return <FaqPageClient />;
}
