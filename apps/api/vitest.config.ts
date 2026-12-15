import swc from 'unplugin-swc';
import { configDefaults, defineConfig } from 'vitest/config';

// SWC keeps decorator metadata, which NestJS needs for dependency injection.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    // CLAUDE.md section 13: 1 retry on CI; quarantined tests (*.quarantine.spec.*) run only nightly.
    retry: process.env.CI ? 1 : 0,
    exclude: process.env.RUN_QUARANTINE
      ? configDefaults.exclude
      : [...configDefaults.exclude, '**/*.quarantine.spec.*'],
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    // Test files share one database (platform settings such as the captcha provider): run them one after another.
    fileParallelism: false,
  },
});
