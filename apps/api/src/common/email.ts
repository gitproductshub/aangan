import { readFileSync } from 'node:fs';
import { emailDomain } from '@aangan/validation';

// The email rules are shared with the website (@aangan/validation): one schema, checked again here.
export { cleanEmail, isEmail, normalizeEmail } from '@aangan/validation';

/**
 * Temporary / disposable email domains (V5-21 demo abuse). List: github.com/disposable-email-domains (CC0), kept in
 * apps/api/data; refresh it with the command in DECISIONS.md. Only the server checks it (the website stays small).
 */
const DISPOSABLE = new Set(
  readFileSync(new URL('../../data/disposable-email-domains.txt', import.meta.url), 'utf8')
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line && !line.startsWith('#')),
);

/** true for a disposable domain or any sub-domain of one (x.mailinator.com). */
export function isDisposableEmail(email: string): boolean {
  const parts = emailDomain(email).split('.');
  for (let i = 0; i < parts.length - 1; i++) if (DISPOSABLE.has(parts.slice(i).join('.'))) return true;
  return false;
}
