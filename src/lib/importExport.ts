/**
 * Import / Export service.
 * Supports: KeyVault JSON, Google CSV, LastPass CSV, 1Password, Bitwarden JSON, Chrome CSV, Firefox CSV
 */

import type { Credential, ImportResult, ImportSource, ExportOptions } from '@/types';
import { encrypt } from './crypto';
import { jsPDF } from 'jspdf';

// ─── Import ───────────────────────────────────────────────────────────────────

export async function importCredentials(
  file: File,
  source: ImportSource,
  existingDomains: Set<string>
): Promise<ImportResult> {
  const text = await file.text();

  switch (source) {
    case 'keyvault': return importKeyVaultJSON(text);
    case 'google':
    case 'chrome': return importGoogleChromeCsv(text, existingDomains);
    case 'lastpass': return importLastPassCsv(text, existingDomains);
    case '1password': return import1PasswordCsv(text, existingDomains);
    case 'bitwarden': return importBitwardenJson(text, existingDomains);
    case 'firefox': return importFirefoxCsv(text, existingDomains);
    default: throw new Error(`Unsupported import source: ${source}`);
  }
}

function importKeyVaultJSON(json: string): ImportResult {
  const data = JSON.parse(json) as { credentials: Credential[] };
  if (!data.credentials || !Array.isArray(data.credentials)) {
    throw new Error('Invalid KeyVault export format');
  }
  return {
    imported: data.credentials.length,
    skipped: 0,
    errors: [],
    credentials: data.credentials
  };
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length < 2) return [];

  const headers = parseCSVLine(lines[0]);
  return lines
    .slice(1)
    .map((line) => {
      const values = parseCSVLine(line);
      return Object.fromEntries(headers.map((h, i) => [h.trim(), values[i]?.trim() ?? '']));
    })
    .filter((row) => Object.values(row).some((v) => v));
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current); current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

