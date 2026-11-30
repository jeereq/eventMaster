'use client';

import React, { createContext, useContext } from 'react';

/**
 * Présentation sobre, limitée aux pages Marketplace (Explorer, Simulateur, Réalisations,
 * Demandes de devis, Réservations, Mes offres) et Organisation (Équipe).
 * Les composants partagés (état vide, fenêtre, statut, champs) gardent leur apparence
 * d'origine partout ailleurs.
 */
const SoberUiContext = createContext(false);

export function useSoberUi() {
  return useContext(SoberUiContext);
}

/** Active la présentation sobre pour tout ce qui est rendu dedans (fenêtres comprises). */
export default function SoberUi({ children }: { children: React.ReactNode }) {
  return (
    <SoberUiContext.Provider value>
      <div data-ui="sober" className="contents">
        {children}
      </div>
    </SoberUiContext.Provider>
  );
}
