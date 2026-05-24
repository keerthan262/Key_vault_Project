/**
 * Central runtime configuration.
 * All values come from Vite env vars (VITE_*) so they can differ
 * between development and production without touching source code.
 */

export const config = {
  isDev: import.meta.env.DEV,
  isProd: import.meta.env.PROD,

  // Supabase
  supabaseUrl:     import.meta.env.VITE_SUPABASE_URL  as string,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  offlineMode:     import.meta.env.VITE_OFFLINE_MODE === 'true',

  // Web app URL (used by extension popup to open the vault)
  webAppUrl: (import.meta.env.VITE_WEB_APP_URL as string | undefined)
    ?? 'https://key-vault-project-green.vercel.app',

  // Security timeouts
  vaultLockTimeoutMs:    5 * 60 * 1000,  // 5 min — matches background alarm
  clipboardClearTimeoutMs: 30 * 1000,    // 30 s

  // HIBP
  hibpPasswordsApi: 'https://api.pwnedpasswords.com',
  hibpBreachApi:    'https://haveibeenpwned.com/api/v3',
} as const;
