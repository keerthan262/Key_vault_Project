import React from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Shield, Key, Zap, AlertTriangle, Users, Settings, Lock,
  BarChart2, Download, Upload
} from 'lucide-react';
import type { Profile } from '@/types';
import { ProfileSwitcher } from '@/components/profiles/ProfileSwitcher';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';

const NAV_ITEMS = [
  { to: '/vault', icon: Key, label: 'Vault' },
  { to: '/generator', icon: Zap, label: 'Generator' },
  { to: '/breach', icon: AlertTriangle, label: 'Breach Monitor' },
  { to: '/health', icon: BarChart2, label: 'Health' },
  { to: '/family', icon: Users, label: 'Family' },
  { to: '/import', icon: Upload, label: 'Import' },
  { to: '/settings', icon: Settings, label: 'Settings' }
];

interface SidebarProps {
  profiles: Profile[];
  onAddProfile?: () => void;
}

export function Sidebar({ profiles, onAddProfile }: SidebarProps) {
  const { lock, user } = useAuthStore();
  const { stats } = useVaultStore();

  return (
    <div className="w-60 flex-shrink-0 bg-vault-surface border-r border-vault-border flex flex-col h-full">
      {/* Logo + Profile */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-vault-border">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-primary-600/20 border border-primary-500/30 rounded-lg flex items-center justify-center">
            <Shield className="text-primary-400" size={16} />
          </div>
          <span className="font-bold text-vault-text">KeyVault</span>
        </div>
        <ProfileSwitcher profiles={profiles} onAddProfile={onAddProfile} />
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-primary-600/20 text-primary-300 border border-primary-600/30'
                  : 'text-vault-muted hover:text-vault-text hover:bg-slate-700/50'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={16} className={isActive ? 'text-primary-400' : ''} />
                <span className="flex-1">{label}</span>
                {label === 'Breach Monitor' && stats.breachAffectedEmails > 0 && (
                  <span className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
                )}
                {label === 'Health' && (stats.weakPasswords + stats.compromisedCredentials) > 0 && (
                  <span className="text-xs bg-yellow-600/30 text-yellow-400 px-1.5 rounded-full">
                    {stats.weakPasswords + stats.compromisedCredentials}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Security score footer */}
      <div className="p-4 border-t border-vault-border space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-vault-muted">Security score</span>
          <span className={`font-bold ${
            stats.securityScore >= 80 ? 'text-emerald-400' :
            stats.securityScore >= 60 ? 'text-yellow-400' :
            'text-red-400'
          }`}>{stats.securityScore}/100</span>
        </div>
        <div className="w-full bg-slate-700 rounded-full h-1 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              stats.securityScore >= 80 ? 'bg-emerald-500' :
              stats.securityScore >= 60 ? 'bg-yellow-500' :
              'bg-red-500'
            }`}
            style={{ width: `${stats.securityScore}%` }}
          />
        </div>

        {/* Lock button */}
        <button
          onClick={lock}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-vault-border text-xs text-vault-muted hover:text-vault-text hover:bg-slate-700 transition-colors"
        >
          <Lock size={12} />
          Lock vault
        </button>
      </div>
    </div>
  );
}
