import type { JsonLdObject } from '@/lib/structuredData';

/**
 * Bloc JSON-LD rendu côté serveur. `<` est échappé pour qu'un texte saisi par un utilisateur
 * (description, titre) ne puisse pas fermer la balise script.
 */
export default function JsonLd({ data }: { data: JsonLdObject | JsonLdObject[] | null | undefined }) {
  if (!data || (Array.isArray(data) && data.length === 0)) return null;
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
