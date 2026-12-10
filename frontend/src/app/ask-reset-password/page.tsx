'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { AuthPhotoLayout } from '@/components/AuthPhotoLayout';
import { Button, Alert, IdentifierInput, identifierValue } from '@/components/ui';
import type { IdentifierMode } from '@/components/ui';
import { DEFAULT_PHONE_COUNTRY_CODE } from '@/lib/phone';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import {
  defaultPhoneAuthOtpMethod,
  effectiveIdentifierMode,
  effectivePhoneMethod,
  parseOtpMethod,
  type AuthOtpMethod,
  type PhoneAuthOtpMethod,
} from '@/lib/authOtpChannels';
import AuthChannelsPlaceholder from '@/components/AuthChannelsPlaceholder';

export default function AskResetPasswordPage() {
  const { site, ready } = usePlatformSite();
  const authChannels = site.authOtpChannels;

  // Réglages de la plateforme arrivés après le premier affichage : mode et canal affichés sont
  // toujours ramenés à ceux qui y sont ouverts.
  const [chosenMode, setMode] = useState<IdentifierMode>('email');
  const [chosenPhoneMethod, setPhoneMethod] = useState<PhoneAuthOtpMethod>(() => defaultPhoneAuthOtpMethod(authChannels));
  const mode = effectiveIdentifierMode(chosenMode, authChannels);
  const phoneMethod = effectivePhoneMethod(chosenPhoneMethod, authChannels);
  const method: AuthOtpMethod = mode === 'phone' ? phoneMethod : 'EMAIL';
  const [email, setEmail] = useState('');
  const [sentVia, setSentVia] = useState<AuthOtpMethod>('EMAIL');
  const [phoneCountryCode, setPhoneCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [phoneNational, setPhoneNational] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const identifier = identifierValue(mode, email, phoneCountryCode, phoneNational);
    if (!identifier) {
      setError(mode === 'email' ? 'Saisissez votre adresse e-mail.' : 'Saisissez votre numéro de téléphone.');
      return;
    }
    setLoading(true);

    try {
      const deliveryMethod = mode === 'phone' ? method : 'EMAIL';
      const response = await api.post('/auth/forgot-password', { email: identifier, method: deliveryMethod });
      setSentVia(parseOtpMethod(response.method) ?? deliveryMethod);
      setSuccess(
        response.message ||
          `Si le compte existe, un lien de réinitialisation a été envoyé ${deliveryMethod === 'WHATSAPP' ? 'sur WhatsApp' : deliveryMethod === 'SMS' ? 'par SMS' : 'par e-mail'}.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue lors de la demande de réinitialisation.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPhotoLayout tone="blue"
      title="Mot de passe oublié ? Ça arrive."
      description="Recevez un lien, choisissez un nouveau mot de passe : vos événements restent intacts."
      cardTitle="Mot de passe oublié"
      cardSubtitle="Le lien de réinitialisation part sur le moyen choisi ci-dessous."
      backHref="/login"
      backLabel="Retour à la connexion"
    >

        {error && <Alert variant="error" className="mb-5">{error}</Alert>}

        {success ? (
          <div className="space-y-4">
            <Alert variant="success" title="Demande envoyée !">{success}</Alert>
            <p className="text-sm text-muted">
              {sentVia === 'EMAIL'
                ? 'Rien reçu après quelques minutes ? Vérifiez les courriers indésirables ou'
                : `Rien reçu après quelques minutes ? Vérifiez ${sentVia === 'WHATSAPP' ? 'vos discussions WhatsApp' : 'vos SMS'} et le numéro saisi, ou`}{' '}
              <button type="button" onClick={() => setSuccess('')} className="font-semibold text-primary hover:underline">
                renvoyez le lien
              </button>
              .
            </p>
            <Button href="/login" fullWidth variant="secondary">Retourner à la connexion</Button>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit}>
            {!ready ? <AuthChannelsPlaceholder /> : (
            <IdentifierInput
              mode={mode}
              onModeChange={setMode}
              email={email}
              onEmailChange={setEmail}
              countryCode={phoneCountryCode}
              national={phoneNational}
              onCountryCodeChange={setPhoneCountryCode}
              onNationalChange={setPhoneNational}
              authChannels={authChannels}
              selectedPhoneMethod={phoneMethod}
              onPhoneMethodChange={setPhoneMethod}
              channelModes
              label="Recevoir le lien par"
            />
            )}

            <Button type="submit" fullWidth size="lg" loading={loading}>
              {method === 'WHATSAPP'
                ? 'Envoyer le lien par WhatsApp'
                : method === 'SMS'
                  ? 'Envoyer le lien par SMS'
                  : 'Envoyer le lien par e-mail'}
            </Button>
          </form>
        )}
    </AuthPhotoLayout>
  );
}
