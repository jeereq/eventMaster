'use client';

import dynamic from 'next/dynamic';

// Navigateur seulement : le test lit l'écran, la puce graphique et la mesure interrompue dès le premier rendu.
const FluidityTest = dynamic(() => import('./FluidityTest'), {
  ssr: false,
  loading: () => <main className="min-h-dvh bg-background" aria-busy="true" />,
});

export default function FluidityTestLoader() {
  return <FluidityTest />;
}
