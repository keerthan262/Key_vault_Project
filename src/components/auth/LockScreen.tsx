import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Lock, Shield, LogOut, AlertCircle, Fingerprint } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';

export function LockScreen() {
  const [masterPassword, setMasterPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);

  const { user, unlock, logout, failedAttempts, lockoutUntil } = useAuthStore();
  const { toast } = useToast();

  const isLockedOut = lockoutUntil ? Date.now() < lockoutUntil : false;

  useEffect(() => {
    if (!lockoutUntil) return;
    const interval = setInterval(() => {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setCountdown(0);
        clearInterval(interval);
      } else {
        setCountdown(remaining);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [lockoutUntil]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut || !masterPassword) return;

    setError('');
    setIsLoading(true);
    try {
      await unlock(masterPassword);
      toast.success('Vault unlocked');
      setMasterPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect password');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-vault-bg flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-sm"
      >
        {/* Lock icon */}
        <div className="text-center mb-8">
          <motion.div
            animate={{ rotate: [0, -5, 5, -3, 3, 0] }}
            transition={{ duration: 0.5, delay: 0.3 }}
            className="inline-flex items-center justify-center w-20 h-20 bg-primary-600/20 border border-primary-500/30 rounded-2xl mb-4"
          >
            <Lock className="text-primary-400" size={36} />
          </motion.div>
          <h2 className="text-2xl font-bold text-vault-text">Vault Locked</h2>
          <p className="text-vault-muted text-sm mt-1">
            {user?.email ?? 'Enter master password to continue'}
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-4">
          <Input
            label="Master Password"
            type="password"
            value={masterPassword}
            onChange={(e) => { setMasterPassword(e.target.value); setError(''); }}
            placeholder="Enter your master password"
            autoComplete="current-password"
            autoFocus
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

          {countdown > 0 && (
            <div className="flex items-center gap-2 p-3 bg-orange-950/50 border border-orange-700/50 rounded-lg text-sm text-orange-300">
              <AlertCircle size={16} />
              <span>Too many attempts. Try again in {countdown}s</span>
            </div>
          )}

          {failedAttempts > 0 && !isLockedOut && (
            <p className="text-xs text-orange-400 text-center">
              {5 - failedAttempts} attempt{5 - failedAttempts !== 1 ? 's' : ''} remaining
            </p>
          )}

          <Button
            type="submit"
            fullWidth
            isLoading={isLoading}
            disabled={isLockedOut || !masterPassword}
            leftIcon={<Shield size={16} />}
          >
            Unlock
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t border-vault-border">
          <Button
            variant="ghost"
            fullWidth
            size="sm"
            leftIcon={<LogOut size={14} />}
            onClick={() => {
              if (confirm('Sign out and clear local session?')) logout();
            }}
          >
            Sign out
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
