'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { AuthPhotoLayout } from '@/components/AuthPhotoLayout';
import { Button, Alert, PasswordInput, IdentifierInput, identifierValue } from '@/components/ui';
import type { IdentifierMode } from '@/components/ui';
import { DEFAULT_PHONE_COUNTRY_CODE } from '@/lib/phone';
import { safeAppPath, isClientReturnPath } from '@/lib/safeAppPath';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import {
  defaultPhoneAuthOtpMethod,
  effectiveIdentifierMode,
  effectivePhoneMethod,
  phoneAuthOtpMethods,
  type PhoneAuthOtpMethod,
} from '@/lib/authOtpChannels';
import AuthChannelsPlaceholder from '@/components/AuthChannelsPlaceholder';

/** Identifiants préremplis en développement (frontend/.env.local), jamais en production. */
const DEV_LOGIN =
  process.env.NODE_ENV === 'development'
    ? {
        email: process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL ?? '',
        password: process.env.NEXT_PUBLIC_DEV_LOGIN_PASSWORD ?? '',
      }
    : { email: '', password: '' };

const LOGIN_VIDEO = {
  src: '/videos/landing/percussions.mp4',
  poster: '/videos/landing/percussions.jpg',
};

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPlaceholder label="Chargement du formulaire de connexion" />}>
      <LoginPageContent />
    </Suspense>
  );
}

function LoginPlaceholder({ label }: { label: string }) {
  return (
    <AuthPhotoLayout title="Heureux de vous revoir." description="" cardTitle="Connexion" video={LOGIN_VIDEO}>
      <div className="h-96 rounded-2xl bg-surface-muted animate-pulse">
        <span className="sr-only">{label}</span>
      </div>
    </AuthPhotoLayout>
  );
}

function LoginPageContent() {
  const { login, token, user, loading: sessionLoading } = useAuth();
  const router = useRouter();
  const { site, ready } = usePlatformSite();
  const authChannels = site.authOtpChannels;
  const searchParams = useSearchParams();
  const nextPath = safeAppPath(searchParams.get('next'));
  const isClientFlow = isClientReturnPath(nextPath);
  const registerHref = nextPath
    ? `/register?kind=CLIENT&next=${encodeURIComponent(nextPath)}`
    : '/register';

  // Les réglages de la plateforme peuvent arriver après le premier affichage : le mode et le canal
  // affichés sont toujours ramenés à ceux qui y sont ouverts.
  const [chosenMode, setMode] = useState<IdentifierMode>('email');
  const [chosenPhoneMethod, setPhoneMethod] = useState<PhoneAuthOtpMethod>(() => defaultPhoneAuthOtpMethod(authChannels));
  const mode = effectiveIdentifierMode(chosenMode, authChannels);
  const phoneMethod = effectivePhoneMethod(chosenPhoneMethod, authChannels);
  const [email, setEmail] = useState(DEV_LOGIN.email);
  const [phoneCountryCode, setPhoneCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [phoneNational, setPhoneNational] = useState('');
  const [password, setPassword] = useState(DEV_LOGIN.password);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Déjà connecté en arrivant ici (retour sur l'application) : on ouvre l'espace sans redemander
  // les identifiants. Après l'envoi du formulaire, c'est login() qui choisit la destination.
  const submitted = useRef(false);
  const alreadySignedIn = !sessionLoading && Boolean(token && user) && !loading;
  useEffect(() => {
    if (alreadySignedIn && !submitted.current) router.replace(nextPath || '/dashboard');
  }, [alreadySignedIn, nextPath, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const identifier = identifierValue(mode, email, phoneCountryCode, phoneNational);
    if (!identifier) {
      setError(mode === 'email' ? 'Saisissez votre adresse e-mail.' : 'Saisissez votre numéro de téléphone.');
      return;
    }
    setLoading(true);
    submitted.current = true;
    try {
      await login(identifier, password, { next: nextPath });
    } catch (err: unknown) {
      submitted.current = false;
      setError(err instanceof Error ? err.message : 'Identifiants incorrects ou problème de connexion.');
      setLoading(false);
    }
  };

  if (alreadySignedIn) return <LoginPlaceholder label="Ouverture de votre espace" />;

  return (
    <AuthPhotoLayout
      video={LOGIN_VIDEO}
      title={isClientFlow ? 'Vos billets et vos demandes.' : 'Heureux de vous revoir.'}
      cardTitle="Connexion"
      cardSubtitle={
        ready && !site.allowRegistration ? undefined : (
          <>
            Nouveau ici ?{' '}
            <Link href={registerHref} className="inline-block py-3 -my-3 font-semibold text-[#6ee6b6] hover:underline">
              Créer un compte gratuit
            </Link>
          </>
        )
      }
      description={
        isClientFlow
          ? 'Après connexion, vous revenez à la fiche.'
          : 'Vos invités, votre salle et vos billets vous attendent.'
      }
    >
        {error && <Alert variant="error" className="mb-5">{error}</Alert>}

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
            channelModes
            selectedPhoneMethod={phoneMethod}
            onPhoneMethodChange={setPhoneMethod}
            customPhoneLabel={phoneMethod === 'WHATSAPP' && phoneAuthOtpMethods(authChannels).includes('WHATSAPP') ? 'Numéro WhatsApp' : 'Numéro de téléphone'}
            customPhoneHint=""
            showPhoneRecorded={false}
          />
          )}

          <PasswordInput
            id="password"
            label="Mot de passe"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            labelExtra={
              <Link href="/ask-reset-password" className="text-xs font-semibold text-primary hover:underline min-h-11 inline-flex items-center">
                Mot de passe oublié ?
              </Link>
            }
          />

          <Button type="submit" fullWidth size="lg" loading={loading}>
            Se connecter
          </Button>
        </form>
    </AuthPhotoLayout>
  );
}
