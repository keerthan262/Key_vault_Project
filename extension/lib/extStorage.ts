/**
 * Extension storage helpers.
 * browser.storage.session — decrypted credential cache, cleared when browser closes.
 * browser.storage.local  — persistent user record (encrypted vault key).
 */

const CREDS_KEY = 'kv_creds';
const SESSION_KEY = 'kv_active';
const USER_KEY = 'kv_user';

export interface StoredUser {
  id: string;
  email: string;
  encryptedVaultKey: string;
  defaultProfileId: string;
}

export interface CachedCredential {
  id: string;
  siteName: string;
  siteUrl: string;
  username: string;
  password: string;
  domainHash: string;
  profileId: string;
}

export async function getCreds(): Promise<CachedCredential[]> {
  const r = await browser.storage.session.get(CREDS_KEY);
  return (r[CREDS_KEY] as CachedCredential[]) ?? [];
}

export async function setCreds(creds: CachedCredential[]): Promise<void> {
  await browser.storage.session.set({ [CREDS_KEY]: creds });
}

export async function isUnlocked(): Promise<boolean> {
  const r = await browser.storage.session.get(SESSION_KEY);
  return !!(r[SESSION_KEY]);
}

export async function setUnlocked(val: boolean): Promise<void> {
  if (val) {
    await browser.storage.session.set({ [SESSION_KEY]: true });
  } else {
    await browser.storage.session.remove([SESSION_KEY, CREDS_KEY]);
  }
}

export async function getStoredUser(): Promise<StoredUser | null> {
  const r = await browser.storage.local.get(USER_KEY);
  return (r[USER_KEY] as StoredUser) ?? null;
}

export async function setStoredUser(u: StoredUser): Promise<void> {
  await browser.storage.local.set({ [USER_KEY]: u });
}

export async function clearStoredUser(): Promise<void> {
  await browser.storage.local.remove(USER_KEY);
}

// ─── Pending sync queue ───────────────────────────────────────────────────────
// Captured credentials that haven't been encrypted + pushed to Supabase yet.
// Cleared when the popup next opens and the vault key is available.

const PENDING_KEY = 'kv_pending';

export async function getPendingQueue(): Promise<CachedCredential[]> {
  const r = await browser.storage.local.get(PENDING_KEY);
  return (r[PENDING_KEY] as CachedCredential[]) ?? [];
}

export async function addToPendingQueue(cred: CachedCredential): Promise<void> {
  const queue = await getPendingQueue();
  // Avoid duplicates by domain + username
  const exists = queue.find(c => c.domainHash === cred.domainHash && c.username === cred.username);
  if (exists) {
    // Update password if changed
    exists.password = cred.password;
    await browser.storage.local.set({ [PENDING_KEY]: queue });
  } else {
    await browser.storage.local.set({ [PENDING_KEY]: [...queue, cred] });
  }
}

export async function clearPendingQueue(): Promise<void> {
  await browser.storage.local.remove(PENDING_KEY);
}
