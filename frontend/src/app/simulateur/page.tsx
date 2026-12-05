import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/pageMetadata';
import SimulateurPageClient from './SimulateurPageClient';

export const metadata: Metadata = publicPageMetadata(
  'Simulateur de budget pour votre événement',
  'Estimez le budget de votre mariage, anniversaire ou gala en RDC : trois formules (éco, équilibré, confort) à partir des salles et prestataires du catalogue EventMaster.',
  '/simulateur',
);

export default function SimulateurPage() {
  return <SimulateurPageClient />;
}
