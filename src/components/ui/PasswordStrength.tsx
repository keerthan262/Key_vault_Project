import React from 'react';
import { analyzePassword } from '@/lib/passwordGenerator';

interface PasswordStrengthProps {
  password: string;
  showLabel?: boolean;
  showEntropy?: boolean;
}

const COLORS = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-emerald-500', 'bg-emerald-400'];
const LABELS = ['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'];
const TEXT_COLORS = ['text-red-400', 'text-orange-400', 'text-yellow-400', 'text-emerald-400', 'text-emerald-300'];

export function PasswordStrength({ password, showLabel = true, showEntropy = false }: PasswordStrengthProps) {
  if (!password) return null;

  const { strength, entropy, strengthLabel } = analyzePassword(password);
  const filled = strength + 1;

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i < filled ? COLORS[strength] : 'bg-slate-700'}`}
          />
        ))}
      </div>
      {(showLabel || showEntropy) && (
        <div className="flex items-center justify-between text-xs">
          {showLabel && (
            <span className={`font-medium ${TEXT_COLORS[strength]}`}>{strengthLabel}</span>
          )}
          {showEntropy && (
            <span className="text-slate-500">{Math.round(entropy)} bits entropy</span>
          )}
        </div>
      )}
    </div>
  );
}
