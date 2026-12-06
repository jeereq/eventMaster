import { Router } from 'express';
import { register, login, verifyEmail, verifyOtp, resendOtp, getProfile, refreshSession, updateProfile, forgotPassword, resetPassword, listOrganizations, switchOrganization, leaveOrganization } from '../controllers/authController';
import { requireAuth } from '../middleware/auth';
import { acceptUserLegalHandler, getUserLegalStatusHandler } from '../controllers/legalController';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/verify-otp', verifyOtp);
router.post('/resend-otp', resendOtp);
router.get('/verify-email', verifyEmail);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.get('/legal-status', requireAuth, getUserLegalStatusHandler);
router.post('/legal-accept', requireAuth, acceptUserLegalHandler);
router.get('/profile', requireAuth, getProfile);
router.post('/refresh', requireAuth, refreshSession);
router.put('/profile', requireAuth, updateProfile);
router.get('/organizations', requireAuth, listOrganizations);
router.post('/switch-organization', requireAuth, switchOrganization);
router.delete('/organizations/:tenantId', requireAuth, leaveOrganization);

export default router;
