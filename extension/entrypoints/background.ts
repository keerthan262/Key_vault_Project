/**
 * Background service worker.
 * Reads the decrypted credential cache from session storage and serves
 * domain-matched credentials to content scripts.
 */

import { defineBackground } from 'wxt/utils/define-background';
import { getCreds, setCreds, isUnlocked, setUnlocked, addToPendingQueue } from '../lib/extStorage';
import { hashDomain, extractDomain } from '../../src/lib/crypto';

const LOCK_ALARM = 'kv-autolock';
const AUTO_LOCK_MINUTES = 5; // lock after 5 min of inactivity

interface SavePayload {
  siteName: string;
  siteUrl: string;
  username: string;
  password: string;
}

export default defineBackground(() => {
  // ─── Auto-lock alarm ──────────────────────────────────────────────────────

  function resetLockAlarm() {
    browser.alarms.clear(LOCK_ALARM);
    browser.alarms.create(LOCK_ALARM, { delayInMinutes: AUTO_LOCK_MINUTES });
  }

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === LOCK_ALARM) {
      setUnlocked(false).then(() => setBadge(true));
    }
  });

  // ─── Context menus ────────────────────────────────────────────────────────

  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({
      id: 'kv-fill',
      title: 'Fill with KeyVault',
      contexts: ['editable'],
    });
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'kv-fill' && tab?.id) {
      browser.tabs.sendMessage(tab.id, { type: 'FILL_REQUEST' }).catch(() => {});
    }
  });

  // ─── Message router ───────────────────────────────────────────────────────

  browser.runtime.onMessage.addListener(
    (message: { type: string; payload?: unknown }, _sender, sendResponse) => {
      switch (message.type) {
        case 'GET_CREDS_FOR_DOMAIN':
          resetLockAlarm(); // any vault access resets the inactivity timer
          handleDomain(message.payload as { domain: string })
            .then(sendResponse)
            .catch(() => sendResponse({ creds: [], locked: true }));
          return true;

        case 'SAVE_CRED':
          handleSave(message.payload as SavePayload)
            .then(sendResponse)
            .catch(() => sendResponse({ success: false }));
          return true;

        case 'UPDATE_CRED':
          handleUpdate(message.payload as { id: string; password: string })
            .then(sendResponse)
            .catch(() => sendResponse({ success: false }));
          return true;

        case 'DELETE_CRED':
          handleDelete(message.payload as { id: string })
            .then(sendResponse)
            .catch(() => sendResponse({ success: false }));
          return true;

        case 'LOCK':
          browser.alarms.clear(LOCK_ALARM);
          setUnlocked(false).then(() => {
            setBadge(true);
            sendResponse({ ok: true });
          });
          return true;

        case 'UNLOCKED':
          resetLockAlarm(); // start 5-min inactivity countdown
          setBadge(false);
          break;
      }
    }
  );

  // ─── Handlers ─────────────────────────────────────────────────────────────

  async function handleDomain({ domain }: { domain: string }) {
    const unlocked = await isUnlocked();
    if (!unlocked) return { creds: [], locked: true };
    const hash = await hashDomain(domain);
    const all = await getCreds();
    return { creds: all.filter((c) => c.domainHash === hash), locked: false };
  }

  async function handleSave(p: SavePayload) {
    const all = await getCreds();
    const hash = await hashDomain(p.siteUrl);
    const existing = all.find((c) => c.domainHash === hash && c.username === p.username);

    if (existing) {
      if (existing.password === p.password) return { success: false, reason: 'duplicate' };
      // Password changed — update
      existing.password = p.password;
      await setCreds(all);
      await addToPendingQueue(existing);
      return { success: true, id: existing.id, updated: true };
    }

    const newCred = {
      id: crypto.randomUUID(),
      siteName: p.siteName || extractDomain(p.siteUrl),
      siteUrl: p.siteUrl,
      username: p.username,
      password: p.password,
      domainHash: hash,
      profileId: '',
    };
    await setCreds([...all, newCred]);
    // Queue for Supabase sync — popup will encrypt + push on next unlock
    await addToPendingQueue(newCred);
    return { success: true, id: newCred.id };
  }

  async function handleUpdate({ id, password }: { id: string; password: string }) {
    const all = await getCreds();
    await setCreds(all.map((c) => (c.id === id ? { ...c, password } : c)));
    return { success: true };
  }

  async function handleDelete({ id }: { id: string }) {
    const all = await getCreds();
    await setCreds(all.filter((c) => c.id !== id));
    return { success: true };
  }

  // ─── Badge ────────────────────────────────────────────────────────────────

  function setBadge(locked: boolean) {
    browser.action.setBadgeText({ text: locked ? '●' : '' });
    browser.action.setBadgeBackgroundColor({ color: locked ? '#ef4444' : '#6366f1' });
  }

  isUnlocked().then((v) => setBadge(!v));
});
