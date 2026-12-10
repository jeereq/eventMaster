'use client';

import React, { useState, useRef, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Loader2, Mail, RefreshCw, ShieldCheck, Smartphone, WhatsAppIcon } from '@/components/icons';
import { MethodToggle } from '@/components/AuthSplitLayout';
import { AuthPhotoLayout } from '@/components/AuthPhotoLayout';
import { Button, Alert } from '@/components/ui';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import {
  allowsAuthOtpChoice,
  authOtpMethodOptions,
  resolveAuthOtpMethodFromSite,
  parseOtpMethod,
  type AuthOtpMethod,
} from '@/lib/authOtpChannels';

function VerifyOtpForm() {
 const searchParams = useSearchParams();
 const { verifyOtp, resendOtp } = useAuth();
 const { site } = usePlatformSite();
 const authChannels = site.authOtpChannels;
 const canChooseOtpChannel = allowsAuthOtpChoice(authChannels);

 const initialEmail = searchParams.get('email') || '';
 const methodFromUrl = searchParams.get('method');
 // Canal annoncé par le serveur (celui par lequel le code est réellement parti) : il fait foi,
 // même avant l’arrivée des réglages de la plateforme (valeur par défaut « e-mail seul »).
 const sentMethodFromUrl = parseOtpMethod(methodFromUrl);
 const methodLocked = Boolean(sentMethodFromUrl);
 const initialMethod = sentMethodFromUrl ?? resolveAuthOtpMethodFromSite(methodFromUrl, authChannels);
 const fromLogin = searchParams.get('from') === 'login';
 const welcomeFailed = searchParams.get('welcome') === 'failed';

 const [email] = useState(initialEmail);
 const [verificationMethod, setVerificationMethod] = useState<AuthOtpMethod>(initialMethod);
 // Destination masquée (numéro ou e-mail) renvoyée par le serveur.
 const [destination, setDestination] = useState(searchParams.get('to') || '');
 const sentByPhone = verificationMethod === 'WHATSAPP' || verificationMethod === 'SMS';
 const [digits, setDigits] = useState(['', '', '', '', '', '']);
 const [error, setError] = useState('');
 const [success, setSuccess] = useState('');
 const [loading, setLoading] = useState(false);
 const [resending, setResending] = useState(false);
 const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

 useEffect(() => {
   if (methodLocked) return;
   setVerificationMethod((prev) => resolveAuthOtpMethodFromSite(prev, authChannels));
 }, [authChannels, methodLocked]);

 useEffect(() => {
 if (email) inputRefs.current[0]?.focus();
 }, [email]);

 const otpValue = digits.join('');

 const handleDigitChange = (index: number, value: string) => {
 const digit = value.replace(/\D/g, '').slice(-1);
 const next = [...digits];
 next[index] = digit;
 setDigits(next);
 if (digit && index < 5) inputRefs.current[index + 1]?.focus();
 };

 const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
 if (e.key === 'Backspace' && !digits[index] && index > 0) {
 inputRefs.current[index - 1]?.focus();
 }
 };

 const handlePaste = (e: React.ClipboardEvent) => {
 e.preventDefault();
 const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
 if (!pasted) return;
 const next = [...digits];
 for (let i = 0; i < 6; i++) next[i] = pasted[i] || '';
 setDigits(next);
 inputRefs.current[Math.min(pasted.length, 5)]?.focus();
 };

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!email) {
 setError('Adresse e-mail manquante. Connectez-vous pour accéder à la validation OTP.');
 return;
 }
 if (otpValue.length !== 6) {
 setError('Saisissez les 6 chiffres du code OTP.');
 return;
 }
 setError('');
 setLoading(true);
 try {
 await verifyOtp(email, otpValue, { next: searchParams.get('next') });
 } catch (err: unknown) {
 setError(err instanceof Error ? err.message : 'Code invalide.');
 } finally {
 setLoading(false);
 }
 };

 const handleResend = async () => {
 if (!email) return;
 setResending(true);
 setError('');
 setSuccess('');
 try {
 const sent = await resendOtp(email, verificationMethod);
 setSuccess(sent.message);
 const sentVia = parseOtpMethod(sent.verificationMethod);
 if (sentVia) setVerificationMethod(sentVia);
 setDestination(sent.destination || '');
 setDigits(['', '', '', '', '', '']);
 inputRefs.current[0]?.focus();
 } catch (err: unknown) {
 setError(err instanceof Error ? err.message : 'Impossible de renvoyer le code.');
 } finally {
 setResending(false);
 }
 };

 if (!email) {
 return (
 <AuthPhotoLayout tone="pink"
 title="Confirmez votre identité"
 description="Le code de vérification se demande depuis la connexion ou l’inscription."
 cardTitle="Vérification"
 backHref="/login"
 backLabel="Retour à la connexion"
 >
 <div className="text-center space-y-4">
 <div className="inline-flex p-3 rounded-2xl bg-primary/10 text-primary">
 <ShieldCheck className="w-8 h-8" />
 </div>
 <h2 className="text-xl font-semibold text-foreground">Ce lien de vérification est incomplet</h2>
 <p className="text-sm text-muted leading-relaxed">
 Connectez-vous avec votre e-mail ou votre numéro : si votre compte attend encore sa validation, un nouveau code vous est envoyé.
 </p>
 <div className="flex flex-col gap-3 pt-1">
 <Button href="/login" fullWidth>Me connecter</Button>
 <Link href="/register" className="text-sm font-semibold text-primary hover:underline">
 Je n’ai pas encore de compte
 </Link>
 </div>
 </div>
 </AuthPhotoLayout>
 );
 }

 return (
 <AuthPhotoLayout tone="pink"
 title="Confirmez votre identité"
 cardTitle="Validez votre compte"
 description={
 fromLogin
 ? 'Votre organisation vous a créé un compte. Saisissez le code reçu pour activer votre accès.'
 : 'Un code à 6 chiffres vous a été envoyé pour sécuriser votre compte EventMaster.'
 }
 backHref={fromLogin ? '/login' : '/register'}
 backLabel={fromLogin ? 'Retour à la connexion' : "Retour à l'inscription"}
 >
 <div className="text-center space-y-2 mb-6">
 <div className="inline-flex p-3 rounded-2xl bg-primary/10 text-primary">
 {verificationMethod === 'WHATSAPP' ? (
   <WhatsAppIcon className="w-8 h-8" />
 ) : verificationMethod === 'SMS' ? (
   <Smartphone className="w-8 h-8" />
 ) : (
   <Mail className="w-8 h-8" />
 )}
 </div>
 <p className="text-sm text-muted">
 Code envoyé {verificationMethod === 'WHATSAPP' ? 'sur WhatsApp' : verificationMethod === 'SMS' ? 'par SMS' : 'par e-mail'}
 {sentByPhone && !destination ? (
   ' au numéro de votre compte'
 ) : (
   <>
     {' à '}
     <span className="font-semibold text-foreground dark:text-foreground">{destination || email}</span>
   </>
 )}
 </p>
 </div>

 {welcomeFailed && (
 <Alert variant="warning" className="mb-4">
 Le compte est créé, mais l’offre de jetons IA n’a pas pu être créditée. Réessayez plus tard depuis le tableau de bord ou contactez le support.
 </Alert>
 )}
 {error && <Alert variant="error" className="mb-4">{error}</Alert>}
 {success && <Alert variant="success" className="mb-4">{success}</Alert>}

 <form onSubmit={handleSubmit} className="space-y-6">
 <div className="flex justify-center gap-2" onPaste={handlePaste} role="group" aria-label="Code de confirmation à 6 chiffres">
 {digits.map((d, i) => (
 <input
 key={i}
 ref={(el) => { inputRefs.current[i] = el; }}
 type="text"
 inputMode="numeric"
 autoComplete={i === 0 ? 'one-time-code' : 'off'}
 maxLength={1}
 value={d}
 onChange={(e) => handleDigitChange(i, e.target.value)}
 onKeyDown={(e) => handleKeyDown(i, e)}
 className="w-11 min-h-11 h-14 text-center text-base sm:text-xl font-bold border-2 border-border rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 bg-surface-muted transition"
 aria-label={`Chiffre ${i + 1} sur 6`}
 />
 ))}
 </div>

 <Button type="submit" fullWidth size="lg" loading={loading} disabled={otpValue.length !== 6}>
 Valider mon compte
 </Button>
 </form>

 <div className="mt-6 pt-5 border-t border-border-subtle dark:border-border space-y-4">
 <p className="text-xs text-muted text-center">Code expiré ou non reçu ?</p>
 {canChooseOtpChannel && !methodLocked ? (
 <MethodToggle
 value={verificationMethod}
 onChange={setVerificationMethod}
 options={[
   ...(authOtpMethodOptions(authChannels).includes('EMAIL')
     ? [{ value: 'EMAIL' as const, label: 'E-mail', icon: <Mail className="w-3.5 h-3.5" /> }]
     : []),
   ...(authOtpMethodOptions(authChannels).includes('WHATSAPP')
     ? [{ value: 'WHATSAPP' as const, label: 'WhatsApp', icon: <WhatsAppIcon className="w-3.5 h-3.5" /> }]
     : []),
   ...(authOtpMethodOptions(authChannels).includes('SMS')
     ? [{ value: 'SMS' as const, label: 'SMS', icon: <Smartphone className="w-3.5 h-3.5" /> }]
     : []),
 ]}
 />
 ) : (
 <p className="text-xs text-muted text-center">
 Renvoi {verificationMethod === 'WHATSAPP' ? 'par WhatsApp' : verificationMethod === 'SMS' ? 'par SMS' : 'par e-mail'}
 {methodLocked ? ' (canal choisi à l’inscription).' : '.'}
 </p>
 )}
 <div className="text-center">
 <Button variant="ghost" size="sm" onClick={handleResend} loading={resending} leftIcon={!resending ? <RefreshCw className="w-3.5 h-3.5" /> : undefined}>
 {verificationMethod === 'WHATSAPP'
   ? 'Renvoyer le code par WhatsApp'
   : verificationMethod === 'SMS'
     ? 'Renvoyer le code par SMS'
     : 'Renvoyer le code par e-mail'}
 </Button>
 </div>
 </div>

 <p className="text-center text-xs text-muted mt-4">
 Déjà validé ?{' '}
 <Link href="/login" className="text-primary font-semibold hover:underline">Se connecter</Link>
 </p>
 </AuthPhotoLayout>
 );
}

export default function VerifyOtpPage() {
 return (
 <Suspense fallback={
 <AuthPhotoLayout tone="pink" title="Confirmez votre identité" description="" cardTitle="Validez votre compte" backHref="/login" backLabel="Retour à la connexion">
 <div className="flex flex-col items-center py-12 gap-3">
 <Loader2 className="w-8 h-8 text-primary animate-spin" />
 <p className="text-xs text-muted">Chargement…</p>
 </div>
 </AuthPhotoLayout>
 }>
 <VerifyOtpForm />
 </Suspense>
 );
}
