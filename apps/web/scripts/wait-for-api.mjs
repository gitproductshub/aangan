/* eslint-disable no-console -- a build-step script: its messages are the Vercel build log */
// Vercel "Ignored Build Step" (vercel.json ignoreCommand). Owner rule 16 Dec: the API goes Live first, then the
// website. Render deploys the API only after all GitHub checks pass, Vercel would start at once, so for a production
// deploy this waits until the staging API answers with this commit (or the commit does not change the API at all).
// Exit 1 = "build now" (Vercel's meaning). It never exits 0, so a deploy is never skipped, only delayed.
import { execFileSync } from 'node:child_process';

const WAIT_MS = 20 * 60_000;
const EVERY_MS = 20_000;
// The same paths as the Render buildFilter (render.yaml): only these change the API.
const API_PATHS = ['apps/api', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json'];

const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
const origin = (process.env.API_ORIGIN ?? '').replace(/\/+$/, '');
if (process.env.VERCEL_ENV !== 'production' || !sha || !origin) process.exit(1);

async function apiVersion() {
  try {
    const res = await fetch(`${origin}/api/v1/health/ready`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body.version === 'string' ? body.version : null;
  } catch {
    return null;
  }
}

function apiUnchangedSince(version) {
  try {
    const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    execFileSync('git', ['-C', root, 'diff', '--quiet', version, sha, '--', ...API_PATHS]);
    return true; // no difference in the API paths
  } catch {
    return false; // different, or the old commit is not in this (shallow) copy: wait for the API
  }
}

const start = Date.now();
for (;;) {
  const version = await apiVersion();
  if (version && sha.startsWith(version)) {
    console.log(`API is Live with ${version}: building the website.`);
    process.exit(1);
  }
  if (version && apiUnchangedSince(version)) {
    console.log(`This commit does not change the API (Live: ${version}): building the website.`);
    process.exit(1);
  }
  if (Date.now() - start > WAIT_MS) {
    console.log(`API not Live with ${sha.slice(0, 7)} after 20 minutes (Live: ${version ?? 'not answering'}): building anyway.`);
    process.exit(1);
  }
  console.log(`Waiting for the API to go Live with ${sha.slice(0, 7)} (Live now: ${version ?? 'not answering'})...`);
  await new Promise((r) => setTimeout(r, EVERY_MS));
}
