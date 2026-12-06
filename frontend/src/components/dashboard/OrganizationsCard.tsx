'use client';

import { useState } from 'react';
import { Building2, Loader2, LogOut } from '@/components/icons';
import { useAuth } from '@/context/AuthContext';
import { orgRoleLabel } from '@/lib/adminRoles';
import { Button, ConfirmDialog } from '@/components/ui';

/** Profil : organisations du compte, bascule et départ d'une organisation secondaire. */
export default function OrganizationsCard() {
  const { organizations, tenant, switchOrganization, leaveOrganization } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ tenantId: string; name: string } | null>(null);

  if (organizations.length < 2) return null;

  const run = async (tenantId: string, action: () => Promise<void>) => {
    setBusyId(tenantId);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-surface border border-border rounded-[var(--radius-card)] p-5 space-y-3">
      <h2 className="text-sm font-semibold text-foreground flex items-center gap-2 pb-3 border-b border-border">
        <Building2 className="w-4 h-4 text-primary" />
        Mes organisations
      </h2>
      <p className="text-xs text-muted">
        Votre compte appartient à plusieurs organisations. Passez de l’une à l’autre sans vous déconnecter.
      </p>
      <ul className="space-y-2">
        {organizations.map((org) => {
          const active = org.tenantId === tenant?.id;
          const role = orgRoleLabel(org.orgRole, org.isOwner);
          return (
            <li key={org.tenantId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{org.name}</p>
                <p className="text-xs text-muted">
                  {[role, org.isHome ? 'Organisation d’origine' : null, active ? 'Active' : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {busyId === org.tenantId ? <Loader2 className="h-4 w-4 animate-spin text-muted" aria-hidden /> : null}
                {!active ? (
                  <Button type="button" size="sm" variant="secondary" disabled={Boolean(busyId)} onClick={() => void run(org.tenantId, () => switchOrganization(org.tenantId))}>
                    Ouvrir
                  </Button>
                ) : null}
                {!org.isHome && !org.isOwner ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={Boolean(busyId)}
                    onClick={() => setLeaving({ tenantId: org.tenantId, name: org.name })}
                  >
                    <LogOut className="h-4 w-4" aria-hidden />
                    Quitter
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
      {leaving ? (
        <ConfirmDialog
          open
          onClose={() => setLeaving(null)}
          onConfirm={async () => {
            const target = leaving;
            setLeaving(null);
            await run(target.tenantId, () => leaveOrganization(target.tenantId));
          }}
          title={`Quitter « ${leaving.name} » ?`}
          description="Vous perdrez l’accès à ses événements et à ses salles. Un responsable de l’organisation pourra vous réinviter."
          confirmLabel="Quitter"
          cancelLabel="Annuler"
          tone="danger"
        />
      ) : null}
    </div>
  );
}
