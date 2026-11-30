import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPgPoolOptions } from './database.ts';

describe('getPgPoolOptions', () => {
  it('applique des valeurs sûres par défaut', () => {
    assert.deepEqual(getPgPoolOptions({}), {
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      statement_timeout: 30000,
    });
  });
  it('lit les variables d’environnement et ignore une valeur invalide', () => {
    const o = getPgPoolOptions({ DB_POOL_MAX: '40', DB_STATEMENT_TIMEOUT_MS: 'abc' });
    assert.equal(o.max, 40);
    assert.equal(o.statement_timeout, 30000);
  });
});
