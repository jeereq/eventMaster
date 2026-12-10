'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { PhoneInput } from '@/components/ui';
import { WhatsAppIcon } from '@/components/icons';
import { composeE164, DEFAULT_PHONE_COUNTRY_CODE } from '@/lib/phone';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { useMessagingChannels } from '@/hooks/useMessagingChannels';
import { CONTACT_REASONS, getContactReason, isContactReasonId, type ContactReasonId } from '@/config/contactReasons';
import SiteIcon from '@/components/site/SiteIcon';
import { ToolChip } from '@/components/site/sections';
import { whatsappUrl } from '@/components/site/contact';

/** Coordonnées de l'équipe et formulaire envoyé à l'API (réponse par e-mail ou par téléphone). */
export default function ContactPageClient() {
  const messaging = useMessagingChannels();
  const { site } = usePlatformSite();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [replyBy, setReplyBy] = useState<'email' | 'phone'>('email');
  const [phoneCountryCode, setPhoneCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [phoneNational, setPhoneNational] = useState('');
  const [reason, setReason] = useState<ContactReasonId | ''>('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const applyReason = (next: ContactReasonId, currentSubject: string, previousId: ContactReasonId | '') => {
    const previous = previousId ? getContactReason(previousId) : null;
    const incoming = getContactReason(next);
    setReason(next);
    if (!currentSubject.trim() || (previous && currentSubject.trim() === previous.defaultSubject)) {
      setSubject(incoming.defaultSubject);
    }
  };

  // Un lien « /contact?reason=refund » préremplit la raison et le sujet.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('reason');
    if (!fromUrl || !isContactReasonId(fromUrl)) return;
    const incoming = getContactReason(fromUrl);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique de l'adresse au chargement
    setReason(fromUrl);
    setSubject(incoming.defaultSubject);
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess(false);
    if (!reason) {
      setError('Choisissez la raison de votre message.');
      return;
    }
    const phone = replyBy === 'phone' ? composeE164(phoneCountryCode, phoneNational) || '' : '';
    if (replyBy === 'phone' && !phone) {
      setError('Saisissez votre numéro de téléphone.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.post('/public/contact', {
        name,
        ...(replyBy === 'email' ? { email } : { phone }),
        reason,
        subject,
        message,
      });
      const channels: string[] = response.channels ?? [];
      const channelNote =
        channels.includes('whatsapp') && channels.includes('email')
          ? ' (e-mail et WhatsApp)'
          : channels.includes('whatsapp')
            ? ' (WhatsApp)'
            : '';
      setSuccessMessage((response.message || 'Votre message a été envoyé.') + channelNote);
      setSuccess(true);
      setName('');
      setEmail('');
      setPhoneNational('');
      setReason('');
      setSubject('');
      setMessage('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Le message n'est pas parti. Réessayez dans un instant.");
    } finally {
      setSubmitting(false);
    }
  };

  const whatsapp = whatsappUrl(site.supportPhone);

  return (
    <section className="contact">
      <div className="contact__intro">
        <h1 className="display">Parlons de votre événement</h1>
        <p className="lead">L&apos;équipe répond sur WhatsApp, par téléphone et par e-mail.</p>
      </div>

      <div className="contact__cards">
        <a className="contact-card contact-card--green reveal" href={whatsapp} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" />
          <h2 className="h3">WhatsApp</h2>
          <p>Le plus rapide pour une question ou une démonstration.</p>
          <span className="contact-card__action">Écrire maintenant <SiteIcon name="arrow-up-right" /></span>
        </a>
        <a className="contact-card reveal" href={site.supportPhoneHref}>
          <SiteIcon name="phone" />
          <h2 className="h3">Téléphone</h2>
          <p>{site.supportHours}</p>
          <span className="contact-card__action">{site.supportPhone} <SiteIcon name="arrow-up-right" /></span>
        </a>
        <a className="contact-card reveal" href={`mailto:${site.supportEmail}`}>
          <SiteIcon name="mail" />
          <h2 className="h3">E-mail</h2>
          <p>{site.supportEmail}</p>
          <span className="contact-card__action">Écrire un e-mail <SiteIcon name="arrow-up-right" /></span>
        </a>
        <div className="contact-card reveal">
          <SiteIcon name="map-pin" />
          <h2 className="h3">Bureau</h2>
          <p>{site.addressLine1}<br />{site.addressLine2}</p>
        </div>
      </div>

      <div className="contact__bottom">
        {success ? (
          <div className="contact-form contact-form--done" role="status">
            <span className="contact-form__done-icon"><SiteIcon name="circle-check" /></span>
            <h2 className="h2">Message envoyé</h2>
            <p>{successMessage}</p>
            <div className="contact-form__actions">
              <button className="btn btn--ghost" type="button" onClick={() => setSuccess(false)}>
                Envoyer un autre message
              </button>
            </div>
          </div>
        ) : (
          <form className="contact-form" onSubmit={handleSubmit}>
            <h2 className="h2">Écrire à l&apos;équipe</h2>
            {error ? <p className="form-alert" role="alert">{error}</p> : null}
            <div className="field-row">
              <label className="field">
                <span>Raison</span>
                <select
                  value={reason}
                  required
                  disabled={submitting}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (!isContactReasonId(next)) {
                      setReason('');
                      return;
                    }
                    applyReason(next, subject, reason);
                  }}
                >
                  <option value="">Choisir une raison</option>
                  {CONTACT_REASONS.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Votre nom</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required disabled={submitting} />
              </label>
            </div>

            {reason === 'refund' ? (
              <p className="form-note">
                Lisez d&apos;abord la <Link href="/refund">politique de remboursement</Link>. Pour un billet,
                l&apos;organisateur décide ; EventMaster rembourse sur son instruction, si les fonds sont encore disponibles.
              </p>
            ) : null}

            <fieldset className="field">
              <legend><span>Me répondre par</span></legend>
              <div className="choices">
                {([
                  { value: 'email', label: 'E-mail' },
                  { value: 'phone', label: 'Téléphone' },
                ] as const).map((option) => (
                  <label className="choice" key={option.value}>
                    <input
                      type="radio"
                      name="reply-by"
                      value={option.value}
                      checked={replyBy === option.value}
                      disabled={submitting}
                      onChange={() => setReplyBy(option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {replyBy === 'email' ? (
              <label className="field">
                <span>Adresse e-mail</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required disabled={submitting} />
              </label>
            ) : (
              <div className="field-phone">
                <PhoneInput
                  id="contact-phone"
                  label="Numéro de téléphone"
                  countryCode={phoneCountryCode}
                  national={phoneNational}
                  onCountryCodeChange={setPhoneCountryCode}
                  onNationalChange={setPhoneNational}
                  required
                  disabled={submitting}
                  hint={messaging.whatsapp ? 'Numéro WhatsApp de préférence.' : undefined}
                  showRecorded={false}
                />
              </div>
            )}

            <label className="field">
              <span>Sujet</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} required disabled={submitting} />
            </label>
            <label className="field">
              <span>Message</span>
              <textarea
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={reason ? getContactReason(reason).messagePlaceholder : "Date, lieu, nombre d'invités…"}
                required
                disabled={submitting}
              />
            </label>
            <div className="contact-form__actions">
              <button className="btn btn--green btn--icon" type="submit" disabled={submitting}>
                {submitting ? 'Envoi en cours…' : 'Envoyer mon message'}
                <span className="btn__chip btn__chip--pink"><SiteIcon name="send" /></span>
              </button>
            </div>
          </form>
        )}

        <div className="contact__more">
          <ToolChip href="/entreprise" icon="building-2" name="Agence ou entreprise" short="Forfaits sur mesure et grands événements" />
          <ToolChip href="/guide/invite" icon="users" name="Vous êtes invité" short="Retrouver son pass, changer sa réponse" />
          <ToolChip href="/faq" icon="message-square" name="Questions fréquentes" short="Paiements, forfaits, marketplace" />
        </div>
      </div>
    </section>
  );
}
