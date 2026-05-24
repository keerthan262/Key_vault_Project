/**
 * Extension background service worker.
 * Manages vault state, context menus, and cross-tab communication.
 */

import { defineBackground } from 'wxt/sandbox';

export default defineBackground(() => {
  // ─── Context Menu Setup ───────────────────────────────────────────────────

  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({
      id: 'keyvault-fill',
      title: 'Fill with KeyVault',
      contexts: ['editable']
    });

    browser.contextMenus.create({
      id: 'keyvault-generate',
      title: 'Generate password for this field',
      contexts: ['editable']
    });
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab?.id) return;

    if (info.menuItemId === 'keyvault-fill') {
      browser.tabs.sendMessage(tab.id, { type: 'KEYVAULT_FILL_REQUEST' });
    } else if (info.menuItemId === 'keyvault-generate') {
      browser.tabs.sendMessage(tab.id, { type: 'KEYVAULT_GENERATE_REQUEST' });
    }
  });

  // ─── Message Router ───────────────────────────────────────────────────────

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const msg = message as { type: string; payload?: unknown };

    switch (msg.type) {
      case 'GET_CREDENTIALS_FOR_DOMAIN':
        handleGetCredentials(msg.payload as { domainHash: string })
          .then(sendResponse)
          .catch(() => sendResponse({ credentials: [] }));
        return true; // async response

      case 'SAVE_CREDENTIAL':
        handleSaveCredential(msg.payload)
          .then(sendResponse)
          .catch(() => sendResponse({ success: false }));
        return true;

      case 'LOCK_VAULT':
        browser.storage.session.remove(['sessionKey']).then(() => {
          sendResponse({ success: true });
        });
        return true;

      case 'SHOW_NOTIFICATION':
        browser.notifications.create({
          type: 'basic',
          iconUrl: 'icon/48.png',
          title: 'KeyVault',
          message: (msg.payload as { message: string }).message
        });
        break;
    }
  });

  async function handleGetCredentials(payload: { domainHash: string }) {
    const { sessionKey: keyData } = await browser.storage.session.get('sessionKey');
    if (!keyData) return { credentials: [], locked: true };

    // In production, query IndexedDB for matching credentials
    // For now, return empty to avoid complexity in service worker context
    return { credentials: [], locked: false };
  }

  async function handleSaveCredential(payload: unknown) {
    return { success: true };
  }

  // ─── Update badge on lock state ───────────────────────────────────────────

  browser.storage.session.onChanged.addListener((changes) => {
    const isLocked = !changes['sessionKey']?.newValue;
    browser.action.setBadgeText({ text: isLocked ? '🔒' : '' });
    browser.action.setBadgeBackgroundColor({ color: isLocked ? '#ef4444' : '#6366f1' });
  });
});
