import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Copy, Eye, EyeOff, ExternalLink, Star, Edit2, Trash2,
  AlertTriangle, RefreshCw, Clock, Shield, ChevronDown
} from 'lucide-react';
import type { Credential, PasswordHealth } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { analyzePassword } from '@/lib/passwordGenerator';
import { extractDomain } from '@/lib/crypto';
import { useToast } from '@/components/ui/Toast';
import { useSettingsStore } from '@/store/settingsStore';

interface CredentialCardProps {
  credential: Credential;
  health?: PasswordHealth;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onCopy?: (credentialId: string) => void;
  compact?: boolean;
}

export function CredentialCard({
  credential,
  health,
  onEdit,
  onDelete,
  onToggleFavorite,
  onCopy,
  compact = false
}: CredentialCardProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { toast } = useToast();
  const { clipboardClearDelay } = useSettingsStore();

  const domain = extractDomain(credential.siteUrl);
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
  const strength = analyzePassword(credential.password);
  const hasIssues = health && health.issues.length > 0;

  const copyToClipboard = async (text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
    onCopy?.(credential.id);

    if (clipboardClearDelay > 0) {
      setTimeout(async () => {
        const current = await navigator.clipboard.readText().catch(() => '');
        if (current === text) {
          await navigator.clipboard.writeText('');
        }
      }, clipboardClearDelay * 1000);
    }
  };

  const openSite = () => {
    const url = credential.siteUrl.startsWith('http')
      ? credential.siteUrl
      : `https://${credential.siteUrl}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const issueColors = {
    weak: 'warning',
    reused: 'warning',
    old: 'info',
    compromised: 'danger'
  } as const;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className={`group bg-vault-surface border border-vault-border rounded-xl overflow-hidden
        hover:border-slate-600 transition-all duration-200
        ${hasIssues ? 'border-l-2 border-l-yellow-600' : ''}
        ${compact ? 'p-3' : 'p-4'}`}
    >
      {/* Main row */}
      <div className="flex items-center gap-3">
        {/* Favicon */}
        <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-slate-700 flex items-center justify-center overflow-hidden">
          <img
            src={faviconUrl}
            alt={credential.siteName}
            className="w-5 h-5 object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
              (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
            }}
          />
          <span className="hidden text-sm font-bold text-vault-muted">
            {credential.siteName.charAt(0).toUpperCase()}
          </span>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-vault-text truncate">{credential.siteName}</h3>
            {credential.favorite && <Star size={12} className="text-yellow-400 fill-yellow-400 flex-shrink-0" />}
          </div>
          <p className="text-xs text-vault-muted truncate">{credential.username}</p>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => copyToClipboard(credential.username, 'Username')}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
            title="Copy username"
          >
            <Copy size={14} />
          </button>
          <button
            onClick={() => copyToClipboard(credential.password, 'Password')}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
            title="Copy password"
          >
            <Shield size={14} />
          </button>
          {credential.siteUrl && (
            <button
              onClick={openSite}
              className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
              title="Open site"
            >
              <ExternalLink size={14} />
            </button>
          )}
          <button
            onClick={() => onEdit(credential.id)}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
            title="Edit"
          >
            <Edit2 size={14} />
          </button>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
          >
            <ChevronDown size={14} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="mt-4 pt-4 border-t border-vault-border space-y-3"
        >
          {/* Password field */}
          <div className="flex items-center gap-2">
            <div className="flex-1 bg-slate-900 rounded-lg px-3 py-2 font-mono text-sm text-vault-text">
              {showPassword ? credential.password : '•'.repeat(Math.min(credential.password.length, 20))}
            </div>
            <button
              onClick={() => setShowPassword((v) => !v)}
              className="p-2 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
            >
              {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
            <button
              onClick={() => copyToClipboard(credential.password, 'Password')}
              className="p-2 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
            >
              <Copy size={14} />
            </button>
          </div>

          {/* Strength bar */}
          <div className="flex gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className={`h-1 flex-1 rounded-full ${i <= strength.strength ? ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-emerald-500', 'bg-emerald-400'][strength.strength] : 'bg-slate-700'}`}
              />
            ))}
            <span className="text-xs text-slate-500 ml-2">{strength.strengthLabel}</span>
          </div>

          {/* Issues */}
          {health && health.issues.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {health.issues.map((issue) => (
                <Badge key={issue} variant={issueColors[issue]} dot size="sm">
                  {issue === 'weak' && 'Weak password'}
                  {issue === 'reused' && 'Password reused'}
                  {issue === 'old' && `Changed ${health.daysSinceChanged}d ago`}
                  {issue === 'compromised' && 'Found in breach'}
                </Badge>
              ))}
            </div>
          )}

          {/* Metadata */}
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Clock size={11} />
              Added {new Date(credential.createdAt).toLocaleDateString()}
            </span>
            {credential.lastUsed && (
              <span>Last used {new Date(credential.lastUsed).toLocaleDateString()}</span>
            )}
          </div>

          {/* Tags */}
          {credential.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {credential.tags.map((tag) => (
                <Badge key={tag} variant="default" size="sm">{tag}</Badge>
              ))}
            </div>
          )}

          {/* Notes */}
          {credential.notes && (
            <p className="text-xs text-slate-400 bg-slate-900 rounded-lg p-2">{credential.notes}</p>
          )}

          {/* Bottom actions */}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={() => onToggleFavorite(credential.id)}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-colors
                ${credential.favorite
                  ? 'border-yellow-700/50 bg-yellow-950/40 text-yellow-400 hover:bg-yellow-950/60'
                  : 'border-vault-border text-slate-400 hover:text-vault-text hover:border-slate-600'
                }`}
            >
              <Star size={12} className={credential.favorite ? 'fill-yellow-400' : ''} />
              {credential.favorite ? 'Favorited' : 'Favorite'}
            </button>
            <div className="flex-1" />
            <button
              onClick={() => onDelete(credential.id)}
              className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-red-900/50 text-red-400 hover:bg-red-950/40 transition-colors"
            >
              <Trash2 size={12} />
              Delete
            </button>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
