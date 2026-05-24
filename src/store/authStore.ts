import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { User, Settings } from '@/types';
import { logger } from '@/lib/logger';
import {
  deriveKey,
  deriveWrappingKey,
  generateVaultKey,
  wrapVaultKey,
  unwrapVaultKey,
  generateRSAKeyPair,
  exportPublicKey,
  bufToBase64,
  encrypt
} from '@/lib/crypto';
import {
  signUpWithEmail,
  signInWithEmail,
  signOut as supabaseSignOut,
  upsertUserVaultKey,
  getUserRecord
} from '@/lib/supabase';
import { saveSession, clearSession, getSession, updateSessionActivity } from '@/lib/db';
import { DEFAULT_GENERATOR_SETTINGS } from '@/lib/passwordGenerator';

const OFFLINE_MODE = import.meta.env.VITE_OFFLINE_MODE === 'true';
const LOCAL_STORE_KEY = 'keyvault_local_user';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuthState {
  user: User | null;
  sessionKey: CryptoKey | null;
  activeProfileId: string | null;
  isLocked: boolean;
  isLoading: boolean;
  failedAttempts: number;
  lockoutUntil: number | null;
  lastActivity: number;

  // Actions
  signup: (email: string, masterPassword: string) => Promise<void>;
  login: (email: string, masterPassword: string) => Promise<void>;
  unlock: (masterPassword: string) => Promise<void>;
  lock: () => void;
  logout: () => Promise<void>;
  setActiveProfile: (profileId: string) => void;
  updateLastActivity: () => void;
  checkAutoLock: (timeoutMinutes: number) => void;
}

// ─── Default Settings ─────────────────────────────────────────────────────────

const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  autoLockTimeout: 5,
  clipboardClearDelay: 30,
  defaultGeneratorSettings: DEFAULT_GENERATOR_SETTINGS,
  trustedDevices: [],
  notificationPreferences: {
    breachAlerts: true,
    weakPasswordWarnings: true,
    twoFactorReminders: true,
    oldPasswordReminders: true
  },
  twoFactorEnabled: false,
  biometricEnabled: false,
  showPasswordOnHover: false,
  compactView: false
};

// ─── Store ────────────────────────────────────────────────────────────────────

