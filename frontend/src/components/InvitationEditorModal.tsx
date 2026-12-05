'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Undo, Redo, LayoutTemplate, Tag, Bold, Italic, Strikethrough,
  Eye, Edit3, Mail, Check, Sparkles, ArrowRight, RefreshCw, Shirt, AlertCircle,
  Copy, CheckCircle2, Smartphone, WhatsAppIcon, Info,
} from '@/components/icons';
import { Button, Modal } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import InvitationMessagePreview from './InvitationMessagePreview';
import TemplatePreviewModal from '@/components/templates/TemplatePreviewModal';
import LandingInvitationPreview from '@/components/landing/LandingInvitationPreview';
import { templateContentToLandingPreview } from '@/lib/landingTemplateAdapter';
import { toWhatsAppTone } from '@/lib/whatsappTone';
import { useMessagingChannels } from '@/hooks/useMessagingChannels';
import {
  clampInvitationChannel,
  defaultInvitationChannel,
  methodsOfInvitationChannel,
} from '@/lib/invitationChannels';
import { joinFr } from '@/lib/messagingChannels';
import { formatGuestGuidelinesBlock, normalizeGuestGuidelines, type GuestGuidelines } from '@/lib/guestGuidelines';
import { cn } from '@/lib/cn';

const INVITATION_VARIABLES = [
  { tag: '{{rsvpLink}}', label: 'Lien de réponse à l’invitation', desc: 'Indispensable pour confirmer & accéder au QR pass', isCrucial: true },
  { tag: '{{firstName}}', label: 'Prénom', desc: 'Prénom de l’invité' },
  { tag: '{{lastName}}', label: 'Nom', desc: 'Nom de famille' },
  { tag: '{{title}}', label: 'Événement', desc: 'Titre de la réception' },
  { tag: '{{date}}', label: 'Date', desc: 'Date et heure de l’événement' },
  { tag: '{{location}}', label: 'Lieu', desc: 'Salle ou adresse' },
  { tag: '{{orgName}}', label: 'Organisateur', desc: 'Votre organisation ou nom' },
];

/**
 * Texte du SMS réellement envoyé par le serveur (invitationController) : il n’est pas
 * personnalisable, on l’affiche tel quel pour ne pas laisser croire le contraire.
 */
export function invitationSmsText(eventTitle: string): string {
  return `Bonjour {{firstName}}, vous êtes invité(e) à ${eventTitle || '{{title}}'}. Confirmez votre présence ici : {{rsvpLink}}`;
}

type FieldErrors = Partial<Record<'subject' | 'body' | 'whatsappBody', string>>;

/** Retire les erreurs des champs désormais remplis (modèle appliqué, synchronisation…). */
function pruneFieldErrors(errors: FieldErrors, next: InvitationFormData): FieldErrors {
  const out: FieldErrors = { ...errors };
  (Object.keys(out) as Array<keyof FieldErrors>).forEach((k) => {
    if (next[k]?.trim()) delete out[k];
  });
  return out;
}

