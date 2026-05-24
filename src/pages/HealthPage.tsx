import React from 'react';
import { HealthDashboard } from '@/components/vault/HealthDashboard';

export function HealthPage() {
  return (
    <div className="p-6 max-w-xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-vault-text">Password Health</h1>
        <p className="text-sm text-vault-muted mt-1">Monitor and improve the security of your stored passwords</p>
      </div>
      <HealthDashboard />
    </div>
  );
}
