import { create } from 'zustand';
import type { Credential, EncryptedCredential, VaultFilter, PasswordHealth, VaultStats, BreachResult } from '@/types';
import { encrypt, decrypt, hashDomain } from '@/lib/crypto';
import { logger } from '@/lib/logger';
import {
  saveCredentialLocally,
  getCredentialsByProfile,
  deleteCredentialLocally
} from '@/lib/db';
import {
  syncCredentialToServer,
  fetchRemoteCredentials,
  deleteCredentialFromServer
} from '@/lib/supabase';
import { analyzePassword } from '@/lib/passwordGenerator';

const OFFLINE_MODE = import.meta.env.VITE_OFFLINE_MODE === 'true';

// ─── Types ────────────────────────────────────────────────────────────────────

interface VaultState {
  credentials: Credential[];
  isLoading: boolean;
  isSyncing: boolean;
  lastSync: string | null;
  filter: VaultFilter;
  healthReport: PasswordHealth[];
  breachResults: Map<string, BreachResult>;
  stats: VaultStats;

  // CRUD
  loadCredentials: (userId: string, profileId: string, vaultKey: CryptoKey) => Promise<void>;
  addCredential: (
    credential: Omit<Credential, 'id' | 'createdAt' | 'updatedAt' | 'passwordHistory' | 'userId' | 'profileId'>,
    userId: string,
    profileId: string,
    vaultKey: CryptoKey
  ) => Promise<Credential>;
  updateCredential: (
    id: string,
    updates: Partial<Credential>,
    userId: string,
    vaultKey: CryptoKey
  ) => Promise<void>;
  deleteCredential: (id: string) => Promise<void>;
  toggleFavorite: (id: string, userId: string, vaultKey: CryptoKey) => Promise<void>;
  recordUsage: (id: string, userId: string, vaultKey: CryptoKey) => Promise<void>;

  // Filter & Search
  setFilter: (filter: Partial<VaultFilter>) => void;
  getFilteredCredentials: () => Credential[];

  // Health & Breach
  computeHealthReport: () => void;
  checkBreaches: (hibpApiKey: string) => Promise<void>;
  computeStats: () => void;

