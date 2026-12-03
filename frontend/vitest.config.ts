import path from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // The browser tests of e2e/ run with Playwright against a running stack.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    // next-intl ships ESM that resolves next/navigation without an extension.
    server: { deps: { inline: ['next-intl'] } },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
});
