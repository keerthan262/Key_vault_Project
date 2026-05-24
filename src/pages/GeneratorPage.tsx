import React from 'react';
import { Zap } from 'lucide-react';
import { PasswordGenerator } from '@/components/generator/PasswordGenerator';
import { useToast } from '@/components/ui/Toast';

export function GeneratorPage() {
  const { toast } = useToast();

  return (
    <div className="p-6 max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-vault-text">Password Generator</h1>
        <p className="text-sm text-vault-muted mt-1">
          Generate cryptographically secure passwords and passphrases
        </p>
      </div>
      <PasswordGenerator
        onUse={(password) => {
          navigator.clipboard.writeText(password);
          toast.success('Password copied to clipboard');
        }}
      />
    </div>
  );
}
