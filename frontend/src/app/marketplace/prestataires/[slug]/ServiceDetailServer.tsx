import { fetchPublicResult, isMissing } from '@/lib/listingMetadata';
import type { PublicService } from '@/lib/marketplace';
import { breadcrumbLd, serviceLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import ServiceDetailClient from './ServiceDetailClient';

const SECTIONS = {
  prestataires: { label: 'Prestataires', path: '/marketplace/prestataires' },
  locations: { label: 'Matériel', path: '/marketplace/locations' },
} as const;

/**
 * Fiche prestation ou matériel rendue côté serveur (contenu et JSON-LD lisibles par les moteurs).
 * Renvoie `null` quand l'API confirme que la fiche n'existe pas : la page appelle alors `notFound()`.
 */
export default async function ServiceDetailServer({
  slug,
  section,
}: {
  slug: string;
  section: keyof typeof SECTIONS;
}) {
  const result = await fetchPublicResult<PublicService>(`/public/services/${encodeURIComponent(slug)}`);
  if (isMissing(result)) return null;
  const service = result.data;
  const actual = service?.category?.startsWith('RENTAL_') ? SECTIONS.locations : service ? SECTIONS.prestataires : SECTIONS[section];
  const path = `${actual.path}/${slug}`;
  return (
    <>
      {service ? (
        <JsonLd
          data={[
            serviceLd(service, path),
            breadcrumbLd([
              { name: 'Marketplace', path: '/marketplace' },
              { name: actual.label, path: actual.path },
              { name: service.title, path },
            ]),
          ]}
        />
      ) : null}
      <ServiceDetailClient initial={service} />
    </>
  );
}
