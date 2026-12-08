import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FLEXPAY_CHECK_URL_BASE,
  FLEXPAY_CORPORATE_PAY_URL,
  buildFlexPayCardBody,
  buildFlexPayCheckUrl,
  buildFlexPayMobileBody,
  flexPayAuthHeader,
  isFlexPayAcceptedCode,
  mapFlexPayTransactionStatus,
  pickFlexPaySecret,
  pickFlexPayUrl,
} from './flexPayCorporateApi.ts';

describe('API FlexPay corporate', () => {
  it('envoie un Mobile Money au format de la doc (type 1, callback_url)', () => {
    assert.deepEqual(
      buildFlexPayMobileBody({
        merchant: 'EVENTM',
        reference: 'tkt_abcdefghijklmnopqrstuvwxyz',
        phone: '243891234567',
        amount: 15000.4,
        currency: 'CDF',
        callbackUrl: 'https://api.example.cd/cb',
      }),
      {
        merchant: 'EVENTM',
        type: '1',
        phone: '243891234567',
        reference: 'tkt_abcdefghijklmnopqrstu',
        amount: '15000',
        currency: 'CDF',
        callback_url: 'https://api.example.cd/cb',
      },
    );
  });

  it('envoie une carte au format de la doc (type 2, urls de retour)', () => {
    const body = buildFlexPayCardBody({
      merchant: 'EVENTM',
      reference: 'REF1',
      amount: 12.5,
      currency: 'USD',
      callbackUrl: 'https://a/cb',
      approveUrl: 'https://a/ok',
      cancelUrl: 'https://a/cancel',
      declineUrl: 'https://a/ko',
    });
    assert.equal(body.type, '2');
    assert.equal(body.amount, '12.50');
    assert.equal(body.callback_url, 'https://a/cb');
    assert.equal(body.approve_url, 'https://a/ok');
    assert.equal(body.cancel_url, 'https://a/cancel');
    assert.equal(body.decline_url, 'https://a/ko');
    assert.equal('authorization' in body, false);
  });

  it('utilise les nouvelles adresses par défaut et ignore les anciennes passerelles enregistrées', () => {
    assert.equal(pickFlexPayUrl({}, ['FLEXPAY_PAY_URL'], '', FLEXPAY_CORPORATE_PAY_URL), FLEXPAY_CORPORATE_PAY_URL);
    assert.equal(
      pickFlexPayUrl({}, ['FLEXPAY_PAY_URL'], 'https://cardpayment.flexpay.cd/v1.1/pay', FLEXPAY_CORPORATE_PAY_URL),
      FLEXPAY_CORPORATE_PAY_URL,
    );
    assert.equal(
      pickFlexPayUrl({}, ['FLEXPAY_CHECK_URL'], 'https://backend.flexpay.cd/api/rest/v1/check', FLEXPAY_CHECK_URL_BASE),
      FLEXPAY_CHECK_URL_BASE,
    );
    assert.equal(
      pickFlexPayUrl({ FLEXPAY_PAY_URL: 'https://sandbox/pay' }, ['FLEXPAY_PAY_URL'], 'https://x/pay', 'd'),
      'https://sandbox/pay',
    );
    assert.equal(pickFlexPayUrl({}, ['FLEXPAY_PAY_URL'], 'https://x/pay', 'd'), 'https://x/pay');
  });

  it('préfère le token des variables d’environnement au réglage enregistré', () => {
    assert.equal(pickFlexPaySecret({ FLEXPAY_TOKEN: ' env ' }, ['FLEXPAY_TOKEN', 'FLEXPAY_CARD_TOKEN'], 'db'), 'env');
    assert.equal(pickFlexPaySecret({}, ['FLEXPAY_TOKEN'], 'db'), 'db');
    assert.equal(flexPayAuthHeader('abc'), 'Bearer abc');
    assert.equal(flexPayAuthHeader('Bearer abc'), 'Bearer abc');
  });

  it('construit l’adresse de vérification apicheck', () => {
    assert.equal(
      buildFlexPayCheckUrl(`${FLEXPAY_CHECK_URL_BASE}/`, '9bsTX7qXdpQe243815877848'),
      'https://apicheck.flexpaie.com/api/rest/v1/check/9bsTX7qXdpQe243815877848',
    );
  });

  it('suit les statuts de la doc de vérification', () => {
    assert.equal(mapFlexPayTransactionStatus('0'), 'success');
    assert.equal(mapFlexPayTransactionStatus('1'), 'failed');
    assert.equal(mapFlexPayTransactionStatus('2'), 'pending');
    assert.equal(mapFlexPayTransactionStatus('3'), 'failed');
    assert.equal(mapFlexPayTransactionStatus('4'), 'failed');
    assert.equal(mapFlexPayTransactionStatus('5'), 'failed');
    assert.equal(mapFlexPayTransactionStatus('9'), 'unknown');
    assert.equal(isFlexPayAcceptedCode('0'), true);
    assert.equal(isFlexPayAcceptedCode(0), true);
    assert.equal(isFlexPayAcceptedCode('1'), false);
  });
});

it('erreurs d’ouverture de paiement : messages clairs pour le client', async () => {
  const { flexPayStartErrorMessage, FLEXPAY_UNAVAILABLE_MESSAGE } = await import('./flexPayCorporateApi.ts');
  // Identifiants refusés : jamais de détail technique côté client.
  assert.equal(flexPayStartErrorMessage({ httpStatus: 401, flexPayMessage: 'Unauthorized token', method: 'mobile' }), FLEXPAY_UNAVAILABLE_MESSAGE);
  // FlexPay injoignable ou en panne.
  assert.match(flexPayStartErrorMessage({ httpStatus: 0, method: 'card' }), /ne répond pas/);
  assert.match(flexPayStartErrorMessage({ httpStatus: 502, method: 'mobile' }), /ne répond pas/);
  // Message lisible de FlexPay repris.
  assert.equal(
    flexPayStartErrorMessage({ httpStatus: 200, flexPayMessage: 'Le numéro de téléphone est invalide.', method: 'mobile' }),
    'Paiement refusé par FlexPay : Le numéro de téléphone est invalide.',
  );
  // Trace technique remplacée par un message générique.
  assert.match(
    flexPayStartErrorMessage({ httpStatus: 400, flexPayMessage: 'NullPointerException at {merchant}', method: 'mobile' }),
    /Vérifiez le numéro/,
  );
  assert.match(flexPayStartErrorMessage({ httpStatus: 400, method: 'card' }), /par carte/);
});
