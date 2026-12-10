import type { CSSProperties } from 'react';
import { WhatsAppIcon } from '@/components/icons';
import SiteIcon from '../SiteIcon';

type Note = { icon: string; title: string; text: string; ribbon: string; className?: string };

const TOP: Note[] = [
  {
    icon: 'whatsapp',
    title: "WhatsApp d'abord",
    text: 'Les invitations partent là où vos invités lisent vraiment leurs messages, avec un lien unique par personne.',
    ribbon: '#ffe680',
  },
  {
    icon: 'wallet',
    title: 'Mobile Money natif',
    text: 'M-Pesa, Orange Money, Airtel Money, Afrimoney et cartes Visa ou Mastercard passent par FlexPay. Les montants restent en francs congolais, sans conversion à faire de tête.',
    ribbon: '#b3d6f6',
    className: 'note--wide note--folded',
  },
  {
    icon: 'box',
    title: 'Salles en 2D et 3D',
    text: 'Tables rondes ou rectangulaires, scène, allées, lustres : la salle se dessine, puis se visite avant le jour J.',
    ribbon: '#2f6b4f',
  },
];

const BOTTOM: Note[] = [
  {
    icon: 'smartphone',
    title: 'Rien à installer',
    text: "Invités et agents d'accueil passent par leur navigateur. Pas d'application à télécharger, pas de compte à créer.",
    ribbon: '#ffe680',
  },
  {
    icon: 'signal',
    title: 'Tient sur la 3G',
    text: 'Le scan reste rapide quand le réseau faiblit, et les écrans se remettent à jour dès que la connexion revient.',
    ribbon: '#2f6b4f',
  },
  {
    icon: 'users',
    title: 'Une équipe, des rôles',
    text: 'Co-organisateurs, protocole et prestataires voient chacun ce qui les concerne, et rien de plus.',
    ribbon: '#f3c0fa',
    className: 'note--tilt-l',
  },
  {
    icon: 'radio',
    title: 'Tout en direct',
    text: "Arrivées, paiements et réponses s'affichent sur tous les écrans au même instant.",
    ribbon: '#ee6c2f',
    className: 'note--tilt-r',
  },
];

function NoteCard({ note }: { note: Note }) {
  return (
    <article className={`note reveal${note.className ? ` ${note.className}` : ''}`} style={{ '--ribbon': note.ribbon } as CSSProperties}>
      {note.icon === 'whatsapp' ? (
        <WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" />
      ) : (
        <SiteIcon name={note.icon} weight="light" />
      )}
      <h3 className="h3">{note.title}</h3>
      <p>{note.text}</p>
    </article>
  );
}

/** Ce qui distingue EventMaster : sept notes épinglées sur fond vert profond. */
export default function HomeDiff() {
  return (
    <section className="band-dark diff" id="difference" data-stickers-trigger>
      <div className="diff__head">
        <h2 className="h1">En quoi EventMaster<br />est différent ?</h2>
        <p>
          Beaucoup d&apos;outils d&apos;événement sont pensés pour ailleurs. EventMaster part des usages d&apos;ici :
          WhatsApp pour inviter, Mobile Money pour payer et un réseau mobile qui faiblit parfois le jour J.
        </p>
      </div>
      <div className="diff__row diff__row--top">
        {TOP.map((note) => <NoteCard key={note.title} note={note} />)}
      </div>
      <div className="diff__row diff__row--bottom">
        {BOTTOM.map((note) => <NoteCard key={note.title} note={note} />)}
      </div>
    </section>
  );
}
