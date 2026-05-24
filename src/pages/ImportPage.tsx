import React, { useState, useRef } from 'react';
import { Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { ImportSource, ImportResult } from '@/types';
import { importCredentials } from '@/lib/importExport';
import { useVaultStore } from '@/store/vaultStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';

const IMPORT_SOURCES: { value: ImportSource; label: string; description: string; format: string }[] = [
  { value: 'google', label: 'Google Password Manager', description: 'Exported CSV from Google', format: '.csv' },
  { value: 'chrome', label: 'Chrome Passwords', description: 'chrome://settings/passwords export', format: '.csv' },
  { value: 'lastpass', label: 'LastPass', description: 'LastPass CSV export', format: '.csv' },
  { value: '1password', label: '1Password', description: '1Password CSV export', format: '.csv' },
  { value: 'bitwarden', label: 'Bitwarden', description: 'Bitwarden JSON export', format: '.json' },
  { value: 'firefox', label: 'Firefox Lockwise', description: 'Firefox CSV export', format: '.csv' },
  { value: 'keyvault', label: 'KeyVault', description: 'Encrypted KeyVault JSON', format: '.json' }
];

export function ImportPage() {
  const [selectedSource, setSelectedSource] = useState<ImportSource | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { credentials, addCredential } = useVaultStore();
  const { user, sessionKey, activeProfileId } = useAuthStore();
  const { toast } = useToast();

  const handleFile = async (file: File) => {
    if (!selectedSource) { toast.error('Please select the source first'); return; }
    if (!user || !sessionKey || !activeProfileId) { toast.error('Not authenticated'); return; }

    setIsImporting(true);
    setImportResult(null);

    try {
      const existingDomains = new Set(
        credentials.map((c) => `${c.username}@${c.siteUrl}`)
      );
      const result = await importCredentials(file, selectedSource, existingDomains);

      // Add all imported credentials to vault
      let added = 0;
      for (const cred of result.credentials) {
        try {
          await addCredential(
            {
              siteName: cred.siteName ?? 'Imported',
              siteUrl: cred.siteUrl ?? '',
              username: cred.username ?? '',
              password: cred.password ?? '',
              notes: cred.notes,
              folder: cred.folder,
              tags: cred.tags ?? [],
              favorite: cred.favorite ?? false,
              sharedAcrossProfiles: false,
              lastUsed: undefined
            },
            user.id,
            activeProfileId,
            sessionKey
          );
          added++;
        } catch {}
      }

      setImportResult({ ...result, imported: added });
      if (added > 0) toast.success(`Imported ${added} credential${added !== 1 ? 's' : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-vault-text">Import Passwords</h1>
        <p className="text-sm text-vault-muted mt-1">
          Import from other password managers. Duplicates are automatically skipped.
        </p>
      </div>

      {/* Step 1: Source selection */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-vault-text">1. Select source</h3>
        <div className="grid grid-cols-2 gap-2">
          {IMPORT_SOURCES.map((src) => (
            <button
              key={src.value}
              onClick={() => setSelectedSource(src.value)}
              className={`p-3 rounded-xl border text-left transition-all ${
                selectedSource === src.value
                  ? 'bg-primary-600/20 border-primary-500/50 text-vault-text'
                  : 'bg-vault-surface border-vault-border text-vault-muted hover:border-slate-500 hover:text-vault-text'
              }`}
            >
              <p className="text-sm font-medium">{src.label}</p>
              <p className="text-xs opacity-70 mt-0.5">{src.description}</p>
              <span className="inline-flex mt-1.5 px-2 py-0.5 text-xs rounded-full bg-slate-700 text-slate-300">{src.format}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Step 2: File upload */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-vault-text">2. Upload file</h3>
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-primary-500 bg-primary-950/20'
              : 'border-vault-border hover:border-slate-500 bg-vault-surface'
          }`}
        >
          <Upload className="mx-auto text-vault-muted mb-3" size={28} />
          <p className="text-sm font-medium text-vault-text">Drop file here or click to browse</p>
          <p className="text-xs text-vault-muted mt-1">
            {selectedSource
              ? `Expected: ${IMPORT_SOURCES.find((s) => s.value === selectedSource)?.format}`
              : 'Select a source above first'
            }
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
        </div>

        {isImporting && (
          <div className="flex items-center gap-3 p-3 bg-primary-950/30 border border-primary-800/40 rounded-xl">
            <div className="w-4 h-4 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-primary-300">Importing credentials...</p>
          </div>
        )}

        {importResult && (
          <div className="space-y-2">
            <div className="flex items-center gap-3 p-3 bg-emerald-950/40 border border-emerald-800/40 rounded-xl">
              <CheckCircle2 className="text-emerald-400" size={18} />
              <div>
                <p className="text-sm text-emerald-300 font-medium">Import complete</p>
                <p className="text-xs text-emerald-400/70">
                  {importResult.imported} imported · {importResult.skipped} skipped (duplicates)
                  {importResult.errors.length > 0 && ` · ${importResult.errors.length} errors`}
                </p>
              </div>
            </div>
            {importResult.errors.length > 0 && (
              <div className="p-3 bg-yellow-950/40 border border-yellow-800/40 rounded-xl">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="text-yellow-400 flex-shrink-0 mt-0.5" size={14} />
                  <div className="text-xs text-yellow-300 space-y-1">
                    {importResult.errors.slice(0, 5).map((err, i) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
