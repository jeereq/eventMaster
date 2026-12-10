'use client';

import { useRef, useState } from 'react';
import SiteIcon from '../SiteIcon';

type Guest = {
  name: string;
  cells: [string, string, string];
  table: string;
  seat: number | null;
  state: string;
  ok: boolean;
};

type Step = { tab: string; text: string; guests: Guest[] };

const STEPS: Step[] = [
  {
    tab: 'Envoi des invitations',
    text:
      "Chaque invité reçoit un lien unique par WhatsApp, SMS ou e-mail. En l'ouvrant, il confirme sa venue, indique ses accompagnants et choisit son menu. Ceux qui n'ont pas encore répondu sont repérés et relancés en un clic.",
    guests: [
      { name: 'Grâce', cells: ['WA', 'Lu', 'Oui'], table: '?', seat: null, state: 'Confirmée', ok: true },
      { name: 'Patrick', cells: ['SMS', 'Lu', 'Oui'], table: '?', seat: null, state: 'Confirmé', ok: true },
      { name: 'Sarah', cells: ['Mail', 'Lu', 'Non'], table: '–', seat: null, state: 'Excusée', ok: false },
      { name: 'Junior', cells: ['WA', '–', '…'], table: '?', seat: null, state: 'À relancer', ok: false },
    ],
  },
  {
    tab: 'Placement à table',
    text:
      'Les invités qui ont confirmé apparaissent à côté du plan de salle. Vous les glissez sur une table : la place est réservée et le nombre de chaises libres se met à jour aussitôt, pour la table comme pour toute la salle.',
    guests: [
      { name: 'Grâce', cells: ['T4', 'P2', '+1'], table: 'T4', seat: 1, state: 'Table 4 · place 2', ok: true },
      { name: 'Patrick', cells: ['T9', 'P5', '–'], table: 'T9', seat: 4, state: 'Table 9 · place 5', ok: true },
      { name: 'Sarah', cells: ['–', '–', '–'], table: '–', seat: null, state: 'Non placée', ok: false },
      { name: 'Junior', cells: ['T4', 'P3', '–'], table: 'T4', seat: 2, state: 'Table 4 · place 3', ok: true },
    ],
  },
  {
    tab: 'Accueil le jour J',
    text:
      "À l'entrée, l'agent scanne le QR reçu par l'invité avec son propre téléphone. L'écran affiche son nom, sa table et sa place, puis l'arrivée apparaît sur les téléphones de toute l'équipe.",
    guests: [
      { name: 'Grâce', cells: ['18:31', 'A', 'OK'], table: 'T4', seat: 1, state: 'Arrivée', ok: true },
      { name: 'Patrick', cells: ['18:42', 'B', 'OK'], table: 'T9', seat: 4, state: 'Arrivé', ok: true },
      { name: 'Sarah', cells: ['–', '–', '–'], table: '–', seat: null, state: 'Absence prévue', ok: false },
      { name: 'Junior', cells: ['19:05', 'A', 'OK'], table: 'T4', seat: 2, state: 'Arrivé', ok: true },
    ],
  },
];

const CELL_COLORS = ['c-pink', 'c-yellow', 'c-white'];

function Table({ label, seat }: { label: string; seat: number | null }) {
  return (
    <svg className="flow__table" viewBox="0 0 150 150" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
        return (
          <circle
            key={i}
            className={`seat${i === seat ? ' is-on' : ''}`}
            cx={(75 + Math.cos(angle) * 58).toFixed(1)}
            cy={(75 + Math.sin(angle) * 58).toFixed(1)}
            r="9"
          />
        );
      })}
      <circle className="table" cx="75" cy="75" r="34" />
      <text x="75" y="75">{label}</text>
    </svg>
  );
}

/** Parcours de quatre invités, de l'invitation au scan, sur fond vert profond. */
export default function HomeJourney() {
  const [index, setIndex] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const step = STEPS[index];

  const onKey = (event: React.KeyboardEvent, i: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = (i + (event.key === 'ArrowRight' ? 1 : -1) + STEPS.length) % STEPS.length;
    tabRefs.current[next]?.focus();
    setIndex(next);
  };

  return (
    <section className="band-dark journey" id="parcours">
      <h2 className="display display--light">Du faire-part au scan, sans rupture</h2>
      <p className="journey__sub">Ce que devient chaque invité, étape par étape.</p>

      <div className="journey__tabs" role="tablist" aria-label="Étapes du parcours invité">
        {STEPS.map((s, i) => (
          <button
            key={s.tab}
            role="tab"
            type="button"
            aria-selected={i === index}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            onClick={() => setIndex(i)}
            onKeyDown={(event) => onKey(event, i)}
          >
            {s.tab} <SiteIcon name="circle-arrow-down" />
          </button>
        ))}
      </div>

      <div className="journey__panel" role="tabpanel">
        <div className="flow">
          {step.guests.map((guest) => (
            <div className="flow__col" role="group" aria-label={`${guest.name} : ${guest.state}`} key={guest.name}>
              <span className="flow__name">{guest.name}</span>
              <span className="flow__arrow" />
              <span className="flow__stack">
                {guest.cells.map((cell, i) => (
                  <span className={CELL_COLORS[i]} key={i}>{cell}</span>
                ))}
              </span>
              <span className="flow__arrow" />
              <Table label={guest.table} seat={guest.seat} />
              <span className={`flow__state${guest.ok ? ' is-ok' : ''}`}>{guest.state}</span>
            </div>
          ))}
        </div>
        <p className="journey__text">{step.text}</p>
      </div>
    </section>
  );
}
