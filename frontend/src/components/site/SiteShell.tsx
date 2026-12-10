import '@/app/site.css';
import SiteNav from './SiteNav';
import SiteFooter from './SiteFooter';
import SiteReveal from './SiteReveal';

/** Page publique entièrement dessinée avec le nouveau design (accueil, tarifs, fonctionnalités…). */
export default function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="em-site">
      <SiteNav />
      <main id="main-content">{children}</main>
      <SiteFooter />
      <SiteReveal />
    </div>
  );
}
