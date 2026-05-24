import React, { useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';

import { LockScreen } from '@/components/auth/LockScreen';
import { Sidebar } from '@/components/layout/Sidebar';
import { ToastProvider } from '@/components/ui/Toast';

import { VaultPage } from '@/pages/VaultPage';
import { GeneratorPage } from '@/pages/GeneratorPage';
import { BreachPage } from '@/pages/BreachPage';
import { HealthPage } from '@/pages/HealthPage';
import { FamilyPage } from '@/pages/FamilyPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ImportPage } from '@/pages/ImportPage';
import { AuthPage } from '@/pages/AuthPage';

import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Profile } from '@/types';

function AppInner() {
  const { user, isLocked, checkAutoLock, updateLastActivity } = useAuthStore();
  const { autoLockTimeout, applyTheme } = useSettingsStore();
  const activityTimerRef = useRef<ReturnType<typeof setInterval>>();

  // Apply theme on mount
  useEffect(() => {
    applyTheme();
  }, []);

  // Auto-lock timer
  useEffect(() => {
    if (!user || isLocked || autoLockTimeout === 0) return;

    activityTimerRef.current = setInterval(() => {
      checkAutoLock(autoLockTimeout);
    }, 10_000); // check every 10s

    return () => clearInterval(activityTimerRef.current);
  }, [user, isLocked, autoLockTimeout]);

  // Track user activity to reset auto-lock timer
  useEffect(() => {
    if (!user || isLocked) return;
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    let debounce: ReturnType<typeof setTimeout>;

    const handler = () => {
      clearTimeout(debounce);
      debounce = setTimeout(updateLastActivity, 1000);
    };

    events.forEach((e) => document.addEventListener(e, handler, { passive: true }));
    return () => {
      events.forEach((e) => document.removeEventListener(e, handler));
      clearTimeout(debounce);
    };
  }, [user, isLocked]);

  // Not authenticated at all
  if (!user) return <AuthPage />;

  // Vault locked
  if (isLocked) return <LockScreen />;

  // Mock profiles — in production, load from store
  const mockProfiles: Profile[] = [
    {
      id: 'default',
      userId: user.id,
      name: 'Personal',
      color: '#6366f1',
      avatarInitial: user.email.charAt(0).toUpperCase(),
      createdAt: new Date().toISOString()
    }
  ];

  return (
    <div className="flex h-screen bg-vault-bg text-vault-text overflow-hidden">
      <Sidebar profiles={mockProfiles} />
      <main className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          <Routes>
            <Route path="/" element={<Navigate to="/vault" replace />} />
            <Route path="/vault" element={<PageWrapper><VaultPage /></PageWrapper>} />
            <Route path="/generator" element={<PageWrapper><GeneratorPage /></PageWrapper>} />
            <Route path="/breach" element={<PageWrapper><BreachPage /></PageWrapper>} />
            <Route path="/health" element={<PageWrapper><HealthPage /></PageWrapper>} />
            <Route path="/family" element={<PageWrapper><FamilyPage /></PageWrapper>} />
            <Route path="/import" element={<PageWrapper><ImportPage /></PageWrapper>} />
            <Route path="/settings" element={<PageWrapper><SettingsPage /></PageWrapper>} />
            <Route path="*" element={<Navigate to="/vault" replace />} />
          </Routes>
        </AnimatePresence>
      </main>
    </div>
  );
}

function PageWrapper({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
    >
      {children}
    </motion.div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <AppInner />
      </BrowserRouter>
    </ToastProvider>
  );
}
