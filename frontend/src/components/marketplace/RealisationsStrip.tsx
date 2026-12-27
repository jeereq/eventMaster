'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Images } from '@/components/icons';
import { api } from '@/lib/api';
import { listingSrcSet, sizedMediaUrl } from '@/lib/marketplace';
import { pickFeaturedRealisations, type FeaturedRealisation } from '@/lib/realisations';

const SHOWN = 8;

/** Rangée des derniers travaux des équipes, sous le catalogue. Rien s'il n'y a pas encore de photo publiée. */
export default function RealisationsStrip() {
  const [items, setItems] = useState<FeaturedRealisation[]>([]);

  useEffect(() => {
    let mounted = true;
    api
      .get('/public/activity')
      .then((data) => {
        if (mounted) setItems(pickFeaturedRealisations(Array.isArray(data?.posts) ? data.posts : [], SHOWN));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="strip-works-title" className="space-y-2.5 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="strip-works-title" className="flex items-center gap-2 font-display text-xl font-semibold tracking-[-0.01em] text-foreground sm:text-2xl">
          <Images className="h-5 w-5 text-primary" aria-hidden /> Réalisations des équipes
        </h2>
        <Link href="/activite" className="inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-primary hover:underline">
          Toutes les réalisations <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <ul className="flex snap-x gap-3 overflow-x-auto pb-2 scrollbar-none sm:gap-5">
        {items.map((item) => (
          <li
            key={item.id}
            className="w-[72%] shrink-0 snap-start space-y-1 sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] xl:w-[calc((100%-3.75rem)/4)]"
          >
            <Link
              href={item.href}
              aria-label={`Voir la réalisation de ${item.team.name}`}
              className="block aspect-[4/3] overflow-hidden rounded-[var(--radius-card)] bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={sizedMediaUrl(item.photoUrl, 640)}
                srcSet={listingSrcSet(item.photoUrl, [320, 640, 960])}
                sizes="(max-width: 640px) 72vw, 320px"
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </Link>
            {item.team.href ? (
              <Link href={item.team.href} className="flex min-h-11 items-center text-sm font-semibold text-foreground hover:text-primary hover:underline">
                <span className="truncate">{item.team.name}</span>
              </Link>
            ) : (
              <p className="flex min-h-11 items-center text-sm font-semibold text-foreground"><span className="truncate">{item.team.name}</span></p>
            )}
            {item.caption ? <p className="line-clamp-2 text-sm text-muted">{item.caption}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
