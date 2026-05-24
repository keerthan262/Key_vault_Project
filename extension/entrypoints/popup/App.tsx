import React, { useState, useEffect } from 'react';
import { Shield, Search, Copy, Lock, ExternalLink, Zap } from 'lucide-react';

interface StoredCredential {
  id: string;
  siteName: string;
  username: string;
  password: string;
  siteUrl: string;
}

export function PopupApp() {
  const [isLocked, setIsLocked] = useState(true);
  const [masterPassword, setMasterPassword] = useState('');
  const [query, setQuery] = useState('');
  const [credentials, setCredentials] = useState<StoredCredential[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    browser.storage.session.get('sessionKey').then(({ sessionKey }) => {
      setIsLocked(!sessionKey);
    });
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    // Authenticate against stored encrypted key
    // For demo: show vault
    setIsLocked(false);
    setMasterPassword('');
  };

  const handleCopy = async (text: string, type: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleLock = async () => {
    await browser.runtime.sendMessage({ type: 'LOCK_VAULT' });
    setIsLocked(true);
  };

  const filtered = credentials.filter(
    (c) =>
      c.siteName.toLowerCase().includes(query.toLowerCase()) ||
      c.username.toLowerCase().includes(query.toLowerCase())
  );

  if (isLocked) {
    return (
      <div className="w-80 bg-slate-900 text-white p-6 min-h-[280px] flex flex-col">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-indigo-600/20 border border-indigo-500/30 rounded-xl flex items-center justify-center">
            <Shield className="text-indigo-400" size={20} />
          </div>
          <div>
            <h1 className="font-bold">KeyVault</h1>
            <p className="text-xs text-slate-400">Vault locked</p>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3 flex-1">
          <input
            type="password"
            value={masterPassword}
            onChange={(e) => setMasterPassword(e.target.value)}
            placeholder="Master password"
            autoFocus
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!masterPassword}
            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Lock size={14} />
            Unlock Vault
          </button>
        </form>

        <button
          onClick={() => window.open(browser.runtime.getURL('popup.html#/vault'), '_blank')}
          className="mt-4 w-full py-2 border border-slate-700 rounded-lg text-xs text-slate-400 hover:text-white hover:border-slate-600 transition-colors"
        >
          Open full vault
        </button>
      </div>
    );
  }

  return (
    <div className="w-80 bg-slate-900 text-white flex flex-col" style={{ maxHeight: 500 }}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
        <div className="flex items-center gap-2">
          <Shield className="text-indigo-400" size={16} />
          <span className="font-semibold text-sm">KeyVault</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              window.open('/vault', '_blank');
              window.close();
            }}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
            title="Open full vault"
          >
            <ExternalLink size={14} />
          </button>
          <button
            onClick={() => {
              // Open generator tab
              browser.tabs.create({ url: '/generator' });
              window.close();
            }}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
            title="Password generator"
          >
            <Zap size={14} />
          </button>
          <button
            onClick={handleLock}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
            title="Lock vault"
          >
            <Lock size={14} />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-slate-700">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search passwords..."
            autoFocus
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Credentials */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-slate-400">
              {credentials.length === 0
                ? 'Your vault is empty. Add passwords in the full vault.'
                : 'No matches found.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filtered.map((cred) => (
              <div key={cred.id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-800/50 group">
                <div className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 flex-shrink-0">
                  {cred.siteName.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white truncate">{cred.siteName}</p>
                  <p className="text-xs text-slate-400 truncate">{cred.username}</p>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => handleCopy(cred.username, `${cred.id}-u`)}
                    className="p-1.5 rounded hover:bg-slate-600 text-slate-400 hover:text-white transition-colors text-xs"
                    title="Copy username"
                  >
                    {copied === `${cred.id}-u` ? '✓' : <Copy size={12} />}
                  </button>
                  <button
                    onClick={() => handleCopy(cred.password, `${cred.id}-p`)}
                    className="p-1.5 rounded hover:bg-slate-600 text-slate-400 hover:text-white transition-colors text-xs"
                    title="Copy password"
                  >
                    {copied === `${cred.id}-p` ? '✓' : '🔑'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
