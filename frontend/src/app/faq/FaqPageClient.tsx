'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FAQ, FAQ_THEMES } from '@/content/site/faq';
import SiteIcon from '@/components/site/SiteIcon';
import { FaqList } from '@/components/site/sections';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Toutes les questions, avec recherche plein texte et filtre par thème. Un lien « /faq#id » ouvre la réponse. */
export default function FaqPageClient() {
  const [query, setQuery] = useState('');
  const [theme, setTheme] = useState('');

  useEffect(() => {
    const openFromHash = () => {
      const id = window.location.hash.slice(1);
      const item = id ? document.getElementById(id) : null;
      if (item instanceof HTMLDetailsElement) item.open = true;
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  const hiddenIds = useMemo(() => {
    const q = normalize(query.trim());
    return new Set(
      FAQ.filter((item) => (theme && item.theme !== theme) || (q && !normalize(`${item.q} ${item.a}`).includes(q))).map(
        (item) => item.id,
      ),
    );
  }, [query, theme]);

  return (
    <section className="faq-page">
      <h1 className="display">Questions fréquentes</h1>
      <div className="faq-page__tools">
        <label className="search">
          <SiteIcon name="search" />
          <input
            type="search"
            placeholder="Chercher : billet, QR, forfait…"
            aria-label="Chercher une question"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="filter-chips">
          {['', ...FAQ_THEMES].map((t) => (
            <button type="button" aria-pressed={theme === t} key={t || 'tout'} onClick={() => setTheme(t)}>
              {t || 'Tout'}
            </button>
          ))}
        </div>
      </div>
      <div className="faq-page__list">
        <FaqList items={FAQ} hiddenIds={hiddenIds} />
      </div>
      <p className="faq-page__empty" hidden={hiddenIds.size < FAQ.length}>
        Aucune question ne correspond. <Link href="/contact">Écrivez-nous</Link>.
      </p>
    </section>
  );
}
