# KeyVault — Zero-Knowledge Password Manager

A production-ready, AES-256-GCM encrypted personal password manager that runs as a **PWA, browser extension, mobile app, and desktop app** — all from a single React codebase.

---

## Security Architecture

| Property | Implementation |
|---|---|
| Encryption | AES-256-GCM (WebCrypto API) |
| Key Derivation | PBKDF2 · 310,000 iterations · SHA-256 |
| Salt | User email (unique per account) |
| Server storage | Encrypted ciphertext only — no plaintext ever |
| Master password | Never stored, never transmitted |
| Session key | In-memory only, cleared on lock |
| Breach check | k-anonymity — only first 5 chars of SHA-1 hash sent |
| Family sharing | RSA-4096 OAEP asymmetric key exchange |
| Auto-lock | Configurable idle timeout + lock on tab close |
| Failed attempts | 30s lockout after 5 failures |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + TypeScript + Vite |
| Styling | Tailwind CSS |
| State | Zustand |
| Local DB | Dexie.js (IndexedDB) |
| Encryption | WebCrypto API |
| Sync | Supabase (encrypted blobs only) |
| PWA | vite-plugin-pwa |
| Extension | WXT Framework (Chrome + Firefox) |
| Mobile | Capacitor 5 (iOS + Android) |
| Desktop | Tauri 2 (Win/Mac/Linux) |
| Breach API | HaveIBeenPwned v3 |
| Hosting | Vercel |

---

## File Structure

```
KeyVault/
├── src/
│   ├── types/index.ts          # All TypeScript types
│   ├── lib/
│   ���   ├── crypto.ts           # AES-256-GCM + PBKDF2 + RSA (WebCrypto)
│   │   ├── db.ts               # Dexie.js IndexedDB layer
│   │   ├── supabase.ts         # Supabase sync client
│   │   ├── hibp.ts             # HaveIBeenPwned k-anonymity
│   │   ├── passwordGenerator.ts # Secure password/passphrase generation
│   │   └── importExport.ts     # Import/export (6 formats)
│   ├── store/
│   │   ├── authStore.ts        # Zustand auth + session
│   │   ├── vaultStore.ts       # Zustand credentials CRUD + health
│   │   └── settingsStore.ts    # Zustand settings (persisted)
│   ├── components/
│   │   ├── ui/                 # Button, Input, Modal, Badge, Toast, PasswordStrength
│   │   ├── auth/               # LoginForm, SignupForm, LockScreen
│   │   ├── vault/              # CredentialCard, CredentialForm, SearchBar, HealthDashboard
│   │   ├── generator/          # PasswordGenerator (4 modes)
│   ��   ├── breach/             # BreachDashboard
│   │   ├── family/             # FamilySharing (E2E encrypted)
│   │   ├── profiles/           # ProfileSwitcher
│   │   ├── settings/           # Settings panel
│   │   └── layout/             # Sidebar navigation
│   ├── pages/                  # Route-level page components
│   ├── App.tsx                 # Router + auth guard + auto-lock
│   └── main.tsx                # Entry point + SW registration
├── extension/                  # WXT browser extension
│   ├── wxt.config.ts
│   └── entrypoints/
│       ├── background.ts       # Service worker (context menus, badge)
│       ├── content.ts          # Autofill content script
│       └── popup/              # Extension popup UI
├── src-tauri/                  # Tauri desktop app
│   ├── src/main.rs
│   ├── tauri.conf.json
│   └── Cargo.toml
├── supabase/migrations/        # SQL schema (RLS policies)
├── capacitor.config.ts         # Mobile configuration
├── vite.config.ts              # PWA + bundling
├── tailwind.config.js
├── vercel.json                 # Production headers + CSP
└── .env.example
```

---

## Quick Start

### 1. Prerequisites

```bash
node -v    # >= 20
npm -v     # >= 10
```

### 2. Install dependencies

```bash
cd KeyVault
npm install
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env with your Supabase credentials
```

### 4. Set up Supabase

```bash
# Install Supabase CLI
npm install -g supabase

# Initialize (if not already)
supabase init

# Push schema to local dev
supabase db push

# Or apply migrations directly in Supabase dashboard:
# Paste supabase/migrations/001_initial_schema.sql into the SQL editor
```

### 5. Run web app

```bash
npm run dev
# Open http://localhost:5173
```

---

## Deployment

### Web App (Vercel)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel deploy --prod

# Set environment variables in Vercel dashboard:
# VITE_SUPABASE_URL=https://xxx.supabase.co
# VITE_SUPABASE_ANON_KEY=eyJ...
```

The `vercel.json` already includes production security headers:
- `Content-Security-Policy` (strict, no eval)
- `Strict-Transport-Security` with preload
- `X-Frame-Options: DENY`
- No-cache on service worker

### Browser Extension

```bash
# Build for Chrome
npm run extension:build:chrome
# Output: .output/chrome-mv3/

