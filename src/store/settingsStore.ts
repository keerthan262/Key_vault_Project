import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Settings } from '@/types';
import { DEFAULT_GENERATOR_SETTINGS } from '@/lib/passwordGenerator';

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

interface SettingsState extends Settings {
  updateSettings: (updates: Partial<Settings>) => void;
  resetSettings: () => void;
  applyTheme: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SETTINGS,

      updateSettings: (updates) => {
        set((s) => ({ ...s, ...updates }));
        get().applyTheme();
      },

      resetSettings: () => {
        set(DEFAULT_SETTINGS);
        get().applyTheme();
      },

      applyTheme: () => {
        const { theme } = get();
        const root = document.documentElement;
        if (theme === 'dark') {
          root.classList.add('dark');
        } else if (theme === 'light') {
          root.classList.remove('dark');
        } else {
          const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
          root.classList.toggle('dark', prefersDark);
        }
      }
    }),
    {
      name: 'keyvault-settings',
      partialize: (s) => ({
        theme: s.theme,
        autoLockTimeout: s.autoLockTimeout,
        clipboardClearDelay: s.clipboardClearDelay,
        defaultGeneratorSettings: s.defaultGeneratorSettings,
        notificationPreferences: s.notificationPreferences,
        twoFactorEnabled: s.twoFactorEnabled,
        biometricEnabled: s.biometricEnabled,
        showPasswordOnHover: s.showPasswordOnHover,
        compactView: s.compactView
      })
    }
  )
);
