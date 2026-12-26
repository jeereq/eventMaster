'use client';

import React, { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { clearAuthSession } from '@/lib/authSession';
import { Loader2 } from '@/components/icons';
import { AuthPhotoLayout } from '@/components/AuthPhotoLayout';
import { Button, Alert, PasswordInput } from '@/components/ui';

function ResetPasswordForm() {
 const searchParams = useSearchParams();
 const token = searchParams.get('token');
 // Lien d'invitation d'équipe : même formulaire, textes d'activation.
 const isInvite = searchParams.get('invite') === '1';

 const [password, setPassword] = useState('');
 const [confirmPassword, setConfirmPassword] = useState('');
 const [error, setError] = useState('');
 const [success, setSuccess] = useState('');
 const [loading, setLoading] = useState(false);

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 setError('');
 setSuccess('');

 if (!token) {
 setError('Le jeton de réinitialisation est manquant ou invalide.');
 return;
 }
 if (password.length < 8) {
 setError('Le mot de passe doit contenir au moins 8 caractères.');
 return;
 }
 if (password !== confirmPassword) {
 setError('Les mots de passe ne correspondent pas.');
 return;
 }

 setLoading(true);
 try {
 const response = await api.post('/auth/reset-password', { token, password });
 setSuccess(response.message || 'Votre mot de passe a été réinitialisé avec succès !');
 // Le nouveau mot de passe annule les sessions ouvertes : la page de connexion repart de zéro.
 clearAuthSession();
 setTimeout(() => window.location.assign('/login'), 3000);
 } catch (err: unknown) {
 setError(err instanceof Error ? err.message : 'Une erreur est survenue lors de la réinitialisation.');
 } finally {
 setLoading(false);
 }
 };

 if (!token) {
 return (
 <div className="space-y-4">
 <Alert variant="error" title="Lien invalide">
 {isInvite
 ? 'Ce lien d’invitation est invalide ou a expiré. Demandez à votre organisation de vous renvoyer l’invitation.'
 : 'Ce lien de réinitialisation est invalide ou a expiré. Veuillez effectuer une nouvelle demande.'}
 </Alert>
 <Button href="/ask-reset-password" fullWidth>Faire une nouvelle demande</Button>
 </div>
 );
 }

 return (
 <>

 {isInvite && !success ? (
 <Alert variant="info" className="mb-5" title="Bienvenue dans l’équipe">
 Choisissez votre mot de passe pour activer votre compte. Vous l’utiliserez avec votre e-mail pour vous connecter.
 </Alert>
 ) : null}

 {error && <Alert variant="error" className="mb-5">{error}</Alert>}

 {success ? (
 <Alert variant="success" title={isInvite ? 'Compte activé !' : 'Mot de passe réinitialisé !'}>
 {success} Redirection vers la connexion…
 </Alert>
 ) : (
 <form className="space-y-5" onSubmit={handleSubmit}>
 <PasswordInput
 label="Nouveau mot de passe"
 id="password"
 autoComplete="new-password"
 required
 minLength={8}
 value={password}
 onChange={(e) => setPassword(e.target.value)}
 placeholder="••••••••"
 hint="Au moins 8 caractères."
 />
 <PasswordInput
 label="Confirmer le mot de passe"
 id="confirmPassword"
 autoComplete="new-password"
 required
 minLength={8}
 value={confirmPassword}
 onChange={(e) => setConfirmPassword(e.target.value)}
 placeholder="••••••••"
 />
 <Button type="submit" fullWidth size="lg" loading={loading}>
 {isInvite ? 'Activer mon compte' : 'Réinitialiser le mot de passe'}
 </Button>
 </form>
 )}
 </>
 );
}

export default function ResetPasswordPage() {
 return (
 <AuthPhotoLayout
 title="Récupérez l'accès à votre compte."
 description="Définissez un nouveau mot de passe pour reprendre le contrôle de votre espace."
 cardTitle="Nouveau mot de passe"
 cardSubtitle="Choisissez un mot de passe d’au moins 8 caractères."

 backHref="/login"
 backLabel="Retour à la connexion"
 >
 <Suspense fallback={
 <div className="flex flex-col items-center py-12 gap-3">
 <Loader2 className="w-8 h-8 text-primary animate-spin" />
 <p className="text-xs text-muted">Chargement…</p>
 </div>
 }>
 <ResetPasswordForm />
 </Suspense>
 </AuthPhotoLayout>
 );
}
