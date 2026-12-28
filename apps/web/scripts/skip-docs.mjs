/* eslint-disable no-console -- a build-step script: its messages are the Vercel build log */
// Vercel's "Ignored Build Step" (vercel.json ignoreCommand), owner's yes of 28/12/2026: a commit with only documents
// does not put the website up again. Exit 0 = skip, exit 1 = build.
// It compares with the version that is Live (VERCEL_GIT_PREVIOUS_SHA = last successful deploy), never with the commit
// before: when the deploy of a code change did not go through, the next commit still brings that code Live.
// Anything unclear (no Live version known, commit not in this copy of git) = build.
import { execFileSync } from 'node:child_process';

// The same list as "Only docs changed?" in .github/workflows/ci.yml.
const DOCS = /\.md$|^docs\/|^testing\/|^design-reference\//;

const live = process.env.VERCEL_GIT_PREVIOUS_SHA ?? '';
const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? '';

function build(why) {
  console.log(`Building the website: ${why}`);
  process.exit(1);
}

// The same commit again = somebody pressed "Redeploy" (for example after a changed Environment Variable).
if (!live || !sha || live === sha) build('no older Live version to compare with.');
let files;
try {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  files = git('-C', git('rev-parse', '--show-toplevel'), 'diff', '--name-only', '--no-renames', live, sha).split('\n').filter(Boolean);
} catch {
  build(`the Live version ${live.slice(0, 7)} is not in this copy of git.`);
}
const code = files.find((f) => !DOCS.test(f));
if (code || !files.length) build(code ? `${code} changed since the Live version ${live.slice(0, 7)}.` : 'no changed file found.');
console.log(`Only documents changed since the Live version ${live.slice(0, 7)}: nothing to put up.`);
