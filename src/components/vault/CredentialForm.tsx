import React, { useState, useEffect } from 'react';
import { Globe, User, Lock, Tag, Folder, StickyNote, RefreshCw, Clock, Shield, X, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { PasswordStrength } from '@/components/ui/PasswordStrength';
import { Modal } from '@/components/ui/Modal';
import type { Credential, GeneratorSettings } from '@/types';
import { generatePassword } from '@/lib/passwordGenerator';
import { useSettingsStore } from '@/store/settingsStore';

interface CredentialFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Omit<Credential, 'id' | 'createdAt' | 'updatedAt' | 'passwordHistory' | 'userId' | 'profileId'>) => Promise<void>;
  initialData?: Partial<Credential>;
  mode: 'add' | 'edit';
}

export function CredentialForm({ isOpen, onClose, onSave, initialData, mode }: CredentialFormProps) {
  const [siteName, setSiteName] = useState('');
  const [siteUrl, setSiteUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [notes, setNotes] = useState('');
  const [folder, setFolder] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [favorite, setFavorite] = useState(false);
  const [sharedAcrossProfiles, setSharedAcrossProfiles] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showTotpSecret, setShowTotpSecret] = useState(false);

  const { defaultGeneratorSettings } = useSettingsStore();

  useEffect(() => {
    if (isOpen) {
      setSiteName(initialData?.siteName ?? '');
      setSiteUrl(initialData?.siteUrl ?? '');
      setUsername(initialData?.username ?? '');
      setPassword(initialData?.password ?? '');
      setTotpSecret(initialData?.totpSecret ?? '');
      setNotes(initialData?.notes ?? '');
      setFolder(initialData?.folder ?? '');
      setTags(initialData?.tags ?? []);
      setFavorite(initialData?.favorite ?? false);
      setSharedAcrossProfiles(initialData?.sharedAcrossProfiles ?? false);
    }
  }, [isOpen, initialData]);

  // Auto-fill site name from URL
  useEffect(() => {
    if (siteUrl && !siteName) {
      try {
        const url = siteUrl.startsWith('http') ? siteUrl : `https://${siteUrl}`;
        const domain = new URL(url).hostname.replace(/^www\./, '');
        const parts = domain.split('.');
        const name = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
        setSiteName(name);
      } catch {}
    }
  }, [siteUrl, siteName]);

  const generateNewPassword = () => {
    const generated = generatePassword(defaultGeneratorSettings);
    setPassword(generated.password);
  };

  const addTag = () => {
    const tag = tagInput.trim().toLowerCase();
    if (tag && !tags.includes(tag)) {
      setTags((prev) => [...prev, tag]);
    }
    setTagInput('');
  };

  const removeTag = (tag: string) => setTags((prev) => prev.filter((t) => t !== tag));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await onSave({
        siteName: siteName.trim(),
        siteUrl: siteUrl.trim(),
        username: username.trim(),
        password,
        totpSecret: totpSecret.trim() || undefined,
        notes: notes.trim() || undefined,
        folder: folder.trim() || undefined,
        tags,
        favorite,
        sharedAcrossProfiles,
        lastUsed: undefined
      });
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'add' ? 'Add Credential' : 'Edit Credential'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Site Name"
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
            placeholder="Google, GitHub..."
            required
            leftIcon={<Globe size={14} />}
          />
          <Input
            label="Site URL"
            type="url"
            value={siteUrl}
            onChange={(e) => setSiteUrl(e.target.value)}
            placeholder="https://..."
            leftIcon={<Globe size={14} />}
          />
        </div>

        <Input
          label="Username / Email"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="username@example.com"
          autoComplete="off"
          leftIcon={<User size={14} />}
        />

        <div className="space-y-2">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="new-password"
                required
                showPasswordToggle
                leftIcon={<Lock size={14} />}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={generateNewPassword}
              leftIcon={<RefreshCw size={14} />}
              className="flex-shrink-0 mb-0.5"
            >
              Generate
            </Button>
          </div>
          {password && <PasswordStrength password={password} showEntropy />}
        </div>

        {/* 2FA Secret */}
        <div>
          <button
            type="button"
            onClick={() => setShowTotpSecret((v) => !v)}
            className="flex items-center gap-2 text-xs text-vault-muted hover:text-vault-text transition-colors mb-2"
          >
            <Shield size={13} />
            {showTotpSecret ? 'Hide' : 'Add'} 2FA secret (optional)
          </button>
          {showTotpSecret && (
            <Input
              value={totpSecret}
              onChange={(e) => setTotpSecret(e.target.value)}
              placeholder="Base32 TOTP secret"
              autoComplete="off"
              leftIcon={<Clock size={14} />}
              hint="Add to see TOTP codes in your vault"
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Folder"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="Work, Social..."
            leftIcon={<Folder size={14} />}
          />
          <div className="space-y-1">
            <label className="block text-sm font-medium text-vault-muted">Tags</label>
            <div className="flex gap-2">
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }}
                placeholder="Add tag..."
                className="flex-1 bg-vault-surface border border-vault-border rounded-lg px-3 py-2.5 text-vault-text text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              />
              <button
                type="button"
                onClick={addTag}
                className="p-2.5 bg-vault-surface border border-vault-border rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-700 text-slate-300 text-xs rounded-full"
              >
                {tag}
                <button type="button" onClick={() => removeTag(tag)}>
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <Textarea
          label="Notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Recovery codes, account notes..."
          rows={3}
        />

        <div className="flex items-center gap-6">
          <label className="flex items-center gap-2 cursor-pointer text-sm text-vault-muted hover:text-vault-text">
            <input
              type="checkbox"
              checked={favorite}
              onChange={(e) => setFavorite(e.target.checked)}
              className="w-4 h-4 rounded accent-primary-500"
            />
            Mark as favorite
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-sm text-vault-muted hover:text-vault-text">
            <input
              type="checkbox"
              checked={sharedAcrossProfiles}
              onChange={(e) => setSharedAcrossProfiles(e.target.checked)}
              className="w-4 h-4 rounded accent-primary-500"
            />
            Share across profiles
          </label>
        </div>

        <div className="flex gap-3 pt-2">
          <Button variant="secondary" type="button" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" isLoading={isLoading} className="flex-1" disabled={!siteName || !password}>
            {mode === 'add' ? 'Add Credential' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
