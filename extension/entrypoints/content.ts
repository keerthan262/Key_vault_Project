/**
 * Content script: runs on every web page.
 * Detects login forms and provides autofill functionality.
 */

import { defineContentScript } from 'wxt/sandbox';
import { extractDomain, hashDomain } from '../../src/lib/crypto';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    let autofillBadge: HTMLElement | null = null;

    // ─── Field Detection ────────────────────────────────────────────────────

    function findLoginFields(): { username: HTMLInputElement | null; password: HTMLInputElement | null } {
      const password = document.querySelector<HTMLInputElement>('input[type="password"]:not([data-keyvault])');
      if (!password) return { username: null, password: null };

      // Find adjacent username field
      const allInputs = Array.from(document.querySelectorAll<HTMLInputElement>(
        'input[type="text"], input[type="email"], input[type="tel"], input[name*="user"], input[name*="email"], input[name*="login"], input[autocomplete*="username"], input[autocomplete*="email"]'
      ));

      // Find the one closest to the password field in DOM order
      const pwIndex = Array.from(document.querySelectorAll('input')).indexOf(password);
      let username: HTMLInputElement | null = null;
      let minDistance = Infinity;

      for (const input of allInputs) {
        const idx = Array.from(document.querySelectorAll('input')).indexOf(input);
        const distance = Math.abs(pwIndex - idx);
        if (distance < minDistance && idx < pwIndex) {
          minDistance = distance;
          username = input;
        }
      }

      return { username, password };
    }

    // ─── Autofill Badge ────────────────────────────────────────────────────

    async function showAutofillBadge(passwordField: HTMLInputElement) {
      if (autofillBadge) autofillBadge.remove();

      const domainHash = await hashDomain(window.location.hostname);
      const response = await browser.runtime.sendMessage({
        type: 'GET_CREDENTIALS_FOR_DOMAIN',
        payload: { domainHash }
      }) as { credentials: Array<{ username: string; password: string }>; locked: boolean };

      if (response.locked || response.credentials.length === 0) return;

      const rect = passwordField.getBoundingClientRect();

      const badge = document.createElement('div');
      badge.style.cssText = `
        position: fixed;
        top: ${rect.top + window.scrollY - 40}px;
        left: ${rect.left}px;
        z-index: 2147483647;
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 6px 10px;
        font-family: Inter, system-ui, sans-serif;
        font-size: 12px;
        color: #f8fafc;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 6px;
        box-shadow: 0 4px 16px rgba(0,0,0,0.4);
        user-select: none;
      `;
      badge.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#818cf8" stroke-width="2">
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
        </svg>
        KeyVault — ${response.credentials.length} match${response.credentials.length !== 1 ? 'es' : ''}
      `;

      badge.addEventListener('click', () => {
        showCredentialPicker(response.credentials);
        badge.remove();
      });

      document.body.appendChild(badge);
      autofillBadge = badge;

      // Auto-dismiss
      setTimeout(() => badge.remove(), 8000);
    }

    function showCredentialPicker(credentials: Array<{ username: string; password: string }>) {
      const { username: usernameField, password: passwordField } = findLoginFields();
      if (!passwordField) return;

      if (credentials.length === 1) {
        fillFields(credentials[0], usernameField, passwordField);
        return;
      }

      const picker = document.createElement('div');
      picker.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        z-index: 2147483647;
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 12px;
        padding: 12px;
        min-width: 240px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.6);
        font-family: Inter, system-ui, sans-serif;
      `;

      credentials.forEach((cred) => {
        const item = document.createElement('button');
        item.style.cssText = `
          width: 100%;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px;
          border-radius: 8px;
          background: none;
          border: none;
          color: #f8fafc;
          cursor: pointer;
          font-size: 13px;
          text-align: left;
        `;
        item.textContent = cred.username;
        item.addEventListener('mouseenter', () => { item.style.background = '#334155'; });
        item.addEventListener('mouseleave', () => { item.style.background = 'none'; });
        item.addEventListener('click', () => {
          fillFields(cred, usernameField, passwordField);
          picker.remove();
        });
        picker.appendChild(item);
      });

      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;';
      overlay.addEventListener('click', () => { picker.remove(); overlay.remove(); });

      document.body.appendChild(overlay);
      document.body.appendChild(picker);
    }

    function fillFields(
      cred: { username: string; password: string },
      usernameField: HTMLInputElement | null,
      passwordField: HTMLInputElement
    ) {
      if (usernameField) setNativeValue(usernameField, cred.username);
      setNativeValue(passwordField, cred.password);

      // Notify save form detection
      browser.runtime.sendMessage({ type: 'SHOW_NOTIFICATION', payload: { message: 'Fields filled by KeyVault' } });
    }

    // React-compatible value setter (triggers synthetic events)
    function setNativeValue(element: HTMLInputElement, value: string) {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      nativeInputValueSetter?.call(element, value);

      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // ─── Form Submit Detection (save prompt) ──────────────────────────────

    let savedPasswords = new Map<HTMLInputElement, string>();

    function monitorFormSubmit(form: HTMLFormElement) {
      const { username, password } = findLoginFields();
      if (!password) return;

      form.addEventListener('submit', async () => {
        const currentPassword = password.value;
        if (!currentPassword) return;

        // Ask background to save if not already saved
        browser.runtime.sendMessage({
          type: 'SAVE_CREDENTIAL',
          payload: {
            username: username?.value ?? '',
            password: currentPassword,
            url: window.location.href
          }
        });
      });
    }

    // ─── Observer: detect dynamically inserted login forms ─────────────────

    const observer = new MutationObserver(() => {
      const { username, password } = findLoginFields();
      if (password && !password.dataset.keyvaultListening) {
        password.dataset.keyvaultListening = '1';

        password.addEventListener('focus', () => {
          showAutofillBadge(password).catch(console.error);
        });

        // Watch for form
        const form = password.closest('form');
        if (form) monitorFormSubmit(form as HTMLFormElement);
      }
    });

    observer.observe(document.body, { subtree: true, childList: true });

    // Check immediately for existing fields
    const { username, password } = findLoginFields();
    if (password) {
      password.dataset.keyvaultListening = '1';
      password.addEventListener('focus', () => showAutofillBadge(password).catch(console.error));
      const form = password.closest('form');
      if (form) monitorFormSubmit(form as HTMLFormElement);
    }

    // ─── Message listener (from background) ────────────────────────────────

    browser.runtime.onMessage.addListener((message) => {
      const msg = message as { type: string };
      if (msg.type === 'KEYVAULT_FILL_REQUEST') {
        const { username, password } = findLoginFields();
        if (password) {
          browser.runtime.sendMessage({
            type: 'GET_CREDENTIALS_FOR_DOMAIN',
            payload: { domainHash: window.location.hostname }
          }).then((response: { credentials: Array<{ username: string; password: string }> }) => {
            if (response.credentials.length > 0) {
              showCredentialPicker(response.credentials);
            }
          });
        }
      }
    });
  }
});
