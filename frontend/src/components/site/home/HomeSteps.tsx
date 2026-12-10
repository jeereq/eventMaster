'use client';

/* eslint-disable @next/next/no-img-element -- photos cadrées par site.css */
import { useRef, useState } from 'react';
import SiteIcon from '../SiteIcon';
import { FloatCard } from '../sections';
import type { FloatCard as FloatCardData } from '@/content/site/usecases';

type Step = { label: string; image: string; alt: string; float: FloatCardData; text: string; next: string };

const STEPS: Step[] = [
  {
    label: 'Vos invités répondent',
    image: '/images/site/photo-invitee-telephone.jpg',
    alt: 'Invitée qui répond depuis son téléphone',
    float: { score: '87 %', label: 'Réponses reçues', hl: 'Grâce Mbuyi', chipBold: '2 places', chip: ' confirmées · menu poisson' },
    text:
      'Chaque invité reçoit un lien personnel sur WhatsApp, par SMS ou par e-mail. Il confirme, choisit son repas, et votre liste se met à jour sous vos yeux.',
    next: 'Suivant',
  },
  {
    label: 'Chacun trouve sa table',
    image: '/images/site/salle-3d-mariage.webp',
    alt: 'Salle de mariage modélisée en 3D',
    float: { score: '8/10', label: 'Table 4', hl: 'Famille Ilunga', chipBold: '2 places', chip: ' encore libres' },
    text:
      'Dessinez la salle en 2D, visitez-la en 3D, puis glissez vos invités sur les tables. Les places libres se comptent toutes seules.',
    next: 'Suivant',
  },
  {
    label: "L'accueil tient en un scan",
    image: '/images/site/photo-cortege-entree.jpg',
    alt: 'Entrée des invités le jour de la fête',
    float: { score: '212', label: 'Arrivés', hl: 'Patrick Kalala', chipBold: 'Table 9', chip: ' · scanné à 18 h 42' },
    text:
      "Le jour J, vos agents scannent le QR avec leur téléphone, sans rien installer. L'invité est guidé vers sa table et son arrivée s'affiche partout, en direct.",
    next: 'Recommencer',
  },
];

/** Accordéon de l'accueil : trois moments de l'événement, un seul ouvert à la fois. */
export default function HomeSteps() {
  const [active, setActive] = useState(0);
  const nextRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const goNext = (index: number) => {
    const next = (index + 1) % STEPS.length;
    setActive(next);
    // Le bouton suivant n'est visible qu'une fois son panneau ouvert.
    requestAnimationFrame(() => nextRefs.current[next]?.focus({ preventScroll: true }));
  };

  return (
    <section className="steps" id="fonctionnement" aria-label="Fonctionnement">
      <div className="accordion">
        {STEPS.map((step, index) => (
          <article className={`acc${index === active ? ' is-active' : ''}`} key={step.label}>
            <button className="acc__tab" type="button" aria-expanded={index === active} onClick={() => setActive(index)}>
              <span className="acc__mark" aria-hidden="true" />
              <span className="acc__label">{step.label}</span>
            </button>
            <div className="acc__body">
              <figure className="acc__media">
                <img src={step.image} alt={step.alt} loading="lazy" />
                <FloatCard f={step.float} />
              </figure>
              <div className="acc__content">
                <h2 className="h2">{step.label}</h2>
                <p>{step.text}</p>
                <button
                  className="btn btn--green btn--icon"
                  type="button"
                  ref={(el) => {
                    nextRefs.current[index] = el;
                  }}
                  onClick={() => goNext(index)}
                >
                  {step.next} <span className="btn__chip btn__chip--pink"><SiteIcon name="send" /></span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
