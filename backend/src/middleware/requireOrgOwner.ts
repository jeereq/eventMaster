import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './auth';
import { assertCanViewBilling } from '../services/permissionsService';

export const ORG_OWNER_ONLY_ERROR =
  'Seul le propriétaire de l’organisation peut gérer l’abonnement et les paiements.';

/**
 * Réserve une route au propriétaire de l'organisation (droit « facturation »).
 * Une session support (impersonation par un Super Admin) passe.
 */
export async function requireOrgOwner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const userId = req.user?.id;
  const tenantId = req.user?.tenantId;
  if (!userId || !tenantId) {
    return res.status(403).json({ error: 'Organisation non identifiée.' });
  }
  if (req.user?.impersonatedBy) return next();
  try {
    if (!(await assertCanViewBilling(userId, tenantId))) {
      return res.status(403).json({ error: ORG_OWNER_ONLY_ERROR });
    }
    return next();
  } catch (error) {
    console.error('[requireOrgOwner]', error);
    return res.status(500).json({ error: 'Impossible de vérifier vos droits.' });
  }
}