/** Pastille numérotée + titre d’une étape du formulaire. */
function StepSection({
  step,
  title,
  hint,
  aside,
  children,
  id,
}: {
  step: number;
  title: string;
  hint?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  id: string;
}) {
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <span
            aria-hidden
            className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-solid text-xs font-bold text-primary-foreground"
          >
            {step}
          </span>
          <div className="min-w-0">
            <h3 id={id} className="text-sm font-semibold text-foreground leading-tight">
              <span className="sr-only">Étape {step} : </span>
              {title}
            </h3>
            {hint ? <p className="text-xs text-muted mt-1 leading-relaxed">{hint}</p> : null}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs font-medium text-danger flex items-center gap-1.5">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

const QUICK_EMOJIS = ['🎉', '🥂', '📍', '📅', '✨', '✉️', '👗', '💍', '💼', '❤️'];

export type MessageTemplateItem = {
  id: string;
  name: string;
  subject?: string;
  body?: string;
  content?: string;
  whatsappBody?: string;
};

export type GraphicTemplateItem = {
  id: string;
  name: string;
  content?: any;
};

export type InvitationFormData = {
  templateId: string;
  channel: string;
  subject: string;
  body: string;
  whatsappBody: string;
};

export function getInvitationChannelLabel(channel: string): string {
  switch (channel) {
    case 'EMAIL':
      return 'E-mail seul';
    case 'WHATSAPP':
      return 'WhatsApp seul';
    case 'SMS':
      return 'SMS seul';
    case 'EMAIL_AND_WHATSAPP':
    case 'WHATSAPP_AND_EMAIL':
      return 'E-mail & WhatsApp';
    case 'EMAIL_AND_SMS':
    case 'SMS_AND_EMAIL':
      return 'E-mail & SMS';
    case 'WHATSAPP_AND_SMS':
    case 'SMS_AND_WHATSAPP':
      return 'WhatsApp & SMS';
    case 'ALL_CHANNELS':
      return 'Les trois (E-mail, WhatsApp & SMS)';
    default:
      return channel;
  }
}

interface InvitationEditorModalProps {
  open: boolean;
  onClose: () => void;
  editingId: string | null;
  initialData: InvitationFormData;
  templates: GraphicTemplateItem[];
  messageTemplates: MessageTemplateItem[];
  eventTitle: string;
  orgName: string;
  guestGuidelines?: GuestGuidelines;
  eventDate?: string;
  onSave: (data: InvitationFormData) => Promise<void>;
  onOpenStudio?: (template: GraphicTemplateItem) => void;
}

export default function InvitationEditorModal({
  open,
  onClose,
  editingId,
  initialData,
  templates,
  messageTemplates,
  eventTitle,
  orgName,
  guestGuidelines,
  eventDate,
  onSave,
  onOpenStudio,
}: InvitationEditorModalProps) {
  const messaging = useMessagingChannels();
  const allowedMethods = messaging.channels;
  const [data, setData] = useState<InvitationFormData>(initialData);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [mobileTab, setMobileTab] = useState<'editor' | 'preview'>('editor');
  const [activeChannelTab, setActiveChannelTab] = useState<'email' | 'whatsapp'>('email');
  const [activeField, setActiveField] = useState<'subject' | 'body' | 'whatsappBody'>('body');
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'info' } | null>(null);
  const [previewGraphicModalOpen, setPreviewGraphicModalOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  const selectedGraphicTemplate = templates.find((t) => t.id === data.templateId);

  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const whatsappBodyRef = useRef<HTMLTextAreaElement>(null);

  // Undo / Redo history
  const [history, setHistory] = useState<InvitationFormData[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  // Initialize data and history when modal opens
  useEffect(() => {
    if (open) {
      const normalizedInitial: InvitationFormData = {
        templateId: initialData.templateId || '',
        // Les canaux désactivés par le superadmin sont retirés du canal enregistré.
        channel:
          clampInvitationChannel(initialData.channel, allowedMethods) ||
          defaultInvitationChannel(allowedMethods) ||
          'EMAIL',
        subject: initialData.subject || (eventTitle ? `Invitation : ${eventTitle}` : ''),
        body: initialData.body || '',
        whatsappBody: initialData.whatsappBody || '',
      };

      setData(normalizedInitial);
      setHistory([normalizedInitial]);
      setHistoryIndex(0);
      setError('');
      setFieldErrors({});
      setConfirmCloseOpen(false);
      setFeedbackMessage(null);
      setMobileTab('editor');
      syncEditorToChannel(normalizedInitial.channel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialData, eventTitle, allowedMethods]);

  /** Place l’onglet et le champ actifs sur un message que le canal choisi enverra vraiment. */
  function syncEditorToChannel(channel: string) {
    const methods = methodsOfInvitationChannel(channel);
    if (methods.includes('EMAIL')) {
      setActiveChannelTab('email');
      setActiveField('body');
    } else if (methods.includes('WHATSAPP')) {
      setActiveChannelTab('whatsapp');
      setActiveField('whatsappBody');
    } else {
      setActiveField('subject');
    }
  }

  const pushToHistory = useCallback((nextData: InvitationFormData) => {
    setHistory((prev) => {
      const newHistory = prev.slice(0, historyIndex + 1);
      newHistory.push(nextData);
      if (newHistory.length > 50) newHistory.shift();
      return newHistory;
    });
    setHistoryIndex((prev) => Math.min(prev + 1, 49));
  }, [historyIndex]);

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setData(history[newIndex]);
    }
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setData(history[newIndex]);
    }
  }, [history, historyIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!open) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        e.preventDefault();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        handleRedo();
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, handleUndo, handleRedo]);

  const updateField = (field: keyof InvitationFormData, value: string) => {
    const nextData = { ...data, [field]: value };

    // Si on rédige le corps de l'email pour la première fois et que WhatsApp est vide, générer une version WhatsApp adaptée
    if (field === 'body' && !data.whatsappBody.trim() && channelNeedsWhatsApp) {
      nextData.whatsappBody = toWhatsAppTone(value);
    }

    setData(nextData);
    if (fieldErrors[field as keyof FieldErrors]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }

    // Debounce précis pour enregistrer fidèlement l'état final dans l'historique Undo/Redo
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      pushToHistory(nextData);
    }, 450);
  };

  const setChannel = (newChannel: string) => {
    const nextData = { ...data, channel: newChannel };
    setData(nextData);
    pushToHistory(nextData);
    setFieldErrors((prev) => pruneFieldErrors(prev, nextData));
    setFieldErrors({});
    syncEditorToChannel(newChannel);
  };

  const handleSelectGraphicTemplate = (templateId: string) => {
    const selectedT = templates.find((t) => t.id === templateId);
    const nextData = {
      ...data,
      templateId,
      subject: data.subject.trim() || (eventTitle ? `Invitation : ${eventTitle}` : 'Invitation officielle'),
    };
    setData(nextData);
    pushToHistory(nextData);
    setFieldErrors((prev) => pruneFieldErrors(prev, nextData));

    if (selectedT) {
      setFeedbackMessage({
        text: `Faire-part graphique « ${selectedT.name} » sélectionné pour la page de réponse à l’invitation.`,
        type: 'info',
      });
      setTimeout(() => setFeedbackMessage(null), 3000);
    }
  };

  // APPLICATION D'UN MODÈLE DE MESSAGE PRÊT À L'EMPLOI
  const handleApplyMessageTemplate = (templateId: string) => {
    const mt = messageTemplates.find((t) => t.id === templateId);
    if (!mt) return;

    const templateSubject = mt.subject || (eventTitle ? `Invitation : ${eventTitle}` : 'Invitation officielle');
    const templateBody = mt.body || mt.content || '';
    const templateWhatsApp = mt.whatsappBody || (templateBody ? toWhatsAppTone(templateBody) : '');

    const nextData: InvitationFormData = {
      ...data,
      subject: templateSubject,
      body: templateBody,
      whatsappBody: templateWhatsApp,
    };

    setData(nextData);
    pushToHistory(nextData);
    setFieldErrors((prev) => pruneFieldErrors(prev, nextData));

    setFeedbackMessage({
      text: `Modèle « ${mt.name} » appliqué.`,
      type: 'success',
    });
    setTimeout(() => setFeedbackMessage(null), 3500);
  };

  // Synchronisation E-mail -> WhatsApp
  const handleSyncToWhatsApp = () => {
    if (!data.body.trim()) return;
    const converted = toWhatsAppTone(data.body);
    const nextData = { ...data, whatsappBody: converted };
    setData(nextData);
    pushToHistory(nextData);
    setFieldErrors((prev) => pruneFieldErrors(prev, nextData));
    setActiveChannelTab('whatsapp');
    setActiveField('whatsappBody');

    setFeedbackMessage({
      text: 'Message adapté avec succès pour WhatsApp !',
      type: 'success',
    });
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  // Synchronisation WhatsApp -> E-mail
  const handleSyncToEmail = () => {
    if (!data.whatsappBody.trim()) return;
    const cleaned = data.whatsappBody
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/_([^_\n]+)_/g, '$1')
      .replace(/~([^~\n]+)~/g, '$1');

    const nextData = { ...data, body: cleaned };
    setData(nextData);
    pushToHistory(nextData);
    setFieldErrors((prev) => pruneFieldErrors(prev, nextData));
    setActiveChannelTab('email');
    setActiveField('body');

    setFeedbackMessage({
      text: 'Message WhatsApp recopié vers le modèle E-mail !',
      type: 'success',
    });
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  const insertTextAtCursor = (field: 'subject' | 'body' | 'whatsappBody', textToInsert: string) => {
    const currentVal = data[field] || '';
    const ref = field === 'body'
      ? bodyRef.current
      : field === 'whatsappBody'
        ? whatsappBodyRef.current
        : subjectRef.current;

    if (ref && typeof ref.selectionStart === 'number' && typeof ref.selectionEnd === 'number') {
      const start = ref.selectionStart;
      const end = ref.selectionEnd;
      const nextVal = currentVal.substring(0, start) + textToInsert + currentVal.substring(end);
      updateField(field, nextVal);
      setTimeout(() => {
        ref.focus();
        ref.setSelectionRange(start + textToInsert.length, start + textToInsert.length);
      }, 0);
    } else {
      const nextVal = currentVal ? `${currentVal} ${textToInsert}` : textToInsert;
      updateField(field, nextVal);
    }
  };

  const wrapWhatsAppFormat = (symbol: '*' | '_' | '~') => {
    const ref = whatsappBodyRef.current;
    const currentVal = data.whatsappBody || '';
    if (ref && typeof ref.selectionStart === 'number' && typeof ref.selectionEnd === 'number') {
      const start = ref.selectionStart;
      const end = ref.selectionEnd;
      if (start !== end) {
        const selectedText = currentVal.substring(start, end);
        const nextVal = currentVal.substring(0, start) + `${symbol}${selectedText}${symbol}` + currentVal.substring(end);
        updateField('whatsappBody', nextVal);
        setTimeout(() => {
          ref.focus();
          ref.setSelectionRange(start + 1, end + 1);
        }, 0);
        return;
      }
    }
    insertTextAtCursor('whatsappBody', `${symbol}mot${symbol}`);
  };

  const handleInsertGuidelines = (field: 'body' | 'whatsappBody') => {
    if (!guestGuidelines) return;
    const block = formatGuestGuidelinesBlock(normalizeGuestGuidelines(guestGuidelines));
    if (block) {
      insertTextAtCursor(field, `\n\n${block}\n`);
      setFeedbackMessage({
        text: 'Consignes d’accueil et dress code ajoutés !',
        type: 'success',
      });
      setTimeout(() => setFeedbackMessage(null), 3000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Validation : on signale tous les champs manquants d’un coup, puis on amène l’utilisateur au premier.
    const nextErrors: FieldErrors = {};
    if (!data.subject.trim()) {
      nextErrors.subject = channelNeedsEmail
        ? 'Indiquez l’objet de l’e-mail.'
        : 'Donnez un nom à cette invitation.';
    }
    if (channelNeedsEmail && !data.body.trim()) {
      nextErrors.body = 'Rédigez le message e-mail ou partez d’un modèle.';
    }
    if (channelNeedsWhatsApp && !data.whatsappBody.trim()) {
      nextErrors.whatsappBody = channelNeedsEmail
        ? 'Rédigez le message WhatsApp ou adaptez celui de l’e-mail.'
        : 'Rédigez le message WhatsApp ou partez d’un modèle.';
    }
    setFieldErrors(nextErrors);

    const firstInvalid = (['subject', 'body', 'whatsappBody'] as const).find((f) => nextErrors[f]);
    if (firstInvalid) {
      setMobileTab('editor');
      if (firstInvalid === 'body') setActiveChannelTab('email');
      if (firstInvalid === 'whatsappBody') setActiveChannelTab('whatsapp');
      setTimeout(() => {
        const ref = firstInvalid === 'subject' ? subjectRef : firstInvalid === 'body' ? bodyRef : whatsappBodyRef;
        ref.current?.focus();
        ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 0);
      return;
    }

    // SMS seul : le texte envoyé est fixe côté serveur, mais l’API exige un corps de message.
    const payload: InvitationFormData =
      !channelNeedsEmail && !channelNeedsWhatsApp && !data.body.trim()
        ? { ...data, body: smsText }
        : data;

    setSaving(true);
    try {
      await onSave(payload);
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l’enregistrement de l’invitation.');
    } finally {
      setSaving(false);
    }
  };

  const isDirty = history.length > 0 && JSON.stringify(data) !== JSON.stringify(history[0]);
  const handleRequestClose = () => {
    if (saving) return;
    if (isDirty) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  };

  const channelNeedsEmail =
    data.channel === 'EMAIL' ||
    data.channel === 'EMAIL_AND_WHATSAPP' ||
    data.channel === 'WHATSAPP_AND_EMAIL' ||
    data.channel === 'EMAIL_AND_SMS' ||
    data.channel === 'SMS_AND_EMAIL' ||
    data.channel === 'ALL_CHANNELS';

  const channelNeedsWhatsApp =
    data.channel === 'WHATSAPP' ||
    data.channel === 'EMAIL_AND_WHATSAPP' ||
    data.channel === 'WHATSAPP_AND_EMAIL' ||
    data.channel === 'WHATSAPP_AND_SMS' ||
    data.channel === 'SMS_AND_WHATSAPP' ||
    data.channel === 'ALL_CHANNELS';

  const channelNeedsSms =
    data.channel === 'SMS' ||
    data.channel === 'EMAIL_AND_SMS' ||
    data.channel === 'SMS_AND_EMAIL' ||
    data.channel === 'WHATSAPP_AND_SMS' ||
    data.channel === 'SMS_AND_WHATSAPP' ||
    data.channel === 'ALL_CHANNELS';

  const toggleChannel = (target: 'EMAIL' | 'WHATSAPP' | 'SMS') => {
    if (!allowedMethods.includes(target)) return;
    let nextEmail = channelNeedsEmail;
    let nextWhatsApp = channelNeedsWhatsApp;
    let nextSms = channelNeedsSms;

    if (target === 'EMAIL') nextEmail = !nextEmail;
    if (target === 'WHATSAPP') nextWhatsApp = !nextWhatsApp;
    if (target === 'SMS') nextSms = !nextSms;

    if (!nextEmail && !nextWhatsApp && !nextSms) {
      return;
    }

    if (nextEmail && nextWhatsApp && nextSms) {
      setChannel('ALL_CHANNELS');
    } else if (nextEmail && nextWhatsApp) {
      setChannel('EMAIL_AND_WHATSAPP');
    } else if (nextEmail && nextSms) {
      setChannel('EMAIL_AND_SMS');
    } else if (nextWhatsApp && nextSms) {
      setChannel('WHATSAPP_AND_SMS');
    } else if (nextEmail) {
      setChannel('EMAIL');
    } else if (nextWhatsApp) {
      setChannel('WHATSAPP');
    } else if (nextSms) {
      setChannel('SMS');
    }
  };
  const smsText = invitationSmsText(eventTitle);
  const appliedChannelsText = joinFr(
    [channelNeedsEmail ? 'l’e-mail' : '', channelNeedsWhatsApp ? 'WhatsApp' : '', channelNeedsSms ? 'le SMS' : ''].filter(Boolean),
  );
  const channelOptions = [
    {
      method: 'EMAIL' as const,
      enabled: messaging.email,
      active: channelNeedsEmail,
      title: 'E-mail',
      desc: 'Message détaillé avec bouton de réponse',
      icon: <Mail className="w-4 h-4" aria-hidden />,
    },
    {
      method: 'WHATSAPP' as const,
      enabled: messaging.whatsapp,
      active: channelNeedsWhatsApp,
      title: 'WhatsApp',
      desc: 'Sur le téléphone, avec mise en forme',
      icon: <WhatsAppIcon tone={channelNeedsWhatsApp ? 'current' : 'brand'} className="w-4 h-4" />,
    },
    {
      method: 'SMS' as const,
      enabled: messaging.sms,
      active: channelNeedsSms,
      title: 'SMS',
      desc: 'Texte court standard, sans internet',
      icon: <Smartphone className="w-4 h-4" aria-hidden />,
    },
  ].filter((o) => o.enabled);
  const hasGuidelines = Boolean(
    guestGuidelines && (
      guestGuidelines.dressCode?.enabled ||
      (guestGuidelines.recommendations && guestGuidelines.recommendations.length > 0) ||
      guestGuidelines.additionalNotes
    )
  );
  const GuidelinesText = guestGuidelines ? formatGuestGuidelinesBlock(normalizeGuestGuidelines(guestGuidelines)) : '';

  // L’e-mail porte déjà un bouton « Confirmer ma présence » ; WhatsApp n’a que le texte.
  const isWhatsAppRsvpLinkMissing = Boolean(
    channelNeedsWhatsApp && data.whatsappBody.trim() && !data.whatsappBody.includes('{{rsvpLink}}'),
  );
  const activeMethodsCount = [channelNeedsEmail, channelNeedsWhatsApp, channelNeedsSms].filter(Boolean).length;
  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  const emailWordCount = (data.body || '').trim().split(/\s+/).filter(Boolean).length;
  const whatsappWordCount = (data.whatsappBody || '').trim().split(/\s+/).filter(Boolean).length;


  const inputClass = (invalid?: boolean) =>
    cn(
      'w-full px-3.5 py-2.5 bg-surface border rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 transition',
      invalid ? 'border-danger focus:ring-danger/25' : 'border-border focus:ring-primary/20 focus:border-primary/50',
    );
  const chipClass =
    'inline-flex shrink-0 min-h-[44px] items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition touch-manipulation cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
  const showEmailPanel = channelNeedsEmail && (activeChannelTab === 'email' || !channelNeedsWhatsApp);
  const showWhatsAppPanel = channelNeedsWhatsApp && (activeChannelTab === 'whatsapp' || !channelNeedsEmail);
  const smsOnly = channelNeedsSms && !channelNeedsEmail && !channelNeedsWhatsApp;

  return (
    <>
    <Modal
      open={open}
      onClose={handleRequestClose}
      containerClassName="pointer-events-auto"
      title={
          <div className="flex items-center justify-between w-full min-w-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
              <Mail className="w-5 h-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <span className="text-lg font-bold text-foreground block leading-tight truncate">
                {editingId ? 'Modifier l’invitation' : 'Créer une invitation'}
              </span>
              <span className="text-xs text-muted block mt-0.5 truncate">
                {eventTitle ? `Pour : ${eventTitle}` : 'Personnalisation des messages aux invités'}
              </span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-1 mr-6 text-muted">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              className="min-h-[44px] min-w-[44px] p-2.5 flex items-center justify-center text-muted hover:text-foreground disabled:opacity-30 rounded-xl hover:bg-surface-muted transition touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              title="Annuler (Ctrl+Z)"
              aria-label="Annuler la modification"
            >
              <Undo className="w-4 h-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              className="min-h-[44px] min-w-[44px] p-2.5 flex items-center justify-center text-muted hover:text-foreground disabled:opacity-30 rounded-xl hover:bg-surface-muted transition touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              title="Rétablir (Ctrl+Y)"
              aria-label="Rétablir la modification"
            >
              <Redo className="w-4 h-4" aria-hidden />
            </button>
          </div>
        </div>
      }
      size="xl"
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="hidden sm:block text-xs text-muted min-w-0 truncate">
            Envoi par <strong className="text-foreground font-semibold">{appliedChannelsText || 'aucun canal'}</strong>
            {isDirty ? ' · modifications non enregistrées' : ''}
          </p>
          <div className="flex gap-2 sm:shrink-0">
            <Button type="button" variant="secondary" onClick={handleRequestClose} disabled={saving} className="flex-1 sm:flex-none min-h-[44px]">
              Annuler
            </Button>
            <Button
              type="submit"
              form="invitation-editor-form"
              loading={saving}
              className="flex-[2] sm:flex-none min-h-[44px]"
              leftIcon={<Check className="w-4 h-4" />}
            >
              {editingId ? 'Enregistrer' : 'Créer l’invitation'}
            </Button>
          </div>
        </div>
      }
    >
      {/* Switcher mobile Rédiger / Aperçu */}
      <div className="flex lg:hidden rounded-xl bg-surface-muted p-1 border border-border mb-4" role="tablist" aria-label="Mode d'affichage">
        {([
          { id: 'editor' as const, label: 'Rédiger', icon: <Edit3 className="w-3.5 h-3.5" aria-hidden /> },
          { id: 'preview' as const, label: 'Aperçu', icon: <Eye className="w-3.5 h-3.5" aria-hidden /> },
        ]).map((t) => (
          <button
            key={t.id}
            id={`mobile-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={mobileTab === t.id}
            aria-controls={`mobile-panel-${t.id}`}
            onClick={() => setMobileTab(t.id)}
            className={cn(
              'flex-1 min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation',
              mobileTab === t.id ? 'bg-surface text-foreground shadow-2xs' : 'text-muted hover:text-foreground',
            )}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <form id="invitation-editor-form" onSubmit={handleSubmit} noValidate className="flex flex-col lg:flex-row gap-6">
        {/* Colonne d'édition */}
        <div
          id="mobile-panel-editor"
          role="tabpanel"
          aria-labelledby="mobile-tab-editor"
          className={cn('flex-1 space-y-4 min-w-0', mobileTab === 'editor' ? 'block' : 'hidden lg:block')}
        >
          {(error || errorCount > 0) && (
            <div
              role="alert"
              className="p-3.5 rounded-xl border border-danger/25 bg-danger/10 text-danger text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>
                {error ||
                  (errorCount > 1
                    ? `${errorCount} champs sont à compléter avant d’enregistrer.`
                    : 'Un champ est à compléter avant d’enregistrer.')}
              </span>
            </div>
          )}

          {feedbackMessage && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl border border-primary/20 bg-primary/10 text-primary text-xs font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-primary" aria-hidden />
              <span>{feedbackMessage.text}</span>
            </div>
          )}

          {/* ── Étape 1 : canaux ── */}
          <StepSection
            step={1}
            id="invitation-step-channels"
            title="Comment l’envoyer ?"
            hint={channelOptions.length > 1 ? 'Cochez un ou plusieurs canaux. Chaque invité reçoit l’invitation sur ceux pour lesquels il a des coordonnées.' : undefined}
          >
            <div
              role="group"
              aria-labelledby="invitation-step-channels"
              className={cn(
                'grid grid-cols-1 gap-2',
                channelOptions.length >= 3 ? 'sm:grid-cols-3' : channelOptions.length === 2 ? 'sm:grid-cols-2' : '',
              )}
            >
              {channelOptions.map((o) => {
                const isLastActive = o.active && activeMethodsCount === 1;
                return (
                  <button
                    key={o.method}
                    type="button"
                    onClick={() => toggleChannel(o.method)}
                    aria-pressed={o.active}
                    aria-disabled={isLastActive || undefined}
                    title={isLastActive ? 'Au moins un canal doit rester actif' : undefined}
                    className={cn(
                      'p-3 rounded-xl border text-left transition flex items-center gap-3 min-h-14 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      o.active
                        ? 'border-primary bg-primary/10 ring-1 ring-primary/20'
                        : 'border-border bg-surface hover:bg-surface-muted/60',
                    )}
                  >
                    <span className={cn('p-2 rounded-lg shrink-0', o.active ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-muted')}>
                      {o.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">{o.title}</span>
                      <span className="block text-xs text-muted leading-snug">{o.desc}</span>
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        'w-5 h-5 rounded-md flex items-center justify-center shrink-0 border',
                        o.active ? 'bg-primary-solid border-primary text-primary-foreground' : 'border-border bg-surface',
                      )}
                    >
                      {o.active && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </StepSection>

          {/* ── Étape 2 : page de réponse ── */}
          <StepSection
            step={2}
            id="invitation-step-page"
            title="Page de réponse"
            hint="Ce que l’invité voit en ouvrant son lien pour confirmer sa venue."
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <label htmlFor="invitation-template-select" className="sr-only">
                Modèle graphique de la page de réponse
              </label>
              <select
                id="invitation-template-select"
                value={data.templateId}
                onChange={(e) => handleSelectGraphicTemplate(e.target.value)}
                className={cn(inputClass(), 'min-h-[44px] flex-1 min-w-0 cursor-pointer')}
              >
                <option value="">Page standard EventMaster</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              {selectedGraphicTemplate ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewGraphicModalOpen(true)}
                    className={cn(chipClass, 'flex-1 sm:flex-none justify-center rounded-xl px-3.5 border border-border bg-surface hover:bg-surface-muted text-foreground')}
                    aria-label={`Voir l'aperçu du modèle ${selectedGraphicTemplate.name}`}
                  >
                    <Eye className="w-4 h-4" aria-hidden />
                    <span>Aperçu</span>
                  </button>
                  {onOpenStudio ? (
                    <button
                      type="button"
                      onClick={() => onOpenStudio(selectedGraphicTemplate)}
                      aria-label={`Ouvrir ${selectedGraphicTemplate.name} dans le studio`}
                      className={cn(chipClass, 'flex-1 sm:flex-none justify-center rounded-xl px-3.5 border border-border bg-surface hover:bg-surface-muted text-foreground')}
                    >
                      <LayoutTemplate className="w-4 h-4" aria-hidden />
                      <span>Studio</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {selectedGraphicTemplate ? (
              <div className="max-w-[200px] mx-auto sm:mx-0 rounded-[var(--radius-card)] border border-border overflow-hidden bg-surface">
                <LandingInvitationPreview
                  template={templateContentToLandingPreview({
                    id: selectedGraphicTemplate.id,
                    name: selectedGraphicTemplate.name,
                    content: selectedGraphicTemplate.content,
                  })}
                  compact
                  variableOverrides={{
                    title: eventTitle,
                    date: eventDate || '',
                  }}
                />
              </div>
            ) : templates.length === 0 ? (
              <p className="text-xs text-muted">
                Vous n’avez pas encore de modèle graphique : la page standard sera utilisée.
              </p>
            ) : null}
          </StepSection>

          {/* ── Étape 3 : message ── */}
          <StepSection
            step={3}
            id="invitation-step-message"
            title={smsOnly ? 'Nom et message' : 'Le message'}
            hint={smsOnly ? undefined : 'Les variables entre accolades sont remplacées pour chaque invité.'}
          >
            {/* Objet / nom : toujours visible, quel que soit l’onglet */}
            <div className="space-y-1.5">
              <label htmlFor="invitation-subject-input" className="text-xs font-semibold text-foreground block">
                {channelNeedsEmail ? 'Objet de l’e-mail' : 'Nom de l’invitation'} <span className="text-danger" aria-hidden>*</span>
              </label>
              {!channelNeedsEmail ? (
                <p id="invitation-subject-hint" className="text-xs text-muted">Visible par vous seul, dans la liste des invitations.</p>
              ) : null}
              <input
                id="invitation-subject-input"
                ref={subjectRef}
                value={data.subject}
                onChange={(e) => updateField('subject', e.target.value)}
                onFocus={() => setActiveField('subject')}
                placeholder={channelNeedsEmail ? 'Ex : Vous êtes invité(e) à notre mariage' : 'Ex : Invitations famille'}
                maxLength={200}
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.subject) || undefined}
                aria-describedby={cn(fieldErrors.subject && 'invitation-subject-error', !channelNeedsEmail && 'invitation-subject-hint') || undefined}
                className={cn(inputClass(Boolean(fieldErrors.subject)), 'min-h-[44px]')}
              />
              <FieldError id="invitation-subject-error" message={fieldErrors.subject} />
            </div>

            {/* Modèles pré-rédigés */}
            {!smsOnly && messageTemplates.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden />
                  Partir d’un modèle
                  <span className="font-normal text-muted">· remplace l’objet et le texte</span>
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
                  {messageTemplates.map((mt) => (
                    <button
                      key={mt.id}
                      type="button"
                      onClick={() => handleApplyMessageTemplate(mt.id)}
                      className={cn(chipClass, 'rounded-xl px-3.5 border border-border bg-surface hover:border-primary hover:bg-primary/10 text-foreground')}
                    >
                      {mt.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Onglets E-mail / WhatsApp */}
            {channelNeedsEmail && channelNeedsWhatsApp && (
              <div
                id="invitation-channel-tabs"
                role="tablist"
                aria-label="Version du message"
                className="flex p-1 rounded-xl bg-surface-muted border border-border"
              >
                {([
                  { id: 'email' as const, field: 'body' as const, label: 'Version e-mail', icon: <Mail className="w-3.5 h-3.5" aria-hidden /> },
                  { id: 'whatsapp' as const, field: 'whatsappBody' as const, label: 'Version WhatsApp', icon: <WhatsAppIcon tone={activeChannelTab === 'whatsapp' ? 'current' : 'brand'} className="w-3.5 h-3.5" /> },
                ]).map((t) => (
                  <button
                    key={t.id}
                    id={`channel-tab-${t.id}`}
                    type="button"
                    role="tab"
                    aria-selected={activeChannelTab === t.id}
                    aria-controls={`channel-panel-${t.id}`}
                    onClick={() => {
                      setActiveChannelTab(t.id);
                      setActiveField(t.field);
                    }}
                    className={cn(
                      'flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation',
                      activeChannelTab === t.id ? 'bg-surface text-foreground shadow-2xs' : 'text-muted hover:text-foreground',
                    )}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                    {fieldErrors[t.field] ? <span className="w-1.5 h-1.5 rounded-full bg-danger" aria-label="à compléter" /> : null}
                  </button>
                ))}
              </div>
            )}

            {/* Variables */}
            {!smsOnly && (
              <div className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-1.5">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-primary" aria-hidden />
                    Insérer une variable
                  </span>
                  <span className="text-xs text-muted">
                    dans : <strong className="text-foreground">{activeField === 'whatsappBody' ? 'message WhatsApp' : activeField === 'subject' ? (channelNeedsEmail ? 'objet' : 'nom') : 'message e-mail'}</strong>
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
                  {INVITATION_VARIABLES.map((v) => (
                    <button
                      key={v.tag}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertTextAtCursor(activeField, v.tag)}
                      className={cn(
                        chipClass,
                        v.isCrucial
                          ? 'bg-primary/10 text-primary border border-primary/40 hover:bg-primary/15'
                          : 'bg-surface-muted hover:bg-primary/10 hover:text-primary text-foreground border border-border',
                      )}
                      title={`${v.desc} — ${v.tag}`}
                    >
                      {v.label}
                    </button>
                  ))}
                  {hasGuidelines && (
                    <button
                      type="button"
                      onClick={() => handleInsertGuidelines(activeChannelTab === 'whatsapp' && channelNeedsWhatsApp ? 'whatsappBody' : 'body')}
                      className={cn(chipClass, 'bg-surface-muted text-foreground border border-border hover:bg-surface')}
                      title="Insérer les consignes d'accueil et le dress code de l'événement"
                    >
                      <Shirt className="w-3.5 h-3.5 text-muted" aria-hidden />
                      Consignes & dress code
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ── E-mail ── */}
            {showEmailPanel && (
              <div
                id="channel-panel-email"
                role={channelNeedsWhatsApp ? 'tabpanel' : undefined}
                aria-labelledby={channelNeedsWhatsApp ? 'channel-tab-email' : undefined}
                className="space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="invitation-body-input" className="text-xs font-semibold text-foreground">
                    Message e-mail <span className="text-danger" aria-hidden>*</span>
                  </label>
                  <span className="text-xs text-muted tabular-nums">
                    {emailWordCount} mot{emailWordCount > 1 ? 's' : ''}
                  </span>
                </div>
                <textarea
                  id="invitation-body-input"
                  ref={bodyRef}
                  value={data.body}
                  onChange={(e) => updateField('body', e.target.value)}
                  onFocus={() => setActiveField('body')}
                  aria-required="true"
                  aria-invalid={Boolean(fieldErrors.body) || undefined}
                  aria-describedby={cn('invitation-body-hint', fieldErrors.body && 'invitation-body-error')}
                  className={cn(inputClass(Boolean(fieldErrors.body)), 'min-h-[180px] resize-y leading-relaxed')}
                  placeholder="Cher(e) {{firstName}}, nous avons la joie de vous inviter…"
                />
                <FieldError id="invitation-body-error" message={fieldErrors.body} />
                <p id="invitation-body-hint" className="text-xs text-muted flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
                  Un bouton « Confirmer ma présence » est ajouté automatiquement sous le message.
                </p>
                {channelNeedsWhatsApp && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSyncToWhatsApp}
                      disabled={!data.body.trim()}
                      className={cn(chipClass, 'rounded-xl px-3.5 border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-40 disabled:cursor-not-allowed')}
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden />
                      Adapter pour WhatsApp
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── WhatsApp ── */}
            {showWhatsAppPanel && (
              <div
                id="channel-panel-whatsapp"
                role={channelNeedsEmail ? 'tabpanel' : undefined}
                aria-labelledby={channelNeedsEmail ? 'channel-tab-whatsapp' : undefined}
                className="space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="invitation-whatsapp-input" className="text-xs font-semibold text-foreground">
                    Message WhatsApp <span className="text-danger" aria-hidden>*</span>
                  </label>
                  <span className="text-xs text-muted tabular-nums">
                    {whatsappWordCount} mot{whatsappWordCount > 1 ? 's' : ''}
                  </span>
                </div>

                <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface-muted/50 p-1" role="toolbar" aria-label="Mise en forme WhatsApp">
                  {([
                    { s: '*' as const, label: 'Gras', icon: <Bold className="w-3.5 h-3.5" aria-hidden /> },
                    { s: '_' as const, label: 'Italique', icon: <Italic className="w-3.5 h-3.5" aria-hidden /> },
                    { s: '~' as const, label: 'Barré', icon: <Strikethrough className="w-3.5 h-3.5" aria-hidden /> },
                  ]).map((f) => (
                    <button
                      key={f.s}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => wrapWhatsAppFormat(f.s)}
                      className="shrink-0 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-foreground hover:bg-surface transition cursor-pointer touch-manipulation"
                      title={`${f.label} (${f.s}texte${f.s})`}
                      aria-label={f.label}
                    >
                      {f.icon}
                    </button>
                  ))}
                  <span className="w-px h-5 bg-border mx-1 shrink-0" aria-hidden />
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertTextAtCursor('whatsappBody', emoji)}
                      className="shrink-0 min-h-[40px] min-w-[40px] rounded-lg hover:bg-surface transition text-sm flex items-center justify-center cursor-pointer touch-manipulation"
                      aria-label={`Insérer ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                <textarea
                  id="invitation-whatsapp-input"
                  ref={whatsappBodyRef}
                  value={data.whatsappBody}
                  onChange={(e) => updateField('whatsappBody', e.target.value)}
                  onFocus={() => setActiveField('whatsappBody')}
                  aria-required="true"
                  aria-invalid={Boolean(fieldErrors.whatsappBody) || undefined}
                  aria-describedby={fieldErrors.whatsappBody ? 'invitation-whatsapp-error' : undefined}
                  className={cn(inputClass(Boolean(fieldErrors.whatsappBody)), 'min-h-[180px] resize-y leading-relaxed')}
                  placeholder="Bonjour {{firstName}} ! Nous vous invitons à {{title}}…"
                />
                <FieldError id="invitation-whatsapp-error" message={fieldErrors.whatsappBody} />

                {isWhatsAppRsvpLinkMissing && (
                  <div
                    role="status"
                    className="p-3 rounded-xl border border-festive-accent/30 bg-festive-accent/5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <span className="flex items-start gap-2 text-muted leading-relaxed">
                      <AlertCircle className="w-4 h-4 shrink-0 text-festive-accent mt-px" aria-hidden />
                      <span>
                        <strong className="text-foreground font-semibold">Lien de réponse absent.</strong> Sans lui, l’invité ne peut pas confirmer depuis WhatsApp.
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => insertTextAtCursor('whatsappBody', '\n\n👉 {{rsvpLink}}\n')}
                      className={cn(chipClass, 'self-start sm:self-auto rounded-lg border border-border bg-surface hover:bg-surface-muted text-foreground')}
                    >
                      Ajouter le lien
                    </button>
                  </div>
                )}

                {channelNeedsEmail && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSyncToEmail}
                      disabled={!data.whatsappBody.trim()}
                      className={cn(chipClass, 'rounded-xl px-3.5 border border-border bg-surface hover:bg-surface-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed')}
                    >
                      <Copy className="w-3.5 h-3.5 text-muted" aria-hidden />
                      Recopier vers l’e-mail
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── SMS : texte fixe ── */}
            {channelNeedsSms && (
              <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-2">
                <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-primary" aria-hidden />
                  SMS envoyé automatiquement
                </p>
                <p className="text-xs text-foreground bg-surface border border-border rounded-lg px-3 py-2 leading-relaxed break-words">
                  {smsText}
                </p>
                <p className="text-xs text-muted">
                  Le texte du SMS est standard et n’est pas modifiable : seuls le prénom, l’événement et le lien changent.
                </p>
              </div>
            )}
          </StepSection>
        </div>

        {/* Colonne d'aperçu */}
        <div
          id="mobile-panel-preview"
          role="tabpanel"
          aria-labelledby="mobile-tab-preview"
          className={cn('lg:w-[380px] shrink-0 lg:border-l lg:border-border lg:pl-6', mobileTab === 'preview' ? 'block' : 'hidden lg:block')}
        >
          <div className="lg:sticky lg:top-0 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Eye className="w-4 h-4 text-primary" aria-hidden />
                <span>Aperçu en direct</span>
              </h4>
              <span className="text-xs font-semibold text-muted">
                {getInvitationChannelLabel(data.channel)}
              </span>
            </div>
            <InvitationMessagePreview
              channel={data.channel}
              subject={data.subject || 'Objet de l’invitation'}
              body={data.body || 'Le message de l’e-mail apparaîtra ici après rédaction ou choix d’un modèle…'}
              whatsappBody={data.whatsappBody || 'Le message WhatsApp apparaîtra ici…'}
              orgName={orgName}
              eventTitle={eventTitle}
              guidelinesBlock={GuidelinesText}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMobileTab('editor')}
              className="w-full min-h-[44px] lg:hidden"
              leftIcon={<Edit3 className="w-4 h-4" />}
            >
              Retour à la rédaction
            </Button>
          </div>
        </div>
      </form>
    </Modal>

    <ConfirmDialog
      open={confirmCloseOpen}
      onClose={() => setConfirmCloseOpen(false)}
      onConfirm={() => {
        setConfirmCloseOpen(false);
        onClose();
      }}
      title="Quitter sans enregistrer ?"
      description="Les modifications apportées à cette invitation seront perdues."
      confirmLabel="Quitter sans enregistrer"
      cancelLabel="Continuer la rédaction"
      tone="danger"
    />

    {selectedGraphicTemplate && (
      <TemplatePreviewModal
        open={previewGraphicModalOpen}
        onClose={() => setPreviewGraphicModalOpen(false)}
        template={{
          id: selectedGraphicTemplate.id,
          name: selectedGraphicTemplate.name,
          content: selectedGraphicTemplate.content,
          createdAt: '',
        }}
      />
    )}
  </>
  );
}
