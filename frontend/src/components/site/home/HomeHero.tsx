'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { WhatsAppIcon } from '@/components/icons';
import SiteIcon from '../SiteIcon';
import { renderHeroMinis } from '../stickers';
import { ChipButton } from '../sections';

const MINIS_HTML = renderHeroMinis();

type Tab = 'invitation' | 'billetterie' | 'accueil';
const TABS: Tab[] = ['invitation', 'billetterie', 'accueil'];

/** Ouverture de l'accueil : titre, mini-autocollants qui suivent la souris, vidéo et carte de l'outil. */
export default function HomeHero() {
  const { user } = useAuth();
  const heroRef = useRef<HTMLElement>(null);
  const minisRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [tab, setTab] = useState<Tab>('invitation');
  const [paused, setPaused] = useState(false);

  // Les mini-autocollants suivent doucement la souris, chacun à sa profondeur.
  useEffect(() => {
    const hero = heroRef.current;
    const layer = minisRef.current;
    if (!hero || !layer) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const box = hero.getBoundingClientRect();
      const x = ((event.clientX - box.left) / box.width) * 2 - 1;
      const y = ((event.clientY - box.top) / box.height) * 2 - 1;
      layer.style.setProperty('--mx', x.toFixed(3));
      layer.style.setProperty('--my', y.toFixed(3));
    };
    const onLeave = () => {
      layer.style.setProperty('--mx', '0');
      layer.style.setProperty('--my', '0');
    };
    hero.addEventListener('pointermove', onMove);
    hero.addEventListener('pointerleave', onLeave);
    return () => {
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  // Vidéo en boucle, arrêtée si l'utilisateur limite les animations.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      video.removeAttribute('autoplay');
      video.pause();
    } else {
      void video.play().catch(() => undefined);
    }
  }, []);

  const toggleVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  };

  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    setTab(TABS[next]);
  };

  const tabProps = (name: Tab, index: number) => ({
    role: 'tab' as const,
    type: 'button' as const,
    'aria-selected': tab === name,
    onClick: () => setTab(name),
    onKeyDown: (event: React.KeyboardEvent) => onTabKey(event, index),
  });

  return (
    <section className="hero" ref={heroRef}>
      <div className="hero__copy">
        <div className="hero__text">
          <div
            className="hero__minis"
            aria-hidden="true"
            ref={minisRef}
            // Dessins SVG fixes (stickers.ts), sans donnée saisie par un utilisateur.
            dangerouslySetInnerHTML={{ __html: MINIS_HTML }}
          />
          <h1 className="display">Des événements qui se passent comme prévu.</h1>
          <p className="lead">
            Invitations WhatsApp, plan de table, billetterie Mobile Money et accueil QR le jour J,
            réunis dans un seul outil pensé pour la RDC.
          </p>
          <div className="hero__ctas">
            <ChipButton href={user ? '/dashboard/events?create=1' : '/register'}>Créer mon événement</ChipButton>
            <Link className="link-arrow" href="/marketplace">Trouver une salle <SiteIcon name="arrow-right" /></Link>
          </div>
        </div>
      </div>

      <div className="hero__visual hero__visual--video">
        <video
          ref={videoRef}
          className="hero__photo hero__photo--video"
          src="/videos/site/mariee-voiture.mp4"
          poster="/videos/site/mariee-voiture.jpg"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
        />
        <button
          type="button"
          className="hero__pause"
          aria-label={paused ? 'Lire la vidéo' : 'Mettre la vidéo en pause'}
          onClick={toggleVideo}
        >
          <SiteIcon name={paused ? 'play' : 'pause'} />
        </button>
        <div className="widget">
          <div className="widget__tabs" role="tablist" aria-label="Aperçu de l'outil">
            <button {...tabProps('invitation', 0)}>Invitation</button>
            <button {...tabProps('billetterie', 1)}>Billetterie</button>
            <button {...tabProps('accueil', 2)}>
              Accueil <span className="pill pill--green">Jour J</span>
            </button>
          </div>

          <div className="widget__panel" hidden={tab !== 'invitation'}>
            <div className="widget__head">
              <strong>Inviter vos proches</strong>
              <span className="pill pill--whatsapp">
                <WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" /> WhatsApp
              </span>
            </div>
            <div className="widget__field">
              <span className="widget__placeholder">Collez vos contacts ou glissez votre fichier Excel ici</span>
              <div className="widget__examples">
                <span>Modèles :</span>
                <button type="button">Mariage</button>
                <button type="button">Anniversaire</button>
                <button type="button">Gala</button>
              </div>
            </div>
            <div className="widget__foot">
              <button type="button" className="btn btn--ghost btn--sm"><SiteIcon name="upload" /> Importer</button>
              <button type="button" className="btn btn--green btn--sm">Envoyer les invitations</button>
            </div>
          </div>

          <div className="widget__panel" hidden={tab !== 'billetterie'}>
            <div className="widget__head">
              <strong>Concert de clôture</strong>
              <span className="pill pill--yellow"><SiteIcon name="wallet" /> CDF</span>
            </div>
            <ul className="zones">
              <li><span className="zones__dot zones__dot--pink" />VIP<em>50 000 CDF</em><small>38 restants</small></li>
              <li><span className="zones__dot zones__dot--yellow" />Standard<em>15 000 CDF</em><small>412 restants</small></li>
              <li><span className="zones__dot zones__dot--blue" />Étudiant<em>8 000 CDF</em><small>Complet</small></li>
            </ul>
            <div className="widget__foot">
              <button type="button" className="btn btn--ghost btn--sm">Partager le lien</button>
              <button type="button" className="btn btn--green btn--sm">Ouvrir la vente</button>
            </div>
          </div>

          <div className="widget__panel" hidden={tab !== 'accueil'}>
            <div className="widget__head">
              <strong>Entrée principale</strong>
              <span className="pill pill--green"><span className="live-dot" /> 212 / 230</span>
            </div>
            <div className="scan">
              <div className="scan__frame"><SiteIcon name="qr-code" /><span className="scan__line" /></div>
              <div className="scan__result">
                <strong>Grâce Mbuyi</strong>
                <span>Table 4 · place 2</span>
                <span className="pill pill--green"><SiteIcon name="check" /> Invitée vérifiée</span>
              </div>
            </div>
            <div className="widget__foot">
              <button type="button" className="btn btn--ghost btn--sm">Rechercher un nom</button>
              <button type="button" className="btn btn--green btn--sm">Scanner</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
