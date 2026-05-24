import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield, Search, Copy, Lock, ExternalLink, Key, Check, Zap, LogOut,
  RefreshCw, AlertTriangle, Activity, ClipboardList,
} from 'lucide-react';
import {
  deriveWrappingKey,
  unwrapVaultKey,
  decrypt,
  encrypt,
  hashDomain,
  sha1,
} from '../../../src/lib/crypto';
import {
  extSignIn,
  extGetUserRecord,
  extFetchCredentials,
  extUpsertCredential,
} from '../../lib/supabase';
import {
  getCreds, setCreds, isUnlocked, setUnlocked,
  getStoredUser, setStoredUser, clearStoredUser,
  getPendingQueue, clearPendingQueue,
  addPendingGenerated,
  type CachedCredential,
} from '../../lib/extStorage';
import { getRootDomain } from '../../lib/urlMatcher';
import {
  generatePassword,
  analyzePassword,
  DEFAULT_GENERATOR_SETTINGS,
} from '../../../src/lib/passwordGenerator';
import type { Credential, GeneratorSettings } from '../../../src/types';

// ─── Types ────────────────────────────────────────────────────────────────────

type View = 'loading' | 'signin' | 'locked' | 'vault';
type Tab  = 'vault' | 'generate' | 'health';

interface BreachStatus { [id: string]: 'checking' | 'safe' | 'pwned' | 'error' }

// ─── Strength helpers ─────────────────────────────────────────────────────────

const STRENGTH_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#10b981'];
const STRENGTH_LABELS = ['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'];

function strengthColor(s: number) { return STRENGTH_COLORS[Math.min(s, 4)]; }
function strengthLabel(s: number) { return STRENGTH_LABELS[Math.min(s, 4)]; }

// ─── Vault health score ───────────────────────────────────────────────────────

function computeHealth(creds: CachedCredential[]) {
  if (!creds.length) return { score: 100, weak: 0, reused: 0 };

  const pwCounts = new Map<string, number>();
  for (const c of creds) pwCounts.set(c.password, (pwCounts.get(c.password) ?? 0) + 1);

  let weak = 0, reused = 0;
  for (const c of creds) {
    const s = analyzePassword(c.password).strength;
    if (s < 2) weak++;
    if ((pwCounts.get(c.password) ?? 0) > 1) reused++;
  }

  const penalty = (weak * 12) + (reused * 8);
  const score = Math.max(0, 100 - Math.round((penalty / creds.length)));
  return { score, weak, reused };
}

// ─── Breach check (k-anonymity) ───────────────────────────────────────────────

async function checkBreach(password: string): Promise<boolean> {
  const hash   = await sha1(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5).toUpperCase();
  const res    = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
    headers: { 'Add-Padding': 'true' },
  });
  if (!res.ok) throw new Error('HIBP error');
  const text = await res.text();
  return text.split('\r\n').some(line => line.split(':')[0] === suffix);
}

// ─── App ──────────────────────────────────────────────────────────────────────

