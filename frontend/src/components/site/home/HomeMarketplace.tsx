'use client';

/* eslint-disable @next/next/no-img-element -- photos cadrées par site-discover.css */
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import '@/app/site-discover.css';
import { MARKET_LINKS } from '@/content/site/discover';
import { useNearViewport } from '@/hooks/useNearViewport';
import { api } from '@/lib/api';
import { cataloguePriceCaption, formatLocationLine, listingSrcSet, sizedMediaUrl, type PublicVenue } from '@/lib/marketplace';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import SiteIcon from '../SiteIcon';

const ShowcasePlanThumb = dynamic(() => import('@/components/showcase/ShowcasePlanThumb'), { ssr: false });

const VENUES_SHOWN = 4;

/** Marketplace dès l'ouverture de l'accueil : recherche, un accès par rayon et les dernières salles publiées. */
export default function HomeMarketplace() {
  const venuesRef = useRef<HTMLDivElement>(null);
  const near = useNearViewport(venuesRef);
  const [venues, setVenues] = useState<PublicVenue[] | null>(null);

  useEffect(() => {
    if (!near) return;
    let mounted = true;
    api
      .get('/public/venues')
      .then((data) => {
        if (!mounted) return;
        const all: PublicVenue[] = data?.venues || [];
        // Les fiches avec photo d'abord ; sinon le plan de la salle sert d'image.
        const ranked = [...all].sort((a, b) => Number(Boolean(b.coverUrl)) - Number(Boolean(a.coverUrl)));
        setVenues(ranked.slice(0, VENUES_SHOWN));
      })
      .catch(() => {
        if (mounted) setVenues([]);
      });
    return () => {
      mounted = false;
    };
  }, [near]);

  return (
    <section className="discover discover--market" id="marketplace" aria-labelledby="home-market-title">
      <div className="discover__head">
        <div>
          <h2 className="h1" id="home-market-title">Trouvez votre salle<br />et vos prestataires</h2>
          <p>Parcourez le marketplace sans compte, comparez les prix et demandez un devis en ligne.</p>
        </div>
        <form className="market-search" action="/marketplace" method="get" role="search">
          <SiteIcon name="search" />
          <input type="search" name="q" placeholder="Salle, traiteur, DJ…" aria-label="Rechercher dans le marketplace" />
          <button className="btn btn--green" type="submit">Rechercher</button>
        </form>
      </div>

      <ul className="market-tiles">
        {MARKET_LINKS.map((l) => (
          <li key={l.id}>
            <Link className="market-tile" href={l.href}>
              <img src={l.image} alt="" loading="lazy" style={l.position ? { objectPosition: l.position } : undefined} />
              <span className="market-tile__text">
                <strong>{l.name}</strong>
                <small>{l.short}</small>
              </span>
              <span className="market-tile__go"><SiteIcon name="arrow-up-right" /></span>
            </Link>
          </li>
        ))}
      </ul>

      <div ref={venuesRef}>
        {venues && venues.length === 0 ? null : (
          <>
            <div className="discover__sub">
              <h3>Salles à découvrir</h3>
              <Link className="link-arrow" href="/marketplace/salles">Toutes les salles <SiteIcon name="arrow-right" /></Link>
            </div>
            <ul className="listing-row" aria-busy={!venues}>
              {venues
                ? venues.map((venue) => <li key={venue.slug}><VenueCard venue={venue} /></li>)
                : Array.from({ length: VENUES_SHOWN }, (_, i) => <li key={i} className="listing-card listing-card--loading" aria-hidden="true" />)}
            </ul>
          </>
        )}
      </div>

      <p className="discover__foot">
        <Link className="btn btn--green" href="/marketplace">Voir tout le marketplace</Link>
        <Link className="link-arrow" href="/register?kind=VENDOR&intent=vendor">
          Proposer ma salle ou mes services <SiteIcon name="arrow-right" />
        </Link>
      </p>
    </section>
  );
}

function VenueCard({ venue }: { venue: PublicVenue }) {
  const location = formatLocationLine({ city: venue.city, commune: venue.commune === venue.city ? null : venue.commune });
  const price = cataloguePriceCaption({ kind: 'venue', priceFromFc: venue.priceFromFc, priceUnitLabel: venue.priceUnitLabel });
  return (
    <Link className="listing-card" href={`/marketplace/salles/${venue.slug}`}>
      <span className="listing-card__media">
        {venue.coverUrl ? (
          <img
            src={sizedMediaUrl(venue.coverUrl, 640)}
            srcSet={listingSrcSet(venue.coverUrl, [320, 640, 960])}
            sizes="(max-width: 680px) 70vw, 300px"
            alt=""
            loading="lazy"
          />
        ) : (
          <ShowcasePlanThumb blueprint={venue.layoutPreview as RoomLayoutBlueprint | null} frameRatio={4 / 3} />
        )}
      </span>
      <strong>{venue.name}</strong>
      {location ? <span className="listing-card__line"><SiteIcon name="map-pin" /> {location}</span> : null}
      <span className="listing-card__price">{price}{venue.priceFromFc ? <small> {venue.priceUnitLabel}</small> : null}</span>
    </Link>
  );
}
