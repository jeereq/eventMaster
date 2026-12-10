import Link from 'next/link';

/** Logo et nom, dans les couleurs officielles du logo (le dessin vient de /brand/logo.svg). */
export default function SiteBrand({ light = false }: { light?: boolean }) {
  return (
    <Link className={`brand${light ? ' brand--light' : ''}`} href="/" aria-label="EventMaster, accueil">
      <span className="brand__mark" aria-hidden="true" />
      <span className="brand__name">EventMaster</span>
    </Link>
  );
}
