/**
 * Local IndexedDB layer via Dexie.js.
 * All data stored here is already AES-256-GCM encrypted — Dexie sees only ciphertext.
 */

import Dexie, { type Table } from 'dexie';
import type { EncryptedCredential, BreachResult, Settings, Profile } from '@/types';

// ─── Dexie Schema ─────────────────────────────────────────────────────────────

interface LocalCredential extends EncryptedCredential {
  syncedAt?: string;
}

interface LocalSettings {
  id: 1; // singleton row
  data: string; // encrypted JSON of Settings
  iv: string;
  updatedAt: string;
}

interface LocalProfile {
  id: string;
  userId: string;
  data: string; // encrypted JSON of Profile
  iv: string;
  updatedAt: string;
}

interface LocalBreachCache {
  email: string; // hashed for privacy
  data: string;  // encrypted BreachResult JSON
  iv: string;
  cachedAt: string;
}

interface LocalSession {
  id: 1;
  userId: string;
  profileId: string;
  lastActivity: number; // timestamp ms
}

class KeyVaultDB extends Dexie {
  credentials!: Table<LocalCredential>;
  settings!: Table<LocalSettings>;
  profiles!: Table<LocalProfile>;
  breachCache!: Table<LocalBreachCache>;
  session!: Table<LocalSession>;

  constructor() {
    super('KeyVaultDB');

    this.version(1).stores({
      credentials: 'id, userId, profileId, domainHash, updatedAt',
      settings: 'id',
      profiles: 'id, userId',
      breachCache: 'email, cachedAt',
      session: 'id'
    });
  }
}

const db = new KeyVaultDB();

// ─── Credentials ──────────────────────────────────────────────────────────────

export async function saveCredentialLocally(cred: EncryptedCredential): Promise<void> {
  await db.credentials.put({ ...cred, syncedAt: new Date().toISOString() });
}

export async function getCredentialsByUser(userId: string): Promise<EncryptedCredential[]> {
  return db.credentials.where('userId').equals(userId).toArray();
}

export async function getCredentialsByProfile(
  userId: string,
  profileId: string
): Promise<EncryptedCredential[]> {
  return db.credentials
    .where(['userId', 'profileId'])
    .equals([userId, profileId])
    .toArray()
    .catch(() =>
      db.credentials
        .where('userId')
        .equals(userId)
        .filter((c) => c.profileId === profileId)
        .toArray()
    );
}

export async function getCredentialByDomain(
  userId: string,
  domainHash: string
): Promise<EncryptedCredential[]> {
  return db.credentials
    .where('domainHash')
    .equals(domainHash)
    .filter((c) => c.userId === userId)
    .toArray();
}

export async function deleteCredentialLocally(id: string): Promise<void> {
  await db.credentials.delete(id);
}

export async function deleteAllUserData(userId: string): Promise<void> {
  await db.credentials.where('userId').equals(userId).delete();
  await db.profiles.where('userId').equals(userId).delete();
  await db.settings.delete(1);
  await db.session.delete(1);
}

// ─── Profiles ────────────────────────────────────────────────────────────────

export async function saveProfileLocally(profile: LocalProfile): Promise<void> {
  await db.profiles.put(profile);
}

export async function getProfilesLocally(userId: string): Promise<LocalProfile[]> {
  return db.profiles.where('userId').equals(userId).toArray();
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function saveSettingsLocally(data: string, iv: string): Promise<void> {
  await db.settings.put({ id: 1, data, iv, updatedAt: new Date().toISOString() });
}

export async function getSettingsLocally(): Promise<{ data: string; iv: string } | null> {
  const row = await db.settings.get(1);
  return row ? { data: row.data, iv: row.iv } : null;
}

// ─── Breach Cache ─────────────────────────────────────────────────────────────

export async function saveBreachCache(
  emailHash: string,
  data: string,
  iv: string
): Promise<void> {
  await db.breachCache.put({ email: emailHash, data, iv, cachedAt: new Date().toISOString() });
}

export async function getBreachCache(
  emailHash: string
): Promise<{ data: string; iv: string; cachedAt: string } | null> {
  const row = await db.breachCache.get(emailHash);
  return row ? { data: row.data, iv: row.iv, cachedAt: row.cachedAt } : null;
}

export async function clearStaleBreachCache(olderThanDays = 7): Promise<void> {
  const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString();
  await db.breachCache.where('cachedAt').below(cutoff).delete();
}

// ─── Session ─────────────────────────────────────────────────────────────────

export async function saveSession(userId: string, profileId: string): Promise<void> {
  await db.session.put({ id: 1, userId, profileId, lastActivity: Date.now() });
}

export async function getSession(): Promise<LocalSession | null> {
  return (await db.session.get(1)) ?? null;
}

export async function updateSessionActivity(): Promise<void> {
  await db.session.update(1, { lastActivity: Date.now() });
}

export async function clearSession(): Promise<void> {
  await db.session.delete(1);
}

// ─── Sync Helpers ────────────────────────────────────────────────────────────

export async function getUnsyncedCredentials(userId: string): Promise<EncryptedCredential[]> {
  const all = await db.credentials.where('userId').equals(userId).toArray();
  return all.filter((c) => !c.syncedAt || c.updatedAt > c.syncedAt);
}

export async function markCredentialSynced(id: string): Promise<void> {
  await db.credentials.update(id, { syncedAt: new Date().toISOString() });
}

export { db };
export type { LocalCredential, LocalProfile, LocalBreachCache };
