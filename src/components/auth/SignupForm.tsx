import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock, Shield, AlertCircle, CheckCircle2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PasswordStrength } from '@/components/ui/PasswordStrength';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';
import { validateMasterPassword } from '@/lib/crypto';

interface SignupFormProps {
  onSwitchToLogin: () => void;
}

export function SignupForm({ onSwitchToLogin }: SignupFormProps) {
  const [email, setEmail] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const { signup } = useAuthStore();
  const { toast } = useToast();

  const validation = validateMasterPassword(masterPassword);
  const passwordsMatch = masterPassword === confirmPassword && confirmPassword.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validation.valid) {
      setError('Password does not meet security requirements');
      return;
    }
    if (!passwordsMatch) {
      setError('Passwords do not match');
      return;
    }
    if (!agreedToTerms) {
      setError('Please acknowledge that you understand the master password policy');
      return;
    }

    setIsLoading(true);
    try {
      await signup(email.trim().toLowerCase(), masterPassword);
      toast.success('Account created! Welcome to KeyVault.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed');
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
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-600/20 border border-primary-500/30 rounded-2xl mb-4">
          <Shield className="text-primary-400" size={32} />
        </div>
        <h1 className="text-2xl font-bold text-vault-text">Create Account</h1>
        <p className="text-vault-muted text-sm mt-1">Set up your encrypted vault</p>
      </div>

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

        <div className="space-y-2">
          <Input
            label="Master Password"
            type="password"
            value={masterPassword}
            onChange={(e) => setMasterPassword(e.target.value)}
            placeholder="Create a strong master password"
            autoComplete="new-password"
            required
            showPasswordToggle
            leftIcon={<Lock size={16} />}
          />
          {masterPassword && (
            <div className="space-y-2">
              <PasswordStrength password={masterPassword} showEntropy />
              <ul className="space-y-1">
                {[
                  { check: masterPassword.length >= 12, label: 'At least 12 characters' },
                  { check: /[A-Z]/.test(masterPassword), label: 'Uppercase letter' },
                  { check: /[a-z]/.test(masterPassword), label: 'Lowercase letter' },
                  { check: /[0-9]/.test(masterPassword), label: 'Number' },
                  { check: /[^A-Za-z0-9]/.test(masterPassword), label: 'Symbol (!@#$...)' }
                ].map(({ check, label }) => (
                  <li key={label} className={`flex items-center gap-2 text-xs ${check ? 'text-emerald-400' : 'text-slate-500'}`}>
                    <CheckCircle2 size={12} className={check ? 'text-emerald-400' : 'text-slate-600'} />
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <Input
          label="Confirm Master Password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repeat your master password"
          autoComplete="new-password"
          required
          showPasswordToggle
          leftIcon={<Lock size={16} />}
          error={confirmPassword && !passwordsMatch ? 'Passwords do not match' : undefined}
        />

        {/* Critical warning */}
        <div className="p-3 bg-amber-950/40 border border-amber-700/40 rounded-lg">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={agreedToTerms}
              onChange={(e) => setAgreedToTerms(e.target.checked)}
              className="mt-1 w-4 h-4 rounded accent-primary-500"
            />
            <span className="text-xs text-amber-300 leading-relaxed">
              <strong>I understand:</strong> If I forget my master password, my vault cannot be recovered.
              KeyVault uses zero-knowledge encryption — no one can reset it for me.
            </span>
          </label>
        </div>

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

        <Button
          type="submit"
          fullWidth
          isLoading={isLoading}
          disabled={!email || !validation.valid || !passwordsMatch || !agreedToTerms}
          leftIcon={<UserPlus size={16} />}
        >
          Create Vault
        </Button>
      </form>

      <p className="text-center text-sm text-vault-muted mt-6">
        Already have an account?{' '}
        <button
          onClick={onSwitchToLogin}
          className="text-primary-400 hover:text-primary-300 font-medium transition-colors"
        >
          Sign in
        </button>
      </p>
    </motion.div>
  );
}
