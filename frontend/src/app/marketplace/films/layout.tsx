import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { publicPageMetadata } from '@/lib/pageMetadata';

/**
 * Sans ce layout, la liste et les fiches films héritaient du titre et du canonical de
 * /marketplace : Google les traitait comme des copies de la marketplace.
 */
export const metadata: Metadata = publicPageMetadata(
  'Films à l’affiche et séances de cinéma',
  'Programme des cinémas à Kinshasa : films à l’affiche, horaires des séances, choix de la place et billets payés par Mobile Money ou carte.',
  '/marketplace/films',
);

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
