import { defineConfig } from 'wxt';
import { resolve } from 'path';

export default defineConfig({
  srcDir: 'extension',
  outDir: '.output',
  extensionApi: 'chrome',

  manifest: {
    name: 'KeyVault Password Manager',
    version: '1.0.0',
    author: 'KeyVault',
    homepage_url: 'https://github.com/keerthan262/Key_vault_Project',
    description: 'Zero-knowledge encrypted password manager with autofill',
    permissions: [
      'activeTab',
      'tabs',
      'storage',
      'clipboardWrite',
      'contextMenus',
      'notifications',
      'scripting',
      'alarms',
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
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src')
      }
    }
  })
});
