'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { recordNavigation } from '@/lib/navTrail';

/** Note chaque page visitée dans l'onglet, pour le bouton « Retour » des fiches. */
export default function NavigationTrail() {
  const pathname = usePathname();
  const searchKey = useSearchParams().toString();

  useEffect(() => {
    if (!pathname) return;
    recordNavigation(searchKey ? `${pathname}?${searchKey}` : pathname);
  }, [pathname, searchKey]);

  return null;
}
