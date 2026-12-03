// Loads apps/api/.env so TEST_DATABASE_URL can be set there (test/env.ts overrides everything else).
import 'dotenv/config';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests (src/**\/*.spec.ts) and e2e tests (test/**\/*.e2e-spec.ts) run
 * against a real PostgreSQL test database. SWC keeps decorator metadata,
 * which Nest's dependency injection needs.
 */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    setupFiles: ['test/env.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
