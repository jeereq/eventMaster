import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  clearAuthSession,
  endSupportTab,
  getAuthToken,
  isSignOutFromOtherTab,
  isSupportTab,
  PERSISTENT_TOKEN_KEY,
  readSessionProfile,
  renewAuthToken,
  saveSessionProfile,
  startAuthSession,
  startSupportTab,
} from './authSession.ts';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  removeItem(key: string) { this.data.delete(key); }
}

type Tab = { sessionStorage: MemoryStorage; localStorage: MemoryStorage };
let device: MemoryStorage;

const newTab = (): Tab => ({ sessionStorage: new MemoryStorage(), localStorage: device });
const use = (tab: Tab) => { (globalThis as unknown as { window: Tab }).window = tab; };

let serial = 0;
function jwt(claims: { userId: string; tenantId?: string; at?: string }, days = 30) {
  const body = { ...claims, n: (serial += 1), exp: Math.floor(Date.now() / 1000) + days * 86_400 };
  return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
}

const ana = { userId: 'ana', tenantId: 'org-1' };

describe('session conservée entre deux visites', () => {
  beforeEach(() => {
    device = new MemoryStorage();
    use(newTab());
  });

  it('reste connecté après la fermeture de l’onglet ou de l’application', () => {
    const token = jwt(ana);
    startAuthSession(token, { user: { id: 'ana' }, tenant: { id: 'org-1' } });
    use(newTab());
    assert.equal(getAuthToken(), token);
    assert.deepEqual(readSessionProfile('user'), { id: 'ana' });
    assert.deepEqual(readSessionProfile('tenant'), { id: 'org-1' });
  });

  it('retrouve le jeton renouvelé, pas celui de la connexion', () => {
    startAuthSession(jwt(ana), { user: { id: 'ana' } });
    const renewed = jwt(ana);
    renewAuthToken(renewed);
    use(newTab());
    assert.equal(getAuthToken(), renewed);
  });

  it('ignore une copie expirée', () => {
    startAuthSession(jwt(ana, -1), { user: { id: 'ana' } });
    use(newTab());
    assert.equal(getAuthToken(), null);
  });

  it('un onglet resté en veille reprend le jeton renouvelé par un autre', () => {
    startAuthSession(jwt(ana, -1), { user: { id: 'ana' } });
    const fresh = jwt(ana);
    device.setItem(PERSISTENT_TOKEN_KEY, fresh);
    assert.equal(getAuthToken(), fresh);
  });

  it('ne laisse rien après la déconnexion, même si un autre onglet renouvelle ensuite son jeton', () => {
    const first = newTab();
    const second = newTab();
    use(first);
    startAuthSession(jwt(ana), { user: { id: 'ana' } });
    use(second);
    getAuthToken();
    use(first);
    clearAuthSession();
    use(second);
    renewAuthToken(jwt(ana));
    saveSessionProfile('user', { id: 'ana' });
    use(newTab());
    assert.equal(getAuthToken(), null);
    assert.equal(device.getItem('user'), null);
  });

  it('deux onglets peuvent rester sur deux organisations', () => {
    const first = newTab();
    const second = newTab();
    use(first);
    startAuthSession(jwt(ana), { user: { id: 'ana' }, tenant: { id: 'org-1' } });
    use(second);
    getAuthToken();
    const org2 = jwt({ ...ana, at: 'org-2' });
    renewAuthToken(org2);
    saveSessionProfile('tenant', { id: 'org-2' });
    use(first);
    renewAuthToken(jwt(ana));
    saveSessionProfile('tenant', { id: 'org-1' });
    assert.deepEqual(readSessionProfile('tenant'), { id: 'org-1' });
    use(newTab());
    assert.equal(getAuthToken(), org2);
    assert.deepEqual(readSessionProfile('tenant'), { id: 'org-2' });
  });

  it('la session support reste dans son onglet et rend sa session à l’admin', () => {
    const adminToken = jwt({ userId: 'admin' });
    startAuthSession(adminToken, { user: { id: 'admin' } });
    startSupportTab(jwt(ana), { user: { id: 'ana' }, tenant: { id: 'org-1' } });
    const support = (globalThis as unknown as { window: Tab }).window;
    renewAuthToken(jwt(ana));
    saveSessionProfile('user', { id: 'ana' });
    assert.equal(isSupportTab(), true);

    use(newTab());
    assert.equal(getAuthToken(), adminToken);
    assert.deepEqual(readSessionProfile('user'), { id: 'admin' });

    use(support);
    assert.equal(endSupportTab(), true);
    assert.equal(isSupportTab(), false);
    assert.equal(getAuthToken(), adminToken);
    assert.deepEqual(readSessionProfile('user'), { id: 'admin' });
    assert.equal(readSessionProfile('tenant'), null);
  });

  it('une session ouverte avant la mise à jour devient durable au premier renouvellement', () => {
    const tab = newTab();
    use(tab);
    tab.sessionStorage.setItem('token', jwt(ana, 1));
    device.setItem('user', JSON.stringify({ id: 'ana' }));
    assert.deepEqual(readSessionProfile('user'), { id: 'ana' });
    const renewed = jwt(ana);
    renewAuthToken(renewed);
    saveSessionProfile('user', { id: 'ana' });
    use(newTab());
    assert.equal(getAuthToken(), renewed);
  });

  it('reconnaît une déconnexion faite dans un autre onglet', () => {
    assert.equal(isSignOutFromOtherTab({ key: PERSISTENT_TOKEN_KEY, newValue: null }), true);
    assert.equal(isSignOutFromOtherTab({ key: null, newValue: null }), true);
    assert.equal(isSignOutFromOtherTab({ key: PERSISTENT_TOKEN_KEY, newValue: 'x' }), false);
    assert.equal(isSignOutFromOtherTab({ key: 'theme', newValue: null }), false);
  });
});
