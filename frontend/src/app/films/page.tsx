import { redirect } from 'next/navigation';

/** Les films à l'affiche sont présentés dans la marketplace, au-dessus des événements. */
export default function FilmsRedirectPage() {
  redirect('/marketplace/evenements');
}
