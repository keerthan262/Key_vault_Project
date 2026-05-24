/**
 * Dev-only logger. Vite tree-shakes all calls in production builds
 * because import.meta.env.DEV evaluates to `false` at build time.
 */

const DEV = import.meta.env.DEV;

/* eslint-disable no-console */
export const logger = {
  error: (msg: string, ...args: unknown[]): void => {
    if (DEV) console.error('[KeyVault]', msg, ...args);
  },
  warn: (msg: string, ...args: unknown[]): void => {
    if (DEV) console.warn('[KeyVault]', msg, ...args);
  },
  info: (msg: string, ...args: unknown[]): void => {
    if (DEV) console.info('[KeyVault]', msg, ...args);
  },
};
/* eslint-enable no-console */
