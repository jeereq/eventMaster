'use client';

/* eslint-disable @next/next/no-img-element -- photos cadrées par site-discover.css */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import '@/app/site-discover.css';
import { useNearViewport } from '@/hooks/useNearViewport';
import { api } from '@/lib/api';
import { listingSrcSet, sizedMediaUrl } from '@/lib/marketplace';
import { pickFeaturedRealisations, type FeaturedRealisation } from '@/lib/realisations';
import SiteIcon from '../SiteIcon';

const SHOWN = 5;
const PUBLISH_HREF = '/register?kind=VENDOR&intent=vendor';

/** Travaux publiés par les salles et prestataires, signés par leur équipe. Sans photo publiée : un appel à en publier. */
export default function HomeRealisations() {
  const ref = useRef<HTMLElement>(null);
  const near = useNearViewport(ref);
  const [items, setItems] = useState<FeaturedRealisation[] | null>(null);

  useEffect(() => {
    if (!near) return;
    let mounted = true;
    api
      .get('/public/activity')
      .then((data) => {
        if (mounted) setItems(pickFeaturedRealisations(Array.isArray(data?.posts) ? data.posts : [], SHOWN));
      })
      .catch(() => {
        if (mounted) setItems([]);
      });
    return () => {
      mounted = false;
    };
  }, [near]);

  if (items && items.length === 0) {
    return (
      <section className="discover discover--works" id="realisations" ref={ref} aria-labelledby="home-works-title">
        <div className="works-invite">
          <div>
            <h2 id="home-works-title">Votre travail mérite d&apos;être vu</h2>
            <p>Salle, décor, traiteur, photo, DJ : publiez les photos de vos réceptions. Elles s&apos;affichent ici, signées par votre équipe.</p>
          </div>
          <Link className="btn btn--green" href={PUBLISH_HREF}>Publier mes réalisations</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="discover discover--works" id="realisations" ref={ref} aria-labelledby="home-works-title">
      <div className="discover__head">
        <div>
          <h2 className="h1" id="home-works-title">Les réalisations<br />de nos équipes</h2>
          <p>Des réceptions préparées par les salles et prestataires de la plateforme. Une photo vous plaît ? Découvrez l&apos;équipe qui l&apos;a signée.</p>
        </div>
      </div>
      <ul className="works" data-count={items?.length ?? SHOWN} aria-busy={!items}>
        {items
          ? items.map((item, i) => <WorkCard key={item.id} item={item} lead={i === 0} />)
          : Array.from({ length: SHOWN }, (_, i) => <li key={i} className="work work--loading" aria-hidden="true" />)}
      </ul>
      <p className="discover__foot">
        <Link className="btn btn--green" href="/activite">Voir toutes les réalisations</Link>
        <Link className="link-arrow" href={PUBLISH_HREF}>Publier les miennes <SiteIcon name="arrow-right" /></Link>
      </p>
    </section>
  );
}

function WorkCard({ item, lead }: { item: FeaturedRealisation; lead: boolean }) {
  const meta = [item.subject, item.team.city].filter(Boolean).join(', ');
  return (
    <li className="work">
      <Link className="work__photo" href={item.href} aria-label={`Voir la réalisation de ${item.team.name}`}>
        <img
          src={sizedMediaUrl(item.photoUrl, lead ? 1200 : 640)}
          srcSet={listingSrcSet(item.photoUrl, [320, 640, 960, 1200])}
          sizes={lead ? '(max-width: 680px) 78vw, 620px' : '(max-width: 680px) 78vw, 310px'}
          alt=""
          loading="lazy"
        />
        {item.photoCount > 1 ? <span className="work__count">{item.photoCount} photos</span> : null}
      </Link>
      <div className="work__text">
        {item.team.href ? (
          <Link className="work__team" href={item.team.href}>{item.team.name} <SiteIcon name="arrow-up-right" /></Link>
        ) : (
          <span className="work__team">{item.team.name}</span>
        )}
        {meta ? <small>{meta}</small> : null}
        {item.caption ? <p>{item.caption}</p> : null}
      </div>
    </li>
  );
}
