import '@/app/site.css';
import SiteNav from '@/components/site/SiteNav';

/**
 * En-tête des pages publiques dessinées avec les composants de l'application (marketplace, simulateur…) :
 * la capsule du nouveau design, puis un espace de la même hauteur pour que le contenu commence dessous.
 */
export default function SiteHeader() {
  return (
    <>
      <div className="em-site em-site--chrome">
        <SiteNav />
      </div>
      <div aria-hidden className="h-[var(--em-site-header)] shrink-0" />
    </>
  );
}
