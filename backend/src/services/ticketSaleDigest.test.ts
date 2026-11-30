import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addSaleToDigest, digestMessage, type SaleDigestEntry } from './ticketSaleDigest.ts';

const sale = (quantity: number, amountFc: number, recipients = ['u1']) => ({
  eventId: 'e1',
  eventTitle: 'Concert',
  recipients,
  quantity,
  amountFc,
  href: '/x',
});

describe('ticketSaleDigest', () => {
  it('regroupe les ventes d’un événement dans un seul récapitulatif', () => {
    const digests = new Map<string, SaleDigestEntry>();
    assert.equal(addSaleToDigest(digests, sale(2, 20000), 0), true);
    assert.equal(addSaleToDigest(digests, sale(3, 30000, ['u2']), 10), false);
    const entry = digests.get('e1')!;
    assert.equal(entry.orders, 2);
    assert.equal(entry.quantity, 5);
    assert.equal(entry.amountFc, 50000);
    assert.deepEqual([...entry.recipients].sort(), ['u1', 'u2']);
  });
  it('rédige un message pour des ventes payantes et pour des inscriptions', () => {
    const digests = new Map<string, SaleDigestEntry>();
    addSaleToDigest(digests, sale(1200, 0), 0);
    const free = digestMessage(digests.get('e1')!, (n) => `${n} FC`);
    assert.match(free.message, /places réservées \(1 inscription\)/);
    digests.clear();
    addSaleToDigest(digests, sale(2, 50000), 0);
    const paid = digestMessage(digests.get('e1')!, (n) => `${n} FC`);
    assert.match(paid.message, /2 places vendues \(1 commande\).*50000 FC/);
  });
});
