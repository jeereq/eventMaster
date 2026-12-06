import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/security';
import { sendAccountMessage } from './accountMessageService';
import type { VerificationMethod } from './otpService';
import { TEAM_INVITE_PURPOSE, TEAM_INVITE_TTL } from './teamAccountPolicy';

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

/** Lien d'invitation : le membre choisit son mot de passe sur la page « nouveau mot de passe ». */
export function buildTeamInviteLink(user: { id: string; tokenVersion: number }): string {
  const token = jwt.sign(
    { userId: user.id, purpose: TEAM_INVITE_PURPOSE, tv: user.tokenVersion },
    getJwtSecret(),
    { expiresIn: TEAM_INVITE_TTL as jwt.SignOptions['expiresIn'] },
  );
  return `${FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}&invite=1`;
}

export async function sendTeamInvitation(params: {
  user: { id: string; tokenVersion: number; name: string | null; email: string; phone: string | null };
  method: VerificationMethod;
  orgName: string;
  roleLabel: string;
}): Promise<{ sentVia: VerificationMethod }> {
  const link = buildTeamInviteLink(params.user);
  const name = params.user.name || 'Bonjour';
  return sendAccountMessage({
    to: { name, email: params.user.email, phone: params.user.phone },
    method: params.method,
    shortText:
      `Bonjour *${name}*,\n\n*${params.orgName}* vous invite à rejoindre son équipe sur *EventMaster* (${params.roleLabel}).\n\n` +
      `Choisissez votre mot de passe ici (lien valable 7 jours) :\n👉 ${link}\n\nL'équipe EventMaster ✨`,
    email: {
      subject: `${params.orgName} vous invite sur EventMaster`,
      title: 'Rejoignez votre équipe',
      eyebrow: 'Invitation équipe',
      headerEmoji: '🤝',
      paragraphs: [
        `${params.orgName} vous invite à rejoindre son équipe sur EventMaster en tant que ${params.roleLabel}.`,
        'Choisissez votre mot de passe pour activer votre compte. Personne d’autre ne le connaîtra.',
      ],
      cta: { href: link, label: 'Choisir mon mot de passe' },
      footerNote: 'Lien valable 7 jours. Si vous ne connaissez pas cette organisation, ignorez ce message.',
    },
  });
}

export function teamRoleLabel(orgRole: string | null | undefined): string {
  return orgRole === 'PROTOCOL' ? 'agent d’accueil (protocole)' : 'manager';
}
