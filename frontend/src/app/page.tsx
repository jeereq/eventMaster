import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import SiteShell from '@/components/site/SiteShell';
import { Audiences, SiteCta, Trio } from '@/components/site/sections';
import HomeHero from '@/components/site/home/HomeHero';
import HomeMarketplace from '@/components/site/home/HomeMarketplace';
import HomeRealisations from '@/components/site/home/HomeRealisations';
import HomeStudios from '@/components/site/home/HomeStudios';
import HomeModels from '@/components/site/home/HomeModels';
import HomeSteps from '@/components/site/home/HomeSteps';
import HomeDiff from '@/components/site/home/HomeDiff';
import HomeJourney from '@/components/site/home/HomeJourney';
import HomePrices from '@/components/site/home/HomePrices';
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
    <SiteShell>
      <JsonLd data={[organizationLd(site.platformName, site.description), websiteLd(site.platformName)]} />
      <HomeHero />
      <HomeMarketplace />
      <HomeRealisations />
      <HomeStudios />
      <HomeModels />
      <HomeSteps />
      <Trio />
      <Audiences />
      <HomeDiff />
      <HomeJourney />
      <HomePrices />
      <SiteCta />
    </SiteShell>
  );
}
