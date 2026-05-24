/**
 * URL normalization for credential matching.
 *
 * Root-domain matching means m.dominos.com, app.dominos.com, and
 * dominos.com all resolve to the same root and share credentials.
 * Compound TLDs (co.uk, com.au, …) are handled via an explicit set.
 */

// Known compound TLDs — we take one extra label so bbc.co.uk → bbc.co.uk not co.uk
const COMPOUND_TLDS = new Set([
  'co.uk','co.in','co.jp','co.nz','co.za','co.au','co.kr',
  'com.au','com.br','com.mx','com.ar','com.cn','com.hk','com.sg',
  'com.tr','com.pk','com.ph','com.ng',
  'net.au','org.au','gov.uk','gov.au','gov.in','ac.uk','me.uk','org.uk',
]);

// Pure-routing subdomains that carry no identity — strip before matching
const ROUTING_PREFIX = /^(www|m|mobile|app|auth|login|account|accounts|secure|api|cdn|static)\./i;

/**
 * Returns the root domain for credential matching.
 *
 * Examples:
 *   https://www.github.com      → github.com
 *   https://m.dominos.com/menu  → dominos.com
 *   https://app.slack.com       → slack.com
 *   https://auth.atlassian.com  → atlassian.com
 *   https://bbc.co.uk           → bbc.co.uk
 *   https://m.bbc.co.uk         → bbc.co.uk
 */
export function getRootDomain(urlOrHostname: string): string {
  let hostname: string;
  try {
    const withProtocol = urlOrHostname.startsWith('http')
      ? urlOrHostname
      : `https://${urlOrHostname}`;
    hostname = new URL(withProtocol).hostname.toLowerCase();
  } catch {
    hostname = urlOrHostname.toLowerCase().trim();
  }

  // Strip routing subdomains iteratively (e.g. m.app.example.com → example.com)
  while (ROUTING_PREFIX.test(hostname)) {
    hostname = hostname.replace(ROUTING_PREFIX, '');
  }

  const parts = hostname.split('.');

  // Check for compound TLD: if last two parts are a known suffix, keep three parts
  if (parts.length >= 3) {
    const possibleCompound = parts.slice(-2).join('.');
    if (COMPOUND_TLDS.has(possibleCompound)) {
      return parts.slice(-3).join('.');
    }
  }

  // Standard: keep last two parts
  return parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
}

/**
 * Returns true if two URLs share the same root domain.
 * Use this for credential matching — not for security checks.
 */
export function domainsMatch(urlA: string, urlB: string): boolean {
  return getRootDomain(urlA) === getRootDomain(urlB);
}

/**
 * Returns the display hostname (full, without protocol/path) for UI labels.
 */
export function getDisplayHost(url: string): string {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
  } catch {
    return url;
  }
}

/**
 * Guesses whether a URL looks like a login page.
 * Used for session-expiry re-login detection.
 */
export function looksLikeLoginPage(url: string): boolean {
  const lower = url.toLowerCase();
  return /\/(login|signin|sign-in|auth|log-in|logon|session\/new)/.test(lower);
}

/**
 * Guesses whether a URL looks like a password-reset/change page.
 */
export function looksLikePasswordResetPage(url: string): boolean {
  const lower = url.toLowerCase();
  return /\/(reset|forgot|change.?password|update.?password|new.?password|password\/edit|account\/security)/.test(lower);
}

// ─── Never-save list ──────────────────────────────────────────────────────────

const NEVER_SAVE_KEY = 'kv_never_save';

export async function getNeverSaveList(): Promise<string[]> {
  const r = await browser.storage.local.get(NEVER_SAVE_KEY);
  return (r[NEVER_SAVE_KEY] as string[]) ?? [];
}

export async function addToNeverSaveList(url: string): Promise<void> {
  const root = getRootDomain(url);
  const list = await getNeverSaveList();
  if (!list.includes(root)) {
    await browser.storage.local.set({ [NEVER_SAVE_KEY]: [...list, root] });
  }
}

export async function isNeverSave(url: string): Promise<boolean> {
  const root = getRootDomain(url);
  const list = await getNeverSaveList();
  return list.includes(root);
}