export function PopupApp() {
  const [view,       setView]       = useState<View>('loading');
  const [tab,        setTab]        = useState<Tab>('vault');
  const [email,      setEmail]      = useState('');
  const [masterPw,   setMasterPw]   = useState('');
  const [error,      setError]      = useState('');
  const [busy,       setBusy]       = useState(false);
  const [creds,      setCachedCreds] = useState<CachedCredential[]>([]);
  const [query,      setQuery]      = useState('');
  const [currentHash,setCurrentHash] = useState('');
  const [copied,     setCopied]     = useState<string | null>(null);

  // Generator state
  const [genSettings, setGenSettings] = useState<GeneratorSettings>(DEFAULT_GENERATOR_SETTINGS);
  const [generated,   setGenerated]   = useState('');
  const [genCopied,   setGenCopied]   = useState(false);

  // Health / breach state
  const [breachStatus, setBreachStatus] = useState<BreachStatus>({});
  const [scanning,     setScanning]     = useState(false);

  // ─── Init ────────────────────────────────────────────────────────────────

  useEffect(() => {
    (async () => {
      if (await isUnlocked()) {
        setCachedCreds(await getCreds());
        setCurrentHash(await getTabDomainHash());
        setView('vault');
      } else {
        const user = await getStoredUser();
        setView(user ? 'locked' : 'signin');
      }
    })();

    const handler = (changes: Record<string, browser.storage.StorageChange>) => {
      if ('kv_creds' in changes) {
        const updated = (changes['kv_creds'].newValue as CachedCredential[]) ?? [];
        setCachedCreds(updated);
      }
    };
    browser.storage.session.onChanged.addListener(handler);
    return () => browser.storage.session.onChanged.removeListener(handler);
  }, []);

  async function getTabDomainHash() {
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      return tab?.url ? hashDomain(tab.url) : '';
    } catch { return ''; }
  }

  // ─── Unlock ──────────────────────────────────────────────────────────────

  async function unlockWithKey(vaultKey: CryptoKey, userId: string) {
    const pending = await getPendingQueue();
    if (pending.length > 0) {
      for (const item of pending) {
        try {
          const { encryptedData, iv } = await encrypt(item, vaultKey);
          const domainHash = await hashDomain(item.siteUrl);
          await extUpsertCredential({ id: item.id, userId, profileId: '', encryptedData, iv, domainHash });
        } catch {}
      }
      await clearPendingQueue();
    }

    const encList = await extFetchCredentials(userId);
    const decrypted: CachedCredential[] = [];
    for (const enc of encList) {
      try {
        const cred = await decrypt<Credential>(enc.encryptedData, enc.iv, vaultKey);
        decrypted.push({
          id: enc.id, siteName: cred.siteName, siteUrl: cred.siteUrl,
          username: cred.username, password: cred.password,
          domainHash: enc.domainHash, profileId: enc.profileId,
        });
      } catch {}
    }

    await setCreds(decrypted);
    await setUnlocked(true);
    setCachedCreds(decrypted);
    setCurrentHash(await getTabDomainHash());
    browser.runtime.sendMessage({ type: 'UNLOCKED' }).catch(() => {});
    setView('vault');
  }

  // ─── Auth handlers ────────────────────────────────────────────────────────

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const { data, error: err } = await extSignIn(email.trim().toLowerCase());
      if (err || !data.user) throw new Error(err?.message ?? 'Sign in failed');
      const record    = await extGetUserRecord(data.user.id);
      const wrapping  = await deriveWrappingKey(masterPw, email.trim().toLowerCase());
      const vaultKey  = await unwrapVaultKey(record.encrypted_vault_key, wrapping);
      await setStoredUser({ id: data.user.id, email: email.trim().toLowerCase(), encryptedVaultKey: record.encrypted_vault_key, defaultProfileId: record.default_profile_id ?? '' });
      await unlockWithKey(vaultKey, data.user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally { setBusy(false); }
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const user = await getStoredUser();
      if (!user) { setView('signin'); return; }
      const wrapping = await deriveWrappingKey(masterPw, user.email);
      const vaultKey = await unwrapVaultKey(user.encryptedVaultKey, wrapping);
      await unlockWithKey(vaultKey, user.id);
    } catch {
      setError('Incorrect master password');
    } finally { setMasterPw(''); setBusy(false); }
  }

  async function handleLock() {
    await setUnlocked(false);
    await browser.runtime.sendMessage({ type: 'LOCK' }).catch(() => {});
    setCachedCreds([]);
    setView((await getStoredUser()) ? 'locked' : 'signin');
  }

  async function handleSignOut() {
    await setUnlocked(false);
    await clearStoredUser();
    await browser.runtime.sendMessage({ type: 'LOCK' }).catch(() => {});
    setCachedCreds([]); setEmail(''); setMasterPw('');
    setView('signin');
  }

  // ─── Copy / autofill ─────────────────────────────────────────────────────

  async function handleCopy(text: string, key: string) {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
    setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30_000);
  }

  async function handleAutofill(cred: CachedCredential) {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url) { window.close(); return; }

    const tabHash  = await hashDomain(tab.url);
    if (tabHash !== cred.domainHash) {
      setError('Domain mismatch — autofill blocked (possible phishing).');
      return;
    }
    await browser.tabs.sendMessage(tab.id, {
      type: 'AUTOFILL',
      payload: { username: cred.username, password: cred.password },
    }).catch(() => {});
    window.close();
  }

  // ─── Generator ────────────────────────────────────────────────────────────

  const regenerate = useCallback(() => {
    const result = generatePassword(genSettings);
    setGenerated(result.password);
    setGenCopied(false);
  }, [genSettings]);

  useEffect(() => { regenerate(); }, [genSettings]);

  async function copyGenerated() {
    if (!generated) return;
    await navigator.clipboard.writeText(generated);
    setGenCopied(true);
    setTimeout(() => setGenCopied(false), 2000);
    setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30_000);

    // Track this generated password against the active tab so the content
    // script can link it back when the user pastes it into a form (Dominos bug fix)
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (tab?.id && tab.url) {
        const hash = await sha1(generated);
        await addPendingGenerated({
          tabId: tab.id,
          tabUrl: tab.url,
          rootDomain: getRootDomain(tab.url),
          passwordHash: hash.slice(0, 8),
          generatedAt: Date.now(),
        });
      }
    } catch { /* non-critical */ }
  }

  // ─── Breach scan ──────────────────────────────────────────────────────────

  async function runBreachScan() {
    setScanning(true);
    const next: BreachStatus = {};
    for (const c of creds) {
      next[c.id] = 'checking';
      setBreachStatus({ ...next });
      try {
        const pwned = await checkBreach(c.password);
        next[c.id] = pwned ? 'pwned' : 'safe';
      } catch {
        next[c.id] = 'error';
      }
      setBreachStatus({ ...next });
      await new Promise(r => setTimeout(r, 250)); // rate-limit
    }
    setScanning(false);
  }

  // ─── Filtered lists ───────────────────────────────────────────────────────

  const pageMatches = creds.filter(c => c.domainHash === currentHash);
  const filtered = query.trim()
    ? creds.filter(c =>
        c.siteName.toLowerCase().includes(query.toLowerCase()) ||
        c.username.toLowerCase().includes(query.toLowerCase()) ||
        c.siteUrl.toLowerCase().includes(query.toLowerCase()))
    : creds;

  const health = computeHealth(creds);

  // ─── Views: loading / signin / locked ────────────────────────────────────

  if (view === 'loading') {
    return (
      <div className="w-80 h-36 flex items-center justify-center bg-slate-900">
        <div className="w-5 h-5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (view === 'signin' || view === 'locked') {
    return (
      <div className="w-80 bg-slate-900 text-white p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600/20 border border-indigo-500/30 rounded-xl flex items-center justify-center">
            <Shield className="text-indigo-400" size={20} />
          </div>
          <div>
            <h1 className="font-bold text-white">KeyVault</h1>
            <p className="text-xs text-slate-400">
              {view === 'signin' ? 'Sign in to unlock your vault' : 'Vault is locked'}
            </p>
          </div>
        </div>

        <form onSubmit={view === 'signin' ? handleSignIn : handleUnlock} className="space-y-3">
          {view === 'signin' && (
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="Email" autoFocus
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          )}
          <input type="password" value={masterPw} onChange={e => setMasterPw(e.target.value)}
            placeholder="Master password" autoFocus={view === 'locked'}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <button type="submit"
            disabled={busy || !masterPw || (view === 'signin' && !email)}
            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2">
            {busy
              ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              : <><Lock size={14} />{view === 'signin' ? 'Sign In & Unlock' : 'Unlock Vault'}</>}
          </button>
          {view === 'locked' && (
            <button type="button" onClick={() => { setView('signin'); setError(''); }}
              className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors py-1">
              Use a different account
            </button>
          )}
        </form>
      </div>
    );
  }

  // ─── Vault view ───────────────────────────────────────────────────────────

  return (
    <div className="w-80 bg-slate-900 text-white flex flex-col" style={{ maxHeight: 560 }}>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 flex-shrink-0">
        <div className="flex items-center gap-2">
          <Shield className="text-indigo-400" size={15} />
          <span className="font-semibold text-sm">KeyVault</span>
          <span className="text-xs text-slate-600">{creds.length}</span>
          {/* Health dot */}
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
            style={{ background: health.score >= 80 ? '#14532d' : health.score >= 50 ? '#78350f' : '#450a0a', color: health.score >= 80 ? '#4ade80' : health.score >= 50 ? '#fbbf24' : '#f87171' }}
            title={`Vault health: ${health.score}/100`}
          >
            {health.score}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <button onClick={() => browser.tabs.create({ url: chrome.runtime.getURL('inspector.html') }).then(() => window.close())}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-500 hover:text-indigo-400 transition-colors"
            title="Open inspector">
            <ClipboardList size={13} />
          </button>
          <button onClick={async () => { await browser.tabs.create({ url: import.meta.env.VITE_WEB_APP_URL ?? 'https://key-vault-project-green.vercel.app' }); window.close(); }}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-500 hover:text-white transition-colors"
            title="Open web vault">
            <ExternalLink size={13} />
          </button>
          <button onClick={handleLock}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-500 hover:text-white transition-colors"
            title="Lock vault">
            <Lock size={13} />
          </button>
          <button onClick={handleSignOut}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-500 hover:text-red-400 transition-colors"
            title="Sign out">
            <LogOut size={13} />
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2 bg-red-900/30 border-b border-red-800/50 text-xs text-red-400 flex items-center gap-2">
          <AlertTriangle size={12} /> {error}
          <button onClick={() => setError('')} className="ml-auto text-red-600 hover:text-red-400">×</button>
        </div>
      )}

      {/* Tab content */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0">

        {/* ── VAULT TAB ─────────────────────────────────────── */}
        {tab === 'vault' && (
          <>
            <div className="px-3 py-2 border-b border-slate-800 flex-shrink-0">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <input value={query} onChange={e => setQuery(e.target.value)}
                  placeholder="Search passwords…" autoFocus
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {!query && pageMatches.length > 0 && (
                <>
                  <p className="px-4 pt-2.5 pb-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">This page</p>
                  {pageMatches.map(c => (
                    <CredRow key={c.id} cred={c} copied={copied} breachStatus={breachStatus[c.id]}
                      onCopy={handleCopy} onFill={handleAutofill} fill />
                  ))}
                  <p className="px-4 pt-2.5 pb-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wider border-t border-slate-800 mt-1">All passwords</p>
                </>
              )}
              {filtered.length === 0
                ? <p className="p-6 text-center text-sm text-slate-500">
                    {creds.length === 0 ? 'Vault is empty. Add passwords in the web app.' : 'No matches.'}
                  </p>
                : filtered.map(c => (
                    <CredRow key={c.id} cred={c} copied={copied} breachStatus={breachStatus[c.id]}
                      onCopy={handleCopy} onFill={handleAutofill} fill={c.domainHash === currentHash} />
                  ))
              }
            </div>
          </>
        )}

        {/* ── GENERATE TAB ──────────────────────────────────── */}
        {tab === 'generate' && (
          <GenerateTab
            settings={genSettings}
            setSettings={setGenSettings}
            generated={generated}
            genCopied={genCopied}
            onRegenerate={regenerate}
            onCopy={copyGenerated}
          />
        )}

        {/* ── HEALTH TAB ────────────────────────────────────── */}
        {tab === 'health' && (
          <HealthTab
            creds={creds}
            health={health}
            breachStatus={breachStatus}
            scanning={scanning}
            onScan={runBreachScan}
          />
        )}
      </div>

      {/* Bottom tab bar */}
      <div className="flex border-t border-slate-800 flex-shrink-0">
        {([
          { id: 'vault',    icon: Key,      label: 'Vault'    },
          { id: 'generate', icon: RefreshCw, label: 'Generate' },
          { id: 'health',   icon: Activity,  label: 'Health'   },
        ] as const).map(({ id, icon: Icon, label }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
              tab === id ? 'text-indigo-400 bg-indigo-900/20' : 'text-slate-500 hover:text-slate-300'
            }`}>
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── CredRow ─────────────────────────────────────────────────────────────────

function CredRow({ cred, copied, breachStatus, onCopy, onFill, fill }: {
  cred: CachedCredential;
  copied: string | null;
  breachStatus?: BreachStatus[string];
  onCopy: (t: string, k: string) => void;
  onFill: (c: CachedCredential) => void;
  fill: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-800/60 group transition-colors">
      <div className="w-7 h-7 rounded-lg bg-indigo-900/60 border border-indigo-800/40 flex items-center justify-center text-[11px] font-bold text-indigo-300 flex-shrink-0 relative">
        {cred.siteName.charAt(0).toUpperCase()}
        {breachStatus === 'pwned' && (
          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-600 rounded-full flex items-center justify-center text-white" style={{ fontSize: 8 }}>!</span>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white truncate leading-tight">{cred.siteName}</p>
        <p className="text-xs text-slate-500 truncate leading-tight">{cred.username}</p>
      </div>
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        {fill && (
          <button onClick={() => onFill(cred)}
            className="p-1.5 rounded hover:bg-indigo-600/30 text-indigo-400 hover:text-indigo-300 transition-colors"
            title="Autofill">
            <Zap size={12} />
          </button>
        )}
        <button onClick={() => onCopy(cred.username, `${cred.id}-u`)}
          className="p-1.5 rounded hover:bg-slate-700 text-slate-500 hover:text-white transition-colors"
          title="Copy username">
          {copied === `${cred.id}-u` ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
        </button>
        <button onClick={() => onCopy(cred.password, `${cred.id}-p`)}
          className="p-1.5 rounded hover:bg-slate-700 text-slate-500 hover:text-white transition-colors"
          title="Copy password">
          {copied === `${cred.id}-p` ? <Check size={12} className="text-emerald-400" /> : <Key size={12} />}
        </button>
      </div>
    </div>
  );
}

// ─── GenerateTab ──────────────────────────────────────────────────────────────

function GenerateTab({ settings, setSettings, generated, genCopied, onRegenerate, onCopy }: {
  settings: GeneratorSettings;
  setSettings: (s: GeneratorSettings) => void;
  generated: string;
  genCopied: boolean;
  onRegenerate: () => void;
  onCopy: () => void;
}) {
  const analysis = generated ? analyzePassword(generated) : null;
  const s = analysis?.strength ?? 0;

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      {/* Generated password display */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-3 space-y-2">
        <p className="font-mono text-sm text-white break-all leading-relaxed min-h-[40px]">
          {generated || '—'}
        </p>
        {/* Strength bar */}
        <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${(s / 4) * 100}%`, background: strengthColor(s) }}
          />
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: strengthColor(s) }}>{strengthLabel(s)}</span>
          <span className="text-slate-500">{analysis ? `${Math.round(analysis.entropy)} bits` : ''}</span>
        </div>
      </div>

      {/* Options */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Length: {settings.length}</span>
        </div>
        <input type="range" min={8} max={64} value={settings.length}
          onChange={e => setSettings({ ...settings, length: +e.target.value })}
          className="w-full accent-indigo-500" />

        <div className="grid grid-cols-2 gap-2 mt-1">
          {([
            ['uppercase', 'Uppercase A–Z'],
            ['lowercase', 'Lowercase a–z'],
            ['numbers',   'Numbers 0–9'],
            ['symbols',   'Symbols !@#…'],
          ] as const).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox"
                checked={!!settings[key as keyof GeneratorSettings]}
                onChange={e => setSettings({ ...settings, [key]: e.target.checked })}
                className="accent-indigo-500 w-3.5 h-3.5" />
              {label}
            </label>
          ))}
        </div>
      </div>

      {/* Buttons */}
      <div className="flex gap-2">
        <button onClick={onRegenerate}
          className="flex-1 py-2 bg-slate-800 border border-slate-700 hover:bg-slate-700 rounded-lg text-sm text-slate-300 flex items-center justify-center gap-1.5 transition-colors">
          <RefreshCw size={12} /> Regenerate
        </button>
        <button onClick={onCopy}
          className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 transition-colors">
          {genCopied ? <><Check size={12} /> Copied!</> : <><Copy size={12} /> Copy</>}
        </button>
      </div>
    </div>
  );
}

