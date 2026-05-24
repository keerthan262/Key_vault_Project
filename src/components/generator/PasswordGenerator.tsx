import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, Copy, Check, Zap, BookOpen, Mic, Hash } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PasswordStrength } from '@/components/ui/PasswordStrength';
import type { GeneratorSettings, GeneratedPassword } from '@/types';
import { generatePassword, generateMultiple } from '@/lib/passwordGenerator';
import { useSettingsStore } from '@/store/settingsStore';
import { useToast } from '@/components/ui/Toast';

interface PasswordGeneratorProps {
  onUse?: (password: string) => void;
  compact?: boolean;
}

const MODES = [
  { value: 'random', label: 'Random', icon: Zap },
  { value: 'passphrase', label: 'Passphrase', icon: BookOpen },
  { value: 'pronounceable', label: 'Pronounceable', icon: Mic },
  { value: 'pattern', label: 'Pattern', icon: Hash }
] as const;

export function PasswordGenerator({ onUse, compact = false }: PasswordGeneratorProps) {
  const { defaultGeneratorSettings, updateSettings } = useSettingsStore();
  const [settings, setSettings] = useState<GeneratorSettings>(defaultGeneratorSettings);
  const [generated, setGenerated] = useState<GeneratedPassword | null>(null);
  const [multipleOptions, setMultipleOptions] = useState<GeneratedPassword[]>([]);
  const [showMultiple, setShowMultiple] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const generate = useCallback(() => {
    const result = generatePassword(settings);
    setGenerated(result);
    setShowMultiple(false);
  }, [settings]);

  const generateOptions = useCallback(() => {
    const options = generateMultiple(settings, 5);
    setMultipleOptions(options);
    setShowMultiple(true);
    if (options[0]) setGenerated(options[0]);
  }, [settings]);

  const copyPassword = async (password: string) => {
    await navigator.clipboard.writeText(password);
    setCopied(true);
    toast.success('Password copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const updateSetting = <K extends keyof GeneratorSettings>(key: K, value: GeneratorSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  // Generate on first render
  React.useEffect(() => { generate(); }, []);

  return (
    <div className={`space-y-4 ${compact ? '' : 'bg-vault-surface border border-vault-border rounded-xl p-5'}`}>
      {!compact && (
        <div className="flex items-center gap-2">
          <Zap className="text-primary-400" size={18} />
          <h3 className="font-semibold text-vault-text">Password Generator</h3>
        </div>
      )}

      {/* Mode selector */}
      <div className="flex gap-1 bg-slate-900 p-1 rounded-xl">
        {MODES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            onClick={() => updateSetting('mode', value)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs rounded-lg transition-all font-medium ${
              settings.mode === value
                ? 'bg-primary-600 text-white shadow'
                : 'text-slate-400 hover:text-vault-text'
            }`}
          >
            <Icon size={12} />
            {label}
          </button>
        ))}
      </div>

      {/* Generated password display */}
      {generated && (
        <div className="space-y-2">
          <div className="relative">
            <div className="bg-slate-900 rounded-xl px-4 py-3 font-mono text-sm text-vault-text break-all pr-20 min-h-[48px] flex items-center">
              {generated.password}
            </div>
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
              <button
                onClick={generate}
                className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
                title="Regenerate"
              >
                <RefreshCw size={14} />
              </button>
              <button
                onClick={() => copyPassword(generated.password)}
                className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-vault-text transition-colors"
              >
                {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              </button>
            </div>
          </div>
          <PasswordStrength password={generated.password} showLabel showEntropy />
        </div>
      )}

      {/* Multiple options */}
      <AnimatePresence>
        {showMultiple && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="space-y-1"
          >
            <p className="text-xs text-vault-muted">Pick one:</p>
            {multipleOptions.map((opt, i) => (
              <button
                key={i}
                onClick={() => { setGenerated(opt); setShowMultiple(false); }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors text-left"
              >
                <span className="font-mono text-xs text-vault-text truncate">{opt.password}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">{opt.strengthLabel}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings by mode */}
      {settings.mode === 'random' && (
        <div className="space-y-3">
          {/* Length */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-vault-muted">Length</label>
              <span className="text-xs font-mono text-vault-text">{settings.length}</span>
            </div>
            <input
              type="range"
              min={8}
              max={64}
              value={settings.length}
              onChange={(e) => updateSetting('length', parseInt(e.target.value))}
              className="w-full accent-primary-500"
            />
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: 'uppercase', label: 'A-Z' },
              { key: 'lowercase', label: 'a-z' },
              { key: 'numbers', label: '0-9' },
              { key: 'symbols', label: '!@#' },
              { key: 'excludeAmbiguous', label: 'No ambiguous' }
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-xs text-vault-muted cursor-pointer hover:text-vault-text">
                <input
                  type="checkbox"
                  checked={settings[key as keyof GeneratorSettings] as boolean}
                  onChange={(e) => updateSetting(key as keyof GeneratorSettings, e.target.checked as never)}
                  className="w-3.5 h-3.5 rounded accent-primary-500"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      )}

      {settings.mode === 'passphrase' && (
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-vault-muted">Word count</label>
              <span className="text-xs font-mono text-vault-text">{settings.wordCount}</span>
            </div>
            <input
              type="range" min={3} max={8}
              value={settings.wordCount}
              onChange={(e) => updateSetting('wordCount', parseInt(e.target.value))}
              className="w-full accent-primary-500"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { sep: '-', label: 'Dash' },
              { sep: '.', label: 'Dot' },
              { sep: '_', label: 'Underscore' },
              { sep: ' ', label: 'Space' },
              { sep: '', label: 'None' }
            ].map(({ sep, label }) => (
              <button
                key={label}
                onClick={() => updateSetting('separator', sep)}
                className={`py-1.5 text-xs rounded-lg border transition-colors ${settings.separator === sep ? 'bg-primary-600 border-primary-500 text-white' : 'border-vault-border text-vault-muted hover:border-slate-500'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-4">
            {[
              { key: 'capitalize', label: 'Capitalize' },
              { key: 'includeNumber', label: 'Add number' }
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-xs text-vault-muted cursor-pointer hover:text-vault-text">
                <input
                  type="checkbox"
                  checked={settings[key as keyof GeneratorSettings] as boolean}
                  onChange={(e) => updateSetting(key as keyof GeneratorSettings, e.target.checked as never)}
                  className="w-3.5 h-3.5 rounded accent-primary-500"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      )}

      {settings.mode === 'pattern' && (
        <div className="space-y-2">
          <input
            value={settings.pattern}
            onChange={(e) => updateSetting('pattern', e.target.value)}
            placeholder="Aaa-999-!!!"
            className="w-full bg-vault-surface border border-vault-border rounded-lg px-3 py-2 text-sm font-mono text-vault-text focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <p className="text-xs text-slate-500">A=uppercase  a=lowercase  9=number  !=symbol  X=any</p>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={generate} leftIcon={<RefreshCw size={13} />} className="flex-1">
          Regenerate
        </Button>
        <Button variant="secondary" size="sm" onClick={generateOptions} className="flex-1">
          Show 5 options
        </Button>
        {onUse && generated && (
          <Button size="sm" onClick={() => onUse(generated.password)} className="flex-1">
            Use this
          </Button>
        )}
      </div>

      {!compact && (
        <Button
          variant="ghost"
          size="xs"
          fullWidth
          onClick={() => updateSettings({ defaultGeneratorSettings: settings })}
        >
          Save as default settings
        </Button>
      )}
    </div>
  );
}
