import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  eventFixedCharge,
  formatEventPrice,
  parseEventCurrency,
  priceFcFromInput,
  priceInputFromFc,
} from './eventCurrency.ts';

describe('devise imposée par événement', () => {
  it('lit la devise (libre par défaut)', () => {
    assert.equal(parseEventCurrency('USD'), 'USD');
    assert.equal(parseEventCurrency('cdf'), 'CDF');
    assert.equal(parseEventCurrency(null), null);
    assert.equal(parseEventCurrency(''), null);
  });

  it('un prix saisi en dollars revient identique au même taux', () => {
    for (const rate of [2800, 2843, 2512]) {
      for (const usd of ['10', '12.5', '19.99', '150']) {
        const fc = priceFcFromInput(usd, 'USD', rate);
        assert.equal(priceInputFromFc(fc, 'USD', rate), String(Number(usd)));
      }
    }
  });

  it('en FC, la saisie est stockée telle quelle', () => {
    assert.equal(priceFcFromInput('25000', 'CDF', 2800), 25000);
    assert.equal(priceFcFromInput('25000', null, 2800), 25000);
    assert.equal(priceInputFromFc(25000, null, 2800), '25000');
    assert.equal(priceInputFromFc(0, 'USD', 2800), '');
  });

  it('affiche le prix dans la devise de l’événement', () => {
    assert.match(formatEventPrice(28000, 'USD', 2800), /^10 \$$/);
    assert.match(formatEventPrice(35000, 'USD', 2800), /^12,50 \$$/);
    assert.match(formatEventPrice(25000, 'CDF', 2800), /FC$/);
  });

  it('montant débité dans la devise imposée', () => {
    assert.deepEqual(
      { ...eventFixedCharge(56000, 'USD', 2800), label: '' },
      { currency: 'USD', amount: 20, label: '' },
    );
    assert.equal(eventFixedCharge(56000, 'CDF', 2800).amount, 56000);
  });
});
