import React from 'react';
import Link from 'next/link';
import { ArrowRight, Clock, Music, Percent, ScanLine, Ticket } from '@/components/icons';
import { BIG_EVENT_PASS_TIERS, formatPassCapacity, formatPassPrice } from '@/lib/bigEventPass';

const PERKS = [
  { icon: Ticket, text: 'Les billets ne comptent pas dans le quota d’invités de votre forfait.' },
  { icon: Percent, text: 'Commission de 3 à 10 % sur les billets et les dons, fixée avec vous.' },
  { icon: Clock, text: 'File d’attente virtuelle à l’ouverture des ventes : pas de site saturé.' },
  { icon: ScanLine, text: 'Entrée par QR code, même sans réseau, avec alerte sur les billets déjà utilisés.' },
];

/** Page Tarifs : pass Grand événement (5 000 à 20 000 places), au-delà sur devis. */
export default function BigEventPassSection() {
  return (
    <section id="grand-evenement" aria-labelledby="grand-evenement-title" className="page-container scroll-mt-16">
      <div className="rounded-[24px] border border-border bg-surface p-5 sm:p-8 space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
              <Music className="w-4 h-4" />
              Concerts, festivals, spectacles, stades
            </p>
            <h2 id="grand-evenement-title" className="font-display text-2xl sm:text-3xl font-semibold text-foreground">
              Pass Grand événement
            </h2>
            <p className="text-sm text-muted max-w-2xl">
              Pour un événement de 5 000 à 20 000 personnes. Le pass s’ajoute à votre forfait, pour un seul événement,
              et notre équipe l’active après paiement.
            </p>
          </div>
        </div>

        <ul className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {BIG_EVENT_PASS_TIERS.map((tier) => (
            <li key={tier.capacity} className="rounded-2xl border border-border bg-surface-muted/40 p-4">
              <p className="text-sm font-semibold text-foreground">{formatPassCapacity(tier.capacity)} places</p>
              <p className="mt-1 text-lg font-bold text-foreground">{formatPassPrice(tier.priceFc)}</p>
              <p className="text-xs text-muted">par événement</p>
            </li>
          ))}
          <li className="col-span-2 lg:col-span-1 rounded-2xl border border-primary/30 bg-primary/5 p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">Plus de 20 000 places</p>
              <p className="mt-1 text-lg font-bold text-foreground">Sur devis</p>
            </div>
            <Link
              href="/contact"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              Nous contacter
              <ArrowRight className="w-4 h-4" />
            </Link>
          </li>
        </ul>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {PERKS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2.5 text-sm text-foreground">
              <Icon className="mt-0.5 w-4 h-4 shrink-0 text-primary" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
