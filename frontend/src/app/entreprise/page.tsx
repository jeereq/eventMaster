import type { Metadata } from 'next';
import SiteShell from '@/components/site/SiteShell';
import { FaqSection } from '@/components/site/sections';
import { publicPageMetadata } from '@/lib/pageMetadata';
import EntrepriseSection from './EntrepriseSection';

export const metadata: Metadata = publicPageMetadata(
  'Agences, entreprises et cinémas',
  "Forfaits Agence, Enterprise et Cinéma, pass Grand événement et support prioritaire : décrivez vos événements, l'équipe vous propose le forfait adapté.",
  '/entreprise',
);

export default function EntreprisePage() {
  return (
    <SiteShell>
      <EntrepriseSection />
      <FaqSection ids={['roles', 'plans-quotas', 'big-event-pass', 'invoices', 'security']} />
    </SiteShell>
  );
}
