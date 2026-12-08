import type { Metadata } from 'next';
import SiteHeader from '@/components/SiteHeader';
import LandingHeroStreamlined from '@/components/landing/LandingHeroStreamlined';
import LandingBelowFold from '@/components/landing/LandingBelowFold';
import LandingMotion from '@/components/landing/LandingMotion';
import JsonLd from '@/components/JsonLd';
import { fetchPublicSiteSnapshot } from '@/lib/publicSiteServer';
import { organizationLd, websiteLd } from '@/lib/structuredData';

/**
 * Description et aperçu de partage viennent du layout racine (réglages de marque).
 * Le titre de l'onglet et des résultats de recherche porte ici les mots que les gens cherchent
 * (« salle », « prestataire », « Kinshasa ») plutôt que l'accroche de la marque.
 */
export async function generateMetadata(): Promise<Metadata> {
  const site = await fetchPublicSiteSnapshot();
  return {
    title: `${site.platformName} — salles, prestataires et billets à Kinshasa`,
    alternates: { canonical: '/' },
  };
}

export default async function Home() {
  const site = await fetchPublicSiteSnapshot();
  return (
    <div className="em-home flex flex-col min-h-screen bg-background text-foreground font-sans antialiased em-public-bottom-pad">
      <JsonLd data={[organizationLd(site.platformName, site.description), websiteLd(site.platformName)]} />
      <LandingMotion />
      <SiteHeader variant="landing" />
      <main id="main-content" className="flex-1 flex flex-col">
        <LandingHeroStreamlined />
        <LandingBelowFold />
      </main>
    </div>
  );
}
