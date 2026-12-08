import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fetchPublicResult, filmMetadata, isMissing } from '@/lib/listingMetadata';
import type { PublicFilm, PublicFilmSession } from '@/lib/cinema';
import { breadcrumbLd, filmLd } from '@/lib/structuredData';
import JsonLd from '@/components/JsonLd';
import FilmDetailClient from './FilmDetailClient';

/** Fiche mise en cache (CDN) et régénérée au plus toutes les 2 min ; générée à la première visite. */
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Titre, description et affiche propres au film (et canonical sur sa propre adresse). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return filmMetadata(slug);
}

/** Fiche film rendue côté serveur : Movie + séances (ScreeningEvent) en JSON-LD. */
export default async function PublicFilmPage({ params }: Props) {
  const { slug } = await params;
  const result = await fetchPublicResult<{ film?: PublicFilm; sessions?: PublicFilmSession[] }>(
    `/public/films/${encodeURIComponent(slug)}`,
  );
  if (isMissing(result)) notFound();
  const film = result.data?.film ?? null;
  const sessions = result.data?.sessions ?? [];
  const path = `/marketplace/films/${slug}`;
  return (
    <>
      {film ? (
        <JsonLd
          data={[
            ...filmLd(film, sessions, path),
            breadcrumbLd([
              { name: 'Marketplace', path: '/marketplace' },
              { name: 'Cinéma', path: '/marketplace/films' },
              { name: film.title, path },
            ]),
          ]}
        />
      ) : null}
      <FilmDetailClient initial={film ? { film, sessions } : null} />
    </>
  );
}
