import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveIdentifierMode, effectivePhoneMethod } from './authOtpChannels.ts';

describe('moyens de connexion selon la plateforme', () => {
  it('bascule sur le téléphone quand l’e-mail est fermé', () => {
    assert.equal(effectiveIdentifierMode('email', 'WHATSAPP'), 'phone');
    assert.equal(effectiveIdentifierMode('email', 'WHATSAPP_SMS'), 'phone');
    assert.equal(effectiveIdentifierMode('email', 'ALL'), 'email');
  });
  it('revient à l’e-mail quand aucun canal téléphone n’est ouvert', () => {
    assert.equal(effectiveIdentifierMode('phone', 'EMAIL'), 'email');
    assert.equal(effectiveIdentifierMode('phone', 'EMAIL_SMS'), 'phone');
  });
  it('garde le canal téléphone choisi seulement s’il est ouvert', () => {
    assert.equal(effectivePhoneMethod('SMS', 'ALL'), 'SMS');
    assert.equal(effectivePhoneMethod('WHATSAPP', 'EMAIL_SMS'), 'SMS');
    assert.equal(effectivePhoneMethod(undefined, 'BOTH'), 'WHATSAPP');
  });
});

describe('canal annoncé pour le code reçu', () => {
  it('garde le SMS annoncé par le serveur, même si les réglages ne sont pas encore chargés', async () => {
    const { parseOtpMethod } = await import('./authOtpChannels.ts');
    assert.equal(parseOtpMethod('SMS'), 'SMS');
    assert.equal(parseOtpMethod('whatsapp'), 'WHATSAPP');
    assert.equal(parseOtpMethod('EMAIL'), 'EMAIL');
    assert.equal(parseOtpMethod(null), null);
    assert.equal(parseOtpMethod('FAX'), null);
  });
});
