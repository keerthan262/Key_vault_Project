/**
 * Zero-knowledge cryptography layer.
 * All encryption/decryption happens client-side only.
 * Master password never leaves the device.
 *
 * Algorithm: AES-256-GCM with PBKDF2 key derivation (310,000 iterations, SHA-256)
 */

const PBKDF2_ITERATIONS = 310_000;
const KEY_LENGTH = 256;
const SALT_LENGTH = 32;
const IV_LENGTH = 12;
const TAG_LENGTH = 128;

// ─── Key Derivation ───────────────────────────────────────────────────────────

/**
 * Derives a 256-bit AES key from master password + email salt using PBKDF2.
 * The email acts as a per-user salt so the same password yields different keys
 * for different accounts.
 */
export async function deriveKey(masterPassword: string, email: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const rawPassword = encoder.encode(masterPassword);
  const salt = encoder.encode(email.toLowerCase().trim());

  const baseKey = await crypto.subtle.importKey('raw', rawPassword, 'PBKDF2', false, ['deriveKey']);

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: KEY_LENGTH },
    false, // non-extractable — key stays in memory only
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives a wrapping key used to encrypt the vault key before storage.
 * Uses a different salt prefix to produce a distinct key from the session key.
 */
export async function deriveWrappingKey(masterPassword: string, email: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const rawPassword = encoder.encode(masterPassword);
  const salt = encoder.encode('keyvault-wrap:' + email.toLowerCase().trim());

  const baseKey = await crypto.subtle.importKey('raw', rawPassword, 'PBKDF2', false, ['deriveKey']);

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: KEY_LENGTH },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

// ─── Vault Key Generation & Wrapping ─────────────────────────────────────────

/** Generates a random 256-bit vault key for encrypting all credentials. */
export async function generateVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: KEY_LENGTH }, true, [
    'encrypt',
    'decrypt'
  ]);
}

/** Wraps (encrypts) the vault key with the master-password-derived wrapping key for Supabase storage. */
export async function wrapVaultKey(vaultKey: CryptoKey, wrappingKey: CryptoKey): Promise<string> {
  const iv = generateIV();
  const wrapped = await crypto.subtle.wrapKey('raw', vaultKey, wrappingKey, {
    name: 'AES-GCM',
    iv,
    tagLength: TAG_LENGTH
  });
  return encodePayload(iv, new Uint8Array(wrapped));
}

/** Unwraps the vault key using the master-password-derived wrapping key. */
export async function unwrapVaultKey(
  encryptedVaultKey: string,
  wrappingKey: CryptoKey
): Promise<CryptoKey> {
  const { iv, ciphertext } = decodePayload(encryptedVaultKey);
  return crypto.subtle.unwrapKey(
    'raw',
    ciphertext,
    wrappingKey,
    { name: 'AES-GCM', iv, tagLength: TAG_LENGTH },
    { name: 'AES-GCM', length: KEY_LENGTH },
    false,
    ['encrypt', 'decrypt']
  );
}

// ─── RSA Key Pair (Family Sharing) ────────────────────────────────────────────

export async function generateRSAKeyPair(): Promise<CryptoKeyPair> {
  const publicExponent = new Uint8Array(3);
  publicExponent.set([1, 0, 1]);
  return crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 4096, publicExponent, hash: 'SHA-256' },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  const spki = await crypto.subtle.exportKey('spki', publicKey);
  return bufToBase64(new Uint8Array(spki));
}

export async function importPublicKey(base64: string): Promise<CryptoKey> {
  const spki = base64ToBuf(base64);
  return crypto.subtle.importKey(
    'spki',
    spki,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );
}

/** Encrypts a symmetric key with a recipient's RSA public key for secure sharing. */
export async function encryptKeyForRecipient(
  symmetricKey: CryptoKey,
  recipientPublicKey: CryptoKey
): Promise<string> {
  const rawKey = await crypto.subtle.exportKey('raw', symmetricKey);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    recipientPublicKey,
    rawKey
  );
  return bufToBase64(new Uint8Array(encrypted));
}

export async function decryptKeyFromSender(
  encryptedKeyB64: string,
  privateKey: CryptoKey
): Promise<CryptoKey> {
  const encryptedKey = base64ToBuf(encryptedKeyB64);
  const rawKey = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, encryptedKey);
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ]);
}

// ─── Data Encryption / Decryption ────────────────────────────────────────────

/** Encrypts any serializable object. Returns base64-encoded IV + ciphertext. */
export async function encrypt(data: unknown, key: CryptoKey): Promise<{ encryptedData: string; iv: string }> {
  const encoder = new TextEncoder();
  const plaintext = encoder.encode(JSON.stringify(data));
  const iv = generateIV();

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: TAG_LENGTH },
    key,
    plaintext
  );

  return {
    encryptedData: bufToBase64(new Uint8Array(ciphertext)),
    iv: bufToBase64(iv)
  };
}

