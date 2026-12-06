import { Router } from 'express';
import { requireAuth, requireActiveLicense } from '../middleware/auth';
import {
  getTeamMembers,
  createTeamMember,
  updateTeamMember,
  deleteTeamMember,
  resendTeamMemberVerification,
  getOrgNotificationSettings,
  updateOrgNotificationSettings,
  requestOwnershipTransfer,
  confirmOwnershipTransfer,
  cancelOwnershipTransfer,
} from '../controllers/teamController';

const router = Router();

router.use(requireAuth);
router.use(requireActiveLicense);

router.get('/', getTeamMembers);
router.post('/', createTeamMember);
router.get('/notification-settings', getOrgNotificationSettings);
router.put('/notification-settings', updateOrgNotificationSettings);
// Transfert de propriété : demande (code envoyé au propriétaire), confirmation, annulation.
router.post('/transfer-ownership', requestOwnershipTransfer);
router.post('/transfer-ownership/confirm', confirmOwnershipTransfer);
router.delete('/transfer-ownership', cancelOwnershipTransfer);
router.post('/:id/resend-verification', resendTeamMemberVerification);
router.put('/:id', updateTeamMember);
router.delete('/:id', deleteTeamMember);

export default router;
