import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    // CLAUDE.md section 13: 1 retry on CI; quarantined tests (*.quarantine.spec.*) run only nightly.
    retry: process.env.CI ? 1 : 0,
    exclude: process.env.RUN_QUARANTINE
      ? configDefaults.exclude
      : [...configDefaults.exclude, '**/*.quarantine.spec.*'],
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}'],
  },
});