  // Sync
  syncWithServer: (userId: string, vaultKey: CryptoKey) => Promise<void>;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useVaultStore = create<VaultState>()((set, get) => ({
  credentials: [],
  isLoading: false,
  isSyncing: false,
  lastSync: null,
  filter: {
    type: 'all',
    query: '',
    sortField: 'name',
    sortOrder: 'asc'
  },
  healthReport: [],
  breachResults: new Map(),
  stats: {
    totalCredentials: 0,
    weakPasswords: 0,
    reusedPasswords: 0,
    oldPasswords: 0,
    compromisedCredentials: 0,
    securityScore: 100,
    breachAffectedEmails: 0
  },

  loadCredentials: async (userId, profileId, vaultKey) => {
    set({ isLoading: true });
    try {
      // Load from local IndexedDB first (offline-first)
      const encryptedLocal = await getCredentialsByProfile(userId, profileId);

      // Try to sync with remote (skipped in offline mode)
      let encryptedAll = encryptedLocal;
      if (!OFFLINE_MODE) {
        try {
          const remote = await fetchRemoteCredentials(userId);
          const localIds = new Set(encryptedLocal.map((c) => c.id));
          const newRemote = remote.filter((r) => !localIds.has(r.id) || r.updatedAt > (encryptedLocal.find((l) => l.id === r.id)?.updatedAt ?? ''));
          for (const enc of newRemote) await saveCredentialLocally(enc);
          encryptedAll = await getCredentialsByProfile(userId, profileId);
        } catch {
          // Fall back to local cache
        }
      }

      // Decrypt all credentials
      const decrypted: Credential[] = [];
      for (const enc of encryptedAll) {
        try {
          const cred = await decrypt<Credential>(enc.encryptedData, enc.iv, vaultKey);
          decrypted.push({ ...cred, id: enc.id });
        } catch {
          // Skip entries that fail to decrypt (corrupted or wrong key)
        }
      }

      set({ credentials: decrypted, isLoading: false, lastSync: new Date().toISOString() });
      get().computeStats();
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  addCredential: async (data, userId, profileId, vaultKey) => {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const credential: Credential = {
      ...data,
      id,
      userId,
      profileId,
      passwordHistory: [],
      createdAt: now,
      updatedAt: now
    };

    // Encrypt
    const { encryptedData, iv } = await encrypt(credential, vaultKey);
    const domainHash = await hashDomain(credential.siteUrl);

    const enc: EncryptedCredential = { id, userId, profileId, encryptedData, iv, domainHash, updatedAt: now };

    await saveCredentialLocally(enc);
    if (!OFFLINE_MODE) syncCredentialToServer(enc).catch((e) => logger.error('Sync failed', e));

    set((s) => ({ credentials: [...s.credentials, credential] }));
    get().computeStats();

    return credential;
  },

  updateCredential: async (id, updates, userId, vaultKey) => {
    const existing = get().credentials.find((c) => c.id === id);
    if (!existing) throw new Error('Credential not found');

    const now = new Date().toISOString();
    const history = updates.password && updates.password !== existing.password
      ? [{ password: existing.password, changedAt: now }, ...existing.passwordHistory].slice(0, 10)
      : existing.passwordHistory;

    const updated: Credential = { ...existing, ...updates, id, passwordHistory: history, updatedAt: now };

    const { encryptedData, iv } = await encrypt(updated, vaultKey);
    const domainHash = await hashDomain(updated.siteUrl);
    const enc: EncryptedCredential = { id, userId, profileId: updated.profileId, encryptedData, iv, domainHash, updatedAt: now };

    await saveCredentialLocally(enc);
    if (!OFFLINE_MODE) syncCredentialToServer(enc).catch((e) => logger.error('Sync failed', e));

    set((s) => ({ credentials: s.credentials.map((c) => c.id === id ? updated : c) }));
    get().computeStats();
  },

  deleteCredential: async (id) => {
    await deleteCredentialLocally(id);
    if (!OFFLINE_MODE) deleteCredentialFromServer(id).catch((e) => logger.error('Delete sync failed', e));
    set((s) => ({ credentials: s.credentials.filter((c) => c.id !== id) }));
    get().computeStats();
  },

  toggleFavorite: async (id, userId, vaultKey) => {
    const cred = get().credentials.find((c) => c.id === id);
    if (!cred) return;
    await get().updateCredential(id, { favorite: !cred.favorite }, userId, vaultKey);
  },

  recordUsage: async (id, userId, vaultKey) => {
    await get().updateCredential(id, { lastUsed: new Date().toISOString() }, userId, vaultKey);
  },

  setFilter: (filter) => {
    set((s) => ({ filter: { ...s.filter, ...filter } }));
  },

  getFilteredCredentials: () => {
    const { credentials, filter } = get();
    const now = Date.now();
    const ninety_days = 90 * 24 * 60 * 60 * 1000;

    let result = credentials.filter((c) => {
      if (filter.type === 'favorites') return c.favorite;
      if (filter.type === 'weak') return analyzePassword(c.password).strength < 2;
      if (filter.type === 'reused') {
        const passwords = credentials.map((x) => x.password);
        return passwords.filter((p) => p === c.password).length > 1;
      }
      if (filter.type === 'old') return c.updatedAt && (now - new Date(c.updatedAt).getTime()) > ninety_days;
      if (filter.type === 'folder') return c.folder === filter.folder;
      if (filter.type === 'tag') return c.tags.includes(filter.tag ?? '');
      return true;
    });

    if (filter.query.trim()) {
      const q = filter.query.toLowerCase();
      result = result.filter(
        (c) =>
          c.siteName.toLowerCase().includes(q) ||
          c.siteUrl.toLowerCase().includes(q) ||
          c.username.toLowerCase().includes(q) ||
          c.tags.some((t) => t.toLowerCase().includes(q)) ||
          (c.folder?.toLowerCase().includes(q) ?? false)
      );
    }

    result.sort((a, b) => {
      let cmp = 0;
      switch (filter.sortField) {
        case 'name': cmp = a.siteName.localeCompare(b.siteName); break;
        case 'username': cmp = a.username.localeCompare(b.username); break;
        case 'lastUsed': cmp = (a.lastUsed ?? '').localeCompare(b.lastUsed ?? ''); break;
        case 'createdAt': cmp = a.createdAt.localeCompare(b.createdAt); break;
        case 'updatedAt': cmp = a.updatedAt.localeCompare(b.updatedAt); break;
        case 'strength': cmp = analyzePassword(a.password).strength - analyzePassword(b.password).strength; break;
      }
      return filter.sortOrder === 'asc' ? cmp : -cmp;
    });

    return result;
  },

  computeHealthReport: () => {
    const { credentials } = get();
    const passwords = credentials.map((c) => c.password);
    const passwordCounts = passwords.reduce<Record<string, number>>((acc, p) => {
      acc[p] = (acc[p] ?? 0) + 1;
      return acc;
    }, {});

    const ninety_days = 90 * 24 * 60 * 60 * 1000;
    const now = Date.now();

    const report: PasswordHealth[] = credentials.map((c) => {
      const issues: PasswordHealth['issues'] = [];
      const analysis = analyzePassword(c.password);

      if (analysis.strength < 2) issues.push('weak');
      if ((passwordCounts[c.password] ?? 0) > 1) issues.push('reused');
      if (c.updatedAt && (now - new Date(c.updatedAt).getTime()) > ninety_days) issues.push('old');

      return {
        credentialId: c.id,
        siteName: c.siteName,
        siteUrl: c.siteUrl,
        username: c.username,
        issues,
        strengthScore: analysis.strength,
        daysSinceChanged: Math.floor((now - new Date(c.updatedAt).getTime()) / 86_400_000)
      };
    });

    set({ healthReport: report });
  },

  checkBreaches: async (hibpApiKey) => {
    // Breach check is handled in the breach dashboard component
    get().computeHealthReport();
  },

  computeStats: () => {
    const { credentials, healthReport, breachResults } = get();
    const passwords = credentials.map((c) => c.password);
    const passwordCounts = passwords.reduce<Record<string, number>>((acc, p) => {
      acc[p] = (acc[p] ?? 0) + 1;
      return acc;
    }, {});
    const ninety_days = 90 * 24 * 60 * 60 * 1000;
    const now = Date.now();

    const weak = credentials.filter((c) => analyzePassword(c.password).strength < 2).length;
    const reused = credentials.filter((c) => (passwordCounts[c.password] ?? 0) > 1).length;
    const old = credentials.filter((c) => (now - new Date(c.updatedAt).getTime()) > ninety_days).length;
    const compromised = healthReport.filter((h) => h.issues.includes('compromised')).length;
    const breachAffected = [...breachResults.values()].filter((r) => r.breaches.length > 0).length;

    const total = credentials.length || 1;
    const issues = weak + reused + Math.floor(old / 2) + compromised * 3;
    const securityScore = Math.max(0, Math.min(100, Math.floor(100 - (issues / total) * 30)));

    set({
      stats: {
        totalCredentials: credentials.length,
        weakPasswords: weak,
        reusedPasswords: reused,
        oldPasswords: old,
        compromisedCredentials: compromised,
        securityScore,
        breachAffectedEmails: breachAffected
      }
    });
  },

  syncWithServer: async (userId, vaultKey) => {
    set({ isSyncing: true });
    try {
      await get().loadCredentials(userId, get().credentials[0]?.profileId ?? '', vaultKey);
      set({ lastSync: new Date().toISOString() });
    } finally {
      set({ isSyncing: false });
    }
  }
}));
