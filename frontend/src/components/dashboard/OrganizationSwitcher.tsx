'use client';

import { useState } from 'react';
import { Building2, Loader2 } from '@/components/icons';
import { useAuth } from '@/context/AuthContext';
import { orgRoleLabel } from '@/lib/adminRoles';
import { cn } from '@/lib/cn';

/**
 * Sélecteur d'organisation (multi-organisation) : visible seulement quand le compte
 * appartient à plus d'une organisation.
 */
export default function OrganizationSwitcher({ className }: { className?: string }) {
  const { organizations, tenant, switchOrganization } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (organizations.length < 2 || !tenant) return null;

  const onChange = async (tenantId: string) => {
    if (!tenantId || tenantId === tenant.id) return;
    setBusy(true);
    setError(null);
    try {
      await switchOrganization(tenantId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Changement impossible.');
      setBusy(false);
    }
  };

  return (
    <div className={cn('space-y-1', className)}>
      <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Building2 className="h-3.5 w-3.5" aria-hidden />}
        Organisation
      </label>
      <select
        value={tenant.id}
        disabled={busy}
        onChange={(e) => void onChange(e.target.value)}
        className="w-full min-h-10 rounded-lg border border-border bg-surface px-2.5 text-sm font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        aria-label="Changer d’organisation"
      >
        {organizations.map((org) => (
          <option key={org.tenantId} value={org.tenantId}>
            {org.name}{orgRoleLabel(org.orgRole, org.isOwner) ? ` · ${orgRoleLabel(org.orgRole, org.isOwner)}` : ''}
          </option>
        ))}
      </select>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
