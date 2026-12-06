import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyEventRoute,
  decideLicenseAccess,
  isWithinEventDayWindow,
  licenseGraceEndsAt,
} from './licenseAccessPolicy.ts';

const NOW = new Date('2026-12-06T10:00:00Z');
const days = (n: number) => new Date(NOW.getTime() + n * 24 * 3_600_000);

describe('classement des routes /events pour la licence', () => {
  it('reconnaît les actions d’accueil', () => {
    assert.deepEqual(classifyEventRoute('POST', '/ev1/protocol/scan'), { kind: 'event-desk', eventId: 'ev1' });
    assert.deepEqual(classifyEventRoute('POST', '/ev1/protocol/offline-sync'), { kind: 'event-desk', eventId: 'ev1' });
    assert.deepEqual(classifyEventRoute('POST', '/ev1/guests/g1/check-in'), { kind: 'event-desk', eventId: 'ev1' });
    assert.deepEqual(classifyEventRoute('POST', '/ev1/guests/g1/protocol-notes'), { kind: 'event-desk', eventId: 'ev1' });
    assert.deepEqual(classifyEventRoute('GET', '/ev1/protocol/guests'), { kind: 'event-desk', eventId: 'ev1' });
    assert.deepEqual(classifyEventRoute('GET', '/ev1'), { kind: 'event-desk', eventId: 'ev1' });
  });

  it('reconnaît les listes du desk', () => {
    assert.deepEqual(classifyEventRoute('GET', '/'), { kind: 'desk-list' });
    assert.deepEqual(classifyEventRoute('GET', '/ticketing/summary'), { kind: 'desk-list' });
    assert.deepEqual(classifyEventRoute('GET', '/workspace-stats'), { kind: 'desk-list' });
  });

  it('laisse le reste hors accueil', () => {
    assert.deepEqual(classifyEventRoute('POST', '/'), { kind: 'other' });
    assert.deepEqual(classifyEventRoute('PUT', '/ev1'), { kind: 'other' });
    assert.deepEqual(classifyEventRoute('POST', '/ev1/guests'), { kind: 'other' });
    assert.deepEqual(classifyEventRoute('POST', '/ev1/invitations/i1/send'), { kind: 'other' });
    assert.deepEqual(classifyEventRoute('GET', '/room-layouts/r1'), { kind: 'other' });
  });
});

describe('fenêtre jour J', () => {
  it('va de 72 h avant à 24 h après la fin', () => {
    assert.equal(isWithinEventDayWindow({ date: days(3) }, NOW), true);
    assert.equal(isWithinEventDayWindow({ date: days(3.1) }, NOW), false);
    assert.equal(isWithinEventDayWindow({ date: days(-0.9) }, NOW), true);
    assert.equal(isWithinEventDayWindow({ date: days(-2) }, NOW), false);
    assert.equal(isWithinEventDayWindow({ date: days(-3), endsAt: days(-0.5) }, NOW), true);
  });
});

describe('décision de licence', () => {
  const scan = classifyEventRoute('POST', '/ev1/protocol/scan');
  const edit = classifyEventRoute('PUT', '/ev1');
  const list = classifyEventRoute('GET', '/');

  it('licence active ou sans échéance : tout passe', () => {
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: days(5), method: 'PUT', route: edit, now: NOW }),
      { allow: true, mode: 'active' },
    );
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: null, method: 'PUT', route: edit, now: NOW }),
      { allow: true, mode: 'active' },
    );
  });

  it('licence désactivée : tout est bloqué, même le scan', () => {
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: false, licenseExpiresAt: days(30), method: 'POST', route: scan, now: NOW }),
      { allow: false, licenseError: 'INACTIVE', needsEventDayCheck: false },
    );
  });

  it('pendant la grâce : lecture et accueil, pas de modification', () => {
    const expiredYesterday = days(-1);
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredYesterday, method: 'GET', route: list, now: NOW }),
      { allow: true, mode: 'grace' },
    );
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredYesterday, method: 'POST', route: scan, now: NOW }),
      { allow: true, mode: 'grace' },
    );
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredYesterday, method: 'PUT', route: edit, now: NOW }),
      { allow: false, licenseError: 'EXPIRED', needsEventDayCheck: false },
    );
  });

  it('après la grâce : seul l’accueil peut être rouvert par un événement proche', () => {
    const expiredLongAgo = days(-30);
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredLongAgo, method: 'POST', route: scan, now: NOW }),
      { allow: false, licenseError: 'EXPIRED', needsEventDayCheck: true },
    );
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredLongAgo, method: 'GET', route: list, now: NOW }),
      { allow: false, licenseError: 'EXPIRED', needsEventDayCheck: true },
    );
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredLongAgo, method: 'PUT', route: edit, now: NOW }),
      { allow: false, licenseError: 'EXPIRED', needsEventDayCheck: false },
    );
    assert.deepEqual(
      decideLicenseAccess({ licenseActive: true, licenseExpiresAt: expiredLongAgo, method: 'GET', route: { kind: 'other' }, now: NOW }),
      { allow: false, licenseError: 'EXPIRED', needsEventDayCheck: false },
    );
  });

  it('la grâce dure 7 jours', () => {
    assert.equal(licenseGraceEndsAt(NOW)?.toISOString(), days(7).toISOString());
    assert.equal(licenseGraceEndsAt(null), null);
  });
});
