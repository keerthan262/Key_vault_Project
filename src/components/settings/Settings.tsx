import React from 'react';
import { motion } from 'framer-motion';
import {
  Moon, Sun, Monitor, Lock, Clipboard, Bell, Shield, Trash2,
  Download, Upload, LogOut, ChevronRight
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSettingsStore } from '@/store/settingsStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';
import { generateEmergencyKitPdf } from '@/lib/importExport';

export function Settings() {
  const settings = useSettingsStore();
  const { user, logout } = useAuthStore();
  const { toast } = useToast();

  const downloadEmergencyKit = () => {
    const blob = generateEmergencyKitPdf(user?.email ?? '');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'keyvault-emergency-kit.pdf';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Emergency kit downloaded');
  };

  const AUTO_LOCK_OPTIONS = [
    { value: 0, label: 'Never' },
    { value: 1, label: '1 minute' },
    { value: 5, label: '5 minutes' },
    { value: 15, label: '15 minutes' },
    { value: 30, label: '30 minutes' }
  ];

  const CLIP_CLEAR_OPTIONS = [
    { value: 0, label: 'Never' },
    { value: 15, label: '15 seconds' },
    { value: 30, label: '30 seconds' },
    { value: 60, label: '1 minute' },
    { value: 120, label: '2 minutes' }
  ];

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Appearance */}
      <SettingsSection title="Appearance" icon={<Monitor size={16} />}>
        <SettingRow label="Theme" description="Choose how KeyVault looks">
          <div className="flex gap-1 bg-slate-900 p-1 rounded-lg">
            {(['light', 'dark', 'system'] as const).map((t) => {
              const Icon = t === 'light' ? Sun : t === 'dark' ? Moon : Monitor;
              return (
                <button
                  key={t}
                  onClick={() => settings.updateSettings({ theme: t })}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${settings.theme === t ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-vault-text'}`}
                >
                  <Icon size={12} />
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              );
            })}
          </div>
        </SettingRow>

        <SettingRow label="Compact view" description="Show more credentials per page">
          <Toggle
            checked={settings.compactView}
            onChange={(v) => settings.updateSettings({ compactView: v })}
          />
        </SettingRow>
      </SettingsSection>

      {/* Security */}
      <SettingsSection title="Security" icon={<Shield size={16} />}>
        <SettingRow label="Auto-lock timeout" description="Lock vault after inactivity">
          <select
            value={settings.autoLockTimeout}
            onChange={(e) => settings.updateSettings({ autoLockTimeout: parseInt(e.target.value) })}
            className="bg-vault-surface border border-vault-border rounded-lg px-3 py-2 text-sm text-vault-text focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {AUTO_LOCK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </SettingRow>

        <SettingRow label="Show password on hover" description="Reveal passwords without clicking">
          <Toggle
            checked={settings.showPasswordOnHover}
            onChange={(v) => settings.updateSettings({ showPasswordOnHover: v })}
          />
        </SettingRow>
      </SettingsSection>

      {/* Clipboard */}
      <SettingsSection title="Clipboard" icon={<Clipboard size={16} />}>
        <SettingRow label="Clear after copy" description="Auto-clear clipboard after copying a password">
          <select
            value={settings.clipboardClearDelay}
            onChange={(e) => settings.updateSettings({ clipboardClearDelay: parseInt(e.target.value) })}
            className="bg-vault-surface border border-vault-border rounded-lg px-3 py-2 text-sm text-vault-text focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {CLIP_CLEAR_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </SettingRow>
      </SettingsSection>

      {/* Notifications */}
      <SettingsSection title="Notifications" icon={<Bell size={16} />}>
        {[
          { key: 'breachAlerts', label: 'Breach alerts', desc: 'Notify when emails appear in new breaches' },
          { key: 'weakPasswordWarnings', label: 'Weak password warnings', desc: 'Alert when a saved password is weak' },
          { key: 'twoFactorReminders', label: '2FA reminders', desc: 'Remind to enable 2FA on supported sites' },
          { key: 'oldPasswordReminders', label: 'Old password reminders', desc: 'Alert when passwords haven\'t changed in 90 days' }
        ].map(({ key, label, desc }) => (
          <SettingRow key={key} label={label} description={desc}>
            <Toggle
              checked={settings.notificationPreferences[key as keyof typeof settings.notificationPreferences]}
              onChange={(v) => settings.updateSettings({
                notificationPreferences: { ...settings.notificationPreferences, [key]: v }
              })}
            />
          </SettingRow>
        ))}
      </SettingsSection>

      {/* Emergency Kit */}
      <SettingsSection title="Emergency Kit" icon={<Download size={16} />}>
        <SettingRow label="Download emergency kit" description="PDF with recovery instructions (no passwords included)">
          <Button variant="secondary" size="sm" onClick={downloadEmergencyKit} leftIcon={<Download size={13} />}>
            Download PDF
          </Button>
        </SettingRow>
      </SettingsSection>

      {/* Account */}
      <SettingsSection title="Account" icon={<LogOut size={16} />}>
        <SettingRow label="Signed in as" description={user?.email ?? ''}>
          <Button variant="ghost" size="sm" onClick={() => logout()} leftIcon={<LogOut size={13} />}>
            Sign out
          </Button>
        </SettingRow>

        <SettingRow label="Delete account" description="Permanently delete your account and all data">
          <Button
            variant="danger"
            size="sm"
            leftIcon={<Trash2 size={13} />}
            onClick={() => {
              if (confirm('This will permanently delete your account and all vault data. This cannot be undone.')) {
                toast.error('Account deletion must be confirmed via email — check your inbox');
              }
            }}
          >
            Delete Account
          </Button>
        </SettingRow>
      </SettingsSection>
    </div>
  );
}

function SettingsSection({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-vault-surface border border-vault-border rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-vault-border bg-slate-800/50">
        <span className="text-vault-muted">{icon}</span>
        <h3 className="text-sm font-semibold text-vault-text">{title}</h3>
      </div>
      <div className="divide-y divide-vault-border">
        {children}
      </div>
    </div>
  );
}

function SettingRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 py-4">
      <div>
        <p className="text-sm font-medium text-vault-text">{label}</p>
        {description && <p className="text-xs text-vault-muted mt-0.5">{description}</p>}
      </div>
      <div className="ml-4 flex-shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-6 rounded-full transition-colors ${checked ? 'bg-primary-600' : 'bg-slate-600'}`}
    >
      <span
        className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${checked ? 'translate-x-4' : ''}`}
      />
    </button>
  );
}
