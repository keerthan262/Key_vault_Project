import React, { useRef, useEffect } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import type { SortField, SortOrder, FilterType } from '@/types';
import { useVaultStore } from '@/store/vaultStore';

const FILTER_OPTIONS: { value: FilterType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'favorites', label: 'Favorites' },
  { value: 'weak', label: 'Weak passwords' },
  { value: 'reused', label: 'Reused' },
  { value: 'old', label: 'Old (90d+)' },
  { value: 'compromised', label: 'Compromised' }
];

const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'username', label: 'Username' },
  { value: 'lastUsed', label: 'Last Used' },
  { value: 'createdAt', label: 'Date Added' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'strength', label: 'Password Strength' }
];

export function SearchBar() {
  const { filter, setFilter } = useVaultStore();
  const inputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: Cmd/Ctrl+F
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  return (
    <div className="space-y-3">
      {/* Search input */}
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          ref={inputRef}
          value={filter.query}
          onChange={(e) => setFilter({ query: e.target.value })}
          placeholder="Search vault... (⌘F)"
          className="w-full bg-vault-surface border border-vault-border rounded-xl px-3 py-2.5 pl-10 pr-10
            text-sm text-vault-text placeholder:text-slate-500
            focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
        />
        {filter.query && (
          <button
            onClick={() => setFilter({ query: '' })}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-vault-text"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Filter chips */}
      <div className="flex items-center gap-2 flex-wrap">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setFilter({ type: opt.value })}
            className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
              filter.type === opt.value
                ? 'bg-primary-600 border-primary-500 text-white'
                : 'border-vault-border text-vault-muted hover:text-vault-text hover:border-slate-500'
            }`}
          >
            {opt.label}
          </button>
        ))}

        <div className="flex-1" />

        {/* Sort selector */}
        <div className="flex items-center gap-1">
          <SlidersHorizontal size={13} className="text-slate-400" />
          <select
            value={filter.sortField}
            onChange={(e) => setFilter({ sortField: e.target.value as SortField })}
            className="bg-transparent text-xs text-vault-muted hover:text-vault-text border-none outline-none cursor-pointer"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-slate-800">
                {opt.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => setFilter({ sortOrder: filter.sortOrder === 'asc' ? 'desc' : 'asc' })}
            className="text-xs text-slate-400 hover:text-vault-text transition-colors px-1"
          >
            {filter.sortOrder === 'asc' ? '↑' : '↓'}
          </button>
        </div>
      </div>
    </div>
  );
}
