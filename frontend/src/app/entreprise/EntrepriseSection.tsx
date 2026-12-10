'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { enabledPublicCities } from '@/lib/platformCities';
import { WhatsAppIcon } from '@/components/icons';
import SiteIcon from '@/components/site/SiteIcon';
import { whatsappUrl } from '@/components/site/contact';
import { periodPriceFc, usePublicPlans } from '@/components/site/pricing/usePublicPlans';
import { LARGE_PLANS, formatFc } from '@/content/site/plans';

const HIGHLIGHTS = LARGE_PLANS.filter((p) => ['AGENCY', 'ENTERPRISE_1', 'CINEMA_1'].includes(p.id));
const STEP_LABELS = ['Organisation', 'Événements', 'Coordonnées'];

function Choice({ name, value, type = 'radio', required = false }: { name: string; value: string; type?: 'radio' | 'checkbox'; required?: boolean }) {
  return (
    <label className="choice">
      <input type={type} name={name} value={value} required={required} />
      <span>{value}</span>
    </label>
  );
}

/** Champs de l'étape affichée valides ; sinon le navigateur signale le premier champ à corriger. */
function stepValid(step: HTMLElement | null): boolean {
  if (!step) return true;
  const invalid = Array.from(step.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')).find(
    (field) => !field.checkValidity(),
  );
  invalid?.reportValidity();
  return !invalid;
}

function buildMessage(form: HTMLFormElement): string {
  const data = new FormData(form);
  const get = (key: string) => String(data.get(key) ?? '').trim();
  const lines = [
    'Bonjour, je souhaite un forfait EventMaster pour mon organisation.',
    '',
    `Organisation : ${get('organisation')} (${get('type')}, ${get('ville')})`,
    `Événements par mois : ${get('frequence')}`,
    `Invités par événement : ${get('taille')}`,
  ];
  const needs = data.getAll('besoins').map(String);
  if (needs.length) lines.push(`Intérêts : ${needs.join(', ')}`);
  lines.push('', `${get('nom')} · ${get('telephone')}${get('email') ? ` · ${get('email')}` : ''}`);
  if (get('message')) lines.push('', get('message'));
  return lines.join('\n');
}

/**
 * Page organisations : forfaits Agence, Enterprise et Cinéma (prix de la base) et questionnaire en trois étapes
 * qui prépare un message WhatsApp vers le numéro du support.
 */
