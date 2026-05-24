import { describe, it, expect } from 'vitest';
import {
  deriveKey,
  deriveWrappingKey,
  generateVaultKey,
  wrapVaultKey,
  unwrapVaultKey,
  encrypt,
  decrypt,
  sha1,
  sha256,
  extractDomain,
  hashDomain,
  validateMasterPassword,
  constantTimeEqual,
  bufToBase64,
  base64ToBuf,
  bufToHex,
} from './crypto';

// ─── extractDomain ────────────────────────────────────────────────────────────

describe('extractDomain', () => {
  it('strips www prefix', () => {
    expect(extractDomain('https://www.github.com/foo')).toBe('github.com');
  });

  it('handles subdomains beyond www', () => {
    expect(extractDomain('https://app.example.com/path')).toBe('example.com');
  });

  it('handles bare domain without protocol', () => {
    expect(extractDomain('github.com')).toBe('github.com');
  });

  it('handles two-part domains', () => {
    expect(extractDomain('https://localhost')).toBe('localhost');
  });

  it('returns lowercased fallback for invalid URL', () => {
    const result = extractDomain('not a url');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });
});

// ─── constantTimeEqual ────────────────────────────────────────────────────────

describe('constantTimeEqual', () => {
  it('returns true for equal strings', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
  });

  it('returns false for different lengths', () => {
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
  });

  it('returns false for same-length but different strings', () => {
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
  });

  it('handles empty strings', () => {
    expect(constantTimeEqual('', '')).toBe(true);
    expect(constantTimeEqual('', 'a')).toBe(false);
  });
});

// ─── validateMasterPassword ───────────────────────────────────────────────────

describe('validateMasterPassword', () => {
  it('rejects passwords shorter than 12 chars', () => {
    const r = validateMasterPassword('Short1!');
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes('12'))).toBe(true);
  });

  it('rejects passwords without uppercase', () => {
    const r = validateMasterPassword('alllowercase1!');
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes('uppercase'))).toBe(true);
  });

  it('rejects passwords without symbols', () => {
    const r = validateMasterPassword('NoSymbol12345678');
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes('symbol'))).toBe(true);
  });

  it('accepts a strong password', () => {
    const r = validateMasterPassword('Str0ng!Password#42');
    expect(r.valid).toBe(true);
    expect(r.errors).toHaveLength(0);
    expect(r.strength).toBeGreaterThanOrEqual(2);
  });

  it('returns max strength for long complex passwords', () => {
    const r = validateMasterPassword('Tr0ub4d0r&3-Horse-Battery!Staple');
    expect(r.strength).toBe(4);
  });
});

// ─── Encoding helpers ─────────────────────────────────────────────────────────

describe('bufToBase64 / base64ToBuf', () => {
  it('round-trips a byte array', () => {
    const original = new Uint8Array([1, 2, 3, 255, 0, 128]);
    const b64 = bufToBase64(original as Uint8Array<ArrayBuffer>);
    const back = base64ToBuf(b64);
    expect(Array.from(back)).toEqual(Array.from(original));
  });
});

describe('bufToHex', () => {
  it('converts buffer to lowercase hex', () => {
    const buf = new Uint8Array([0, 15, 16, 255]);
    expect(bufToHex(buf as Uint8Array<ArrayBuffer>)).toBe('000f10ff');
  });
});

// ─── SHA-1 (HIBP k-anonymity) ─────────────────────────────────────────────────

describe('sha1', () => {
  it('produces a known SHA-1 hash for "password"', async () => {
    // SHA-1("password") = 5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8
    const hash = await sha1('password');
    expect(hash).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
  });

  it('produces 40-char uppercase hex string', async () => {
    const hash = await sha1('test-input');
    expect(hash).toMatch(/^[0-9A-F]{40}$/);
  });
});

// ─── SHA-256 ──────────────────────────────────────────────────────────────────

describe('sha256', () => {
  it('produces 64-char lowercase hex', async () => {
    const hash = await sha256('hello');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic', async () => {
    const a = await sha256('keyvault');
    const b = await sha256('keyvault');
    expect(a).toBe(b);
  });
});

// ─── hashDomain ───────────────────────────────────────────────────────────────

