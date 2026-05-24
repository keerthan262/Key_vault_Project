import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, RefreshCw, Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CredentialCard } from '@/components/vault/CredentialCard';
import { CredentialForm } from '@/components/vault/CredentialForm';
import { SearchBar } from '@/components/vault/SearchBar';
import { ConfirmDialog } from '@/components/ui/Modal';
import type { Credential } from '@/types';
import { useVaultStore } from '@/store/vaultStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';
import { exportCredentials } from '@/lib/importExport';

export function VaultPage() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingCredential, setEditingCredential] = useState<Credential | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const { credentials, isLoading, isSyncing, loadCredentials, addCredential, updateCredential, deleteCredential, toggleFavorite, getFilteredCredentials, healthReport, computeHealthReport, syncWithServer } = useVaultStore();
  const { user, sessionKey, activeProfileId } = useAuthStore();
  const { toast } = useToast();

  useEffect(() => {
    if (user && sessionKey && activeProfileId) {
      loadCredentials(user.id, activeProfileId, sessionKey).then(() => {
        computeHealthReport();
      }).catch((err) => {
        toast.error('Failed to load vault');
      });
    }
  }, [user?.id, activeProfileId]);

  const filtered = getFilteredCredentials();
  const healthMap = new Map(healthReport.map((h) => [h.credentialId, h]));

  const handleAdd = async (data: Omit<Credential, 'id' | 'createdAt' | 'updatedAt' | 'passwordHistory' | 'userId' | 'profileId'>) => {
    if (!user || !sessionKey || !activeProfileId) return;
    await addCredential(data, user.id, activeProfileId, sessionKey);
    toast.success('Credential added');
  };

  const handleEdit = async (data: Omit<Credential, 'id' | 'createdAt' | 'updatedAt' | 'passwordHistory' | 'userId' | 'profileId'>) => {
    if (!editingCredential || !user || !sessionKey) return;
    await updateCredential(editingCredential.id, data, user.id, sessionKey);
    toast.success('Credential updated');
    setEditingCredential(null);
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    setIsDeleting(true);
    try {
      await deleteCredential(deletingId);
      toast.success('Credential deleted');
    } catch {
      toast.error('Failed to delete');
    } finally {
      setIsDeleting(false);
      setDeletingId(null);
    }
  };

  const handleExport = async () => {
    if (!sessionKey) return;
    try {
      const blob = await exportCredentials(credentials, { format: 'csv', includePasswords: false });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'keyvault-export.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Export downloaded (passwords excluded for safety)');
    } catch {
      toast.error('Export failed');
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-6 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-vault-text">Password Vault</h1>
          <p className="text-sm text-vault-muted mt-0.5">
            {credentials.length} credential{credentials.length !== 1 ? 's' : ''}
            {filtered.length !== credentials.length && ` · ${filtered.length} shown`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />}
            onClick={() => user && sessionKey && syncWithServer(user.id, sessionKey)}
            disabled={isSyncing}
          >
            Sync
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download size={13} />}
            onClick={handleExport}
          >
            Export
          </Button>
          <Button
            size="sm"
            leftIcon={<Plus size={13} />}
            onClick={() => setShowAddForm(true)}
          >
            Add
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="px-6 pb-4">
        <SearchBar />
      </div>

      {/* Credential list */}
      <div className="flex-1 overflow-y-auto px-6 pb-6">
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-16 bg-vault-surface border border-vault-border rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center text-center py-16">
            <div className="w-16 h-16 bg-primary-600/10 rounded-2xl flex items-center justify-center mb-4">
              <Plus className="text-primary-400" size={28} />
            </div>
            <h3 className="text-base font-semibold text-vault-text mb-2">No credentials found</h3>
            <p className="text-sm text-vault-muted mb-4">
              {credentials.length === 0 ? 'Add your first password to get started.' : 'Try adjusting your search or filters.'}
            </p>
            {credentials.length === 0 && (
              <Button size="sm" leftIcon={<Plus size={13} />} onClick={() => setShowAddForm(true)}>
                Add first credential
              </Button>
            )}
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            <div className="space-y-2">
              {filtered.map((cred) => (
                <CredentialCard
                  key={cred.id}
                  credential={cred}
                  health={healthMap.get(cred.id)}
                  onEdit={() => setEditingCredential(cred)}
                  onDelete={(id) => setDeletingId(id)}
                  onToggleFavorite={(id) => user && sessionKey && toggleFavorite(id, user.id, sessionKey)}
                />
              ))}
            </div>
          </AnimatePresence>
        )}
      </div>

      {/* Add form */}
      <CredentialForm
        isOpen={showAddForm}
        onClose={() => setShowAddForm(false)}
        onSave={handleAdd}
        mode="add"
      />

      {/* Edit form */}
      <CredentialForm
        isOpen={!!editingCredential}
        onClose={() => setEditingCredential(null)}
        onSave={handleEdit}
        initialData={editingCredential ?? undefined}
        mode="edit"
      />

      {/* Delete confirm */}
      <ConfirmDialog
        isOpen={!!deletingId}
        onClose={() => setDeletingId(null)}
        onConfirm={handleDelete}
        title="Delete credential?"
        message="This will permanently remove this credential from your vault. This action cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
