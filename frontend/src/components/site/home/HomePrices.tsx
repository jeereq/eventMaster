'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { usePlanCatalog, type PlanCatalog } from '@/hooks/usePlanCatalog';
import { LANDING_PLANS, resolvePlanMonthlyFc, type PlanAudience } from '@/config/landingPricing';
import { formatFc } from '@/content/site/plans';
import SiteIcon from '../SiteIcon';
import PaymentBand from '../pricing/PaymentBand';

/**
 * Prix d'entrée d'une famille de forfaits : le moins cher des forfaits payants.
 * Prix et audience viennent de la base ; landingPricing.ts sert seulement si l'API a échoué.
 */
function entryPrice(audiences: PlanAudience[], dbPlans: PlanCatalog | null): number | null {
  const candidates = dbPlans
    ? Object.entries(dbPlans)
        .filter(([id]) => id !== 'FREE')
        .map(([id, db]) => ({
          audience: db.audience ?? LANDING_PLANS.find((plan) => plan.id === id)?.audience,
          amountFc: resolvePlanMonthlyFc({ monthlyPriceFc: 0 }, db),
        }))
    : LANDING_PLANS.filter((plan) => plan.id !== 'FREE').map((plan) => ({
        audience: plan.audience as string | undefined,
        amountFc: plan.monthlyPriceFc,
      }));
  let best: number | null = null;
  for (const { audience, amountFc } of candidates) {
    if (!audience || !audiences.includes(audience as PlanAudience) || amountFc <= 0) continue;
    if (best == null || amountFc < best) best = amountFc;
  }
  return best;
}

const FAMILIES: Array<{ label: string; audiences: PlanAudience[]; note: string; href: string }> = [
  { label: 'Particulier', audiences: ['B2C'], note: 'par trimestre', href: '/tarifs#particulier' },
  { label: 'Organisation', audiences: ['B2B'], note: 'par mois', href: '/tarifs#organisation' },
  { label: 'Salle ou prestataire', audiences: ['VENUE', 'SERVICE', 'CATALOG'], note: 'par mois', href: '/tarifs#pro' },
];

/** Accueil : prix d'entrée par profil, en francs congolais, et moyens de paiement. */
export default function HomePrices() {
  const { plans, loading } = usePlanCatalog();
  const offers = useMemo(
    () =>
      FAMILIES.map((family) => {
        const amountFc = loading ? null : entryPrice(family.audiences, plans);
        // Forfaits Particulier facturés au trimestre : équivalent mensuel pour comparer avec les autres.
        const hint = amountFc != null && family.audiences.includes('B2C') ? `soit ${formatFc(Math.round(amountFc / 3))} par mois` : null;
        return { ...family, amountFc, hint };
      }).filter((o) => loading || o.amountFc != null),
    [plans, loading],
  );

  return (
    <section className="home-prices" id="tarifs" aria-labelledby="home-prices-title">
      <div className="home-prices__head">
        <div>
          <h2 className="h1" id="home-prices-title">Des forfaits clairs, en francs congolais</h2>
          <p>Commencez gratuitement, passez au forfait adapté quand vous êtes prêt.</p>
        </div>
        <Link className="link-arrow" href="/tarifs">
          Comparer les forfaits <SiteIcon name="arrow-right" />
        </Link>
      </div>
      <ul className="home-prices__grid">
        <li className="home-prices__tile home-prices__tile--free">
          <span className="home-prices__label">Découverte</span>
          <strong>Gratuit</strong>
          <span>sans carte bancaire</span>
        </li>
        {offers.map((offer) => (
          <li key={offer.label}>
            <Link className="home-prices__tile" href={offer.href}>
              <span className="home-prices__label">{offer.label}</span>
              {offer.amountFc == null ? (
                <span className="home-prices__skeleton" aria-label="Chargement du prix" />
              ) : (
                <strong>dès {formatFc(offer.amountFc)}</strong>
              )}
              <span>{offer.note}</span>
              {offer.hint ? <span>{offer.hint}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      <PaymentBand />
    </section>
  );
}
