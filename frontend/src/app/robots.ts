import type { MetadataRoute } from 'next';
import { getMetadataBase } from '@/lib/publicSiteServer';

/**
 * Parcours sans intérêt de recherche (vérifications, retours de paiement) non explorés.
 * Tableau de bord, espace invité et éditeur ne sont pas bloqués ici : ils renvoient
 * `X-Robots-Tag: noindex` (next.config.ts), consigne que le moteur doit pouvoir lire
 * pour retirer une adresse déjà partagée.
 */
export default function robots(): MetadataRoute.Robots {
  const base = getMetadataBase().toString().replace(/\/$/, '');
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/verify-email',
          '/verify-otp',
          '/reset-password',
          '/ask-reset-password',
          '/*/succes',
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
