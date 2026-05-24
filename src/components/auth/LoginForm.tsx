import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock, Shield, AlertCircle, Fingerprint } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';

interface LoginFormProps {
  onSwitchToSignup: () => void;
}

export function LoginForm({ onSwitchToSignup }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const { login, lockoutUntil, failedAttempts } = useAuthStore();
  const { toast } = useToast();

  const isLockedOut = lockoutUntil ? Date.now() < lockoutUntil : false;
  const lockoutSeconds = lockoutUntil ? Math.ceil((lockoutUntil - Date.now()) / 1000) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut) return;

    setError('');
    setIsLoading(true);

    try {
      await login(email.trim().toLowerCase(), masterPassword);
      toast.success('Vault unlocked');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setError(msg);
      if (failedAttempts + 1 >= 5) {
        setError(`Too many failed attempts. Locked for 30 seconds.`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="w-full max-w-sm"
    >
      {/* Logo */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-600/20 border border-primary-500/30 rounded-2xl mb-4">
          <Shield className="text-primary-400" size={32} />
        </div>
        <h1 className="text-2xl font-bold text-vault-text">KeyVault</h1>
        <p className="text-vault-muted text-sm mt-1">Your zero-knowledge password manager</p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          autoFocus
          required
          leftIcon={<Mail size={16} />}
        />

        <Input
          label="Master Password"
          type="password"
          value={masterPassword}
          onChange={(e) => setMasterPassword(e.target.value)}
          placeholder="Your master password"
          autoComplete="current-password"
          required
          showPasswordToggle
          leftIcon={<Lock size={16} />}
        />

        {error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="flex items-start gap-2 p-3 bg-red-950/50 border border-red-800/50 rounded-lg text-sm text-red-300"
          >
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </motion.div>
        )}

        {isLockedOut && (
          <div className="flex items-center gap-2 p-3 bg-yellow-950/50 border border-yellow-800/50 rounded-lg text-sm text-yellow-300">
            <AlertCircle size={16} />
            <span>Account locked. Please wait {lockoutSeconds} seconds.</span>
          </div>
        )}

        {failedAttempts > 0 && !isLockedOut && (
          <p className="text-xs text-orange-400 text-center">
            {5 - failedAttempts} attempt{5 - failedAttempts !== 1 ? 's' : ''} remaining before lockout
          </p>
        )}

        <Button
          type="submit"
          fullWidth
          isLoading={isLoading}
          disabled={isLockedOut || !email || !masterPassword}
          leftIcon={<Lock size={16} />}
        >
          Unlock Vault
        </Button>
      </form>

      {/* Security notice */}
      <div className="mt-6 p-3 bg-slate-800/50 rounded-lg border border-slate-700">
        <p className="text-xs text-slate-400 text-center leading-relaxed">
          🔒 Your master password never leaves this device.
          All data is encrypted locally before sync.
        </p>
      </div>

      {/* Switch to signup */}
      <p className="text-center text-sm text-vault-muted mt-6">
        Don't have an account?{' '}
        <button
          onClick={onSwitchToSignup}
          className="text-primary-400 hover:text-primary-300 font-medium transition-colors"
        >
          Create one
        </button>
      </p>
    </motion.div>
  );
}
