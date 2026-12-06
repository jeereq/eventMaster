/**
 * Multi-organisation : quand un compte existant peut-il rejoindre une autre organisation ?
 */
export function membershipAddError(params: {
  role: string;
  homeTenantId: string | null;
  alreadyMember: boolean;
  targetTenantId: string;
}): string | null {
  if (params.role !== 'USER') {
    return 'Ce compte est un compte EventMaster (administration ou commercial) : il ne peut pas rejoindre une organisation.';
  }
  if (params.homeTenantId === params.targetTenantId || params.alreadyMember) {
    return 'Cette personne fait déjà partie de votre organisation.';
  }
  return null;
}