function importGoogleChromeCsv(text: string, existingDomains: Set<string>): ImportResult {
  const rows = parseCsv(text);
  const credentials: Partial<Credential>[] = [];
  const errors: string[] = [];
  let skipped = 0;

  for (const row of rows) {
    const url = row['url'] || row['URL'] || '';
    const username = row['username'] || row['Username'] || '';
    const password = row['password'] || row['Password'] || '';
    const name = row['name'] || row['Name'] || extractDomainName(url);

    if (!username || !password) { errors.push(`Skipped row: missing username or password`); skipped++; continue; }

    const domain = extractDomainName(url);
    if (existingDomains.has(`${username}@${domain}`)) { skipped++; continue; }

    credentials.push({
      siteName: name,
      siteUrl: url,
      username,
      password,
      tags: [],
      favorite: false,
      passwordHistory: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }

  return { imported: credentials.length, skipped, errors, credentials };
}

function importLastPassCsv(text: string, existingDomains: Set<string>): ImportResult {
  const rows = parseCsv(text);
  const credentials: Partial<Credential>[] = [];
  let skipped = 0;
  const errors: string[] = [];

  for (const row of rows) {
    const url = row['url'] || '';
    const username = row['username'] || '';
    const password = row['password'] || '';
    const name = row['name'] || extractDomainName(url);
    const notes = row['extra'] || '';
    const folder = row['grouping'] || undefined;

    if (url === 'http://sn') { skipped++; continue; } // LastPass secure notes
    if (!username && !password) { skipped++; continue; }

    const domain = extractDomainName(url);
    if (existingDomains.has(`${username}@${domain}`)) { skipped++; continue; }

    credentials.push({
      siteName: name,
      siteUrl: url,
      username,
      password,
      notes: notes || undefined,
      folder,
      tags: [],
      favorite: false,
      passwordHistory: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }

  return { imported: credentials.length, skipped, errors, credentials };
}

function import1PasswordCsv(text: string, existingDomains: Set<string>): ImportResult {
  const rows = parseCsv(text);
  const credentials: Partial<Credential>[] = [];
  let skipped = 0;

  for (const row of rows) {
    const url = row['url'] || row['website'] || '';
    const username = row['username'] || row['email'] || '';
    const password = row['password'] || '';
    const name = row['title'] || row['name'] || extractDomainName(url);
    const notes = row['notes'] || '';

    if (!password) { skipped++; continue; }

    const domain = extractDomainName(url);
    if (existingDomains.has(`${username}@${domain}`)) { skipped++; continue; }

    credentials.push({
      siteName: name,
      siteUrl: url,
      username,
      password,
      notes: notes || undefined,
      tags: [],
      favorite: false,
      passwordHistory: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }

  return { imported: credentials.length, skipped, errors: [], credentials };
}

function importBitwardenJson(text: string, existingDomains: Set<string>): ImportResult {
  const data = JSON.parse(text) as { items: Array<Record<string, unknown>> };
  const credentials: Partial<Credential>[] = [];
  let skipped = 0;

  for (const item of data.items ?? []) {
    if (item['type'] !== 1) { skipped++; continue; } // only login items

    const login = item['login'] as Record<string, unknown> | undefined;
    const uris = (login?.['uris'] as Array<{uri: string}> | undefined) ?? [];
    const url = uris[0]?.uri ?? '';
    const username = (login?.['username'] as string) ?? '';
    const password = (login?.['password'] as string) ?? '';
    const name = (item['name'] as string) ?? extractDomainName(url);
    const notes = (item['notes'] as string) ?? '';
    const favorite = (item['favorite'] as boolean) ?? false;

    if (!password) { skipped++; continue; }

    const domain = extractDomainName(url);
    if (existingDomains.has(`${username}@${domain}`)) { skipped++; continue; }

    credentials.push({
      siteName: name,
      siteUrl: url,
      username,
      password,
      notes: notes || undefined,
      tags: [],
      favorite,
      passwordHistory: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }

  return { imported: credentials.length, skipped, errors: [], credentials };
}

function importFirefoxCsv(text: string, existingDomains: Set<string>): ImportResult {
  // Firefox format: url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged
  return importGoogleChromeCsv(text, existingDomains);
}

// ─── Export ───────────────────────────────────────────────────────────────────

export async function exportCredentials(
  credentials: Credential[],
  options: ExportOptions,
  vaultKey?: CryptoKey
): Promise<Blob> {
  switch (options.format) {
    case 'keyvault-encrypted':
      return exportKeyVaultEncrypted(credentials, vaultKey!);
    case 'csv':
      return exportCsv(credentials, options.includePasswords);
    case 'pdf':
      return exportPdf(credentials);
    default:
      throw new Error(`Unknown export format: ${options.format}`);
  }
}

async function exportKeyVaultEncrypted(
  credentials: Credential[],
  vaultKey: CryptoKey
): Promise<Blob> {
  const { encryptedData, iv } = await encrypt({ credentials, exportedAt: new Date().toISOString() }, vaultKey);
  const payload = JSON.stringify({ format: 'keyvault-encrypted-v1', encryptedData, iv });
  return new Blob([payload], { type: 'application/json' });
}

function exportCsv(credentials: Credential[], includePasswords: boolean): Blob {
  const headers = ['Name', 'URL', 'Username', ...(includePasswords ? ['Password'] : []), 'Notes', 'Tags', 'Folder', 'Created'];
  const rows = credentials.map((c) => [
    csvEscape(c.siteName),
    csvEscape(c.siteUrl),
    csvEscape(c.username),
    ...(includePasswords ? [csvEscape(c.password)] : []),
    csvEscape(c.notes ?? ''),
    csvEscape(c.tags.join('; ')),
    csvEscape(c.folder ?? ''),
    csvEscape(c.createdAt)
  ]);

  const content = [headers, ...rows].map((r) => r.join(',')).join('\n');
  return new Blob([content], { type: 'text/csv' });
}

function exportPdf(credentials: Credential[]): Blob {
  const doc = new jsPDF();
  doc.setFontSize(20);
  doc.text('KeyVault — Vault Export', 14, 22);
  doc.setFontSize(11);
  doc.setTextColor(100);
  doc.text(`Exported: ${new Date().toLocaleString()} — Passwords not included for security`, 14, 32);

  let y = 45;
  for (const cred of credentials) {
    if (y > 270) { doc.addPage(); y = 20; }
    doc.setFontSize(13);
    doc.setTextColor(40);
    doc.text(cred.siteName, 14, y);
    y += 6;
    doc.setFontSize(10);
    doc.setTextColor(80);
    doc.text(`URL: ${cred.siteUrl}`, 14, y); y += 5;
    doc.text(`Username: ${cred.username}`, 14, y); y += 5;
    if (cred.folder) { doc.text(`Folder: ${cred.folder}`, 14, y); y += 5; }
    y += 4;
  }

  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
}

// ─── Emergency Kit PDF ────────────────────────────────────────────────────────

export function generateEmergencyKitPdf(email: string): Blob {
  const doc = new jsPDF();

  doc.setFontSize(28);
  doc.setTextColor(99, 102, 241);
  doc.text('KeyVault', 14, 30);

  doc.setFontSize(18);
  doc.setTextColor(30);
  doc.text('Emergency Recovery Kit', 14, 42);

  doc.setFontSize(11);
  doc.setTextColor(60);
  doc.text(`Account: ${email}`, 14, 58);
  doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 65);

  doc.setFontSize(14);
  doc.setTextColor(20);
  doc.text('Important Instructions', 14, 82);

  const instructions = [
    '1. Store this document in a secure physical location (safe, lockbox).',
    '2. Your master password is NOT stored anywhere — only you know it.',
    '3. Without your master password, your vault cannot be decrypted.',
    '4. If you forget your password, your data cannot be recovered.',
    '5. Consider writing your master password hint below (not the full password).',
    '',
    'Master Password Hint:',
    '_______________________________________________',
    '',
    'Recovery Steps:',
    '1. Go to your KeyVault app',
    '2. Enter your email address',
    '3. Enter your master password',
    '4. Your vault will unlock and decrypt locally',
    '',
    'Support: github.com/your-org/keyvault'
  ];

  let y = 95;
  for (const line of instructions) {
    doc.setFontSize(11);
    doc.text(line, 14, y);
    y += line ? 8 : 4;
  }

  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractDomainName(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function csvEscape(value: string): string {
  if (/[,"\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}