export default function EntrepriseSection() {
  const { site } = usePlatformSite();
  const plans = usePublicPlans();
  const cities = enabledPublicCities(site);
  const formRef = useRef<HTMLFormElement>(null);
  const stepRefs = useRef<(HTMLFieldSetElement | null)[]>([]);
  const doneRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [stepping, setStepping] = useState(false);
  const [sentUrl, setSentUrl] = useState<string | null>(null);
  const last = step === STEP_LABELS.length - 1;

  // Après un changement d'étape, le curseur va dans le premier champ ; à l'envoi, sur le message de fin.
  useEffect(() => {
    if (sentUrl) {
      doneRef.current?.focus();
      return;
    }
    if (stepping) stepRefs.current[step]?.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }, [step, stepping, sentUrl]);

  const go = (next: number) => {
    setStepping(true);
    setStep(next);
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stepValid(stepRefs.current[step])) return;
    if (!last) {
      go(step + 1);
      return;
    }
    const url = whatsappUrl(site.supportPhone, buildMessage(event.currentTarget));
    window.open(url, '_blank', 'noopener');
    setSentUrl(url);
  };

  return (
    <section className="org">
      <div className="org__copy">
        <h1 className="display">EventMaster pour les organisations</h1>
        <p className="lead">
          Agences, entreprises, salles et cinémas : décrivez vos événements, l&apos;équipe vous propose le forfait adapté.
        </p>
        <ul className="org__list">
          <li><SiteIcon name="check" />Forfaits Agence, Enterprise et Cinéma</li>
          <li><SiteIcon name="check" />Pass Grand événement jusqu&apos;à 20 000 places</li>
          <li><SiteIcon name="check" />Rôles pour managers, protocole et salles</li>
          <li><SiteIcon name="check" />Support prioritaire, dédié ou 24/7 selon le forfait</li>
        </ul>
        <div className="org__plans">
          {HIGHLIGHTS.map((p) => (
            <Link className="org__plan" href="/tarifs#organisation" key={p.id}>
              <span>{p.name}</span>
              <strong>{formatFc(periodPriceFc(p.price, plans?.[p.id]))}</strong>
              <small>par mois · {p.guests} invités</small>
            </Link>
          ))}
        </div>
      </div>

      <form className={`wizard${stepping ? ' is-stepping' : ''}`} ref={formRef} onSubmit={onSubmit} noValidate>
        <ol className="wizard__steps" aria-label="Étapes">
          {STEP_LABELS.map((label, i) => (
            <li key={label} className={sentUrl || i < step ? 'is-done' : i === step ? 'is-current' : undefined}>
              {label}
            </li>
          ))}
        </ol>
        <div className="wizard__bar">
          <span style={{ width: `${sentUrl ? 100 : ((step + 1) / STEP_LABELS.length) * 100}%` }} />
        </div>

        <fieldset
          className="wizard__step"
          hidden={Boolean(sentUrl) || step !== 0}
          ref={(el) => {
            stepRefs.current[0] = el;
          }}
        >
          <legend className="h3">Votre organisation</legend>
          <label className="field">
            <span>Nom de l&apos;organisation</span>
            <input name="organisation" autoComplete="organization" required />
          </label>
          <div className="field">
            <span>Vous êtes</span>
            <div className="choices">
              {['Agence événementielle', 'Entreprise ou institution', 'Salle ou cinéma', 'Prestataire', 'Église ou association'].map((v) => (
                <Choice key={v} name="type" value={v} required />
              ))}
            </div>
          </div>
          <label className="field">
            <span>Ville</span>
            <select name="ville" required>
              {cities.map((city) => <option key={city}>{city}</option>)}
              <option>Autre ville</option>
            </select>
          </label>
        </fieldset>

        <fieldset
          className="wizard__step"
          hidden={Boolean(sentUrl) || step !== 1}
          ref={(el) => {
            stepRefs.current[1] = el;
          }}
        >
          <legend className="h3">Vos événements</legend>
          <div className="field">
            <span>Événements par mois</span>
            <div className="choices">
              {['1 à 4', '5 à 15', '16 à 40', 'Plus de 40'].map((v) => <Choice key={v} name="frequence" value={v} required />)}
            </div>
          </div>
          <div className="field">
            <span>Invités ou spectateurs par événement</span>
            <div className="choices">
              {['Moins de 200', '200 à 1 000', '1 000 à 5 000', 'Plus de 5 000'].map((v) => <Choice key={v} name="taille" value={v} required />)}
            </div>
          </div>
          <div className="field">
            <span>Ce qui vous intéresse</span>
            <div className="choices">
              {['Invitations', 'Plan de table', 'Billetterie', 'Accueil QR', 'Marketplace'].map((v) => (
                <Choice key={v} name="besoins" value={v} type="checkbox" />
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset
          className="wizard__step"
          hidden={Boolean(sentUrl) || step !== 2}
          ref={(el) => {
            stepRefs.current[2] = el;
          }}
        >
          <legend className="h3">Vos coordonnées</legend>
          <label className="field">
            <span>Nom complet</span>
            <input name="nom" autoComplete="name" required />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Téléphone WhatsApp</span>
              <input name="telephone" type="tel" autoComplete="tel" inputMode="tel" placeholder="+243 8…" pattern="[+0-9 ]{9,}" required />
            </label>
            <label className="field">
              <span>E-mail <em>facultatif</em></span>
              <input name="email" type="email" autoComplete="email" />
            </label>
          </div>
          <label className="field">
            <span>Message <em>facultatif</em></span>
            <textarea name="message" rows={3} placeholder="Dates, lieux, besoins particuliers…" />
          </label>
        </fieldset>

        {sentUrl ? (
          <div className="wizard__done" ref={doneRef} tabIndex={-1}>
            <SiteIcon name="circle-check" />
            <h2 className="h3">Votre message est prêt dans WhatsApp</h2>
            <p>Envoyez-le depuis WhatsApp : l&apos;équipe vous répond pendant les heures d&apos;ouverture.</p>
            <a className="btn btn--whatsapp" href={sentUrl} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" /> Rouvrir WhatsApp
            </a>
          </div>
        ) : (
          <div className="wizard__nav">
            {step > 0 ? (
              <button className="btn btn--ghost" type="button" onClick={() => go(step - 1)}>
                <SiteIcon name="arrow-left" /> Retour
              </button>
            ) : null}
            <button className={`btn ${last ? 'btn--whatsapp' : 'btn--orange btn--icon'}`} type="submit">
              {last ? (
                <span className="btn__logo"><WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" /></span>
              ) : null}
              <span>{last ? 'Envoyer sur WhatsApp' : 'Continuer'}</span>
              {last ? null : <span className="btn__chip btn__chip--dark"><SiteIcon name="arrow-right" /></span>}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
