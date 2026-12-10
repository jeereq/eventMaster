import '@/app/site.css';
import NewSiteFooter from '@/components/site/SiteFooter';
import SiteReveal from '@/components/site/SiteReveal';

/** Pied de page des pages publiques dessinées avec les composants de l'application. */
export default function SiteFooter({ className }: { faqHref?: string; className?: string }) {
  return (
    <div className={['em-site em-site--chrome', className].filter(Boolean).join(' ')}>
      <NewSiteFooter />
      <SiteReveal />
    </div>
  );
}
