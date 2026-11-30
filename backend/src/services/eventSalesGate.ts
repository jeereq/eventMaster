import { ConcurrencyLimitError, createConcurrencyLimiter } from '../utils/concurrencyLimiter';

/**
 * Ventes d'un grand événement : toutes les commandes passent par le même verrou en base.
 * Sans garde-fou, des centaines de requêtes ouvrent chacune une transaction qui attend ce verrou,
 * vident le pool de connexions et finissent en erreur. Ici, seules quelques commandes par
 * événement touchent la base en même temps ; les autres attendent en mémoire, sans connexion.
 */
const PER_EVENT = Math.max(1, Number.parseInt(process.env.SALES_EVENT_CONCURRENCY || '', 10) || 4);
const MAX_WAITING = Math.max(1, Number.parseInt(process.env.SALES_EVENT_MAX_WAITING || '', 10) || 3000);

const gates = new Map<string, ReturnType<typeof createConcurrencyLimiter>>();

function gateFor(eventId: string) {
  let gate = gates.get(eventId);
  if (!gate) {
    gate = createConcurrencyLimiter(PER_EVENT, MAX_WAITING);
    gates.set(eventId, gate);
  }
  return gate;
}

/** Exécute `task` dans un créneau de vente de l'événement (grands événements seulement). */
export function withSalesSlot<T>(event: { id: string; bigEventCapacity?: number | null }, task: () => Promise<T>): Promise<T> {
  if (event.bigEventCapacity == null) return task();
  return gateFor(event.id).run(task);
}

export { ConcurrencyLimitError };
