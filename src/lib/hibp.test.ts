import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkPasswordBreached } from './hibp';

// ─── checkPasswordBreached (HIBP k-anonymity) ─────────────────────────────────
// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
// prefix = "5BAA6", suffix = "1E4C9B93F3F0682250B6CF8331B7EE68FD8"

const KNOWN_HASH_SUFFIX = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';

function makeHibpResponse(lines: string[], ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 503,
    text: () => Promise.resolve(lines.join('\r\n')),
  } as unknown as Response;
}

describe('checkPasswordBreached', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects a compromised password', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      makeHibpResponse([`${KNOWN_HASH_SUFFIX}:12345`])
    );

    const result = await checkPasswordBreached('password');
    expect(result.isCompromised).toBe(true);
    expect(result.timesFound).toBe(12345);
    expect(result.password).toBe('password');
  });

  it('reports safe for a password not in the list', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      makeHibpResponse(['AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:1'])
    );

    const result = await checkPasswordBreached('password');
    expect(result.isCompromised).toBe(false);
    expect(result.timesFound).toBe(0);
  });

  it('sends only the 5-char prefix (k-anonymity)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(makeHibpResponse([]));

    await checkPasswordBreached('password').catch(() => {});
    const calledUrl = vi.mocked(fetch).mock.calls[0][0] as string;
    expect(calledUrl).toContain('/range/5BAA6');
    expect(calledUrl).not.toContain(KNOWN_HASH_SUFFIX);
  });

  it('throws on non-200 response', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(makeHibpResponse([], false));
    await expect(checkPasswordBreached('any')).rejects.toThrow('HIBP');
  });
});