describe('hashDomain', () => {
  it('hashes www and non-www identically', async () => {
    const a = await hashDomain('https://www.github.com');
    const b = await hashDomain('https://github.com');
    expect(a).toBe(b);
  });

  it('produces different hashes for different domains', async () => {
    const a = await hashDomain('https://github.com');
    const b = await hashDomain('https://gitlab.com');
    expect(a).not.toBe(b);
  });
});

// ─── Key derivation ───────────────────────────────────────────────────────────

describe('deriveKey', () => {
  it('returns a CryptoKey', async () => {
    const key = await deriveKey('MasterPass1!xyz', 'user@example.com');
    expect(key).toBeDefined();
    expect(key.type).toBe('secret');
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM' });
  });

  it('is non-extractable', async () => {
    const key = await deriveKey('MasterPass1!xyz', 'user@example.com');
    expect(key.extractable).toBe(false);
  });
});

describe('deriveWrappingKey', () => {
  it('produces a different key from deriveKey for same inputs', async () => {
    const master = 'MasterPass1!xyz';
    const email = 'user@example.com';
    const sessionKey = await deriveKey(master, email);
    const wrapKey = await deriveWrappingKey(master, email);
    // Both are non-extractable, so we verify they have different usages
    expect(sessionKey.usages).toContain('encrypt');
    expect(wrapKey.usages).toContain('wrapKey');
  });
});

// ─── Vault key wrap / unwrap ──────────────────────────────────────────────────

describe('wrapVaultKey / unwrapVaultKey', () => {
  it('unwraps to the same key material that was wrapped', async () => {
    const wrapKey = await deriveWrappingKey('TestMaster99!abc', 'test@example.com');
    const vaultKey = await generateVaultKey();

    const wrapped = await wrapVaultKey(vaultKey, wrapKey);
    expect(typeof wrapped).toBe('string');

    const unwrapped = await unwrapVaultKey(wrapped, wrapKey);
    expect(unwrapped.type).toBe('secret');
    expect(unwrapped.algorithm).toMatchObject({ name: 'AES-GCM' });

    // Verify round-trip by encrypting/decrypting with both keys
    const testData = { hello: 'world' };
    const { encryptedData, iv } = await encrypt(testData, vaultKey);
    const decrypted = await decrypt(encryptedData, iv, unwrapped);
    expect(decrypted).toEqual(testData);
  });

  it('fails to unwrap with the wrong key', async () => {
    const correctWrap = await deriveWrappingKey('CorrectPass1!', 'a@a.com');
    const wrongWrap = await deriveWrappingKey('WrongPass1!', 'a@a.com');
    const vaultKey = await generateVaultKey();
    const wrapped = await wrapVaultKey(vaultKey, correctWrap);

    await expect(unwrapVaultKey(wrapped, wrongWrap)).rejects.toThrow();
  });
});

// ─── Encrypt / decrypt ────────────────────────────────────────────────────────

describe('encrypt / decrypt', () => {
  it('round-trips arbitrary objects', async () => {
    const key = await deriveKey('RoundTrip1!xyz', 'rt@test.com');
    const data = { username: 'alice', password: 'secret123' };

    const { encryptedData, iv } = await encrypt(data, key);
    expect(typeof encryptedData).toBe('string');
    expect(typeof iv).toBe('string');

    const decrypted = await decrypt<typeof data>(encryptedData, iv, key);
    expect(decrypted).toEqual(data);
  });

  it('different encryptions of the same data produce different ciphertexts (IV randomness)', async () => {
    const key = await deriveKey('IVTest1!xyz', 'iv@test.com');
    const data = 'same plaintext';

    const a = await encrypt(data, key);
    const b = await encrypt(data, key);
    expect(a.encryptedData).not.toBe(b.encryptedData);
    expect(a.iv).not.toBe(b.iv);
  });

  it('fails decryption with the wrong key', async () => {
    const key1 = await deriveKey('Key1Pass1!xxx', 'a@test.com');
    const key2 = await deriveKey('Key2Pass1!yyy', 'b@test.com');

    const { encryptedData, iv } = await encrypt('secret', key1);
    await expect(decrypt(encryptedData, iv, key2)).rejects.toThrow();
  });
});
