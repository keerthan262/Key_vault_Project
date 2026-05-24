import React from 'react';
import { Settings } from '@/components/settings/Settings';

export function SettingsPage() {
  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-vault-text">Settings</h1>
        <p className="text-sm text-vault-muted mt-1">Manage your vault preferences and security settings</p>
      </div>
      <Settings />
    </div>
  );
}
