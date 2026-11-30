import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { rateLimitIdentity } from './rateLimitIdentity.ts';

const SECRET = 'x'.repeat(40);

test('un compte connecté est limité par compte, pas par IP', () => {
  const token = jwt.sign({ userId: 'agent-1', tenantId: 't', role: 'USER', tv: 0 }, SECRET);
  assert.deepEqual(rateLimitIdentity(`Bearer ${token}`, SECRET), { kind: 'user', key: 'user:agent-1' });
});

test('sans jeton valide, on retombe sur l’IP', () => {
  assert.deepEqual(rateLimitIdentity(undefined, SECRET), { kind: 'ip' });
  assert.deepEqual(rateLimitIdentity('Bearer faux', SECRET), { kind: 'ip' });
  const forged = jwt.sign({ userId: 'x' }, 'y'.repeat(40));
  assert.deepEqual(rateLimitIdentity(`Bearer ${forged}`, SECRET), { kind: 'ip' });
});
