import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'extension',
  outDir: '.output',
  extensionApi: 'chrome',

  manifest: {
    name: 'KeyVault Password Manager',
    version: '1.0.0',
    description: 'Zero-knowledge encrypted password manager with autofill',
    permissions: [
      'activeTab',
      'storage',
      'clipboardWrite',
      'contextMenus',
      'notifications',
      'scripting'
    ],
    host_permissions: ['<all_urls>'],
    icons: {
      '16': 'icon/16.png',
      '32': 'icon/32.png',
      '48': 'icon/48.png',
      '128': 'icon/128.png'
    },
    action: {
      default_popup: 'popup.html',
      default_icon: {
        '16': 'icon/16.png',
        '32': 'icon/32.png'
      }
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'"
    }
  },

  vite: () => ({
    build: {
      target: 'esnext'
    }
  })
});
