/* eslint-disable @next/next/no-img-element -- photo cadrée par site.css */
import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import SiteShell from '@/components/site/SiteShell';
import SiteIcon from '@/components/site/SiteIcon';
import { AudienceCard, ChipButton, SiteCta } from '@/components/site/sections';
import { audienceUrl } from '@/content/site/site';
import { publicPageMetadata } from '@/lib/pageMetadata';

export const metadata: Metadata = publicPageMetadata(
  'À propos',
  "Invitations, plan de salle, billetterie, accueil et prestataires réunis dans un seul outil pensé pour la RDC.",
  '/a-propos',
);

const PRINCIPLES = [
  { icon: 'eye', ribbon: '#ffe680', title: 'Compris en deux secondes', text: "Des actions claires, des icônes et des chiffres plutôt que de longs textes, pour l'organisateur comme pour l'invité." },
  { icon: 'smartphone', ribbon: '#b3d6f6', title: 'Rien à installer', text: "Invités et agents d'accueil ouvrent un lien et tout fonctionne dans le navigateur de leur téléphone." },
  { icon: 'route', ribbon: '#f3c0fa', title: "D'un bout à l'autre", text: "De la salle dessinée jusqu'au scan à l'entrée, sans passer par un outil tiers." },
  { icon: 'map-pin', ribbon: '#ffe680', title: 'Pensé pour la RDC', text: 'Numéros en +243, prix en francs congolais, WhatsApp et Mobile Money comme canaux naturels.' },
];

const PEOPLE = [
  { slug: 'mariages', tile: '#ee6c2f', image: '/images/site/photo-mariage-likasi.jpg', title: 'Particuliers et familles', text: 'Mariages, anniversaires et fêtes privées : de beaux faire-part, WhatsApp et un plan de table sans jargon.' },
  { slug: 'agences', tile: '#25503a', image: '/images/site/equipe.jpg', title: 'Professionnels et agences', text: "Conférences, concerts, galas et festivals : billetterie par zone, recettes en direct et contrôle d'accès." },
  { slug: 'salles-de-reception', tile: '#c97f2a', image: '/images/site/salle-3d-mariage.webp', title: 'Salles et prestataires', text: 'Traiteurs, photographes, DJ et salles : une vitrine 3D, des demandes de devis et un planning.' },
  { slug: 'concerts-festivals', tile: '#fbdc5c', image: '/images/site/photo-soiree-danse.jpg', title: 'Invités et spectateurs', text: 'Répondre à une invitation ou payer un billet par Mobile Money, puis recevoir son pass QR.' },
];

export default function AboutPage() {
  return (
    <SiteShell>
      <section className="page-hero page-hero--about">
        <div className="page-hero__copy">
          <h1 className="display">Des événements bien organisés, partout en RDC</h1>
          <p className="lead">
            EventMaster réunit ce qui était éparpillé entre un tableur, WhatsApp, un carnet et des appels : invitations,
            plan de salle, billetterie, accueil et prestataires.
          </p>
          <div className="hero__ctas">
            <ChipButton href="/register">Créer un événement</ChipButton>
            <Link className="link-arrow" href="/contact">Nous contacter <SiteIcon name="arrow-right" /></Link>
          </div>
        </div>
        <figure className="page-hero__media">
          <img src="/images/site/hero-reception-soiree.webp" alt="Salle de réception dressée pour une soirée" fetchPriority="high" />
        </figure>
      </section>

      <section className="facts">
        <dl className="facts__grid">
          <div className="reveal"><dt>4</dt><dd>Réseaux Mobile Money, plus Visa et Mastercard</dd></div>
          <div className="reveal"><dt>2D &amp; 3D</dt><dd>Plans de salle et visites virtuelles</dd></div>
          <div className="reveal"><dt>5</dt><dd>Langues pour rédiger les invitations : français, lingala, swahili, kikongo, tshiluba</dd></div>
          <div className="reveal"><dt>0</dt><dd>Application à installer pour les invités et l&apos;équipe d&apos;accueil</dd></div>
        </dl>
      </section>

      <section className="band-dark diff diff--compact">
        <div className="diff__head"><h2 className="h1">Nos principes</h2></div>
        <div className="diff__row diff__row--four">
          {PRINCIPLES.map((p, i) => (
            <article
              className={`note reveal${i === 3 ? ' note--tilt-r' : ''}`}
              style={{ '--ribbon': p.ribbon } as CSSProperties}
              key={p.title}
            >
              <SiteIcon name={p.icon} weight="light" />
              <h3 className="h3">{p.title}</h3>
              <p>{p.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="audiences">
        <div className="section-head"><h2 className="h1">Pour qui nous<br />construisons</h2></div>
        <div className="aud-grid aud-grid--two">
          {PEOPLE.map((p) => (
            <AudienceCard key={p.slug} href={audienceUrl(p.slug)} tile={p.tile} image={p.image} title={p.title} text={p.text} />
          ))}
        </div>
      </section>

      <SiteCta />
    </SiteShell>
  );
}
