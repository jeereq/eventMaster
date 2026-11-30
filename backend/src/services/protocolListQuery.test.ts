import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseProtocolListQuery, protocolFilterWhere, protocolSearchWhere } from './protocolListQuery.ts';

describe('protocolListQuery', () => {
  it('borne la page et ignore un filtre inconnu', () => {
    assert.deepEqual(parseProtocolListQuery({ limit: '5000', offset: '-3', filter: 'x' }), {
      filter: 'all',
      limit: 200,
      offset: 0,
      q: '',
    });
    assert.equal(parseProtocolListQuery({}).limit, 50);
  });
  it('traduit les filtres', () => {
    assert.deepEqual(protocolFilterWhere('expected'), { checkedInAt: null, rsvp: 'ACCEPTED' });
    assert.deepEqual(protocolFilterWhere('in'), { checkedInAt: { not: null } });
    assert.deepEqual(protocolFilterWhere('all'), {});
  });
  it('cherche chaque mot sur tous les champs', () => {
    const where = protocolSearchWhere('  Jean   Mbala ');
    assert.equal(where.length, 2);
    assert.equal((where[0].OR as unknown[]).length, 5);
    assert.deepEqual((where[1].OR as Array<Record<string, unknown>>)[1], {
      lastName: { contains: 'Mbala', mode: 'insensitive' },
    });
  });
});
