import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { publicPageMetadata } from '@/lib/pageMetadata';

export const metadata: Metadata = publicPageMetadata(
  'Mes invitations',
  'Retrouvez toutes vos invitations, billets et QR codes avec un simple code reçu sur WhatsApp.',
  '/mes-invitations',
);

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
