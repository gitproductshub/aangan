// Runs `next build` with this build's version number (V5-19: every build has its own version). The number is
// YYYYMMDDHHmm (UTC) so a newer build is always a bigger number; the short commit id names it for people.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const now = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
const env = {
  ...process.env,
  APP_BUILD: process.env.APP_BUILD ?? now,
  APP_VERSION: process.env.APP_VERSION ?? process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? `b${now}`,
};
// Run Next's own program with node directly: no shell needed.
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const result = spawnSync(process.execPath, [next, 'build'], { stdio: 'inherit', env });
process.exit(result.status ?? 1);
