/* eslint-disable @next/next/no-img-element -- photos du site public, cadrées et teintées par site.css */
import React from 'react';
import Link from 'next/link';
import { faqById, type FaqItem } from '@/content/site/faq';
import { AUDIENCES, PRODUCT_LINKS, audienceUrl, productUrl } from '@/content/site/site';
import type { FloatCard as FloatCardData, Highlight } from '@/content/site/usecases';
import SiteIcon from './SiteIcon';
import { DuotoneImg } from './Duotone';

/** Titre écrit avec des retours à la ligne « <br /> » dans les contenus. */
export function Lines({ text }: { text: string }) {
  const parts = text.split(/<br\s*\/?>/);
  return (
    <>
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <br /> : null}
          {part}
        </React.Fragment>
      ))}
    </>
  );
}

/** Bouton principal du site : texte et pastille avec une icône. */
export function ChipButton({
  href,
  children,
  tone = 'orange',
  chip = 'dark',
  icon = 'send',
}: {
  href: string;
  children: React.ReactNode;
  tone?: 'orange' | 'green';
  chip?: 'dark' | 'pink';
  icon?: string;
}) {
  return (
    <Link className={`btn btn--${tone} btn--icon`} href={href}>
      {children}
      <span className={`btn__chip btn__chip--${chip}`}><SiteIcon name={icon} /></span>
    </Link>
  );
}

export function FloatCard({ f }: { f: FloatCardData }) {
  return (
    <div className="float-card">
      <p className="float-card__score"><strong>{f.score}</strong> {f.label}</p>
      <div className="float-card__lines"><span /><span className="float-card__hl">{f.hl}</span><span /></div>
      <p className="float-card__chip"><b>{f.chipBold}</b>{f.chip}</p>
    </div>
  );
}

/* ---------- Trois fonctionnalités ---------- */

export function Trio({ title = "Tout l'événement,<br />au même endroit" }: { title?: string }) {
  return (
    <section className="trio" id="fonctionnalites">
      <div className="section-head section-head--center">
        <h2 className="h1"><Lines text={title} /></h2>
        <p>Réponses, paiements, salles et prestataires : plus besoin de jongler entre un tableur, WhatsApp et un carnet.</p>
      </div>
      <div className="trio__grid">
        <Link className="tcard tcard--yellow reveal" href={productUrl('invitations')}>
          <div className="tcard__stage">
            <div className="mock mock--report">
              <p className="mock__title"><span className="mock__icon"><SiteIcon name="inbox" /></span>Réponses</p>
              <p className="mock__muted">184 invités ont confirmé, 31 attendent encore une relance.</p>
              <div className="mock__row"><span>Mariage Ilunga</span><span className="tag">230 invités</span></div>
              <div className="gauge" data-gauge="80">
                <svg viewBox="0 0 200 120" aria-hidden="true">
                  <path className="gauge__track" d="M20 110 A80 80 0 0 1 180 110" />
                  <path className="gauge__value" d="M20 110 A80 80 0 0 1 180 110" pathLength={100} />
                  <path className="gauge__rest" d="M20 110 A80 80 0 0 1 180 110" pathLength={100} />
                </svg>
                <div className="gauge__label"><strong data-count="80">0</strong><sup>%</sup><span>Confirmés</span></div>
              </div>
              <div className="mock__legend">
                <span><SiteIcon name="circle-check" />184</span>
                <span><SiteIcon name="clock" />31</span>
                <span><SiteIcon name="circle-x" />15</span>
              </div>
            </div>
          </div>
          <div className="tcard__text">
            <h3 className="h2">Réponses en direct</h3>
            <p>Sachez qui vient, qui hésite et qui relancer, sans tenir de tableur.</p>
          </div>
        </Link>
        <Link className="tcard tcard--pink reveal" href={productUrl('billetterie')}>
          <span className="fold" aria-hidden="true" />
          <div className="tcard__stage">
            <div className="mock mock--ghost mock--ghost-left"><p>Orange Money</p><strong>15 000 CDF</strong></div>
            <div className="mock mock--ghost mock--ghost-right"><p>Airtel Money</p><strong>8 000 CDF</strong></div>
            <div className="mock mock--pay">
              <div className="mock__row"><span className="mock__caps">Paiement</span><span className="tag tag--green">Reçu</span></div>
              <p className="mock__amount">100 000 <small>CDF</small></p>
              <p className="mock__muted">2 billets VIP · M-Pesa · 0812 ••• 245</p>
              <div className="mock__qr"><SiteIcon name="qr-code" /><span>QR envoyé sur WhatsApp</span></div>
            </div>
          </div>
          <div className="tcard__text">
            <h3 className="h2">Billetterie Mobile Money</h3>
            <p>Vos billets se paient en francs congolais par M-Pesa, Orange, Airtel, Afrimoney ou carte. Le QR arrive aussitôt.</p>
          </div>
        </Link>
        <Link className="tcard tcard--brown reveal" href={productUrl('marketplace')}>
          <div className="tcard__stage">
            <div className="mock mock--doc">
              <p className="mock__faded">Salle climatisée de 400 places, parking gardé et cuisine équipée.</p>
              <p className="mock__hl">Devis reçu : 4 200 000 CDF pour 300 invités,</p>
              <p className="mock__hl">décoration et sonorisation comprises.</p>
              <p className="mock__src"><SiteIcon name="map-pin" /> Gombe, Kinshasa <SiteIcon name="arrow-up-right" /></p>
            </div>
            <div className="mock mock--source">
              <p className="mock__muted">Prestataire</p>
              <strong>Salle Okapi</strong>
              <p className="mock__link"><span><SiteIcon name="calendar" /> Samedi 14 juin réservé</span><SiteIcon name="arrow-up-right" /></p>
            </div>
          </div>
          <div className="tcard__text">
            <h3 className="h2">Salles et prestataires</h3>
            <p>Comparez salles, traiteurs et DJ, demandez un devis et bloquez la date sans quitter l&apos;outil.</p>
          </div>
        </Link>
      </div>
    </section>
  );
}