/** Decrypts and deserializes encrypted data. */
export async function decrypt<T>(encryptedData: string, ivB64: string, key: CryptoKey): Promise<T> {
  const ciphertext = base64ToBuf(encryptedData);
  const iv = base64ToBuf(ivB64);

  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, tagLength: TAG_LENGTH },
    key,
    ciphertext
  );

  const decoder = new TextDecoder();
  return JSON.parse(decoder.decode(plaintext)) as T;
}

// ─── Hashing ──────────────────────────────────────────────────────────────────

/** SHA-256 hash — used for domain indexing (stored in DB, safe to expose). */
export async function sha256(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return bufToHex(new Uint8Array(hash));
}

/** SHA-1 hash for HaveIBeenPwned k-anonymity check. */
export async function sha1(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hash = await crypto.subtle.digest('SHA-1', data);
  return bufToHex(new Uint8Array(hash)).toUpperCase();
}

// Routing-only subdomains stripped before domain comparison
const ROUTING_PREFIX = /^(www|m|mobile|app|auth|login|account|accounts|secure|api|cdn|static)\./i;
const COMPOUND_TLDS = new Set([
  'co.uk','co.in','co.jp','co.nz','co.za','co.au','co.kr',
  'com.au','com.br','com.mx','com.ar','com.cn','com.hk','com.sg',
  'com.tr','com.pk','com.ph','com.ng',
  'net.au','org.au','gov.uk','gov.au','gov.in','ac.uk','me.uk','org.uk',
]);

/**
 * Extracts the root domain from a URL.
 * Strips routing subdomains (www, m, app, auth, …) and handles compound TLDs.
 * m.dominos.com → dominos.com | bbc.co.uk → bbc.co.uk | app.slack.com → slack.com
 */
export function extractDomain(url: string): string {
  let hostname: string;
  try {
    const withProtocol = url.startsWith('http') ? url : `https://${url}`;
    hostname = new URL(withProtocol).hostname.toLowerCase();
  } catch {
    return url.toLowerCase().trim();
  }

  while (ROUTING_PREFIX.test(hostname)) {
    hostname = hostname.replace(ROUTING_PREFIX, '');
  }

  const parts = hostname.split('.');
  if (parts.length >= 3) {
    const possibleCompound = parts.slice(-2).join('.');
    if (COMPOUND_TLDS.has(possibleCompound)) return parts.slice(-3).join('.');
  }
  return parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
}

/** Hashes a domain for storage — allows domain-based search without exposing URLs. */
export async function hashDomain(url: string): Promise<string> {
  const domain = extractDomain(url);
  return sha256(domain);
}

// ─── Master Password Validation ───────────────────────────────────────────────

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
  strength: number; // 0-4
}

export function validateMasterPassword(password: string): PasswordValidationResult {
  const errors: string[] = [];

  if (password.length < 12) errors.push('At least 12 characters required');
  if (!/[A-Z]/.test(password)) errors.push('At least one uppercase letter required');
  if (!/[a-z]/.test(password)) errors.push('At least one lowercase letter required');
  if (!/[0-9]/.test(password)) errors.push('At least one number required');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('At least one symbol required');

  let strength = 0;
  if (password.length >= 12) strength++;
  if (password.length >= 16) strength++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password)) strength++;
  if (/[^A-Za-z0-9]/.test(password) && password.length >= 20) strength++;

  return { valid: errors.length === 0, errors, strength };
}

// ─── Random Utilities ─────────────────────────────────────────────────────────

export function generateIV(): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(IV_LENGTH);
  crypto.getRandomValues(buf);
  return buf;
}

export function generateSalt(): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(SALT_LENGTH);
  crypto.getRandomValues(buf);
  return buf;
}

export function generateSecureRandom(length: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  return buf;
}

// ─── Encoding Helpers ────────────────────────────────────────────────────────

export function bufToBase64(buf: Uint8Array<ArrayBuffer>): string {
  let binary = '';
  for (let i = 0; i < buf.byteLength; i++) {
    binary += String.fromCharCode(buf[i]);
  }
  return btoa(binary);
}

export function base64ToBuf(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buf = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    buf[i] = binary.charCodeAt(i);
  }
  return buf;
}

export function bufToHex(buf: Uint8Array<ArrayBuffer>): string {
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function encodePayload(iv: Uint8Array<ArrayBuffer>, ciphertext: Uint8Array<ArrayBuffer>): string {
  const payload = new Uint8Array(iv.length + ciphertext.length);
  payload.set(iv, 0);
  payload.set(ciphertext, iv.length);
  return bufToBase64(payload);
}

function decodePayload(encoded: string): { iv: Uint8Array<ArrayBuffer>; ciphertext: Uint8Array<ArrayBuffer> } {
  const payload = base64ToBuf(encoded);
  return {
    iv: payload.slice(0, IV_LENGTH),
    ciphertext: payload.slice(IV_LENGTH)
  };
}

// ─── Constant-time comparison (prevents timing attacks) ───────────────────────

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
