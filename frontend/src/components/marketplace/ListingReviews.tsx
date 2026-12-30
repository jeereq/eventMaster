'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquareQuote } from '@/components/icons';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import { ratingLabel, type MarketplaceReview, type RatingSummary } from '@/lib/marketplaceReviews';
import { ReviewStars } from '@/components/marketplace/ReviewStars';

function formatDay(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

/**
 * Avis vérifiés (laissés après une réservation terminée) d'une salle, d'une prestation
 * ou de tout un prestataire. Rien ne s’affiche tant qu’il n’y en a pas.
 */
export default function ListingReviews({
  kind,
  slug,
  vendorName,
  showSubject = false,
  prominent = false,
  id,
}: {
  kind: 'venue' | 'service' | 'vendor';
  slug: string;
  vendorName?: string | null;
  showSubject?: boolean;
  /** Section de page (vitrine) : titre plus grand. */
  prominent?: boolean;
  id?: string;
}) {
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [reviews, setReviews] = useState<MarketplaceReview[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/public/reviews?kind=${kind}&slug=${encodeURIComponent(slug)}`)
      .then((data: { summary?: RatingSummary; reviews?: MarketplaceReview[] }) => {
        if (cancelled) return;
        setSummary(data.summary ?? null);
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, slug]);

  if (!loaded || reviews.length === 0) return null;

  return (
    <section id={id} aria-labelledby={`reviews-${kind}-${slug}`} className={cn('space-y-3', id && 'scroll-mt-32')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id={`reviews-${kind}-${slug}`}
            className={cn('font-semibold text-foreground', prominent ? 'font-display text-lg sm:text-xl' : 'text-sm')}
          >
            Avis clients
          </h2>
          {summary?.average != null ? <ReviewStars rating={summary.average} /> : null}
          <span className="text-xs text-muted">{ratingLabel(summary)}</span>
        </div>
      </div>
      <ul className="space-y-3">
        {reviews.map((review) => (
          <li key={review.id} className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <ReviewStars rating={review.rating} />
              <span className="text-sm font-semibold text-foreground">{review.authorName}</span>
              <span className="text-xs text-muted">{formatDay(review.createdAt)}</span>
            </div>
            {showSubject && review.subject ? (
              <p className="mt-1 text-xs text-muted">{review.subject.title}</p>
            ) : null}
            {review.comment ? (
              <p className="mt-2 whitespace-pre-line text-sm text-foreground/90">{review.comment}</p>
            ) : null}
            {review.vendorReply ? (
              <div className="mt-3 flex gap-2 rounded-xl bg-surface-muted p-3">
                <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <div>
                  <p className="text-xs font-semibold text-foreground">{vendorName ? `Réponse de ${vendorName}` : 'Réponse du prestataire'}</p>
                  <p className="mt-0.5 whitespace-pre-line text-xs text-foreground/80">{review.vendorReply}</p>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