export const useAuthStore = create<AuthState>()(
  subscribeWithSelector((set, get) => ({
    user: null,
    sessionKey: null,
    activeProfileId: null,
    isLocked: true,
    isLoading: false,
    failedAttempts: 0,
    lockoutUntil: null,
    lastActivity: Date.now(),

    signup: async (email: string, masterPassword: string) => {
      set({ isLoading: true });
      try {
        // Crypto work is identical in both modes
        const vaultKey = await generateVaultKey();
        const rsaKeyPair = await generateRSAKeyPair();
        const publicKeyB64 = await exportPublicKey(rsaKeyPair.publicKey);
        const wrappingKey = await deriveWrappingKey(masterPassword, email);
        const encryptedVaultKey = await wrapVaultKey(vaultKey, wrappingKey);
        const { encryptedData: encryptedPrivateKey, iv: privKeyIv } = await encrypt(
          await crypto.subtle.exportKey('pkcs8', rsaKeyPair.privateKey).then((buf) =>
            bufToBase64(new Uint8Array(buf))
          ),
          vaultKey
        );
        const defaultProfileId = crypto.randomUUID();

        let userId: string;

        if (OFFLINE_MODE) {
          // Offline: generate a random user ID and persist everything in localStorage
          userId = crypto.randomUUID();
          const localUser = {
            id: userId,
            email,
            encryptedVaultKey,
            publicKey: publicKeyB64,
            encryptedPrivateKey: `${encryptedPrivateKey}:${privKeyIv}`,
            defaultProfileId,
            createdAt: new Date().toISOString()
          };
          localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(localUser));
        } else {
          // Online: register with Supabase auth
          const authPassword = email + '_keyvault_auth';
          const { data, error } = await signUpWithEmail(email, authPassword);
          if (error || !data.user) throw new Error(error?.message ?? 'Signup failed');
          userId = data.user.id;
          await upsertUserVaultKey(userId, email, encryptedVaultKey, publicKeyB64, `${encryptedPrivateKey}:${privKeyIv}`);
        }

        const sessionKey = await deriveKey(masterPassword, email);
        const user: User = {
          id: userId,
          email,
          encryptedVaultKey,
          publicKey: publicKeyB64,
          encryptedPrivateKey: `${encryptedPrivateKey}:${privKeyIv}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        await saveSession(userId, defaultProfileId);
        set({ user, sessionKey, activeProfileId: defaultProfileId, isLocked: false, isLoading: false });
      } catch (err) {
        set({ isLoading: false });
        throw err;
      }
    },

    login: async (email: string, masterPassword: string) => {
      set({ isLoading: true });
      try {
        let userId: string;
        let encryptedVaultKey: string;
        let publicKey: string;
        let encryptedPrivateKey: string;
        let defaultProfileId: string;

        if (OFFLINE_MODE) {
          // Offline: load from localStorage
          const raw = localStorage.getItem(LOCAL_STORE_KEY);
          if (!raw) throw new Error('No local account found. Please sign up first.');
          const stored = JSON.parse(raw) as {
            id: string; email: string; encryptedVaultKey: string;
            publicKey: string; encryptedPrivateKey: string; defaultProfileId: string; createdAt: string;
          };
          if (stored.email !== email.toLowerCase().trim()) throw new Error('Email does not match stored account.');
          userId = stored.id;
          encryptedVaultKey = stored.encryptedVaultKey;
          publicKey = stored.publicKey;
          encryptedPrivateKey = stored.encryptedPrivateKey;
          defaultProfileId = stored.defaultProfileId;
        } else {
          // Online: authenticate with Supabase
          const { data, error } = await signInWithEmail(email, email + '_keyvault_auth');
          if (error || !data.user) throw new Error('Invalid credentials');
          userId = data.user.id;
          const userRecord = await getUserRecord(userId);
          encryptedVaultKey = userRecord.encrypted_vault_key as string;
          publicKey = userRecord.public_key as string;
          encryptedPrivateKey = userRecord.encrypted_private_key as string;
          defaultProfileId = userRecord.default_profile_id as string ?? crypto.randomUUID();
        }

        // Verify master password by attempting to unwrap vault key (throws if wrong password)
        const wrappingKey = await deriveWrappingKey(masterPassword, email);
        await unwrapVaultKey(encryptedVaultKey, wrappingKey);

        const sessionKey = await deriveKey(masterPassword, email);
        const user: User = {
          id: userId,
          email,
          encryptedVaultKey,
          publicKey,
          encryptedPrivateKey,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        await saveSession(userId, defaultProfileId);
        const session = await getSession();

        set({
          user,
          sessionKey,
          activeProfileId: session?.profileId ?? null,
          isLocked: false,
          isLoading: false,
          failedAttempts: 0,
          lockoutUntil: null
        });
      } catch (err) {
        const attempts = get().failedAttempts + 1;
        const lockoutUntil = attempts >= 5 ? Date.now() + 30_000 : null;
        set({ isLoading: false, failedAttempts: attempts, lockoutUntil });
        throw err;
      }
    },

    unlock: async (masterPassword: string) => {
      const { user, lockoutUntil } = get();
      if (!user) throw new Error('No user session');
      if (lockoutUntil && Date.now() < lockoutUntil) {
        throw new Error(`Too many attempts. Try again in ${Math.ceil((lockoutUntil - Date.now()) / 1000)}s`);
      }

      try {
        const wrappingKey = await deriveWrappingKey(masterPassword, user.email);
        const vaultKey = await unwrapVaultKey(user.encryptedVaultKey, wrappingKey);
        const sessionKey = await deriveKey(masterPassword, user.email);

        set({ sessionKey, isLocked: false, failedAttempts: 0, lockoutUntil: null, lastActivity: Date.now() });
      } catch {
        const attempts = get().failedAttempts + 1;
        const lockoutUntil = attempts >= 5 ? Date.now() + 30_000 : null;
        set({ failedAttempts: attempts, lockoutUntil });
        throw new Error('Incorrect master password');
      }
    },

    lock: () => {
      set({ sessionKey: null, isLocked: true });
    },

    logout: async () => {
      if (!OFFLINE_MODE) await supabaseSignOut();
      await clearSession();
      set({ user: null, sessionKey: null, activeProfileId: null, isLocked: true, failedAttempts: 0 });
    },

    setActiveProfile: (profileId: string) => {
      set({ activeProfileId: profileId });
      saveSession(get().user?.id ?? '', profileId).catch((e) => logger.error('Session save failed', e));
    },

    updateLastActivity: () => {
      set({ lastActivity: Date.now() });
      updateSessionActivity().catch((e) => logger.error('Activity update failed', e));
    },

    checkAutoLock: (timeoutMinutes: number) => {
      if (timeoutMinutes === 0) return;
      const { lastActivity, isLocked } = get();
      if (isLocked) return;
      if (Date.now() - lastActivity > timeoutMinutes * 60_000) {
        get().lock();
      }
    }
  }))
);

// ─── Auto-lock on page hide ───────────────────────────────────────────────────

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Give user a moment before locking on tab hide
      setTimeout(() => {
        if (document.hidden) useAuthStore.getState().lock();
      }, 30_000);
    }
  });
}
