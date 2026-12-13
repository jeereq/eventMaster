'use client';

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import {
  ANNUAL_DISCOUNT_PERCENT,
  B2B_PLAN_IDS,
  B2C_PLAN_IDS,
  CINEMA_PLAN_IDS,
  FEATURE_COMPARISON,
  LANDING_PLANS,
  VENDOR_PLAN_IDS,
  annualEquivalentNote,
  annualPayableFromPeriod,
  annualPromoPayableFromPeriod,
  computePromoSavingsPercent,
  type PlanId,
} from '@/config/landingPricing';
import { CINEMA_GROUP, LARGE_PLANS, PLAN_GROUPS, formatFc, type Plan, type PlanGroup } from '@/content/site/plans';
import { comparisonValueFromDb, formatQuota, guestQuotaLabel, highlightsFromDb } from '@/lib/planCatalogDb';
import { ChannelText } from '@/components/ChannelText';
import SiteIcon from '../SiteIcon';
import PaymentBand from './PaymentBand';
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

/** Nom du forfait : celui de l'administration, sans le préfixe « Plan ». */
function planName(fallback: string, db?: DbPlan | null): string {
  return db?.name?.replace(/^Plan\s+/, '').trim() || fallback;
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
  const landing = LANDING_PLANS.find((p) => p.id === plan.id);
  const period = periodPriceFc(plan.price, db);
  const promo = promoPriceFc(plan.id, db);
  const fullYear = period * group.periodsPerYear;
  const yearly = promo != null ? annualPromoPayableFromPeriod(period, promo, plan.id) : annualPayableFromPeriod(period, plan.id);
  const shown = annual ? yearly : promo ?? period;
  const savingsPercent =
    promo != null ? computePromoSavingsPercent(annual ? annualPayableFromPeriod(period, plan.id) : period, shown) : null;
  const badge =
    promo != null
      ? `${db?.promoLabel || 'Offre promotionnelle'}${savingsPercent ? ` · −${savingsPercent} %` : ''}`
      : landing?.highlighted
        ? 'Le plus choisi'
        : plan.badge && !landing
          ? plan.badge
          : undefined;
  const featured = Boolean(landing?.highlighted || promo != null);
  // Contenu du forfait : quotas de la base (événements, invités, salles), textes de landingPricing.
  const features = landing ? highlightsFromDb(plan.id, landing.highlights, db) : plan.features;
  const pitch = db?.description || plan.pitch;
  const quarterly = group.period === 'trimestre';

  let saving: string;
  if (period === 0) saving = 'Sans carte bancaire';
  else if (annual) saving = `Au lieu de ${formatFc(fullYear)}`;
  else if (promo != null) saving = `Au lieu de ${formatFc(period)}`;
  else saving = `Économisez ${formatFc(fullYear - yearly)} à l'année`;

  const notes: string[] = [];
  if (period > 0 && !annual && quarterly) notes.push(`soit ${formatFc(Math.round(shown / 3))} par mois`);
  if (period > 0 && annual) {
    notes.push(`Facturé ${quarterly ? '4 trimestres' : '12 mois'} d'un coup`);
    notes.push(annualEquivalentNote(plan.id, promo ?? period));
  }

  return (
    <article className={`plan${featured ? ' is-featured' : ''}`}>
      <header className="plan__head">
        <h2>{planName(plan.name, db)}</h2>
        {badge ? <span className="plan__badge">{badge}</span> : null}
      </header>
      <p className="plan__price">
        <strong>{period === 0 ? 'Gratuit' : formatFc(shown)}</strong>
        {period === 0 ? <span aria-hidden="true">&nbsp;</span> : <span>/ {annual ? 'an' : group.period}</span>}
      </p>
      <p className="plan__saving">
        {saving}
        {notes.map((n) => (
          <span key={n} className="plan__note">{n}</span>
        ))}
      </p>
      <Link className={`btn ${featured ? 'btn--orange' : 'btn--ghost'} plan__cta`} href={planHref(plan, annual, signedIn)}>
        {signedIn ? (period === 0 ? 'Mon espace gratuit' : 'Choisir ce forfait') : plan.cta}
      </Link>
      <p className="plan__pitch">{pitch}</p>
      <ul className="plan__features">
        {features.map((f) => (
          <li key={f}><SiteIcon name="check" /><span><ChannelText text={f} /></span></li>
        ))}
      </ul>
    </article>
  );
}

/** Forfaits comparés pour chaque onglet (les forfaits Cinéma restent dans le tableau des grands comptes). */
const COMPARISON_IDS: Record<GroupId, PlanId[]> = {
  particulier: ['FREE', ...B2C_PLAN_IDS],
  organisation: B2B_PLAN_IDS.filter((id) => !CINEMA_PLAN_IDS.includes(id)),
  pro: ['FREE', ...VENDOR_PLAN_IDS],
};

function ComparisonCell({ value }: { value: string | boolean }) {
  if (value === true) return <SiteIcon name="check" className="compare__yes" />;
  if (value === false) return <SiteIcon name="minus" className="compare__no" />;
  return <>{value}</>;
}

