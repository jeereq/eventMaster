'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { LANDING_PLANS, annualPayableFromPeriod, annualPromoPayableFromPeriod } from '@/config/landingPricing';
import { LARGE_PLANS, PLAN_GROUPS, formatFc, type Plan, type PlanGroup } from '@/content/site/plans';
import SiteIcon from '../SiteIcon';
import { periodPriceFc, promoPriceFc, usePublicPlans, type DbPlan } from './usePublicPlans';

type GroupId = PlanGroup['id'];
const GROUP_IDS = PLAN_GROUPS.map((g) => g.id);

function subscribeHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function groupFromHash(): GroupId | null {
  const id = window.location.hash.slice(1);
  return (GROUP_IDS as string[]).includes(id) ? (id as GroupId) : null;
}

/** Lien du bouton : inscription avec le forfait choisi, ou page d'abonnement pour un compte connecté. */
function planHref(plan: Plan, annual: boolean, signedIn: boolean): string {
  if (signedIn) return `/dashboard/billing?plan=${plan.id}&billing=${annual ? 'annual' : 'monthly'}`;
  return LANDING_PLANS.find((p) => p.id === plan.id)?.ctaHref ?? plan.ctaPath;
}

function PlanCard({
  plan,
  group,
  db,
  annual,
  signedIn,
}: {
  plan: Plan;
  group: PlanGroup;
  db?: DbPlan;
  annual: boolean;
  signedIn: boolean;
}) {
  const period = periodPriceFc(plan.price, db);
  const promo = promoPriceFc(plan.id, db);
  const fullYear = period * group.periodsPerYear;
  const yearly = promo != null ? annualPromoPayableFromPeriod(period, promo, plan.id) : annualPayableFromPeriod(period, plan.id);
  const shown = annual ? yearly : promo ?? period;
  const badge = promo != null ? db?.promoLabel || 'Offre promotionnelle' : plan.badge;
  const featured = Boolean(badge);

  let saving: string;
  if (period === 0) saving = 'Sans carte bancaire';
  else if (annual) saving = `Au lieu de ${formatFc(fullYear)}`;
  else if (promo != null) saving = `Au lieu de ${formatFc(period)}`;
  else saving = `Économisez ${formatFc(fullYear - yearly)} à l'année`;

  return (
    <article className={`plan${featured ? ' is-featured' : ''}`}>
      <header className="plan__head">
        <h2>{plan.name}</h2>
        {badge ? <span className="plan__badge">{badge}</span> : null}
      </header>
      <p className="plan__price">
        <strong>{period === 0 ? 'Gratuit' : formatFc(shown)}</strong>
        {period === 0 ? <span aria-hidden="true">&nbsp;</span> : <span>/ {annual ? 'an' : group.period}</span>}
      </p>
      <p className="plan__saving">{saving}</p>
      <Link className={`btn ${featured ? 'btn--orange' : 'btn--ghost'} plan__cta`} href={planHref(plan, annual, signedIn)}>
        {plan.cta}
      </Link>
      <p className="plan__pitch">{plan.pitch}</p>
      <ul className="plan__features">
        {plan.features.map((f) => (
          <li key={f}><SiteIcon name="check" />{f}</li>
        ))}
      </ul>
    </article>
  );
}

/** Grille des forfaits : onglet par profil (lié à l'ancre #particulier, #organisation, #pro) et paiement à l'année. */
export default function PricingSection() {
  const { user } = useAuth();
  const plans = usePublicPlans();
  const hashGroup = useSyncExternalStore(subscribeHash, groupFromHash, () => null);
  const [picked, setPicked] = useState<{ id: GroupId; hash: GroupId | null } | null>(null);
  const [annual, setAnnual] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const sectionRef = useRef<HTMLElement>(null);

  // Un onglet choisi à la main reste affiché tant que l'ancre ne change pas.
  const group: GroupId = picked && picked.hash === hashGroup ? picked.id : hashGroup ?? 'particulier';

  // Arrivée par un lien « /tarifs#pro » : on amène la grille sous l'en-tête (pas quand on clique un onglet).
  const fromTab = useRef(false);
  useEffect(() => {
    if (fromTab.current) {
      fromTab.current = false;
      return;
    }
    if (hashGroup) sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [hashGroup]);

  const select = (id: GroupId) => {
    fromTab.current = id !== hashGroup;
    setPicked({ id, hash: id });
    window.history.replaceState(null, '', `#${id}`);
  };

  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + GROUP_IDS.length) % GROUP_IDS.length;
    tabRefs.current[next]?.focus();
    select(GROUP_IDS[next]);
  };

  return (
    <section className="pricing" ref={sectionRef}>
      <h1 className="display">Tarifs</h1>
      <p className="pricing__lead">
        Payez en francs congolais, par Mobile Money ou carte. Chercher une salle ou un prestataire reste gratuit.
      </p>
      <div className="pricing__controls">
        <div className="segmented" role="tablist" aria-label="Type de compte">
          {PLAN_GROUPS.map((g, i) => (
            <button
              key={g.id}
              role="tab"
              type="button"
              aria-selected={g.id === group}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              onClick={() => select(g.id)}
              onKeyDown={(event) => onTabKey(event, i)}
            >
              {g.label}
            </button>
          ))}
        </div>
        <label className="switch">
          <input type="checkbox" checked={annual} onChange={(e) => setAnnual(e.target.checked)} />
          <span className="switch__track" aria-hidden="true" />
          Payer à l&apos;année <span className="pill pill--green">−10 %</span>
        </label>
      </div>

      {PLAN_GROUPS.map((g) => (
        <div className={`plans plans--${g.plans.length}`} id={g.id} key={g.id} hidden={g.id !== group}>
          {g.plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} group={g} db={plans?.[plan.id]} annual={annual} signedIn={Boolean(user)} />
          ))}
        </div>
      ))}

      <div className="big-table" hidden={group !== 'organisation'}>
        <h2 className="h2">Agences, entreprises et cinémas</h2>
        <div className="big-table__scroll">
          <table>
            <thead>
              <tr>
                <th>Forfait</th>
                <th>Prix par mois</th>
                <th>Événements</th>
                <th>Invités par mois</th>
                <th>Salles</th>
                <th>Managers</th>
                <th>Support</th>
              </tr>
            </thead>
            <tbody>
              {LARGE_PLANS.map((l) => (
                <tr key={l.id}>
                  <th scope="row">{l.name}</th>
                  <td>{'from' in l && l.from ? 'dès ' : ''}{formatFc(periodPriceFc(l.price, plans?.[l.id]))}</td>
                  <td>{l.events}</td>
                  <td>{l.guests}</td>
                  <td>{l.rooms}</td>
                  <td>{l.team}</td>
                  <td>{l.support}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Link className="link-arrow" href="/entreprise">Demander un devis sur mesure <SiteIcon name="arrow-right" /></Link>
      </div>
    </section>
  );
}
