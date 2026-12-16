/* eslint-disable no-console -- a build-step script: its messages are the Vercel build log */
// Runs before `next build` on Vercel (vercel.json buildCommand). Owner rule 16 Dec: the API goes Live first, then
// the website. Only a production deploy whose commit changes the API code waits, until the staging API answers with
// this commit; any other deploy goes on at once. After 30 minutes the build FAILS with a clear message (never hangs).
// Exit 0 = build now, exit 1 = fail the build.
import { execFileSync } from 'node:child_process';

const WAIT_MS = 30 * 60_000;
const EVERY_MS = 15_000;
// The same paths as the Render buildFilter (render.yaml): only these change the API.
const API_PATHS = ['apps/api', 'packages/validation', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json'];

const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
const origin = (process.env.API_ORIGIN ?? '').replace(/\/+$/, '');
if (process.env.VERCEL_ENV !== 'production' || !sha || !origin) process.exit(0);
const short = sha.slice(0, 7);

/** true = the API paths differ between the two commits, false = same, null = cannot tell (commit not in this copy). */
function apiDiffers(from, to) {
  try {
    const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    execFileSync('git', ['-C', root, 'diff', '--quiet', from, to, '--', ...API_PATHS], { stdio: 'ignore' });
    return false;
  } catch (error) {
    return error && typeof error === 'object' && 'status' in error && error.status === 1 ? true : null;
  }
}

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

// main gets one squash commit per pull request, so the parent commit is the version before this change.
if (apiDiffers(`${sha}^`, sha) === false) {
  console.log(`Commit ${short} does not change the API code: building the website now.`);
  process.exit(0);
}

const start = Date.now();
let version = null;
while (Date.now() - start < WAIT_MS) {
  version = await apiVersion();
  if (version && sha.startsWith(version)) {
    console.log(`API is Live with ${version}: building the website.`);
    process.exit(0);
  }
  if (version && apiDiffers(version, sha) === false) {
    console.log(`The Live API (${version}) already has the same API code as ${short}: building the website.`);
    process.exit(0);
  }
  console.log(`Commit ${short} changes the API. Waiting for Render to go Live with it (Live now: ${version ?? 'not answering'})...`);
  await new Promise((r) => setTimeout(r, EVERY_MS));
}
console.error(
  [
    `BUILD STOPPED: the API is still not Live with ${short} after 30 minutes (Live now: ${version ?? 'not answering'}).`,
    'The website is not deployed, so it never runs against an older API.',
    'Fix: Render > aangan-api-staging > Events: see why the deploy did not start or failed',
    '(or "Manual Deploy" > "Deploy latest commit"). When it is Live, Vercel > Deployments > this one > "Redeploy".',
  ].join('\n'),
);
process.exit(1);
