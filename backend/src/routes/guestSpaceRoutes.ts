import { Router } from 'express';
import { listGuestSpaceInvitations, requestGuestSpaceCode, verifyGuestSpaceCode } from '../controllers/guestSpaceController';

/** Espace invité : connexion par code sur le numéro, puis liste des invitations et billets. */
const router = Router();

router.post('/code', requestGuestSpaceCode);
router.post('/verify', verifyGuestSpaceCode);
router.get('/invitations', listGuestSpaceInvitations);

export default router;