/** Tableau de toutes les fonctionnalités, forfait par forfait : quotas et options lus dans la base. */
function ComparisonTable({ group, plans }: { group: GroupId; plans: Record<string, DbPlan> | null }) {
  const ids = COMPARISON_IDS[group];
  return (
    <details className="compare">
      <summary>
        <span>
          <strong>Comparer tous les forfaits</strong>
          <em>Éditeur 2D/3D, modèles personnalisés, lecture de listes, accueil QR, plusieurs étages…</em>
        </span>
        <SiteIcon name="chevron-down" />
      </summary>
      <div className="big-table__scroll compare__scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Fonctionnalité</th>
              {ids.map((id) => {
                const landing = LANDING_PLANS.find((p) => p.id === id);
                const db = plans?.[id];
                const fc = landing ? periodPriceFc(landing.monthlyPriceFc, db) : 0;
                return (
                  <th scope="col" key={id}>
                    <span className="compare__plan">{planName(landing?.ms365Name ?? id, db)}</span>
                    <span className="compare__price">{fc === 0 ? 'Gratuit' : formatFc(fc)}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {FEATURE_COMPARISON.map((row, index) => {
              const newCategory = index === 0 || FEATURE_COMPARISON[index - 1].category !== row.category;
              return (
                <Fragment key={`${row.category}-${row.label}`}>
                  {newCategory ? (
                    <tr className="compare__category">
                      <th scope="colgroup" colSpan={ids.length + 1}>{row.category}</th>
                    </tr>
                  ) : null}
                  <tr>
                    <th scope="row"><ChannelText text={row.label} /></th>
                    {ids.map((id) => (
                      <td key={id}>
                        <ComparisonCell value={comparisonValueFromDb(row.label, id, row.values[id], plans?.[id])} />
                      </td>
                    ))}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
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
  const activePromos = PLAN_GROUPS.flatMap((g) => g.plans)
    .concat(LARGE_PLANS.map((l) => ({ id: l.id, name: l.name }) as Plan))
    .filter((p) => promoPriceFc(p.id, plans?.[p.id]) != null)
    .map((p) => planName(p.name, plans?.[p.id]));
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
          Payer à l&apos;année <span className="pill pill--green">−{ANNUAL_DISCOUNT_PERCENT} %</span>
        </label>
      </div>

      {activePromos.length > 0 ? (
        <p className="pricing__promo" role="status">
          <SiteIcon name="tag" /> Promotion en cours : {activePromos.join(' · ')}
        </p>
      ) : null}

      {PLAN_GROUPS.map((g) => (
        <div className={`plans plans--${g.plans.length}`} id={g.id} key={g.id} hidden={g.id !== group}>
          {g.plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} group={g} db={plans?.[plan.id]} annual={annual} signedIn={Boolean(user)} />
          ))}
        </div>
      ))}

      <div className="big-table" hidden={group !== 'organisation'}>
        <h2 className="h2">Agences et entreprises</h2>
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
              {LARGE_PLANS.filter((l) => !l.id.startsWith('CINEMA')).map((l) => {
                const db = plans?.[l.id];
                const promo = promoPriceFc(l.id, db);
                const quota = (value: number | undefined, fallback: string) => {
                  const label = formatQuota(value);
                  return value == null || label === '—' ? fallback : label === 'Illimité' ? 'Illimités' : label;
                };
                return (
                  <tr key={l.id}>
                    <th scope="row">{planName(l.name, db)}</th>
                    <td>
                      {'from' in l && l.from ? 'dès ' : ''}
                      {promo != null ? (
                        <>
                          <s>{formatFc(periodPriceFc(l.price, db))}</s> {formatFc(promo)}
                        </>
                      ) : (
                        formatFc(periodPriceFc(l.price, db))
                      )}
                    </td>
                    <td>{quota(db?.maxEvents, l.events)}</td>
                    <td>{db?.maxGuests != null ? guestQuotaLabel(l.id, db.maxGuests).replace(' / mois', '') : l.guests}</td>
                    <td>{quota(db?.maxRooms, l.rooms)}</td>
                    <td>{quota(db?.maxOrgManagers, l.team)}</td>
                    <td>{l.support}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Link className="link-arrow" href="/entreprise">Demander un devis sur mesure <SiteIcon name="arrow-right" /></Link>
      </div>

      <div className="cinema-plans" id="cinema" hidden={group !== 'organisation'}>
        <h2 className="h2">Cinémas</h2>
        <p className="cinema-plans__lead">
          Films et séances illimités, choix du siège, billet valable pour sa seule séance. Les billets ne comptent pas dans le
          quota d&apos;invités. Multiplexe au-delà de 3 salles : <Link href="/entreprise">sur devis</Link>.
        </p>
        <div className="plans plans--2">
          {CINEMA_GROUP.plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} group={CINEMA_GROUP} db={plans?.[plan.id]} annual={annual} signedIn={Boolean(user)} />
          ))}
        </div>
      </div>

      <ComparisonTable group={group} plans={plans} />
      <PaymentBand />
      <p className="pricing__foot">
        Le quota d&apos;invités repart à zéro à chaque période payée. Chercher une salle ou un prestataire reste gratuit.
      </p>
    </section>
  );
}
