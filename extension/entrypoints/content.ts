/**
 * Content script — auto-detects login forms on any webpage.
 * Captures credentials on submit/navigation and saves them to KeyVault.
 * Shows autofill badge near password fields with matching saved credentials.
 */

import { defineContentScript } from 'wxt/utils/define-content-script';
import { getRootDomain, domainsMatch, isNeverSave, addToNeverSaveList, looksLikePasswordResetPage } from '../lib/urlMatcher';

interface Cred {
  id: string;
  siteName: string;
  siteUrl: string;
  username: string;
  password: string;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  excludeMatches: [
    '*://key-vault-project-green.vercel.app/*',
    '*://localhost/*',
  ],
  allFrames: true,
  runAt: 'document_idle',

  main() {
    // Only run on HTTPS — never autofill or capture on insecure HTTP pages
    if (location.protocol !== 'https:') return;

    // ─── State ────────────────────────────────────────────────────────────────

    let badge: HTMLElement | null = null;
    let saveToast: HTMLElement | null = null;

    // Continuously track whatever is in the visible password + username fields
    let lastUsername = '';
    let lastPassword = '';
    let lastUrl = location.href;

    // ─── Field detection ──────────────────────────────────────────────────────

    function findFields(): { user: HTMLInputElement | null; pass: HTMLInputElement | null } {
      const allPass = Array.from(
        document.querySelectorAll<HTMLInputElement>('input[type="password"]')
      ).filter(isVisible);

      if (allPass.length === 0) return { user: null, pass: null };

      // Prefer a field explicitly marked as current-password; otherwise take the first.
      // Two visible password fields likely means change-password (old+new) — still
      // pick the first so we can at least capture the login field.
      const pass = allPass.find(
        (el) => el.autocomplete === 'current-password' || el.name?.toLowerCase().includes('current')
      ) ?? allPass[0];

      // Walk upward through common wrappers to find a sibling username field
      const candidates = Array.from(
        document.querySelectorAll<HTMLInputElement>(
          'input[type="text"],input[type="email"],input[type="tel"],' +
            'input[autocomplete*="username"],input[autocomplete*="email"],' +
            'input[name*="user" i],input[name*="email" i],input[name*="login" i],' +
            'input[id*="user" i],input[id*="email" i],input[id*="login" i]'
        )
      ).filter(isVisible);

      const passTop = pass.getBoundingClientRect().top;
      let user: HTMLInputElement | null = null;
      let closest = Infinity;
      for (const inp of candidates) {
        const d = passTop - inp.getBoundingClientRect().top;
        if (d > 0 && d < closest) { closest = d; user = inp; }
      }

      return { user, pass };
    }

    function isVisible(el: HTMLElement): boolean {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
      if (el.offsetParent === null) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }

    // ─── Track typed credentials in real-time ─────────────────────────────────

    function trackFields() {
      const { user, pass } = findFields();
      if (pass) {
        if (pass.value) lastPassword = pass.value;
        if (user?.value) lastUsername = user.value;
      }
    }

    // ─── Autofill badge ───────────────────────────────────────────────────────

    async function showBadge(passField: HTMLInputElement) {
      badge?.remove();

      let resp: { creds: Cred[]; locked: boolean };
      try {
        resp = await browser.runtime.sendMessage({
          type: 'GET_CREDS_FOR_DOMAIN',
          payload: { domain: getRootDomain(location.href) },
        });
      } catch { return; }

      if (resp.locked || resp.creds.length === 0) return;

      const rect = passField.getBoundingClientRect();
      const el = document.createElement('div');
      el.dataset.kvBadge = '1';
      el.style.cssText = [
        'position:fixed',
        `top:${Math.max(4, rect.top - 38)}px`,
        `left:${rect.left}px`,
        'z-index:2147483647',
        'background:#1e293b',
        'border:1px solid #4f46e5',
        'border-radius:8px',
        'padding:5px 10px 5px 8px',
        'font:500 12px Inter,system-ui,sans-serif',
        'color:#e2e8f0',
        'cursor:pointer',
        'display:flex',
        'align-items:center',
        'gap:6px',
        'box-shadow:0 4px 20px rgba(0,0,0,0.55)',
        'user-select:none',
        'white-space:nowrap',
      ].join(';');

      el.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#818cf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        KeyVault · ${resp.creds.length} match${resp.creds.length !== 1 ? 'es' : ''}
      `;

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        el.remove(); badge = null;
        showPicker(resp.creds, passField);
      });

      document.body.appendChild(el);
      badge = el;
      setTimeout(() => { if (badge === el) { el.remove(); badge = null; } }, 8000);
    }

    // ─── Credential picker ────────────────────────────────────────────────────

    function showPicker(creds: Cred[], passField: HTMLInputElement) {
      const { user } = findFields();
      if (creds.length === 1) { doFill(creds[0], user, passField); return; }

      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,0.35)';

      const picker = document.createElement('div');
      picker.style.cssText = [
        'position:fixed','top:50%','left:50%',
        'transform:translate(-50%,-50%)',
        'z-index:2147483647',
        'background:#1e293b','border:1px solid #334155',
        'border-radius:12px','padding:8px',
        'min-width:230px','max-width:300px',
        'box-shadow:0 8px 32px rgba(0,0,0,0.7)',
        'font-family:Inter,system-ui,sans-serif',
      ].join(';');

      const title = document.createElement('p');
      title.style.cssText = 'font-size:11px;color:#64748b;padding:4px 8px 8px;margin:0;border-bottom:1px solid #334155';
      title.textContent = 'Choose account';
      picker.appendChild(title);

      for (const cred of creds) {
        const btn = document.createElement('button');
        btn.style.cssText = 'width:100%;display:flex;align-items:center;gap:10px;padding:8px;border-radius:8px;background:none;border:none;color:#f1f5f9;cursor:pointer;font-size:13px;text-align:left;margin-top:2px';
        btn.innerHTML = `
          <div style="width:28px;height:28px;border-radius:6px;background:#312e81;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#a5b4fc;flex-shrink:0">
            ${cred.siteName.charAt(0).toUpperCase()}
          </div>
          <div style="min-width:0">
            <p style="margin:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${cred.siteName}</p>
            <p style="margin:0;font-size:11px;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${cred.username}</p>
          </div>`;
        btn.addEventListener('mouseenter', () => { btn.style.background = '#334155'; });
        btn.addEventListener('mouseleave', () => { btn.style.background = 'none'; });
        btn.addEventListener('click', () => {
          doFill(cred, user, passField);
          overlay.remove(); picker.remove();
        });
        picker.appendChild(btn);
      }

      overlay.addEventListener('click', () => { overlay.remove(); picker.remove(); });
      document.body.appendChild(overlay);
      document.body.appendChild(picker);
    }

    // ─── Fill ─────────────────────────────────────────────────────────────────

    function doFill(cred: Cred, userField: HTMLInputElement | null, passField: HTMLInputElement) {
      // Phishing guard: block fill if credential root domain doesn't match the page
      // Uses root-domain matching so m.dominos.com ↔ dominos.com is allowed
      if (cred.siteUrl && !domainsMatch(cred.siteUrl, location.href)) {
        showPhishingWarning(cred.siteName, getRootDomain(cred.siteUrl), getRootDomain(location.href));
        return;
      }
      if (userField) setNative(userField, cred.username);
      setNative(passField, cred.password);
      // Update tracking so we don't prompt to save what we just filled
      lastUsername = cred.username;
      lastPassword = cred.password;
    }

    function showPhishingWarning(siteName: string, credDomain: string, pageDomain: string) {
      const el = document.createElement('div');
      el.style.cssText = [
        'position:fixed','bottom:20px','right:20px',
        'z-index:2147483647',
        'background:#1e293b','border:1.5px solid #ef4444',
        'border-radius:12px','padding:12px 16px',
        'font-family:Inter,system-ui,sans-serif',
        'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
        'min-width:240px','max-width:300px',
        'display:flex','align-items:flex-start','gap:10px',
      ].join(';');
      el.innerHTML = `
        <svg style="flex-shrink:0;margin-top:2px" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
        <div style="flex:1;min-width:0">
          <p style="margin:0 0 3px;font-size:13px;font-weight:600;color:#f1f5f9">Autofill blocked</p>
          <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.4">
            <b style="color:#fca5a5">${siteName}</b> credentials are for <b style="color:#fca5a5">${credDomain}</b> but this page is <b style="color:#fca5a5">${pageDomain}</b>. Possible phishing site.
          </p>
        </div>
        <button data-dismiss style="background:none;border:none;color:#64748b;cursor:pointer;font-size:16px;padding:0 2px;flex-shrink:0">×</button>
      `;
      el.querySelector('[data-dismiss]')?.addEventListener('click', () => el.remove());
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 8000);
    }

    function setNative(el: HTMLInputElement, value: string, refillGuard = true) {
      // Override autocomplete="off" so React/Angular state managers see the fill
      el.removeAttribute('autocomplete');
      el.setAttribute('autocomplete', el.type === 'password' ? 'current-password' : 'username');

      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));

      // Re-fill guard: some sites clear the field after a short delay
      // Watch for up to 3 clears and re-apply the value
      if (refillGuard) {
        let refills = 0;
        const mo = new MutationObserver(() => {
          if (el.value === '' && refills < 3) {
            refills++;
            setter?.call(el, value);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            mo.disconnect();
          }
        });
        mo.observe(el, { attributes: true, attributeFilter: ['value'] });
        // Also poll via input event in case mutation doesn't fire
        const onInput = () => {
          if (el.value === '' && refills < 3) {
            refills++;
            setter?.call(el, value);
          } else {
            el.removeEventListener('input', onInput);
            mo.disconnect();
          }
        };
        el.addEventListener('input', onInput);
        setTimeout(() => { mo.disconnect(); el.removeEventListener('input', onInput); }, 2000);
      }
    }

    // ─── Auto-capture & save ──────────────────────────────────────────────────

    async function tryCapture(username: string, password: string) {
      if (!username || !password || password.length < 4) return;
      if (await isNeverSave(location.href)) return;

      let resp: { creds: Cred[]; locked: boolean } = { creds: [], locked: false };
      try {
        resp = await browser.runtime.sendMessage({
          type: 'GET_CREDS_FOR_DOMAIN',
          payload: { domain: getRootDomain(location.href) },
        });
      } catch { /* background unreachable — still show prompt */ }

      if (resp.locked) {
        // Vault is locked but still show the prompt.
        // SAVE_CRED writes to kv_pending (browser.storage.local) which persists
        // until the vault is unlocked and synced — credentials won't be lost.
        showSavePrompt(username, password, true);
        return;
      }

      const match = resp.creds.find((c) => c.username === username);
      if (!match) {
        showSavePrompt(username, password, false);
      } else if (match.password !== password) {
        showUpdatePrompt(username, password, match.id, looksLikePasswordResetPage(location.href));
      }
    }

    // ─── Save prompt (new credential) ────────────────────────────────────────

    function showSavePrompt(username: string, password: string, vaultLocked = false) {
      saveToast?.remove();
      const siteName = document.title || getRootDomain(location.href);
      const domain = getRootDomain(location.href);

      const toast = document.createElement('div');
      toast.style.cssText = [
        'position:fixed','bottom:20px','right:20px',
        'z-index:2147483647',
        'background:#1e293b','border:1px solid #4f46e5',
        'border-radius:12px','padding:14px 16px',
        'font-family:Inter,system-ui,sans-serif',
        'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
        'min-width:260px','max-width:320px',
      ].join(';');

      toast.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#818cf8" stroke-width="2.5" stroke-linecap="round">
            <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
          <span style="font-size:13px;font-weight:600;color:#f1f5f9;flex:1">Save to KeyVault?</span>
          <button data-dismiss style="background:none;border:none;color:#64748b;cursor:pointer;font-size:18px;padding:0;line-height:1">×</button>
        </div>
        <p style="margin:0 0 10px;font-size:11px;color:#94a3b8">
          <b style="color:#c7d2fe">${siteName}</b> · ${username}
          ${vaultLocked ? '<br><span style="color:#f59e0b">⚠ Vault locked — will sync on next unlock</span>' : ''}
        </p>
        <div style="display:flex;gap:8px">
          <button data-save style="flex:1;background:#4f46e5;border:none;border-radius:7px;color:#fff;font-size:12px;font-weight:600;padding:7px;cursor:pointer">Save</button>
          <button data-never style="flex:1;background:none;border:1px solid #334155;border-radius:7px;color:#64748b;font-size:12px;padding:7px;cursor:pointer">Never for ${domain}</button>
          <button data-later style="background:none;border:1px solid #334155;border-radius:7px;color:#64748b;font-size:12px;padding:7px 10px;cursor:pointer">Not now</button>
        </div>
      `;

      const dismiss = () => { toast.remove(); saveToast = null; };

      toast.querySelector('[data-dismiss]')?.addEventListener('click', dismiss);
      toast.querySelector('[data-later]')?.addEventListener('click', dismiss);

      toast.querySelector('[data-never]')?.addEventListener('click', async () => {
        await addToNeverSaveList(location.href);
        dismiss();
      });

      toast.querySelector('[data-save]')?.addEventListener('click', async () => {
        try {
          const result = await browser.runtime.sendMessage({
            type: 'SAVE_CRED',
            payload: { siteName, siteUrl: location.href, username, password },
          }) as { success: boolean; id?: string };
          if (result.success) showConfirmToast('Password saved');
        } catch { /* background unreachable */ }
        dismiss();
      });

      document.body.appendChild(toast);
      saveToast = toast;
      setTimeout(() => { if (saveToast === toast) dismiss(); }, 15_000);
    }

    // ─── Update prompt (password changed) ────────────────────────────────────

    function showUpdatePrompt(username: string, newPassword: string, credId: string, isReset: boolean) {
      saveToast?.remove();
      const domain = getRootDomain(location.href);
      const title = isReset ? 'Password reset detected' : 'Password changed';

      const toast = document.createElement('div');
      toast.style.cssText = [
        'position:fixed','bottom:20px','right:20px',
        'z-index:2147483647',
        'background:#1e293b','border:1px solid #f59e0b',
        'border-radius:12px','padding:14px 16px',
        'font-family:Inter,system-ui,sans-serif',
        'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
        'min-width:260px','max-width:320px',
      ].join(';');

      toast.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
          <span style="font-size:13px;font-weight:600;color:#f1f5f9;flex:1">${title}</span>
          <button data-dismiss style="background:none;border:none;color:#64748b;cursor:pointer;font-size:18px;padding:0;line-height:1">×</button>
        </div>
        <p style="margin:0 0 10px;font-size:11px;color:#94a3b8">
          Update saved credentials for <b style="color:#fcd34d">${domain}</b>?
        </p>
        <div style="display:flex;gap:8px">
          <button data-update style="flex:1;background:#d97706;border:none;border-radius:7px;color:#fff;font-size:12px;font-weight:600;padding:7px;cursor:pointer">Update</button>
          <button data-keep style="flex:1;background:none;border:1px solid #334155;border-radius:7px;color:#64748b;font-size:12px;padding:7px;cursor:pointer">Keep old</button>
        </div>
      `;

      const dismiss = () => { toast.remove(); saveToast = null; };
      toast.querySelector('[data-dismiss]')?.addEventListener('click', dismiss);
      toast.querySelector('[data-keep]')?.addEventListener('click', dismiss);
      toast.querySelector('[data-update]')?.addEventListener('click', async () => {
        try {
          await browser.runtime.sendMessage({ type: 'UPDATE_CRED', payload: { id: credId, password: newPassword } });
          showConfirmToast('Password updated');
        } catch { /* background unreachable */ }
        dismiss();
      });

      document.body.appendChild(toast);
      saveToast = toast;
      setTimeout(() => { if (saveToast === toast) dismiss(); }, 15_000);
    }

    // ─── Brief confirmation toast (after save/update) ─────────────────────────

    function showConfirmToast(message: string) {
      const el = document.createElement('div');
      el.style.cssText = [
        'position:fixed','bottom:20px','right:20px',
        'z-index:2147483647',
        'background:#1e293b','border:1px solid #22c55e',
        'border-radius:10px','padding:10px 14px',
        'font-family:Inter,system-ui,sans-serif',
        'display:flex','align-items:center','gap:8px',
        'box-shadow:0 4px 20px rgba(0,0,0,0.5)',
      ].join(';');
      el.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round">
          <path d="M20 6L9 17l-5-5"/>
        </svg>
        <span style="font-size:12px;color:#f1f5f9">${message} · KeyVault</span>
      `;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 3000);
    }

