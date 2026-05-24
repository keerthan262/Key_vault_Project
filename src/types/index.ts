// ─── User & Auth ─────────────────────────────────────────────────────────────

export interface User {
  id: string;
  email: string;
  encryptedVaultKey: string;
  publicKey: string;
  encryptedPrivateKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  user: User;
  sessionKey: CryptoKey; // in-memory only, never persisted
  profileId: string;
}

// ─── Profiles ─────────────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  userId: string;
  name: string;
  color: string;
  avatarInitial: string;
  createdAt: string;
}

// ─── Credentials ──────────────────────────────────────────────────────────────

export interface Credential {
  id: string;
  userId: string;
  profileId: string;
  siteName: string;
  siteUrl: string;
  username: string;
  password: string;
  totpSecret?: string;
  notes?: string;
  tags: string[];
  folder?: string;
  favorite: boolean;
  passwordHistory: PasswordHistoryEntry[];
  lastUsed?: string;
  createdAt: string;
  updatedAt: string;
  sharedAcrossProfiles?: boolean;
  customIcon?: string;
}

export interface PasswordHistoryEntry {
  password: string;
  changedAt: string;
}

export interface EncryptedCredential {
  id: string;
  userId: string;
  profileId: string;
  encryptedData: string;
  iv: string;
  domainHash: string;
  updatedAt: string;
}

// ─── Password Health ──────────────────────────────────────────────────────────

export interface PasswordHealth {
  credentialId: string;
  siteName: string;
  siteUrl: string;
  username: string;
  issues: PasswordIssue[];
  strengthScore: number; // 0-4
  daysSinceChanged: number;
}

export type PasswordIssue = 'weak' | 'reused' | 'old' | 'compromised';

export interface VaultStats {
  totalCredentials: number;
  weakPasswords: number;
  reusedPasswords: number;
  oldPasswords: number;
  compromisedCredentials: number;
  securityScore: number; // 0-100
  breachAffectedEmails: number;
}

// ─── Breach Detection ─────────────────────────────────────────────────────────

export interface BreachInfo {
  Name: string;
  Title: string;
  Domain: string;
  BreachDate: string;
  AddedDate: string;
  DataClasses: string[];
  Description: string;
  IsVerified: boolean;
  PwnCount: number;
  LogoPath?: string;
}

export interface BreachResult {
  email: string;
  breaches: BreachInfo[];
  lastChecked: string;
}

export interface PasswordBreachResult {
  password: string;
  timesFound: number;
  isCompromised: boolean;
}

// ─── Password Generator ───────────────────────────────────────────────────────

export interface GeneratorSettings {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  mode: 'random' | 'passphrase' | 'pronounceable' | 'pattern';
  wordCount: number;
  separator: string;
  pattern: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export interface GeneratedPassword {
  password: string;
  entropy: number;
  strength: 0 | 1 | 2 | 3 | 4;
  strengthLabel: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
}

// ─── Family Sharing ───────────────────────────────────────────────────────────

export interface Family {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
}

export interface FamilyMember {
  id: string;
  familyId: string;
  userId: string;
  email: string;
  role: 'owner' | 'member';
  joinedAt: string;
  publicKey: string;
}

export interface SharedFolder {
  id: string;
  familyId: string;
  name: string;
  ownerId: string;
  encryptedFolderKey: Record<string, string>; // userId -> encrypted symmetric key
  memberIds: string[];
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  familyId: string;
  userId: string;
  userEmail: string;
  actionType: 'view' | 'create' | 'update' | 'delete' | 'share' | 'revoke';
  credentialId?: string;
  credentialName?: string;
  timestamp: string;
}

export interface EmergencyAccess {
  id: string;
  requesterId: string;
  requesterEmail: string;
  grantorId: string;
  grantorEmail: string;
  status: 'pending' | 'approved' | 'denied' | 'expired';
  waitPeriodHours: number;
  requestedAt: string;
  approvalEligibleAt: string;
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  autoLockTimeout: number; // minutes; 0 = never
  clipboardClearDelay: number; // seconds
  defaultGeneratorSettings: GeneratorSettings;
  trustedDevices: TrustedDevice[];
  notificationPreferences: NotificationPreferences;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  biometricEnabled: boolean;
  showPasswordOnHover: boolean;
  compactView: boolean;
}

export interface TrustedDevice {
  id: string;
  name: string;
  userAgent: string;
  addedAt: string;
  expiresAt: string;
}

export interface NotificationPreferences {
  breachAlerts: boolean;
  weakPasswordWarnings: boolean;
  twoFactorReminders: boolean;
  oldPasswordReminders: boolean;
}

// ─── Import / Export ──────────────────────────────────────────────────────────

export type ImportSource =
  | 'keyvault'
  | 'google'
  | 'lastpass'
  | '1password'
  | 'bitwarden'
  | 'chrome'
  | 'firefox';

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
  credentials: Partial<Credential>[];
}

export interface ExportOptions {
  format: 'keyvault-encrypted' | 'csv' | 'pdf';
  includePasswords: boolean;
  profileId?: string;
  folderFilter?: string;
}

// ─── UI State ────────────────────────────────────────────────────────────────

export type SortField = 'name' | 'username' | 'lastUsed' | 'createdAt' | 'updatedAt' | 'strength';
export type SortOrder = 'asc' | 'desc';
export type FilterType = 'all' | 'favorites' | 'weak' | 'reused' | 'old' | 'compromised' | 'folder' | 'tag';

export interface VaultFilter {
  type: FilterType;
  query: string;
  folder?: string;
  tag?: string;
  sortField: SortField;
  sortOrder: SortOrder;
  profileId?: string;
}

export interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  duration?: number;
}

// ─── Platform Detection ───────────────────────────────────────────────────────

export type Platform = 'web' | 'extension' | 'mobile' | 'desktop';

export interface PlatformInfo {
  type: Platform;
  os?: 'ios' | 'android' | 'windows' | 'mac' | 'linux';
  hasBiometrics: boolean;
  hasNativeAutofill: boolean;
}
