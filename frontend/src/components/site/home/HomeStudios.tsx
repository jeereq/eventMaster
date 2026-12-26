'use client';

/* eslint-disable @next/next/no-img-element -- images cadrées par site-discover.css */
import Link from 'next/link';
import '@/app/site-discover.css';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { STUDIO_LINKS } from '@/content/site/discover';
import { LISTING_EVENT_TYPES } from '@/lib/listingDetails';
import SiteIcon from '../SiteIcon';

const studioHref = (id: 'invite' | 'room') => STUDIO_LINKS.find((s) => s.id === id)!.href;

/** Les trois simulateurs, chacun ouvert directement sur le bon studio. Le budget se lance depuis l'accueil. */
export default function HomeStudios() {
  const { site } = usePlatformSite();
  const soon = (id: 'budget' | 'invite' | 'room') =>
    site?.studioVisibility?.[id] === false ? <span className="pill pill--yellow">À venir</span> : null;

  return (
    <section className="discover discover--studios" id="simulateurs" aria-labelledby="home-studios-title">
      <div className="discover__head">
        <div>
          <h2 className="h1" id="home-studios-title">Essayez avant<br />de vous décider</h2>
          <p>Trois simulateurs pour chiffrer la fête, dessiner l&apos;invitation et préparer la salle.</p>
        </div>
      </div>
      <div className="studio-grid">
        <article className="studio studio--budget">
          <h3 className="h2">Combien coûte votre fête&nbsp;?</h3>
          <p>Trois formules chiffrées en francs congolais et en dollars. Sans compte pour essayer.</p>
          {soon('budget') ?? (
            <form className="studio__form" action="/simulateur" method="get">
              <input type="hidden" name="studio" value="budget" />
              <label>
                <span>Type de fête</span>
                <select name="type" defaultValue="wedding">
                  {LISTING_EVENT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label>
                <span>Invités</span>
                <input name="guests" type="number" inputMode="numeric" min={1} max={100000} defaultValue={150} required />
              </label>
              <button className="btn btn--green" type="submit">Estimer mon budget <SiteIcon name="arrow-right" /></button>
            </form>
          )}
        </article>
        <Link className="studio studio--invite" href={studioHref('invite')}>
          <span className="studio__media"><img src="/images/site/photo-faire-part.jpg" alt="" loading="lazy" /></span>
          <h3 className="h2">Créez votre invitation</h3>
          <p>Décrivez la fête, ajoutez une photo : la carte est prête à partager.</p>
          {soon('invite') ?? <span className="studio__go">Créer une invitation <SiteIcon name="arrow-right" /></span>}
        </Link>
        <Link className="studio studio--room" href={studioHref('room')}>
          <span className="studio__media"><img src="/images/site/editeur-3d.webp" alt="" loading="lazy" /></span>
          <h3 className="h2">Dessinez votre salle</h3>
          <p>Partez d&apos;une description ou d&apos;une photo. Le plan s&apos;ouvre en 2D et en 3D.</p>
          {soon('room') ?? <span className="studio__go">Dessiner une salle <SiteIcon name="arrow-right" /></span>}
        </Link>
      </div>
    </section>
  );
}
