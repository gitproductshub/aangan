/** Lower-case and trim an email address as typed. */
export function cleanEmail(email: string): string {
  return email.trim().toLowerCase();
}

const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/**
 * One person = one address (V5-21): Gmail ignores dots and anything after "+", so r.a.mesh+x@gmail.com is
 * ramesh@gmail.com. Other providers are only lower-cased.
 */
export function normalizeEmail(email: string): string {
  const clean = cleanEmail(email);
  const at = clean.lastIndexOf('@');
  if (at < 1) return clean;
  const domain = clean.slice(at + 1);
  if (!GMAIL.has(domain)) return clean;
  const local = clean.slice(0, at).split('+')[0]?.replaceAll('.', '') ?? '';
  return `${local}@gmail.com`;
}
