import React from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, ShieldCheck, AlertTriangle, RefreshCw, TrendingUp } from 'lucide-react';
import type { VaultStats } from '@/types';
import { useVaultStore } from '@/store/vaultStore';

export function HealthDashboard() {
  const { stats, setFilter } = useVaultStore();

  const score = stats.securityScore;
  const scoreColor =
    score >= 80 ? 'text-emerald-400' :
    score >= 60 ? 'text-yellow-400' :
    'text-red-400';

  const metrics = [
    {
      label: 'Weak Passwords',
      value: stats.weakPasswords,
      total: stats.totalCredentials,
      color: 'text-orange-400',
      bgColor: 'bg-orange-950/40',
      borderColor: 'border-orange-800/40',
      filter: 'weak' as const
    },
    {
      label: 'Reused Passwords',
      value: stats.reusedPasswords,
      total: stats.totalCredentials,
      color: 'text-yellow-400',
      bgColor: 'bg-yellow-950/40',
      borderColor: 'border-yellow-800/40',
      filter: 'reused' as const
    },
    {
      label: 'Old Passwords (90d+)',
      value: stats.oldPasswords,
      total: stats.totalCredentials,
      color: 'text-blue-400',
      bgColor: 'bg-blue-950/40',
      borderColor: 'border-blue-800/40',
      filter: 'old' as const
    },
    {
      label: 'Compromised',
      value: stats.compromisedCredentials,
      total: stats.totalCredentials,
      color: 'text-red-400',
      bgColor: 'bg-red-950/40',
      borderColor: 'border-red-800/40',
      filter: 'compromised' as const
    }
  ];

  const totalIssues = stats.weakPasswords + stats.reusedPasswords + stats.compromisedCredentials;

  return (
    <div className="space-y-4">
      {/* Score card */}
      <div className="bg-vault-surface border border-vault-border rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            {score >= 80 ? (
              <ShieldCheck className="text-emerald-400" size={20} />
            ) : (
              <ShieldAlert className="text-yellow-400" size={20} />
            )}
            <h3 className="font-semibold text-vault-text">Security Score</h3>
          </div>
          <span className={`text-3xl font-bold ${scoreColor}`}>{score}</span>
        </div>

        {/* Score bar */}
        <div className="w-full bg-slate-700 rounded-full h-2 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${score}%` }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className={`h-full rounded-full ${
              score >= 80 ? 'bg-emerald-500' :
              score >= 60 ? 'bg-yellow-500' :
              'bg-red-500'
            }`}
          />
        </div>

        {totalIssues === 0 ? (
          <p className="text-sm text-emerald-400 mt-3 flex items-center gap-2">
            <ShieldCheck size={14} />
            All passwords are secure!
          </p>
        ) : (
          <p className="text-sm text-vault-muted mt-3">
            {totalIssues} issue{totalIssues !== 1 ? 's' : ''} found across {stats.totalCredentials} credentials
          </p>
        )}
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 gap-3">
        {metrics.map((metric) => (
          <button
            key={metric.label}
            onClick={() => metric.value > 0 && setFilter({ type: metric.filter })}
            className={`p-4 rounded-xl border text-left transition-all ${metric.bgColor} ${metric.borderColor}
              ${metric.value > 0 ? 'hover:opacity-90 cursor-pointer' : 'cursor-default opacity-60'}`}
          >
            <p className={`text-2xl font-bold ${metric.color}`}>{metric.value}</p>
            <p className="text-xs text-vault-muted mt-1">{metric.label}</p>
            {metric.value > 0 && metric.total > 0 && (
              <div className="mt-2 h-0.5 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${metric.color.replace('text-', 'bg-')}`}
                  style={{ width: `${(metric.value / metric.total) * 100}%` }}
                />
              </div>
            )}
          </button>
        ))}
      </div>

      {/* Breach alerts */}
      {stats.breachAffectedEmails > 0 && (
        <div className="flex items-center gap-3 p-4 bg-red-950/40 border border-red-800/40 rounded-xl">
          <AlertTriangle className="text-red-400 flex-shrink-0" size={18} />
          <div>
            <p className="text-sm font-medium text-red-300">
              {stats.breachAffectedEmails} email{stats.breachAffectedEmails !== 1 ? 's' : ''} found in data breaches
            </p>
            <p className="text-xs text-red-400/70 mt-0.5">Check the Breach Monitor tab for details</p>
          </div>
        </div>
      )}

      {/* Stats summary */}
      <div className="text-xs text-slate-500 text-center">
        {stats.totalCredentials} total credential{stats.totalCredentials !== 1 ? 's' : ''}
      </div>
    </div>
  );
}
