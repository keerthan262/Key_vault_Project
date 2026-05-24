'use strict';

const CREDS_KEY   = 'kv_creds';
const SESSION_KEY = 'kv_active';
const USER_KEY    = 'kv_user';
const PENDING_KEY = 'kv_pending';

let allCreds  = [];
let shownPws  = new Set(); // credential ids with password currently visible
let clipTimer = null;

// ─── Storage helpers ──────────────────────────────────────────────────────────

async function refresh() {
  const [sess, loc] = await Promise.all([
    chrome.storage.session.get([CREDS_KEY, SESSION_KEY]),
    chrome.storage.local.get([USER_KEY, PENDING_KEY]),
  ]);

  const locked  = !sess[SESSION_KEY];
  const creds   = (sess[CREDS_KEY]   || []);
  const user    = (loc[USER_KEY]     || null);
  const pending = (loc[PENDING_KEY]  || []);

  allCreds = creds;

  renderStorageInfo(locked, user, pending, creds);

  qs('#empty').hidden      = !locked && creds.length > 0 || (creds.length > 0);
  qs('#table-wrap').hidden = creds.length === 0;
  if (locked && creds.length === 0) {
    qs('#empty').hidden = false;
    qs('#table-wrap').hidden = true;
  }

  renderTable(applyFilter(qs('#search').value));
}

// ─── UI renderers ─────────────────────────────────────────────────────────────

function renderStorageInfo(locked, user, pending, creds) {
  qs('#storage-session').innerHTML =
    `<span class="${locked ? 'red' : 'green'}">${locked ? '🔒 Locked' : '🔓 Unlocked'}</span>` +
    ` &nbsp;·&nbsp; <strong>${creds.length}</strong> credential${creds.length !== 1 ? 's' : ''} cached`;

  qs('#storage-local').innerHTML = user
    ? `<span class="green">👤 ${escHtml(user.email)}</span> &nbsp;·&nbsp; ${pending.length} pending sync`
    : `<span class="amber">No user saved</span> &nbsp;·&nbsp; ${pending.length} pending sync`;
}

function renderTable(creds) {
  qs('#result-count').textContent = creds.length + ' / ' + allCreds.length;

  const dupes = findDuplicates(allCreds);
  const tbody = qs('#tbody');

  if (!creds.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-row">No matches — try a different search</td></tr>';
    return;
  }

  tbody.innerHTML = creds.map(c => {
    const isDupe   = dupes.has(c.id);
    const isVis    = shownPws.has(c.id);
    const strength = scorePassword(c.password);
    const strPct   = Math.round((strength / 5) * 100);
    const strColor = strengthColor(strength);
    const strLabel = strengthLabel(strength);
    const display  = isVis
      ? escHtml(c.password)
      : '•'.repeat(Math.min(c.password.length, 20));

    return `<tr class="${isDupe ? 'row-dupe' : ''}">
      <td>
        <div class="site-cell">
          <div class="avatar">${escHtml((c.siteName || '?').charAt(0).toUpperCase())}</div>
          <div>
            <div class="site-name">${escHtml(c.siteName || '—')}</div>
            <div class="site-url" title="${escHtml(c.siteUrl || '')}">${escHtml(c.siteUrl || '—')}</div>
          </div>
          ${isDupe ? '<span class="badge-dupe">duplicate</span>' : ''}
        </div>
      </td>
      <td>
        <div class="flex-cell">
          <span class="mono">${escHtml(c.username)}</span>
          <button class="icon-btn" data-copy="${escAttr(c.username)}" data-label="Username copied" title="Copy username">⎘</button>
        </div>
      </td>
      <td>
        <div class="flex-cell">
          <span class="mono pw-text ${isVis ? 'visible' : ''}" id="pw-${c.id}">${display}</span>
          <button class="icon-btn" data-toggle="${c.id}" title="${isVis ? 'Hide' : 'Show'} password">${isVis ? '🙈' : '👁'}</button>
          <button class="icon-btn" data-copy="${escAttr(c.password)}" data-label="Password copied" title="Copy password">⎘</button>
        </div>
        <div class="strength-bar" style="--w:${strPct}%;--c:${strColor}" title="${strLabel} (${strPct}%)"></div>
      </td>
      <td><span class="storage-tag">session</span></td>
      <td>
        <button class="del-btn" data-del="${c.id}" title="Remove from cache">✕</button>
      </td>
    </tr>`;
  }).join('');
}

// ─── Password scoring (standalone, no import needed) ─────────────────────────

function scorePassword(pw) {
  let s = 0;
  if (pw.length >= 8)  s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw)) s++;
  if (/[0-9]/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s; // 0–5
}

function strengthLabel(s) {
  return ['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'][Math.min(s, 4)];
}

