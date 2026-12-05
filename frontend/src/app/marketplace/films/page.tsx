import { fetchPublicJson } from '@/lib/listingMetadata';
import type { PublicFilmCard } from '@/lib/cinema';
import { itemListLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import FilmsCatalogueClient from './FilmsCatalogueClient';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Films à l'affiche rendus côté serveur : affiches et liens vers les fiches présents dans le HTML. */
export default async function PublicFilmsPage({ searchParams }: Props) {
  await searchParams;
  const data = await fetchPublicJson<{ films?: PublicFilmCard[] }>('/public/films');
  const films = data?.films ?? null;
  return (
    <>
      {films?.length ? (
        <JsonLd data={itemListLd(films.map((f) => ({ name: f.title, path: `/marketplace/films/${encodeURIComponent(f.slug)}` })))} />
      ) : null}
      <FilmsCatalogueClient initial={films} />
    </>
  );
}
