/**
 * Réglages du pool de connexions PostgreSQL.
 * Par défaut, pg ouvre 10 connexions et attend sans fin une connexion libre : un pic
 * de ventes peut alors bloquer toutes les requêtes. On borne l'attente et la durée d'une requête.
 */
function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getPgPoolOptions(env: NodeJS.ProcessEnv = process.env) {
  return {
    /** Connexions ouvertes au plus ; à garder sous la limite du serveur PostgreSQL (souvent 100). */
    max: positiveInt(env.DB_POOL_MAX, 20),
    /** Libère une connexion inutilisée après 30 s. */
    idleTimeoutMillis: positiveInt(env.DB_POOL_IDLE_MS, 30_000),
    /** Échoue vite (10 s) plutôt que de faire attendre l'acheteur indéfiniment. */
    connectionTimeoutMillis: positiveInt(env.DB_POOL_CONNECT_TIMEOUT_MS, 10_000),
    /** Coupe une requête bloquée au bout de 30 s. */
    statement_timeout: positiveInt(env.DB_STATEMENT_TIMEOUT_MS, 30_000),
  };
}

/**
 * Transactions de billetterie : sous forte demande, attendre un peu une connexion libre
 * (10 s au lieu de 2 s) et laisser 20 s à la transaction, plutôt que d'échouer.
 */
export const TICKET_TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;
