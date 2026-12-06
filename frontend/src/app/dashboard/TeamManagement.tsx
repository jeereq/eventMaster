'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { Users, UserPlus, Trash2, Pencil, MoreHorizontal, Crown } from '@/components/icons';
import {
  SkeletonList, PhoneInput, OverflowMenu,
  Button, Modal, EmptyState, Alert, Input, Pagination, paginateItems, usePageSize,
  ConfirmDialog, PageHeader,
} from '@/components/ui';
import { SEGMENTED_TRACK, segmentedItem } from '@/components/ui/segmented';
import { cn } from '@/lib/cn';
import UserAvatar from '@/components/UserAvatar';
import { DEFAULT_PHONE_COUNTRY_CODE, composeE164 } from '@/lib/phone';
import { getQuotaActionMessage, QUOTA_GUIDES } from '@/lib/planAccess';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import {
  allowsAuthOtpChoice,
  authOtpMethodOptions,
  defaultAuthOtpMethod,
  phoneFieldLabel,
  phoneFieldHint,
  type AuthOtpMethod,
} from '@/lib/authOtpChannels';

interface TeamMember {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  phoneCountryCode?: string | null;
  orgRole: 'MANAGER' | 'PROTOCOL' | 'COMMERCIAL' | null;
  orgRoleLabel: string;
  referralCode?: string | null;
  commissionRate?: number | null;
  renewalCommissionRate?: number | null;
  isEmailVerified: boolean;
  /** Invité par lien, mot de passe pas encore choisi. */
  invitedAt?: string | null;
  createdAt: string;
  isOwner: boolean;
}

const orgRoleLabels: Record<string, string> = {
  OWNER: 'Propriétaire',
  MANAGER: 'Manager organisation',
  PROTOCOL: 'Protocole organisation',
  COMMERCIAL: 'Commercial organisation',
};

const ROLE_OPTIONS = [
  {
    id: 'MANAGER' as const,
    label: 'Manager',
    description: 'Gère salles, équipe et événements. Inclus dans les jetons IA de l’organisation.',
  },
  {
    id: 'PROTOCOL' as const,
    label: 'Protocole',
    description: 'Accueil, check-in et suivi invités. Reçoit 4 jetons IA à la création.',
  },
  {
    id: 'COMMERCIAL' as const,
    label: 'Commercial',
    description: 'Apporte des clients et suit ses commissions.',
    requiresCommercial: true,
  },
];

const OTP_CHOICES: { id: AuthOtpMethod; label: string }[] = [
  { id: 'EMAIL', label: 'E-mail' },
  { id: 'WHATSAPP', label: 'WhatsApp' },
  { id: 'SMS', label: 'SMS' },
];

/**
 * Colonnes d'une ligne en liste large : personne, rôle, détails, date, actions.
 * La largeur mesurée est celle de la section, pas de l'écran, car la barre latérale prend de la place.
 * Toutes les lignes partagent la même grille pour que les deux listes restent alignées ;
 * la colonne d'actions s'élargit seulement s'il y a un code à renvoyer.
 */
const ROW_GRID = '@4xl:grid-cols-[minmax(0,1fr)_7rem_minmax(0,12rem)_9rem_2.75rem]';
const ROW_GRID_WITH_RESEND = '@4xl:grid-cols-[minmax(0,1fr)_7rem_minmax(0,12rem)_9rem_12rem]';

const iconActionClass =
  'inline-flex items-center justify-center min-h-11 min-w-11 p-2 text-muted hover:text-foreground hover:bg-surface-muted rounded-[var(--radius-button)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

const dayFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDay = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dayFormatter.format(d);
};

