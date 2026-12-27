import { CheckCircle2, AlertCircle, Globe, Store } from '@/components/icons';
import { cn } from '@/lib/cn';
import type { EventPlanAiSearch, EventPlanAiSearchNeed } from '@/lib/eventPlan';

function status(need: EventPlanAiSearchNeed): { text: string; icon: typeof Store; tone: string } {
  const offers = `${need.offers} offre${need.offers > 1 ? 's' : ''}`;
  if (need.source === 'catalog') return { text: `${offers} au catalogue`, icon: Store, tone: 'text-primary-solid dark:text-primary' };
  if (need.source === 'market') return { text: 'Prix du marché', icon: Globe, tone: 'text-muted' };
  if (need.source === 'quote') return { text: `${offers}, prix à demander`, icon: Store, tone: 'text-muted' };
  return { text: 'Rien trouvé', icon: AlertCircle, tone: 'text-amber-700 dark:text-amber-300' };
}

/** Ce que la recherche a compris de la demande et trouvé pour chaque poste. */
export default function BudgetSearchReport({ search }: { search?: EventPlanAiSearch }) {
  if (!search?.needs?.length) return null;
  const found = search.needs.filter((need) => need.source !== 'none').length;
  return (
    <section aria-labelledby="budget-search-title" className="rounded-[18px] border border-border bg-surface px-4 sm:px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="budget-search-title" className="font-display text-lg font-semibold text-foreground">Ce que nous avons cherché</h3>
        <span className="text-xs text-muted">{found} poste{found > 1 ? 's' : ''} sur {search.needs.length} trouvé{found > 1 ? 's' : ''}</span>
      </div>
      <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6">
        {search.needs.map((need) => {
          const { text, icon: Icon, tone } = status(need);
          return (
            <li key={need.category} className="flex items-center justify-between gap-3 border-b border-border/60 py-2 text-sm">
              <span className="min-w-0 text-foreground">
                {need.label}
                {need.asked ? (
                  <span className="ml-1.5 inline-flex align-middle text-primary-solid dark:text-primary" title="Dans votre demande">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
                    <span className="sr-only">, dans votre demande</span>
                  </span>
                ) : null}
              </span>
              <span className={cn('shrink-0 inline-flex items-center gap-1.5 text-xs font-medium', tone)}>
                <Icon className="w-3.5 h-3.5" aria-hidden />
                {text}
              </span>
            </li>
          );
        })}
      </ul>
      {search.excluded.length ? (
        <p className="mt-3 text-xs text-muted">Laissé de côté à votre demande : {search.excluded.join(', ')}.</p>
      ) : null}
    </section>
  );
}
