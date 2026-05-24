/**
 * Tests for URL normalization used in credential matching.
 * These run against src/lib/crypto.ts extractDomain which must be consistent
 * with extension/lib/urlMatcher.ts getRootDomain.
 */
import { describe, it, expect } from 'vitest';
import { extractDomain } from './crypto';

// We test extractDomain (used for hashDomain / storage) directly.
// The extension's getRootDomain uses identical logic — tested implicitly.

describe('extractDomain — mobile subdomain normalization', () => {
  it('strips m. subdomain', () => {
    expect(extractDomain('https://m.dominos.com/menu')).toBe('dominos.com');
  });

  it('strips app. subdomain', () => {
    expect(extractDomain('https://app.slack.com/client')).toBe('slack.com');
  });

  it('strips auth. subdomain', () => {
    expect(extractDomain('https://auth.atlassian.com/login')).toBe('atlassian.com');
  });

  it('strips accounts. subdomain', () => {
    expect(extractDomain('https://accounts.google.com')).toBe('google.com');
  });

  it('strips mobile. subdomain', () => {
    expect(extractDomain('https://mobile.twitter.com')).toBe('twitter.com');
  });

  it('strips secure. subdomain', () => {
    expect(extractDomain('https://secure.bankofamerica.com')).toBe('bankofamerica.com');
  });

  it('strips www. subdomain', () => {
    expect(extractDomain('https://www.github.com')).toBe('github.com');
  });

  it('bare domain without protocol', () => {
    expect(extractDomain('dominos.com')).toBe('dominos.com');
  });
});

describe('extractDomain — compound TLD handling', () => {
  it('preserves bbc.co.uk', () => {
    expect(extractDomain('https://bbc.co.uk/news')).toBe('bbc.co.uk');
  });

  it('strips m. from bbc.co.uk', () => {
    expect(extractDomain('https://m.bbc.co.uk')).toBe('bbc.co.uk');
  });

  it('handles com.au', () => {
    expect(extractDomain('https://www.woolworths.com.au')).toBe('woolworths.com.au');
  });

  it('handles co.in', () => {
    expect(extractDomain('https://m.flipkart.co.in')).toBe('flipkart.co.in');
  });
});

describe('extractDomain — cross-variant matching', () => {
  it('http and https resolve to same domain', () => {
    expect(extractDomain('http://dominos.com')).toBe(extractDomain('https://dominos.com'));
  });

  it('mobile and desktop URL resolve to same domain', () => {
    expect(extractDomain('https://m.dominos.com/order')).toBe(extractDomain('https://dominos.com/order'));
  });

  it('app subdomain resolves same as root', () => {
    expect(extractDomain('https://app.notion.so/page')).toBe(extractDomain('https://notion.so'));
  });

  it('different sites do not collide', () => {
    expect(extractDomain('https://github.com')).not.toBe(extractDomain('https://gitlab.com'));
  });
});