# Build for Firefox
npm run extension:build:firefox
# Output: .output/firefox-mv2/

# Load unpacked in Chrome:
# chrome://extensions → Developer mode → Load unpacked → select .output/chrome-mv3

# Submit to Chrome Web Store:
# zip -r keyvault-extension.zip .output/chrome-mv3
# Upload to https://chrome.google.com/webstore/devconsole
```

### Mobile (iOS + Android)

```bash
# Build web app first
npm run build

# Sync to native platforms
npm run cap:sync

# iOS (requires macOS + Xcode)
npx cap add ios
npm run cap:ios
# Then: Product → Archive → Distribute in Xcode

# Android (requires Android Studio)
npx cap add android
npm run cap:android
# Then: Build → Generate Signed Bundle in Android Studio
```

**iOS AutoFill Integration:**
1. Enable `AutoFill Credential Provider Extension` capability in Xcode
2. Implement `ASCredentialProviderViewController` in the iOS native layer
3. Register domains in `apple-app-site-association`

**Android AutoFill Integration:**
1. Implement `AutofillService` in Kotlin/Java
2. Register in `AndroidManifest.xml` with `android:autofillHints`

### Desktop (Tauri)

```bash
# Install Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# Install Tauri CLI
cargo install tauri-cli

# Development
npm run tauri:dev

# Build distributable
npm run tauri:build
# Output: src-tauri/target/release/bundle/
#   macOS: .app + .dmg
#   Windows: .exe + .msi
#   Linux: .deb + .AppImage
```

---

## Supabase Setup

### Required tables
All created by `supabase/migrations/001_initial_schema.sql`:
- `users` — encrypted vault key, RSA keys
- `profiles` — multi-account profiles
- `credentials` — AES-256 encrypted blobs
- `families` — family vault groups
- `family_members` — member roles
- `shared_folders` — E2E encrypted shared folders
- `activity_log` — audit trail
- `emergency_access` — time-delayed access requests

### Row Level Security
Every table has RLS enabled. Users can only access their own data.

### Realtime
`credentials` and `activity_log` tables are subscribed for live sync across devices.

---

## Features Reference

| Feature | Status | Location |
|---|---|---|
| AES-256-GCM encryption | ✅ | `src/lib/crypto.ts` |
| PBKDF2 key derivation | ✅ | `src/lib/crypto.ts` |
| RSA family key exchange | ✅ | `src/lib/crypto.ts` |
| Auto-lock + idle timeout | ✅ | `src/App.tsx` |
| Failed attempt lockout | ✅ | `src/store/authStore.ts` |
| Password generator (4 modes) | ✅ | `src/lib/passwordGenerator.ts` |
| Breach check (email) | ✅ | `src/lib/hibp.ts` |
| Breach check (password k-anon) | ✅ | `src/lib/hibp.ts` |
| Password health dashboard | ✅ | `src/components/vault/HealthDashboard.tsx` |
| Import: Google/Chrome/LastPass/1Password/Bitwarden/Firefox | ✅ | `src/lib/importExport.ts` |
| Export: Encrypted JSON / CSV / PDF | ✅ | `src/lib/importExport.ts` |
| Emergency kit PDF | ✅ | `src/lib/importExport.ts` |
| Multi-profile | ✅ | `src/components/profiles/` |
| Family sharing (E2E) | ✅ | `src/components/family/` |
| Supabase real-time sync | ✅ | `src/lib/supabase.ts` |
| Offline mode (IndexedDB) | ✅ | `src/lib/db.ts` |
| PWA (installable) | �� | `vite.config.ts` |
| Browser extension autofill | ✅ | `extension/entrypoints/content.ts` |
| TOTP/2FA display | ✅ | `src/components/vault/CredentialForm.tsx` |
| Dark mode | ✅ | Tailwind + `useSettingsStore` |
| Clipboard auto-clear | ✅ | `src/components/vault/CredentialCard.tsx` |
| Biometric unlock | 🔧 | Tauri plugin + Capacitor plugin wired |
| iOS AutoFill extension | 🔧 | Requires Xcode native implementation |
| Android AutofillService | 🔧 | Requires Android Studio native implementation |

✅ = Fully implemented | 🔧 = Framework wired, requires platform-specific native code

---

## Security Notes

1. **Master password never stored**: Derived keys are non-extractable (`CryptoKey` with `extractable: false`), held only in memory
2. **Zero-knowledge**: Supabase only stores AES-GCM ciphertext + IV + SHA-256 domain hash (no plaintext)
3. **PBKDF2 iterations**: 310,000 (above OWASP minimum of 210,000 for SHA-256)
4. **k-anonymity breach check**: First 5 chars of SHA-1 hash sent to HIBP — password never transmitted
5. **CSP headers**: Strict policy in `vercel.json` prevents XSS script injection
6. **Clipboard**: Auto-cleared after configurable delay (default 30s)
7. **Auto-lock**: Configurable idle timeout; locks immediately on tab close/hide

---

## License

MIT
