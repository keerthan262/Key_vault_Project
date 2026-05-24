import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Shield, Search, CheckCircle2, ExternalLink, RefreshCw, Mail, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import type { BreachInfo } from '@/types';
import { checkEmailBreaches, checkPasswordBreached } from '@/lib/hibp';
import { useVaultStore } from '@/store/vaultStore';
import { useToast } from '@/components/ui/Toast';

export function BreachDashboard() {
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState(localStorage.getItem('hibp_api_key') ?? '');
  const [breachResults, setBreachResults] = useState<{ email: string; breaches: BreachInfo[] } | null>(null);
  const [passwordResult, setPasswordResult] = useState<{ timesFound: number; isCompromised: boolean } | null>(null);
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  const [isCheckingPassword, setIsCheckingPassword] = useState(false);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [progress, setProgress] = useState({ checked: 0, total: 0 });

  const { credentials, stats } = useVaultStore();
  const { toast } = useToast();

  const saveApiKey = () => {
    localStorage.setItem('hibp_api_key', apiKeyInput);
    toast.success('API key saved');
  };

  const handleEmailCheck = async () => {
    if (!emailInput.trim()) return;
    if (!apiKeyInput) { toast.error('HIBP API key required'); return; }

    setIsCheckingEmail(true);
    setBreachResults(null);
    try {
      const breaches = await checkEmailBreaches(emailInput.trim(), apiKeyInput);
      setBreachResults({ email: emailInput.trim(), breaches });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Breach check failed');
    } finally {
      setIsCheckingEmail(false);
    }
  };

  const handlePasswordCheck = async () => {
    if (!passwordInput) return;
    setIsCheckingPassword(true);
    setPasswordResult(null);
    try {
      const result = await checkPasswordBreached(passwordInput);
      setPasswordResult(result);
    } catch (err) {
      toast.error('Password check failed');
    } finally {
      setIsCheckingPassword(false);
    }
  };

  const handleCheckAllEmails = async () => {
    if (!apiKeyInput) { toast.error('HIBP API key required'); return; }
    const emails = [...new Set(credentials.map((c) => c.username).filter((u) => u.includes('@')))];
    if (emails.length === 0) { toast.info('No email addresses found in vault'); return; }

    setIsCheckingAll(true);
    setProgress({ checked: 0, total: emails.length });
    let compromised = 0;

    for (let i = 0; i < emails.length; i++) {
      try {
        const breaches = await checkEmailBreaches(emails[i], apiKeyInput);
        if (breaches.length > 0) compromised++;
        setProgress({ checked: i + 1, total: emails.length });
        if (i < emails.length - 1) await new Promise((r) => setTimeout(r, 1500));
      } catch { setProgress({ checked: i + 1, total: emails.length }); }
    }

    setIsCheckingAll(false);
    toast.success(`Scan complete. ${compromised} email${compromised !== 1 ? 's' : ''} found in breaches.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-red-950/40 border border-red-800/40 rounded-xl">
          <AlertTriangle className="text-red-400" size={20} />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-vault-text">Breach Monitor</h2>
          <p className="text-sm text-vault-muted">Check if your accounts appear in data breaches</p>
        </div>
      </div>

      {/* API Key */}
      <div className="bg-vault-surface border border-vault-border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-vault-text">HaveIBeenPwned API Key</p>
        <p className="text-xs text-vault-muted">
          Get a free key at{' '}
          <a href="https://haveibeenpwned.com/API/Key" target="_blank" rel="noopener noreferrer" className="text-primary-400 hover:underline">
            haveibeenpwned.com/API/Key
          </a>
        </p>
        <div className="flex gap-2">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="Enter HIBP API key"
            className="flex-1 bg-slate-900 border border-vault-border rounded-lg px-3 py-2 text-sm text-vault-text focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <Button size="sm" variant="secondary" onClick={saveApiKey}>Save</Button>
        </div>
      </div>

      {/* Email check */}
      <div className="bg-vault-surface border border-vault-border rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Mail size={16} className="text-vault-muted" />
          <h3 className="font-medium text-vault-text">Check Email Address</h3>
        </div>
        <div className="flex gap-2">
          <Input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="email@example.com"
            onKeyDown={(e) => e.key === 'Enter' && handleEmailCheck()}
          />
          <Button
            onClick={handleEmailCheck}
            isLoading={isCheckingEmail}
            disabled={!emailInput.trim()}
            leftIcon={<Search size={14} />}
          >
            Check
          </Button>
        </div>

        {/* Email results */}
        <AnimatePresence>
          {breachResults && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="space-y-3"
            >
              {breachResults.breaches.length === 0 ? (
                <div className="flex items-center gap-3 p-3 bg-emerald-950/40 border border-emerald-800/40 rounded-xl">
                  <CheckCircle2 className="text-emerald-400" size={18} />
                  <p className="text-sm text-emerald-300">
                    {breachResults.email} was not found in any known data breaches.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 p-3 bg-red-950/40 border border-red-800/40 rounded-xl">
                    <AlertTriangle className="text-red-400" size={16} />
                    <p className="text-sm text-red-300">
                      Found in <strong>{breachResults.breaches.length}</strong> data breach{breachResults.breaches.length !== 1 ? 'es' : ''}
                    </p>
                  </div>
                  {breachResults.breaches.map((breach) => (
                    <BreachCard key={breach.Name} breach={breach} />
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Password check */}
      <div className="bg-vault-surface border border-vault-border rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Lock size={16} className="text-vault-muted" />
          <h3 className="font-medium text-vault-text">Check Password</h3>
          <Badge variant="success" size="sm">k-anonymity</Badge>
        </div>
        <p className="text-xs text-vault-muted">
          Only the first 5 chars of a SHA-1 hash are sent — your password never leaves your device.
        </p>
        <div className="flex gap-2">
          <Input
            type="password"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="Password to check"
            showPasswordToggle
          />
          <Button
            onClick={handlePasswordCheck}
            isLoading={isCheckingPassword}
            disabled={!passwordInput}
            leftIcon={<Shield size={14} />}
          >
            Check
          </Button>
        </div>

        {passwordResult && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {passwordResult.isCompromised ? (
              <div className="flex items-start gap-3 p-3 bg-red-950/40 border border-red-800/40 rounded-xl">
                <AlertTriangle className="text-red-400 flex-shrink-0 mt-0.5" size={16} />
                <div>
                  <p className="text-sm text-red-300 font-medium">Password compromised!</p>
                  <p className="text-xs text-red-400/70 mt-1">
                    Seen {passwordResult.timesFound.toLocaleString()} time{passwordResult.timesFound !== 1 ? 's' : ''} in breach databases.
                    Change this password immediately.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 p-3 bg-emerald-950/40 border border-emerald-800/40 rounded-xl">
                <CheckCircle2 className="text-emerald-400" size={16} />
                <p className="text-sm text-emerald-300">This password was not found in known breach databases.</p>
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* Bulk scan */}
      <div className="bg-vault-surface border border-vault-border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-medium text-vault-text">Scan All Vault Emails</h3>
            <p className="text-xs text-vault-muted mt-1">
              Automatically checks all email addresses stored in your vault
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCheckAllEmails}
            isLoading={isCheckingAll}
            leftIcon={<RefreshCw size={13} />}
          >
            {isCheckingAll ? `${progress.checked}/${progress.total}` : 'Scan All'}
          </Button>
        </div>

        {isCheckingAll && (
          <div className="w-full bg-slate-700 rounded-full h-1.5 overflow-hidden">
            <motion.div
              className="h-full bg-primary-500 rounded-full"
              style={{ width: `${(progress.checked / progress.total) * 100}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function BreachCard({ breach }: { breach: BreachInfo }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border border-red-800/30 rounded-xl overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-3 p-3 hover:bg-slate-800/50 transition-colors text-left"
      >
        <div className="w-8 h-8 bg-slate-700 rounded-lg flex items-center justify-center text-sm font-bold text-vault-muted">
          {breach.Title.charAt(0)}
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-vault-text">{breach.Title}</p>
          <p className="text-xs text-vault-muted">{breach.BreachDate} · {breach.PwnCount.toLocaleString()} accounts</p>
        </div>
        <ExternalLink size={13} className="text-slate-500" />
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-0 border-t border-vault-border space-y-2">
          <p className="text-xs text-vault-muted leading-relaxed" dangerouslySetInnerHTML={{ __html: breach.Description.replace(/<[^>]*>/g, '') }} />
          <div className="flex flex-wrap gap-1">
            {breach.DataClasses.map((cls) => (
              <Badge key={cls} variant="danger" size="sm">{cls}</Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
