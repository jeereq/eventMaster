import { redirect } from 'next/navigation';

/** Les films à l'affiche ont leur page dans la marketplace, avec leurs filtres. */
export default function FilmsRedirectPage() {
  redirect('/marketplace/films');
}
