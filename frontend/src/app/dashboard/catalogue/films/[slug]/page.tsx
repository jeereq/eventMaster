'use client';

import FilmDetailClient from '@/app/marketplace/films/[slug]/FilmDetailClient';

/** Fiche d'un film à l'affiche depuis Explorer : séances et réservation sans quitter le tableau de bord. */
export default function DashboardFilmDetailPage() {
  return <FilmDetailClient dashboard />;
}
