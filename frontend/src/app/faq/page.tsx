import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/pageMetadata';
import SiteShell from '@/components/site/SiteShell';
import { SiteCta } from '@/components/site/sections';
import FaqPageClient from './FaqPageClient';

export const metadata: Metadata = publicPageMetadata(
  'Questions fréquentes',
  'Questions fréquentes sur EventMaster : forfaits, billetterie Mobile Money, invitations, protocole QR, facturation et marketplace en RDC.',
  '/faq',
);

export default function FaqPage() {
  return (
    <SiteShell>
      <FaqPageClient />
      <SiteCta
        title="Toujours une question ?"
        text="L'équipe répond sur les forfaits, le protocole QR, le marketplace et la facturation."
      />
    </SiteShell>
  );
}
