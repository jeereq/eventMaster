'use client';

import React from 'react';
import { cn } from '@/lib/cn';

/**
 * Bouton d'action principal en forme de billet : talon (« + » par défaut) séparé du libellé par une
 * perforation, encoches rondes sur les côtés et en haut / bas de la perforation
 * (forme dans .em-ticket-button, globals.css). C'est le style retenu pour les actions principales
 * (« Nouvel événement », « Nouvelle salle »…).
 */
export default function TicketButton({
  children,
  stub = '+',
  className,
  type = 'button',
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  children: React.ReactNode;
  /** Contenu du talon, à gauche de la perforation. */
  stub?: React.ReactNode;
}) {
  return (
    <button
      type={type}
      className={cn(
        'em-ticket-button group inline-flex min-h-12 items-stretch text-sm font-semibold text-primary-foreground transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 motion-reduce:transition-none',
        className,
      )}
      {...props}
    >
      <span aria-hidden className="flex w-11 items-center justify-center text-xl font-bold leading-none">{stub}</span>
      <span className="flex items-center border-l-2 border-dashed border-white/45 pl-4 pr-6">{children}</span>
    </button>
  );
}
