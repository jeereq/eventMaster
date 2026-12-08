import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeFlexPayConfig } from './flexPayConfigStatus.ts';

const FULL = {
  NODE_ENV: 'production',
  FLEXPAY_TOKEN: 'Bearer abc',
  FLEXPAY_MERCHANT: 'EVENTMASTER',
  API_PUBLIC_URL: 'https://api.example.cd',
  FRONTEND_URL: 'https://example.cd',
  FLEXPAY_PAYOUT_USERNAME: 'u',
  FLEXPAY_PAYOUT_PASSWORD: 'p',
  FLEXPAY_PAYOUT_MERCHANT: 'm',
  FLEXPAY_PAYOUT_BASE_URL: 'https://payout.example',
};

test('configuration complète : encaissements et versements actifs, aucun problème', () => {
  const s = describeFlexPayConfig(FULL);
  assert.equal(s.payIn, true);
  assert.equal(s.payOut, true);
  assert.deepEqual(s.issues, []);
});

test('token ou code marchand manquant : encaissements désactivés, noms des variables cités', () => {
  const s = describeFlexPayConfig({ ...FULL, FLEXPAY_TOKEN: '' });
  assert.equal(s.payIn, false);
  assert.match(s.issues[0].message, /FLEXPAY_TOKEN/);
  assert.equal(s.issues[0].level, 'error');
});

test('réglages admin acceptés à la place des variables', () => {
  const s = describeFlexPayConfig({ ...FULL, FLEXPAY_TOKEN: '', FLEXPAY_MERCHANT: '' }, { flexPayCardToken: 't', flexPayCardMerchant: 'm' });
  assert.equal(s.payIn, true);
});

test('jeton « mock » refusé', () => {
  assert.equal(describeFlexPayConfig({ ...FULL, FLEXPAY_TOKEN: 'mock-token' }).payIn, false);
});

test('anciens noms signalés', () => {
  const s = describeFlexPayConfig({ ...FULL, FLEXPAY_TOKEN: '', FLEXPAY_CARD_TOKEN: 'abc' });
  assert.equal(s.payIn, true);
  assert.ok(s.issues.some((i) => /FLEXPAY_CARD_TOKEN/.test(i.message)));
});

test('adresse publique absente ou locale en production : erreur', () => {
  assert.ok(describeFlexPayConfig({ ...FULL, API_PUBLIC_URL: '' }).issues.some((i) => i.level === 'error' && /API_PUBLIC_URL/.test(i.message)));
  assert.ok(describeFlexPayConfig({ ...FULL, API_PUBLIC_URL: 'http://localhost:5001' }).issues.some((i) => /API_PUBLIC_URL/.test(i.message)));
  assert.ok(describeFlexPayConfig({ ...FULL, FRONTEND_URL: 'http://localhost:3000' }).issues.some((i) => /FRONTEND_URL/.test(i.message)));
  // En développement : simple avertissement.
  assert.ok(describeFlexPayConfig({ ...FULL, NODE_ENV: 'development', API_PUBLIC_URL: '' }).issues.every((i) => i.level === 'warning'));
});

test('versements : variables manquantes listées, adresses déduites de la base', () => {
  const s = describeFlexPayConfig({ ...FULL, FLEXPAY_PAYOUT_PASSWORD: '', FLEXPAY_PAYOUT_BASE_URL: '' });
  assert.equal(s.payOut, false);
  const msg = s.issues.find((i) => /Versements/.test(i.message))?.message || '';
  assert.match(msg, /FLEXPAY_PAYOUT_PASSWORD/);
  assert.match(msg, /FLEXPAY_PAYOUT_BASE_URL/);
  assert.doesNotMatch(msg, /FLEXPAY_PAYOUT_USERNAME/);
});
