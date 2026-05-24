import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Check, Edit2, Trash2, ChevronDown } from 'lucide-react';
import type { Profile } from '@/types';
import { useAuthStore } from '@/store/authStore';

const PROFILE_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#14b8a6'
];

interface ProfileSwitcherProps {
  profiles: Profile[];
  onAddProfile?: () => void;
}

export function ProfileSwitcher({ profiles, onAddProfile }: ProfileSwitcherProps) {
  const { activeProfileId, setActiveProfile } = useAuthStore();
  const [isOpen, setIsOpen] = useState(false);

  const activeProfile = profiles.find((p) => p.id === activeProfileId);

  if (profiles.length <= 1 && !onAddProfile) {
    return (
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white"
        style={{ backgroundColor: activeProfile?.color ?? '#6366f1' }}
      >
        {activeProfile?.avatarInitial ?? 'P'}
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen((v) => !v)}
        className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-700 transition-colors"
      >
        <div
          className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white"
          style={{ backgroundColor: activeProfile?.color ?? '#6366f1' }}
        >
          {activeProfile?.avatarInitial ?? 'P'}
        </div>
        <ChevronDown size={13} className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -4 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 top-10 z-50 w-52 bg-vault-surface border border-vault-border rounded-xl shadow-xl overflow-hidden"
            >
              <div className="p-2 space-y-0.5">
                {profiles.map((profile) => (
                  <button
                    key={profile.id}
                    onClick={() => { setActiveProfile(profile.id); setIsOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-700 transition-colors text-left"
                  >
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                      style={{ backgroundColor: profile.color }}
                    >
                      {profile.avatarInitial}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-vault-text truncate">{profile.name}</p>
                    </div>
                    {profile.id === activeProfileId && (
                      <Check size={14} className="text-primary-400 flex-shrink-0" />
                    )}
                  </button>
                ))}
              </div>

              {onAddProfile && (
                <div className="border-t border-vault-border p-2">
                  <button
                    onClick={() => { onAddProfile(); setIsOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-700 transition-colors text-sm text-vault-muted hover:text-vault-text"
                  >
                    <Plus size={14} />
                    Add profile
                  </button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
