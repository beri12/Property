import { execSync } from 'node:child_process';

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://estatex:estatex@localhost:5432/estatex_test';

/** Refuses to run against anything that is not clearly a test database. */
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run tests against database "${name}": the name must end with "_test".`);
  }
}

/**
 * Applies migrations (non-destructive) and seeds reference data (no demo data).
 * Each test suite truncates tenant/user tables itself (see helpers.resetData).
 */
export default function globalSetup(): void {
  assertTestDatabase(TEST_DB_URL);
  const env = { ...process.env, DATABASE_URL: TEST_DB_URL, SEED_DEMO: 'false', NODE_ENV: 'test' };
  const cwd = `${__dirname}/..`;
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe', cwd });
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe', cwd });
}