// ─── HealthTab ────────────────────────────────────────────────────────────────

function HealthTab({ creds, health, breachStatus, scanning, onScan }: {
  creds: CachedCredential[];
  health: { score: number; weak: number; reused: number };
  breachStatus: BreachStatus;
  scanning: boolean;
  onScan: () => void;
}) {
  const pwnedCount = Object.values(breachStatus).filter(v => v === 'pwned').length;
  const scoreColor = health.score >= 80 ? '#4ade80' : health.score >= 50 ? '#fbbf24' : '#f87171';

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3">
      {/* Score ring */}
      <div className="flex items-center gap-4 bg-slate-800 border border-slate-700 rounded-xl p-4">
        <div className="relative w-14 h-14 flex-shrink-0">
          <svg viewBox="0 0 36 36" className="w-14 h-14 -rotate-90">
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="#1e293b" strokeWidth="3" />
            <circle cx="18" cy="18" r="15.9" fill="none" stroke={scoreColor} strokeWidth="3"
              strokeDasharray={`${health.score} 100`} strokeLinecap="round" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-bold text-sm"
            style={{ color: scoreColor }}>
            {health.score}
          </span>
        </div>
        <div className="flex-1 space-y-1">
          <p className="text-sm font-semibold text-white">Vault Health</p>
          <p className="text-xs text-slate-400">{creds.length} passwords stored</p>
          {health.weak   > 0 && <p className="text-xs text-amber-400">⚠ {health.weak} weak password{health.weak  !== 1 ? 's' : ''}</p>}
          {health.reused > 0 && <p className="text-xs text-amber-400">⚠ {health.reused} reused password{health.reused !== 1 ? 's' : ''}</p>}
          {pwnedCount    > 0 && <p className="text-xs text-red-400">🚨 {pwnedCount} breached password{pwnedCount !== 1 ? 's' : ''}</p>}
          {health.weak === 0 && health.reused === 0 && pwnedCount === 0 && (
            <p className="text-xs text-emerald-400">✓ No issues found</p>
          )}
        </div>
      </div>

      {/* Breach scan */}
      <button onClick={onScan} disabled={scanning || creds.length === 0}
        className="w-full py-2.5 bg-slate-800 border border-slate-700 hover:bg-slate-700 disabled:opacity-50 rounded-lg text-sm flex items-center justify-center gap-2 transition-colors">
        {scanning
          ? <><div className="w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" /> Scanning…</>
          : <><AlertTriangle size={13} className="text-amber-400" /> Check for Breaches (HIBP)</>}
      </button>

      {/* Per-credential results */}
      {Object.keys(breachStatus).length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Scan Results</p>
          {creds.map(c => {
            const st = breachStatus[c.id];
            if (!st) return null;
            const icon = st === 'checking' ? '⏳' : st === 'pwned' ? '🚨' : st === 'error' ? '⚠' : '✓';
            const col  = st === 'pwned' ? 'text-red-400' : st === 'safe' ? 'text-emerald-400' : 'text-slate-400';
            return (
              <div key={c.id} className="flex items-center justify-between py-1 px-2 rounded-lg hover:bg-slate-800/50">
                <span className="text-xs text-slate-300 truncate flex-1 mr-2">{c.siteName}</span>
                <span className={`text-xs font-medium ${col}`}>{icon} {st}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
