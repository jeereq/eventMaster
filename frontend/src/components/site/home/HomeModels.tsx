'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import '@/app/site-discover.css';
import type { LandingTemplate } from '@/config/landingTemplates';
import type { ShowcasePlanData } from '@/components/showcase/ShowcasePlanEditorModal';
import { useNearViewport } from '@/hooks/useNearViewport';
import { api } from '@/lib/api';
import { fetchPublicLandingTemplates } from '@/lib/landingTemplateAdapter';
import { showcaseCategoryLabel, showcasePlanFacts, sortShowcasePlans } from '@/lib/showcasePlanCatalog';
import SiteIcon from '../SiteIcon';

const ShowcasePlanThumb = dynamic(() => import('@/components/showcase/ShowcasePlanThumb'), { ssr: false });
const LandingInvitationPreview = dynamic(() => import('@/components/landing/LandingInvitationPreview'), { ssr: false });

const ROOMS_SHOWN = 6;
const INVITATIONS_SHOWN = 2;

/** Vrais modèles enregistrés sur la plateforme : invitations et salles, chacun ouvert d'un clic. */
export default function HomeModels() {
  const ref = useRef<HTMLElement>(null);
  const near = useNearViewport(ref);
  const [templates, setTemplates] = useState<LandingTemplate[] | null>(null);
  const [plans, setPlans] = useState<ShowcasePlanData[] | null>(null);

  useEffect(() => {
    if (!near) return;
    let mounted = true;
    void fetchPublicLandingTemplates().then((rows) => {
      if (mounted) setTemplates(rows);
    });
    api
      .get('/public/showcase-plans')
      .then((data) => {
        const rows: ShowcasePlanData[] = Array.isArray(data?.plans) ? data.plans : [];
        if (mounted) setPlans(sortShowcasePlans(rows.filter((p) => p.blueprint && p.isPublished !== false)));
      })
      .catch(() => {
        if (mounted) setPlans([]);
      });
    return () => {
      mounted = false;
    };
  }, [near]);

  const shownTemplates = templates?.slice(0, INVITATIONS_SHOWN);

  return (
    <section className="discover discover--models" id="modeles" ref={ref} aria-labelledby="home-models-title">
      <div className="discover__head">
        <div>
          <h2 className="h1" id="home-models-title">Partez d&apos;un modèle</h2>
          <p>Choisissez une invitation ou une salle déjà prête, puis adaptez-la à votre fête.</p>
        </div>
      </div>
      <div className="models">
        <div className="models__invitations">
          <div className="discover__sub">
            <h3>Modèles d&apos;invitation</h3>
            <Link className="link-arrow" href="/modeles">Tous les modèles <SiteIcon name="arrow-right" /></Link>
          </div>
          <ul className="model-invitations" aria-busy={!shownTemplates}>
            {shownTemplates
              ? shownTemplates.map((template) => (
                  <li key={template.id}>
                    <Link className="model-card model-card--invitation" href={`/modeles?modele=${encodeURIComponent(template.id)}`}>
                      <span className="model-card__media">
                        <LandingInvitationPreview template={template} compact fillParent className="absolute inset-0 !rounded-none !shadow-none" />
                      </span>
                      <strong>{template.name}</strong>
                    </Link>
                  </li>
                ))
              : <li className="model-card model-card--invitation model-card--loading" aria-hidden="true" />}
            {shownTemplates && shownTemplates.length < INVITATIONS_SHOWN ? (
              <li>
                <Link className="model-card model-card--create" href="/simulateur?studio=invite">
                  <SiteIcon name="plus" />
                  <strong>Créer la mienne</strong>
                  <small>Avec le simulateur d&apos;invitation</small>
                </Link>
              </li>
            ) : null}
          </ul>
        </div>
        <div className="models__rooms">
          <div className="discover__sub">
            <h3>Modèles de salles</h3>
            <Link className="link-arrow" href="/plans-3d">
              {plans && plans.length > 1 ? `Les ${plans.length} salles` : 'Toutes les salles'} <SiteIcon name="arrow-right" />
            </Link>
          </div>
          <ul className="model-rooms" aria-busy={!plans}>
            {plans
              ? plans.slice(0, ROOMS_SHOWN).map((plan) => {
                  const { seats } = showcasePlanFacts(plan);
                  return (
                    <li key={plan.id ?? plan.name}>
                      <Link className="model-card" href={plan.id ? `/plans-3d?plan=${encodeURIComponent(plan.id)}` : '/plans-3d'}>
                        <ShowcasePlanThumb blueprint={plan.blueprint} frameRatio={4 / 3} className="rounded-lg" />
                        <strong>{plan.name}</strong>
                        <small>{showcaseCategoryLabel(plan.category)}{seats > 0 ? `, ${seats} places` : ''}</small>
                      </Link>
                    </li>
                  );
                })
              : Array.from({ length: ROOMS_SHOWN }, (_, i) => <li key={i} className="model-card model-card--loading" aria-hidden="true" />)}
          </ul>
        </div>
      </div>
    </section>
  );
}