    // ─── "Vault locked" notice ────────────────────────────────────────────────

    function showLockedNotice(username: string) {
      saveToast?.remove();

      const toast = document.createElement('div');
      toast.style.cssText = [
        'position:fixed','bottom:20px','right:20px',
        'z-index:2147483647',
        'background:#1e293b','border:1px solid #f59e0b',
        'border-radius:12px','padding:12px 16px',
        'font-family:Inter,system-ui,sans-serif',
        'box-shadow:0 8px 32px rgba(0,0,0,0.5)',
        'min-width:220px','max-width:280px',
        'display:flex','align-items:center','gap:10px',
      ].join(';');

      toast.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round">
          <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        <div style="flex:1">
          <p style="margin:0;font-size:13px;font-weight:600;color:#f1f5f9">KeyVault is locked</p>
          <p style="margin:0;font-size:11px;color:#64748b">Unlock to save ${username}'s password</p>
        </div>
      `;

      document.body.appendChild(toast);
      saveToast = toast;
      setTimeout(() => { if (saveToast === toast) { toast.remove(); saveToast = null; } }, 6000);
    }

    // ─── Intercept form submission ─────────────────────────────────────────────

    const SUBMIT_SELECTORS = [
      'button[type="submit"]',
      'input[type="submit"]',
      'button[name*="login" i]','button[id*="login" i]',
      'button[name*="signin" i]','button[id*="signin" i]',
      'button[name*="continue" i]','button[id*="continue" i]',
      '[role="button"][class*="login" i]','[role="button"][class*="signin" i]',
    ].join(',');

    function watchForm(passField: HTMLInputElement) {
      const form = passField.closest('form');
      if (form && !(form as HTMLElement & { _kv?: boolean })._kv) {
        (form as HTMLElement & { _kv?: boolean })._kv = true;
        form.addEventListener('submit', () => {
          const { user, pass } = findFields();
          const u = user?.value || lastUsername;
          const p = pass?.value || lastPassword;
          if (u && p) tryCapture(u, p).catch(() => {});
        });
      }

      // Attach to any submit button already in the DOM
      attachSubmitButtons(form ?? passField.closest('div,section,main') ?? document.body);
    }

    function attachSubmitButtons(container: Element) {
      container.querySelectorAll<HTMLElement>(SUBMIT_SELECTORS).forEach((btn) => {
        if ((btn as HTMLElement & { _kv?: boolean })._kv) return;
        (btn as HTMLElement & { _kv?: boolean })._kv = true;
        btn.addEventListener('click', () => {
          setTimeout(() => {
            const { user, pass } = findFields();
            const u = user?.value || lastUsername;
            const p = pass?.value || lastPassword;
            if (u && p) tryCapture(u, p).catch(() => {});
          }, 300);
        });
      });
    }

    // ─── SPA navigation detection ─────────────────────────────────────────────

    function onNavigate() {
      if (location.href === lastUrl) return;
      const prevUrl = lastUrl;
      lastUrl = location.href;

      const u = lastUsername;
      const p = lastPassword;

      // Only clear credentials when leaving the root domain entirely.
      // Within the same domain (multi-step login like Dominos email → password),
      // keep lastUsername so it's still available on the password step.
      if (!domainsMatch(prevUrl, location.href)) {
        lastUsername = '';
        lastPassword = '';
      } else {
        // Keep username across same-domain steps; clear password so we don't
        // accidentally re-capture a stale value
        lastPassword = '';
      }

      // If we had BOTH fields on the previous URL, try to save
      if (u && p) tryCapture(u, p).catch(() => {});

      // Re-run form detection — new view may have rendered new password fields
      setTimeout(() => {
        const { pass } = findFields();
        if (pass) attach(pass);
      }, 400);
    }

    // Patch history API for SPA navigation (pushState, replaceState, popstate, hashchange)
    const origPush = history.pushState.bind(history);
    const origReplace = history.replaceState.bind(history);
    history.pushState = (...args) => { origPush(...args); onNavigate(); };
    history.replaceState = (...args) => { origReplace(...args); onNavigate(); };
    window.addEventListener('popstate', onNavigate);
    window.addEventListener('hashchange', onNavigate);

    // Catch hard navigations / tab close — queue silently, user confirms on next unlock
    window.addEventListener('beforeunload', () => {
      const u = lastUsername;
      const p = lastPassword;
      if (u && p) {
        browser.runtime.sendMessage({
          type: 'SAVE_CRED',
          payload: {
            siteName: document.title || getRootDomain(location.href),
            siteUrl: location.href,
            username: u,
            password: p,
          },
        }).catch(() => {});
      }
    });

    // ─── Attach listeners to a password field ─────────────────────────────────

    function attach(passField: HTMLInputElement) {
      if ((passField as HTMLInputElement & { _kv?: boolean })._kv) return;
      (passField as HTMLInputElement & { _kv?: boolean })._kv = true;

      // Show autofill badge on focus
      passField.addEventListener('focus', () => showBadge(passField).catch(() => {}));

      // Track typing in real time
      passField.addEventListener('input', () => {
        lastPassword = passField.value;
        const { user } = findFields();
        if (user?.value) lastUsername = user.value;
      });

      // Capture on blur — fires when user clicks the Sign In button
      // (focus leaves password field just before form submits)
      passField.addEventListener('blur', () => {
        if (passField.value && lastUsername) {
          lastPassword = passField.value;
          // Small delay to let form submit event fire first (which also captures)
          setTimeout(() => {
            if (lastPassword && lastUsername) tryCapture(lastUsername, lastPassword).catch(() => {});
          }, 500);
        }
      });

      // Also track the username field
      const { user } = findFields();
      if (user) {
        user.addEventListener('input', () => { lastUsername = user.value; });
      }

      watchForm(passField);
    }

    // ─── MutationObserver for SPAs ────────────────────────────────────────────

    const obs = new MutationObserver(() => {
      const { pass } = findFields();
      if (pass) {
        attach(pass);
        // Also scan for submit buttons that may have rendered after the password field
        const container = pass.closest('form') ?? pass.closest('div,section,main') ?? document.body;
        attachSubmitButtons(container);
      }
      trackFields();
    });
    obs.observe(document.documentElement, { subtree: true, childList: true });

    // Initial check
    const { pass } = findFields();
    if (pass) attach(pass);

    // ─── Message listener (context menu + popup autofill) ─────────────────────

    browser.runtime.onMessage.addListener((msg: { type: string; payload?: unknown }) => {
      if (msg.type === 'FILL_REQUEST') {
        const { pass: pf } = findFields();
        if (!pf) return;
        browser.runtime.sendMessage({
          type: 'GET_CREDS_FOR_DOMAIN',
          payload: { domain: getRootDomain(location.href) },
        }).then((r: unknown) => {
          const resp = r as { creds: Cred[]; locked: boolean };
          if (resp.creds.length > 0) showPicker(resp.creds, pf);
        }).catch(() => {});
      }

      if (msg.type === 'AUTOFILL') {
        const p = msg.payload as { username: string; password: string };
        const { user, pass: pf } = findFields();
        if (pf) doFill({ id: '', siteName: '', siteUrl: '', username: p.username, password: p.password }, user, pf);
      }
    });
  },
});