export default function TeamManagement() {
  const { user, tenant, planQuota, planFeatures, planName, refreshProfile } = useAuth();
  /** Nom commercial du forfait (base) ; l'identifiant brut seulement si le nom n'est pas chargé. */
  const planLabel = planName || tenant?.plan || null;
  const { site } = usePlatformSite();
  const authChannels = site.authOtpChannels;
  const canChooseOtpChannel = allowsAuthOtpChoice(authChannels);
  const [membersPage, setMembersPage] = useState(1);
  const [membersPageSize, setMembersPageSize] = usePageSize('org-team', 10);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [canManageTeam, setCanManageTeam] = useState(false);
  const [defaultCommissionRate, setDefaultCommissionRate] = useState(0.3);
  const [defaultRenewalCommissionRate, setDefaultRenewalCommissionRate] = useState(0.2);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [phoneNational, setPhoneNational] = useState('');
  const [password, setPassword] = useState('');
  const [orgRole, setOrgRole] = useState<'MANAGER' | 'PROTOCOL' | 'COMMERCIAL'>('MANAGER');
  const [commissionRate, setCommissionRate] = useState('30');
  const [renewalCommissionRate, setRenewalCommissionRate] = useState('20');
  const [verificationMethod, setVerificationMethod] = useState<AuthOtpMethod>(defaultAuthOtpMethod(authChannels));
  /** Membre ouvert dans le panneau latéral « Modifier ». */
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editRole, setEditRole] = useState<TeamMember['orgRole']>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  /** Membre dont le retrait attend la confirmation. */
  const [memberToRemove, setMemberToRemove] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [editCommissionValue, setEditCommissionValue] = useState('');
  const [editRenewalCommissionValue, setEditRenewalCommissionValue] = useState('');
  const [resendingId, setResendingId] = useState<string | null>(null);
  /** Par défaut, le membre reçoit un lien et choisit lui-même son mot de passe. */
  const [setPasswordMyself, setSetPasswordMyself] = useState(false);
  const [transferTarget, setTransferTarget] = useState<TeamMember | null>(null);
  const [transferStep, setTransferStep] = useState<'confirm' | 'code'>('confirm');
  const [transferCode, setTransferCode] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [transferInfo, setTransferInfo] = useState('');

  useEffect(() => {
    setVerificationMethod(defaultAuthOtpMethod(authChannels));
  }, [authChannels]);

  const hasCommercialNetwork = planFeatures?.commercialNetwork === true;

  const managerCount = members.filter((m) => m.orgRole === 'MANAGER' || m.isOwner).length;
  /** Le propriétaire gère les managers et peut transférer la propriété. */
  const viewerIsOwner = members.some((m) => m.isOwner && m.id === user?.id);
  const maxManagers = planQuota?.limits.maxOrgManagers ?? null;
  const managersAtLimit = maxManagers !== null && maxManagers < 9999 && managerCount >= maxManagers;
  const pendingCount = members.filter((m) => !m.isEmailVerified && !m.isOwner).length;

  const loadTeam = async () => {
    setLoading(true);
    try {
      const data = await api.get('/team');
      setMembers(data.members || []);
      setCanManageTeam(Boolean(data.access?.canManageTeam ?? data.isManager));
      if (data.orgCommercialSettings?.defaultCommissionRate != null) {
        setDefaultCommissionRate(data.orgCommercialSettings.defaultCommissionRate);
      }
      if (data.orgCommercialSettings?.defaultRenewalCommissionRate != null) {
        setDefaultRenewalCommissionRate(data.orgCommercialSettings.defaultRenewalCommissionRate);
      }
    } catch (err: any) {
      setError(err.message || 'Impossible de charger l\'équipe.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'USER' && tenant) {
      loadTeam();
    }
  }, [user, tenant]);

  const resetForm = () => {
    setName('');
    setEmail('');
    setPhoneCountryCode(DEFAULT_PHONE_COUNTRY_CODE);
    setPhoneNational('');
    setPassword('');
    setSetPasswordMyself(false);
    setOrgRole(managersAtLimit || !viewerIsOwner ? 'PROTOCOL' : 'MANAGER');
    setCommissionRate(String(Math.round(defaultCommissionRate * 100)));
    setRenewalCommissionRate(String(Math.round(defaultRenewalCommissionRate * 100)));
    setVerificationMethod('EMAIL');
  };

  const openForm = () => {
    resetForm();
    setError('');
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    resetForm();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    if ((verificationMethod === 'WHATSAPP' || verificationMethod === 'SMS') && !phoneNational.trim()) {
      setError(`Le téléphone est obligatoire pour envoyer le code OTP par ${verificationMethod === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}.`);
      setSubmitting(false);
      return;
    }
    if (orgRole === 'MANAGER' && managersAtLimit) {
      setError(getQuotaActionMessage('orgManagers', planQuota, planLabel));
      setSubmitting(false);
      return;
    }
    try {
      const e164 = composeE164(phoneCountryCode, phoneNational) || undefined;
      const payload: Record<string, unknown> = {
        name,
        email,
        ...(setPasswordMyself ? { password } : {}),
        phone: e164,
        phoneCountryCode,
        nationalNumber: phoneNational,
        orgRole,
        verificationMethod,
      };
      if (orgRole === 'COMMERCIAL') {
        payload.commissionRate = parseFloat(commissionRate) / 100;
        payload.renewalCommissionRate = parseFloat(renewalCommissionRate) / 100;
      }
      const data = await api.post('/team', payload);
      setSuccess(data.message || 'Utilisateur créé.');
      closeForm();
      await loadTeam();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la création.');
    } finally {
      setSubmitting(false);
    }
  };

  const memberName = (member: TeamMember) => member.name || member.email;

  /** Panneau latéral : la liste reste visible, l'édition (rôle, commission) prend quelques secondes. */
  const openEdit = (member: TeamMember) => {
    setEditingMember(member);
    setEditRole(member.orgRole);
    setEditCommissionValue(String(Math.round((member.commissionRate ?? defaultCommissionRate) * 100)));
    setEditRenewalCommissionValue(String(Math.round((member.renewalCommissionRate ?? defaultRenewalCommissionRate) * 100)));
    setEditError('');
  };

  const handleSaveEdit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!editingMember) return;
    setEditSaving(true);
    setEditError('');
    try {
      if (editRole && editRole !== editingMember.orgRole) {
        await api.put(`/team/${editingMember.id}`, { orgRole: editRole });
      }
      if (editingMember.orgRole === 'COMMERCIAL') {
        await api.put(`/team/${editingMember.id}/commission`, {
          commissionRate: parseFloat(editCommissionValue) / 100,
          renewalCommissionRate: parseFloat(editRenewalCommissionValue) / 100,
        });
      }
      setSuccess(`${memberName(editingMember)} : modifications enregistrées.`);
      setEditingMember(null);
      await loadTeam();
    } catch (err: any) {
      setEditError(err.message || 'Enregistrement impossible.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleResendOtp = async (member: TeamMember) => {
    setResendingId(member.id);
    setError('');
    setSuccess('');
    try {
      const data = await api.post(`/team/${member.id}/resend-verification`);
      setSuccess(data.message || (member.invitedAt ? 'Invitation renvoyée.' : 'Code OTP renvoyé.'));
    } catch (err: any) {
      setError(err.message || 'Impossible de renvoyer le code OTP.');
    } finally {
      setResendingId(null);
    }
  };

  const openTransfer = (member: TeamMember) => {
    setTransferTarget(member);
    setTransferStep('confirm');
    setTransferCode('');
    setTransferError('');
    setTransferInfo('');
  };

  const closeTransfer = () => {
    if (transferBusy) return;
    if (transferStep === 'code') {
      void api.delete('/team/transfer-ownership').catch(() => undefined);
    }
    setTransferTarget(null);
  };

  /** Étape 1 : un code est envoyé au propriétaire pour confirmer que c'est bien lui. */
  const handleRequestTransfer = async () => {
    if (!transferTarget) return;
    setTransferBusy(true);
    setTransferError('');
    try {
      const data = await api.post('/team/transfer-ownership', { memberId: transferTarget.id });
      setTransferInfo(data.message || 'Un code de confirmation vous a été envoyé.');
      setTransferStep('code');
    } catch (err: any) {
      setTransferError(err.message || 'Impossible de lancer le transfert.');
    } finally {
      setTransferBusy(false);
    }
  };

  /** Étape 2 : le code confirme le transfert ; la session est rafraîchie (on devient manager). */
  const handleConfirmTransfer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!transferTarget) return;
    setTransferBusy(true);
    setTransferError('');
    try {
      const data = await api.post('/team/transfer-ownership/confirm', { code: transferCode.trim() });
      setSuccess(data.message || 'Propriété transférée.');
      setTransferTarget(null);
      await refreshProfile().catch(() => undefined);
      await loadTeam();
    } catch (err: any) {
      setTransferError(err.message || 'Code incorrect.');
    } finally {
      setTransferBusy(false);
    }
  };

  /** Le retrait supprime le compte du membre : il passe toujours par une confirmation nommée. */
  const handleConfirmRemove = async () => {
    if (!memberToRemove || memberToRemove.isOwner) return;
    setRemoving(true);
    try {
      await api.delete(`/team/${memberToRemove.id}`);
      setSuccess(`${memberName(memberToRemove)} a été retiré de l’équipe.`);
      setMemberToRemove(null);
      await loadTeam();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la suppression.');
      setMemberToRemove(null);
    } finally {
      setRemoving(false);
    }
  };

  if (user?.role !== 'USER' || !tenant) return null;

  const visibleRoles = ROLE_OPTIONS.filter((r) => !r.requiresCommercial || hasCommercialNetwork);

  const roleName = (member: TeamMember) =>
    member.isOwner
      ? 'Propriétaire'
      : ROLE_OPTIONS.find((r) => r.id === member.orgRole)?.label
        ?? orgRoleLabels[member.orgRoleLabel]
        ?? member.orgRoleLabel;

  const rateSummary = (member: TeamMember) =>
    `${Math.round((member.commissionRate ?? defaultCommissionRate) * 100)} % puis ${Math.round((member.renewalCommissionRate ?? defaultRenewalCommissionRate) * 100)} %`;

  const isPending = (member: TeamMember) => (!member.isEmailVerified || Boolean(member.invitedAt)) && !member.isOwner;
  const activeMembers = members.filter((m) => !isPending(m));
  const pendingMembers = members.filter(isPending);
  const pagedMembers = paginateItems(activeMembers, membersPage, membersPageSize);
  const managersLimited = maxManagers !== null && maxManagers < 9999;
  const rowGrid = pendingMembers.length > 0 && canManageTeam ? ROW_GRID_WITH_RESEND : ROW_GRID;

  /** Téléphone, code et commission : ce qui distingue la personne, sans pastille ni icône. */
  const memberDetails = (member: TeamMember) => {
    const parts: React.ReactNode[] = [];
    if (member.phone) {
      parts.push(
        <a key="phone" href={`tel:${member.phone}`} className="tabular-nums hover:text-foreground">
          {member.phone}
        </a>,
      );
    }
    if (member.orgRole === 'COMMERCIAL') {
      if (member.referralCode) parts.push(<span key="code">Code {member.referralCode}</span>);
      parts.push(<span key="rate" className="tabular-nums">{rateSummary(member)}</span>);
    }
    return parts;
  };

  const withDots = (parts: React.ReactNode[]) =>
    parts.map((part, i) => (
      <React.Fragment key={i}>
        {i > 0 ? <span aria-hidden> · </span> : null}
        {part}
      </React.Fragment>
    ));

  const renderRow = (member: TeamMember) => {
    const pending = isPending(member);
    const details = memberDetails(member);
    const dateLabel = `${pending ? 'Invité le' : 'Depuis le'} ${formatDay(member.createdAt)}`;
    // Un manager ne gère que le protocole ; les managers relèvent du propriétaire.
    const canEdit = canManageTeam && !member.isOwner && (viewerIsOwner || member.orgRole !== 'MANAGER');
    const canReceiveOwnership = viewerIsOwner && !pending && member.orgRole === 'MANAGER' && member.id !== user?.id;

    return (
      <li
        key={member.id}
        className={cn(
          'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3.5',
          rowGrid,
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar name={member.name || member.email} className="h-9 w-9" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {member.name || 'Sans nom'}
              {member.id === user?.id ? <span className="font-normal text-muted"> · vous</span> : null}
            </p>
            <a
              href={`mailto:${member.email}`}
              className="block truncate text-sm text-muted hover:text-foreground"
            >
              {member.email}
            </a>
            <p className="mt-0.5 text-xs text-muted @4xl:hidden">
              {withDots([roleName(member), ...details, dateLabel])}
            </p>
          </div>
        </div>

        <p className="hidden text-sm text-foreground @4xl:block">{roleName(member)}</p>
        <p className="hidden min-w-0 truncate text-sm text-muted @4xl:block">
          {details.length ? withDots(details) : null}
        </p>
        <p className="hidden text-sm text-muted @4xl:block">{dateLabel}</p>

        <div
          className={cn(
            'flex items-center justify-end gap-1',
            /* Liste étroite : le renvoi du code passe sous le nom, qui garde toute la largeur. */
            pending && canManageTeam && 'col-span-full justify-between pl-9 @md:col-span-1 @md:justify-end @md:pl-0',
          )}
        >
          {pending && canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => handleResendOtp(member)}
              loading={resendingId === member.id}
              className="whitespace-nowrap text-foreground"
            >
              {member.invitedAt ? 'Renvoyer l’invitation' : 'Renvoyer le code'}
            </Button>
          ) : null}
          {canEdit ? (
            <OverflowMenu
              align="right"
              triggerLabel={`Actions pour ${memberName(member)}`}
              triggerClassName={iconActionClass}
              trigger={<MoreHorizontal className="h-5 w-5" aria-hidden />}
              items={[
                { id: 'edit', label: 'Modifier', icon: Pencil, onSelect: () => openEdit(member) },
                ...(canReceiveOwnership
                  ? [{ id: 'transfer', label: 'Transférer la propriété', icon: Crown, onSelect: () => openTransfer(member) }]
                  : []),
                {
                  id: 'remove',
                  label: pending ? 'Annuler l’invitation' : 'Retirer de l’équipe',
                  icon: Trash2,
                  danger: true,
                  separatorBefore: true,
                  onSelect: () => setMemberToRemove(member),
                },
              ]}
            />
          ) : (
            <span className="hidden w-11 @4xl:block" aria-hidden />
          )}
        </div>
      </li>
    );
  };

  const choiceClass = (selected: boolean, blocked = false) =>
    cn(
      'flex items-start gap-3 py-1.5',
      selected ? 'text-foreground' : 'text-muted',
      blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
    );

  return (
    <div className="space-y-8">
      <PageHeader
        note={
          members.length > 0 ? (
            <span className="tabular-nums">
              {members.length} {members.length > 1 ? 'personnes' : 'personne'}
              {managersLimited ? (
                <>
                  {' · '}
                  {managerCount} {managerCount > 1 ? 'managers' : 'manager'} sur {maxManagers} inclus
                  {managersAtLimit ? (
                    <>
                      {' · '}
                      <Link href={QUOTA_GUIDES.orgManagers.href} className="font-medium text-primary hover:underline">
                        Changer de forfait
                      </Link>
                    </>
                  ) : null}
                </>
              ) : null}
            </span>
          ) : undefined
        }
        action={
          canManageTeam ? (
            <Button type="button" onClick={openForm} leftIcon={<UserPlus className="w-4 h-4" />}>
              Ajouter un membre
            </Button>
          ) : undefined
        }
      />

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {loading ? (
        <SkeletonList count={3} />
      ) : members.length === 0 ? (
        <EmptyState illustration="guests"
          icon={<Users className="w-5 h-5" />}
          title="Aucun membre pour l’instant"
          action={
            canManageTeam ? (
              <Button type="button" size="sm" variant="secondary" onClick={openForm} leftIcon={<UserPlus className="w-4 h-4" />}>
                Ajouter un membre
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {pendingMembers.length > 0 && (
            <section aria-labelledby="team-pending-title" className="@container">
              <h2 id="team-pending-title" className="text-sm font-semibold text-foreground">
                Invitations en attente <span className="font-normal text-muted tabular-nums">{pendingMembers.length}</span>
              </h2>
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {pendingMembers.map(renderRow)}
              </ul>
            </section>
          )}

          <section aria-labelledby="team-members-title" className="@container">
            <h2 id="team-members-title" className="text-sm font-semibold text-foreground">
              Membres <span className="font-normal text-muted tabular-nums">{activeMembers.length}</span>
            </h2>
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {pagedMembers.map(renderRow)}
            </ul>
            <Pagination
              className="mt-3"
              page={membersPage}
              pageSize={membersPageSize}
              total={activeMembers.length}
              onPageChange={setMembersPage}
              onPageSizeChange={setMembersPageSize}
              itemLabel="membres"
            />
          </section>
        </>
      )}

      {hasCommercialNetwork && canManageTeam && (
        <section aria-labelledby="team-commission-title" className="space-y-3">
          <div>
            <h2 id="team-commission-title" className="text-sm font-semibold text-foreground">
              Commission par défaut des commerciaux
            </h2>
            <p className="text-sm text-muted">Appliquée aux commerciaux qui n’ont pas leur propre taux.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">1er paiement (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(defaultCommissionRate * 100)}
                onChange={(e) => setDefaultCommissionRate(parseFloat(e.target.value) / 100 || 0)}
                className="min-h-11 w-24 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Paiements suivants (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(defaultRenewalCommissionRate * 100)}
                onChange={(e) => setDefaultRenewalCommissionRate(parseFloat(e.target.value) / 100 || 0)}
                className="min-h-11 w-24 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm tabular-nums"
              />
            </label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={async () => {
                try {
                  await api.put('/team/commercial-settings', {
                    defaultCommissionRate,
                    defaultRenewalCommissionRate,
                  });
                  setSuccess('Commissions par défaut enregistrées.');
                  await loadTeam();
                } catch (err: any) {
                  setError(err.message || 'Erreur lors de la mise à jour.');
                }
              }}
            >
              Enregistrer
            </Button>
          </div>
        </section>
      )}

      <Modal
        open={showForm && canManageTeam}
        onClose={closeForm}
        title="Ajouter un membre"
        description={setPasswordMyself ? 'Un code de validation lui sera envoyé.' : 'Il recevra un lien pour choisir lui-même son mot de passe.'}
        size="lg"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={closeForm}>
              Annuler
            </Button>
            <Button
              type="submit"
              form="team-create-form"
              size="sm"
              loading={submitting}
              disabled={orgRole === 'MANAGER' && managersAtLimit}
            >
              {setPasswordMyself ? 'Créer le compte' : 'Envoyer l’invitation'}
            </Button>
          </div>
        }
      >
        <form id="team-create-form" onSubmit={handleCreate} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Nom complet" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Prénom Nom" />
            <Input label="E-mail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <PhoneInput
              label={
                verificationMethod === 'EMAIL'
                  ? 'Téléphone (optionnel)'
                  : phoneFieldLabel(authChannels, verificationMethod)
              }
              countryCode={phoneCountryCode}
              national={phoneNational}
              onCountryCodeChange={setPhoneCountryCode}
              onNationalChange={setPhoneNational}
              required={verificationMethod === 'WHATSAPP' || verificationMethod === 'SMS'}
              hint={phoneFieldHint(authChannels, verificationMethod)}
            />
            {setPasswordMyself ? (
              <Input label="Mot de passe temporaire" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} hint="Minimum 8 caractères. Communiquez-le vous-même au membre." />
            ) : null}
          </div>
          <label className="flex items-start gap-3 text-sm text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={setPasswordMyself}
              onChange={(e) => setSetPasswordMyself(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span>
              Définir moi-même un mot de passe temporaire
              <span className="block text-xs">Par défaut, le membre reçoit un lien et choisit son mot de passe : personne d’autre ne le connaît.</span>
            </span>
          </label>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-foreground">Rôle</legend>
            {visibleRoles.map((role) => {
              const ownerOnly = role.id === 'MANAGER' && !viewerIsOwner;
              const blocked = role.id === 'MANAGER' && (managersAtLimit || ownerOnly);
              return (
                <label key={role.id} className={choiceClass(orgRole === role.id, blocked)}>
                  <input
                    type="radio"
                    name="team-create-role"
                    value={role.id}
                    checked={orgRole === role.id}
                    disabled={blocked}
                    onChange={() => setOrgRole(role.id)}
                    className="mt-1 h-4 w-4 accent-primary"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{role.label}</span>
                    <span className="block text-sm text-muted">
                      {ownerOnly ? (
                        'Seul le propriétaire peut ajouter un manager.'
                      ) : blocked ? (
                        <>
                          {managerCount} sur {maxManagers} déjà utilisé{managerCount > 1 ? 's' : ''} ·{' '}
                          <Link href={QUOTA_GUIDES.orgManagers.href} className="font-medium text-primary hover:underline">
                            Changer de forfait
                          </Link>
                        </>
                      ) : role.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          {orgRole === 'COMMERCIAL' && (
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="1er paiement (%)"
                type="number"
                min={0}
                max={100}
                value={commissionRate}
                onChange={(e) => setCommissionRate(e.target.value)}
              />
              <Input
                label="Paiements suivants (%)"
                type="number"
                min={0}
                max={100}
                value={renewalCommissionRate}
                onChange={(e) => setRenewalCommissionRate(e.target.value)}
              />
            </div>
          )}


          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">Envoyer le code par</p>
            {canChooseOtpChannel ? (
              <div className={cn('inline-flex flex-wrap', SEGMENTED_TRACK)} role="radiogroup" aria-label="Canal du code de validation">
                {OTP_CHOICES.filter((choice) => authOtpMethodOptions(authChannels).includes(choice.id)).map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    role="radio"
                    aria-checked={verificationMethod === choice.id}
                    onClick={() => setVerificationMethod(choice.id)}
                    className={segmentedItem(verificationMethod === choice.id)}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {verificationMethod === 'WHATSAPP' ? 'WhatsApp' : verificationMethod === 'SMS' ? 'SMS' : 'E-mail'} (réglage de la plateforme)
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* Modifier un membre : panneau latéral, la liste de l'équipe reste visible. */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => (editSaving ? undefined : setEditingMember(null))}
        placement="right"
        title={editingMember ? `Modifier ${memberName(editingMember)}` : undefined}
        description={editingMember && editingMember.name ? editingMember.email : undefined}
        dismissible={!editSaving}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setEditingMember(null)} disabled={editSaving}>
              Annuler
            </Button>
            <Button type="submit" form="team-member-edit-form" loading={editSaving}>
              Enregistrer
            </Button>
          </>
        }
      >
        {editingMember ? (
          <form id="team-member-edit-form" onSubmit={handleSaveEdit} className="space-y-6">
            {editError ? <Alert variant="error">{editError}</Alert> : null}

            {editingMember.orgRole === 'COMMERCIAL' ? (
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold text-foreground">Commission</legend>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Premier paiement (%)"
                    type="number"
                    min={0}
                    max={100}
                    value={editCommissionValue}
                    onChange={(e) => setEditCommissionValue(e.target.value)}
                  />
                  <Input
                    label="Paiements suivants (%)"
                    type="number"
                    min={0}
                    max={100}
                    value={editRenewalCommissionValue}
                    onChange={(e) => setEditRenewalCommissionValue(e.target.value)}
                  />
                </div>
              </fieldset>
            ) : (
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-foreground">Rôle</legend>
                {visibleRoles
                  .filter((role) => role.id !== 'COMMERCIAL')
                  .map((role) => {
                    const current = editingMember.orgRole === role.id;
                    const blocked = !current && role.id === 'MANAGER' && managersAtLimit;
                    return (
                      <label key={role.id} className={choiceClass(editRole === role.id, blocked)}>
                        <input
                          type="radio"
                          name="team-member-role"
                          value={role.id}
                          checked={editRole === role.id}
                          disabled={blocked}
                          onChange={() => setEditRole(role.id)}
                          className="mt-1 h-4 w-4 accent-primary"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground">{role.label}</span>
                          <span className="block text-sm text-muted">
                            {blocked ? 'Quota de managers atteint pour ce forfait.' : role.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
              </fieldset>
            )}
          </form>
        ) : null}
      </Modal>

      {/* Retrait : confirmation qui nomme la personne ; Annuler a le focus, Échap annule. */}
      <Modal
        open={Boolean(transferTarget)}
        onClose={closeTransfer}
        title={transferTarget ? `Transférer la propriété à ${memberName(transferTarget)} ?` : ''}
        description={
          transferStep === 'confirm'
            ? 'Cette personne gérera l’abonnement, la facturation, le numéro de reversement et l’équipe. Vous resterez manager.'
            : transferInfo
        }
        size="sm"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={closeTransfer} disabled={transferBusy}>
              Annuler
            </Button>
            {transferStep === 'confirm' ? (
              <Button type="button" size="sm" loading={transferBusy} onClick={handleRequestTransfer}>
                Recevoir le code
              </Button>
            ) : (
              <Button type="submit" form="team-transfer-form" size="sm" loading={transferBusy} disabled={transferCode.trim().length < 6}>
                Confirmer le transfert
              </Button>
            )}
          </div>
        }
      >
        {transferError ? <Alert variant="error" className="mb-4">{transferError}</Alert> : null}
        {transferStep === 'code' ? (
          <form id="team-transfer-form" onSubmit={handleConfirmTransfer}>
            <Input
              label="Code de confirmation"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={transferCode}
              onChange={(e) => setTransferCode(e.target.value.replace(/\D/g, ''))}
              hint="Valable 15 minutes."
            />
          </form>
        ) : (
          <p className="text-sm text-muted">Pour confirmer, nous vous enverrons un code sur votre canal habituel.</p>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        onClose={() => (removing ? undefined : setMemberToRemove(null))}
        onConfirm={handleConfirmRemove}
        loading={removing}
        tone="danger"
        title={memberToRemove ? `Retirer ${memberName(memberToRemove)} de l’équipe ?` : ''}
        description={
          memberToRemove
            ? `Le compte ${memberToRemove.email} sera supprimé : cette personne ne pourra plus se connecter. Cette action est définitive.`
            : ''
        }
        confirmLabel="Retirer de l’équipe"
        cancelLabel="Annuler"
      />
    </div>
  );
}
