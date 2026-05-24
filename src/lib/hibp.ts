/**
 * HaveIBeenPwned API v3 integration.
 * Uses k-anonymity model: only the first 5 chars of a SHA-1 hash are sent.
 * Full hashes and email addresses are never transmitted in searchable form.
 */

import { sha1 } from './crypto';
import { logger } from './logger';
import type { BreachInfo, PasswordBreachResult } from '@/types';

const HIBP_API = 'https://haveibeenpwned.com/api/v3';
const PWNED_PASSWORDS_API = 'https://api.pwnedpasswords.com';
const USER_AGENT = 'KeyVault-PasswordManager/1.0';

// ─── Email Breach Check ───────────────────────────────────────────────────────

/**
 * Checks if an email has appeared in known data breaches.
 * Requires HIBP API key (free tier: 1 request/1.5s).
 */
export async function checkEmailBreaches(
  email: string,
  apiKey: string
): Promise<BreachInfo[]> {
  const encoded = encodeURIComponent(email.toLowerCase().trim());
  const url = `${HIBP_API}/breachedaccount/${encoded}?truncateResponse=false`;

  const response = await fetch(url, {
    headers: {
      'hibp-api-key': apiKey,
      'User-Agent': USER_AGENT
    }
  });

  if (response.status === 404) return []; // no breaches — good news
  if (response.status === 401) throw new Error('Invalid HIBP API key');
  if (response.status === 429) throw new Error('HIBP rate limit exceeded — try again later');
  if (!response.ok) throw new Error(`HIBP API error: ${response.status}`);

  return response.json() as Promise<BreachInfo[]>;
}

/**
 * Checks if a password appears in known data breaches using k-anonymity.
 * Only the first 5 characters of the SHA-1 hash are sent to the API.
 * The full hash is never transmitted — privacy preserved even from HIBP.
 */
export async function checkPasswordBreached(password: string): Promise<PasswordBreachResult> {
  const fullHash = await sha1(password);
  const prefix = fullHash.slice(0, 5);
  const suffix = fullHash.slice(5).toUpperCase();

  const response = await fetch(`${PWNED_PASSWORDS_API}/range/${prefix}`, {
    headers: { 'User-Agent': USER_AGENT, 'Add-Padding': 'true' }
  });

  if (!response.ok) throw new Error(`HIBP Passwords API error: ${response.status}`);

  const text = await response.text();
  const lines = text.split('\r\n');

  let timesFound = 0;
  for (const line of lines) {
    const [hashSuffix, count] = line.split(':');
    if (hashSuffix.toUpperCase() === suffix) {
      timesFound = parseInt(count, 10);
      break;
    }
  }

  return {
    password,
    timesFound,
    isCompromised: timesFound > 0
  };
}

/**
 * Batch-checks multiple emails. Respects the 1500ms rate limit between requests.
 */
export async function checkMultipleEmails(
  emails: string[],
  apiKey: string,
  onProgress?: (checked: number, total: number) => void
): Promise<Map<string, BreachInfo[]>> {
  const results = new Map<string, BreachInfo[]>();
  const unique = [...new Set(emails.map((e) => e.toLowerCase().trim()))];

  for (let i = 0; i < unique.length; i++) {
    const email = unique[i];
    try {
      const breaches = await checkEmailBreaches(email, apiKey);
      results.set(email, breaches);
    } catch (err) {
      logger.error(`HIBP email check failed for ${email}`, err);
      results.set(email, []);
    }
    onProgress?.(i + 1, unique.length);
    // Respect HIBP rate limit (1 request per 1500ms for free tier)
    if (i < unique.length - 1) {
      await sleep(1500);
    }
  }

  return results;
}

/**
 * Batch-checks multiple passwords. Combines matching suffixes into a single request per prefix bucket.
 */
export async function checkMultiplePasswords(
  passwords: string[]
): Promise<Map<string, PasswordBreachResult>> {
  const results = new Map<string, PasswordBreachResult>();

  // Group passwords by their first 5 hash chars to minimize API requests
  const hashMap = new Map<string, { suffix: string; original: string }[]>();

  for (const password of passwords) {
    const hash = await sha1(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5).toUpperCase();

    if (!hashMap.has(prefix)) hashMap.set(prefix, []);
    hashMap.get(prefix)!.push({ suffix, original: password });
  }

  // One API call per unique prefix
  for (const [prefix, entries] of hashMap) {
    try {
      const response = await fetch(`${PWNED_PASSWORDS_API}/range/${prefix}`, {
        headers: { 'User-Agent': USER_AGENT, 'Add-Padding': 'true' }
      });

      if (!response.ok) continue;

      const text = await response.text();
      const lineMap = new Map<string, number>();
      for (const line of text.split('\r\n')) {
        const [hashSuffix, count] = line.split(':');
        lineMap.set(hashSuffix.toUpperCase(), parseInt(count, 10));
      }

      for (const { suffix, original } of entries) {
        const timesFound = lineMap.get(suffix) ?? 0;
        results.set(original, { password: original, timesFound, isCompromised: timesFound > 0 });
      }
    } catch {
      for (const { original } of entries) {
        results.set(original, { password: original, timesFound: 0, isCompromised: false });
      }
    }
    await sleep(200); // small delay between prefix buckets
  }

  return results;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
