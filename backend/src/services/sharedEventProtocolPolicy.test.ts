import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canScanSharedEvent, protocolShareError } from './sharedEventProtocolPolicy.ts';

const booking = { status: 'CONFIRMED', eventId: 'e1', listingId: 'l1', eventProtocolShareEnabled: true };
const none = { canManageRooms: false, canProtocolAllEvents: false };

test('activation limitée aux salles confirmées liées à un événement', () => {
  assert.equal(protocolShareError(booking), null);
  assert.match(protocolShareError({ ...booking, listingId: null }) || '', /salle/);
  assert.match(protocolShareError({ ...booking, eventId: null }) || '', /événement/);
  assert.match(protocolShareError({ ...booking, status: 'ACCEPTED' }) || '', /confirmée/);
});

test('accès au scan', () => {
  assert.equal(canScanSharedEvent({ booking, vendorRights: { ...none, canProtocolAllEvents: true }, isRoomStaff: false }), true);
  assert.equal(canScanSharedEvent({ booking, vendorRights: none, isRoomStaff: true }), true);
  assert.equal(canScanSharedEvent({ booking, vendorRights: none, isRoomStaff: false }), false);
  assert.equal(canScanSharedEvent({ booking: { ...booking, eventProtocolShareEnabled: false }, vendorRights: { ...none, canManageRooms: true }, isRoomStaff: false }), false);
  assert.equal(canScanSharedEvent({ booking: { ...booking, status: 'CANCELLED' }, vendorRights: { ...none, canManageRooms: true }, isRoomStaff: false }), false);
  assert.equal(canScanSharedEvent({ booking: null, vendorRights: { ...none, canManageRooms: true }, isRoomStaff: true }), false);
});