function strengthColor(s) {
  return ['#ef4444', '#f97316', '#eab308', '#22c55e', '#10b981'][Math.min(s, 4)];
}

// ─── Duplicate detection ──────────────────────────────────────────────────────

function findDuplicates(creds) {
  const domainUser = new Map();
  const passwords  = new Map();
  const dupes      = new Set();

  for (const c of creds) {
    const key = (c.domainHash || c.siteUrl) + ':' + c.username;
    if (domainUser.has(key)) {
      dupes.add(c.id);
      dupes.add(domainUser.get(key));
    } else {
      domainUser.set(key, c.id);
    }

    if (passwords.has(c.password)) {
      dupes.add(c.id);
      dupes.add(passwords.get(c.password));
    } else {
      passwords.set(c.password, c.id);
    }
  }

  return dupes;
}

// ─── Filter ───────────────────────────────────────────────────────────────────

function applyFilter(q) {
  if (!q.trim()) return allCreds;
  const lq = q.toLowerCase();
  return allCreds.filter(c =>
    (c.siteName || '').toLowerCase().includes(lq) ||
    (c.username  || '').toLowerCase().includes(lq) ||
    (c.siteUrl   || '').toLowerCase().includes(lq)
  );
}

// ─── Export ───────────────────────────────────────────────────────────────────

function exportCsv() {
  if (!allCreds.length) { toast('Nothing to export'); return; }

  const rows = [['Name', 'URL', 'Username', 'Password']];
  for (const c of allCreds) {
    rows.push([c.siteName || '', c.siteUrl || '', c.username || '', c.password || '']);
  }

  const csv = rows
    .map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','))
    .join('\n');

  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'keyvault-export-' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();

  toast('⚠ CSV contains plain-text passwords — keep this file secure!', '#f59e0b');
}

// ─── Clipboard ───────────────────────────────────────────────────────────────

function copyText(text, label) {
  navigator.clipboard.writeText(text)
    .then(() => {
      toast('✓ ' + label, '#22c55e');
      clearTimeout(clipTimer);
      clipTimer = setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30_000);
    })
    .catch(() => toast('Copy failed', '#ef4444'));
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function toast(msg, borderColor) {
  const el = document.createElement('div');
  el.className = 'toast';
  if (borderColor) el.style.borderColor = borderColor;
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('visible'));
  setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function qs(sel) { return document.querySelector(sel); }

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escAttr(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '&quot;');
}

// ─── Event delegation ─────────────────────────────────────────────────────────

document.addEventListener('click', async e => {
  const btn = e.target.closest('[data-toggle],[data-copy],[data-del]');
  if (!btn) return;

  // Toggle password visibility
  if (btn.dataset.toggle !== undefined) {
    const id = btn.dataset.toggle;
    const cred = allCreds.find(c => c.id === id);
    if (!cred) return;

    if (shownPws.has(id)) {
      shownPws.delete(id);
    } else {
      shownPws.add(id);
    }

    const vis = shownPws.has(id);
    const pwEl = document.getElementById('pw-' + id);
    if (pwEl) {
      pwEl.textContent = vis ? cred.password : '•'.repeat(Math.min(cred.password.length, 20));
      pwEl.classList.toggle('visible', vis);
    }
    btn.textContent = vis ? '🙈' : '👁';
    btn.title = (vis ? 'Hide' : 'Show') + ' password';
    return;
  }

  // Copy to clipboard
  if (btn.dataset.copy !== undefined) {
    const orig = btn.textContent;
    copyText(btn.dataset.copy, btn.dataset.label || 'Copied');
    btn.textContent = '✓';
    btn.style.color = '#4ade80';
    setTimeout(() => { btn.textContent = orig; btn.style.color = ''; }, 2000);
    return;
  }

  // Delete credential from cache
  if (btn.dataset.del !== undefined) {
    const id = btn.dataset.del;
    const cred = allCreds.find(c => c.id === id);
    const name = cred?.siteName || id;
    if (!confirm(`Remove "${name}" from the local cache?\n\nThis does not delete it from Supabase — unlock the vault to sync.`)) return;

    allCreds = allCreds.filter(c => c.id !== id);
    await chrome.storage.session.set({ [CREDS_KEY]: allCreds });
    renderTable(applyFilter(qs('#search').value));
    toast('Removed from cache', '#94a3b8');
  }
});

// ─── Boot ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  refresh();

  qs('#btn-refresh').addEventListener('click', refresh);
  qs('#btn-export').addEventListener('click', exportCsv);
  qs('#search').addEventListener('input', e => renderTable(applyFilter(e.target.value)));

  // Live-update when the vault is unlocked / new credential saved
  chrome.storage.session.onChanged.addListener(refresh);
  chrome.storage.local.onChanged.addListener(refresh);
});
