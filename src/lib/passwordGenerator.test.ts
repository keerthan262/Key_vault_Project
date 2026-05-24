import { describe, it, expect } from 'vitest';
import {
  generatePassword,
  generateMultiple,
  analyzePassword,
  DEFAULT_GENERATOR_SETTINGS,
} from './passwordGenerator';
import type { GeneratorSettings } from '@/types';

// ─── analyzePassword ──────────────────────────────────────────────────────────

describe('analyzePassword', () => {
  it('gives very weak for short simple passwords', () => {
    const r = analyzePassword('abc');
    expect(r.strength).toBe(0);
    expect(r.strengthLabel).toBe('Very Weak');
  });

  it('gives strong or very strong for long complex passwords', () => {
    const r = analyzePassword('Tr0ub4dor&3-correct-horse!battery');
    expect(r.strength).toBeGreaterThanOrEqual(3);
  });

  it('returns the original password unchanged', () => {
    const pw = 'MyPassword1!';
    expect(analyzePassword(pw).password).toBe(pw);
  });

  it('entropy increases with length', () => {
    const short = analyzePassword('Abc1!');
    const long = analyzePassword('Abc1!Abc1!Abc1!Abc1!Abc1!');
    expect(long.entropy).toBeGreaterThan(short.entropy);
  });
});

// ─── generatePassword (random mode) ──────────────────────────────────────────

describe('generatePassword — random', () => {
  const settings: GeneratorSettings = {
    ...DEFAULT_GENERATOR_SETTINGS,
    mode: 'random',
    length: 20,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeAmbiguous: false,
  };

  it('generates a password of the requested length', () => {
    const { password } = generatePassword(settings);
    expect(password.length).toBe(20);
  });

  it('includes at least one uppercase when required', () => {
    const { password } = generatePassword({ ...settings, length: 40 });
    expect(/[A-Z]/.test(password)).toBe(true);
  });

  it('includes at least one lowercase when required', () => {
    const { password } = generatePassword({ ...settings, length: 40 });
    expect(/[a-z]/.test(password)).toBe(true);
  });

  it('includes at least one digit when required', () => {
    const { password } = generatePassword({ ...settings, length: 40 });
    expect(/[0-9]/.test(password)).toBe(true);
  });

  it('includes at least one symbol when required', () => {
    const { password } = generatePassword({ ...settings, length: 40 });
    expect(/[^A-Za-z0-9]/.test(password)).toBe(true);
  });

  it('excludes ambiguous chars when requested', () => {
    const { password } = generatePassword({ ...settings, length: 100, excludeAmbiguous: true });
    expect(/[0OlI1]/.test(password)).toBe(false);
  });

  it('returns strength ≥ 2 for 20-char complex password', () => {
    const { strength } = generatePassword(settings);
    expect(strength).toBeGreaterThanOrEqual(2);
  });

  it('two calls produce different passwords', () => {
    const a = generatePassword(settings).password;
    const b = generatePassword(settings).password;
    expect(a).not.toBe(b);
  });
});

// ─── generatePassword (passphrase mode) ──────────────────────────────────────

describe('generatePassword — passphrase', () => {
  const settings: GeneratorSettings = {
    ...DEFAULT_GENERATOR_SETTINGS,
    mode: 'passphrase',
    wordCount: 4,
    separator: '-',
    capitalize: true,
    includeNumber: false,
  };

  it('produces exactly 4 words joined by separator', () => {
    const { password } = generatePassword(settings);
    const parts = password.split('-');
    expect(parts.length).toBe(4);
  });

  it('capitalizes first letter of each word when enabled', () => {
    const { password } = generatePassword({ ...settings, capitalize: true });
    password.split('-').forEach((word) => {
      const bare = word.replace(/\d+$/, '');
      expect(bare[0]).toBe(bare[0].toUpperCase());
    });
  });

  it('appends a number to one word when includeNumber is true', () => {
    const { password } = generatePassword({ ...settings, includeNumber: true });
    expect(/\d+/.test(password)).toBe(true);
  });

  it('uses custom separator', () => {
    const { password } = generatePassword({ ...settings, separator: '_' });
    expect(password.includes('_')).toBe(true);
  });
});

// ─── generatePassword (pattern mode) ─────────────────────────────────────────

describe('generatePassword — pattern', () => {
  it('expands A to uppercase', () => {
    const { password } = generatePassword({ ...DEFAULT_GENERATOR_SETTINGS, mode: 'pattern', pattern: 'A' });
    expect(/^[A-Z]$/.test(password)).toBe(true);
  });

  it('expands 9 to digit', () => {
    const { password } = generatePassword({ ...DEFAULT_GENERATOR_SETTINGS, mode: 'pattern', pattern: '9' });
    expect(/^\d$/.test(password)).toBe(true);
  });

  it('preserves literal separator chars', () => {
    const { password } = generatePassword({ ...DEFAULT_GENERATOR_SETTINGS, mode: 'pattern', pattern: 'A-9' });
    expect(password[1]).toBe('-');
  });

  it('output length matches pattern length', () => {
    const pattern = 'Aaa-999-!!';
    const { password } = generatePassword({ ...DEFAULT_GENERATOR_SETTINGS, mode: 'pattern', pattern });
    expect(password.length).toBe(pattern.length);
  });
});

// ─── generatePassword (pronounceable mode) ────────────────────────────────────

describe('generatePassword — pronounceable', () => {
  const settings: GeneratorSettings = {
    ...DEFAULT_GENERATOR_SETTINGS,
    mode: 'pronounceable',
    length: 12,
    numbers: false,
  };

  it('output length is exactly the requested length', () => {
    const { password } = generatePassword(settings);
    expect(password.length).toBe(12);
  });

  it('returns valid strength label', () => {
    const { strengthLabel } = generatePassword(settings);
    expect(['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong']).toContain(strengthLabel);
  });
});

// ─── generateMultiple ─────────────────────────────────────────────────────────

describe('generateMultiple', () => {
  it('generates the requested count', () => {
    const results = generateMultiple(DEFAULT_GENERATOR_SETTINGS, 5);
    expect(results.length).toBe(5);
  });

  it('all generated passwords have the correct length', () => {
    const settings = { ...DEFAULT_GENERATOR_SETTINGS, length: 16 };
    const results = generateMultiple(settings, 10);
    results.forEach(({ password }) => expect(password.length).toBe(16));
  });
});