/* ---------- Publics ---------- */

export function AudienceCard({ href, tile, image, title, text }: { href: string; tile: string; image: string; title: string; text: string }) {
  return (
    <Link className="aud reveal" href={href}>
      <DuotoneImg tile={tile} src={image} />
      <span className="aud__text"><strong>{title}</strong><span>{text}</span></span>
    </Link>
  );
}

export function Audiences({
  title = 'Pour chaque façon<br />de célébrer',
  slugs,
  id = 'pour-qui',
}: {
  title?: string;
  slugs?: string[];
  id?: string;
}) {
  const list = slugs ? AUDIENCES.filter((a) => slugs.includes(a.slug)) : AUDIENCES;
  return (
    <section className="audiences" id={id}>
      <div className="section-head"><h2 className="h1"><Lines text={title} /></h2></div>
      <div className="aud-grid">
        {list.map((a) => (
          <AudienceCard key={a.slug} href={audienceUrl(a.slug)} tile={a.tile} image={a.image} title={a.name} text={a.short} />
        ))}
      </div>
    </section>
  );
}

/* ---------- Questions fréquentes ---------- */

export function FaqList({ items, hiddenIds }: { items: FaqItem[]; hiddenIds?: Set<string> }) {
  return (
    <>
      {items.map((item) => (
        <details className="faq-item" data-theme={item.theme} id={item.id} key={item.id} hidden={hiddenIds?.has(item.id)}>
          <summary>
            <span>{item.q}</span>
            <span className="faq-item__icon" aria-hidden="true"><SiteIcon name="plus" /></span>
          </summary>
          <div className="faq-item__answer">
            {item.a.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </details>
      ))}
    </>
  );
}

export function FaqSection({ ids, title = 'Questions<br />fréquentes' }: { ids: string[]; title?: string }) {
  return (
    <section className="faq">
      <div className="faq__aside">
        <h2 className="h1"><Lines text={title} /></h2>
        <p>Une autre question ? L&apos;équipe répond sur WhatsApp, par téléphone ou par e-mail.</p>
        <ChipButton href="/contact">Nous écrire</ChipButton>
      </div>
      <div className="faq__list"><FaqList items={faqById(ids)} /></div>
    </section>
  );
}

/* ---------- Appel à l'action ---------- */

export function SiteCta({
  title = 'Votre prochain événement<br />commence ici',
  text = "Créez l'événement, invitez vos proches ou ouvrez la billetterie en quelques minutes.",
}: {
  title?: string;
  text?: string;
}) {
  return (
    <section className="cta" id="commencer">
      <h2 className="display display--thin"><Lines text={title} /></h2>
      <p>{text}</p>
      <div className="cta__buttons">
        <ChipButton href="/register">Créer mon événement</ChipButton>
        <Link className="btn btn--outline-light" href="/entreprise">Parler à l&apos;équipe</Link>
      </div>
    </section>
  );
}

/* ---------- Gabarits des pages ---------- */

export function PageHero({
  title,
  lead,
  cta,
  ctaHref,
  secondary,
  secondaryHref,
  image,
  imageAlt,
  float,
  crumb,
  crumbHref,
}: {
  title: string;
  lead: string;
  cta: string;
  ctaHref: string;
  secondary: string;
  secondaryHref: string;
  image: string;
  imageAlt: string;
  float: FloatCardData;
  crumb: string;
  crumbHref: string;
}) {
  return (
    <section className="page-hero">
      <div className="page-hero__copy">
        <Link className="crumb" href={crumbHref}><SiteIcon name="arrow-left" /> {crumb}</Link>
        <h1 className="display">{title}</h1>
        <p className="lead">{lead}</p>
        <div className="hero__ctas">
          <ChipButton href={ctaHref}>{cta}</ChipButton>
          <Link className="link-arrow" href={secondaryHref}>{secondary} <SiteIcon name="arrow-right" /></Link>
        </div>
      </div>
      <figure className="page-hero__media">
        <img src={image} alt={imageAlt} fetchPriority="high" />
        <FloatCard f={float} />
      </figure>
    </section>
  );
}

export function ProofCards({ title, items, lead }: { title: string; items: Highlight[]; lead?: string }) {
  return (
    <section className="band-dark proof">
      <div className="proof__head">
        <h2 className="h1"><Lines text={title} /></h2>
        {lead ? <p>{lead}</p> : null}
      </div>
      <div className="proof__grid">
        {items.map((h) => (
          <article className="proof-card reveal" key={h.title}>
            <SiteIcon name={h.icon} weight="light" />
            <h3 className="h3">{h.title}</h3>
            <p>{h.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

const RIBBONS = ['#ffe680', '#b3d6f6', '#f3c0fa'];

export function Notes({ title, items }: { title: string; items: Highlight[] }) {
  return (
    <section className="band-dark diff diff--compact">
      <div className="diff__head"><h2 className="h1"><Lines text={title} /></h2></div>
      <div className="diff__row diff__row--three">
        {items.map((h, i) => (
          <article
            className={`note reveal${i === 2 ? ' note--tilt-r' : ''}`}
            style={{ '--ribbon': RIBBONS[i % RIBBONS.length] } as React.CSSProperties}
            key={h.title}
          >
            <SiteIcon name={h.icon} weight="light" />
            <h3 className="h3">{h.title}</h3>
            <p>{h.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ToolChip({ href, icon, name, short }: { href: string; icon: string; name: string; short: string }) {
  return (
    <Link className="tool-chip" href={href}>
      <span className="menu-link__icon"><SiteIcon name={icon} /></span>
      <span><strong>{name}</strong><small>{short}</small></span>
      <SiteIcon name="arrow-up-right" />
    </Link>
  );
}

export function ProductChips({ slugs, title = 'Les outils qui servent ici' }: { slugs: string[]; title?: string }) {
  return (
    <section className="chips-band">
      <h2 className="h2">{title}</h2>
      <div className="chips-band__list">
        {PRODUCT_LINKS.filter((p) => slugs.includes(p.slug)).map((p) => (
          <ToolChip key={p.slug} href={productUrl(p.slug)} icon={p.icon} name={p.name} short={p.short} />
        ))}
      </div>
    </section>
  );
}
