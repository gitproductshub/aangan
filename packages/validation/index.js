// One validation schema for the website AND the API (owner rule 16 Dec, V5-21, V5-28). The API checks again with
// the same rules and never trusts the website. Plain JavaScript (types in index.d.ts) so both apps use it without a
// build step.

/** Longest values we accept (V5-28: max length on every field). */
export const LIMITS = Object.freeze({ email: 254, emailLocal: 64, otp: 6, phone: 10 });

const EMAIL =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** As typed, without spaces around it, lower case. */
export function cleanEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

/** Any real email address (not only Gmail): name@domain.tld, no spaces, no double dots, within the limits. */
export function isEmail(value) {
  const email = cleanEmail(value);
  if (email.length > LIMITS.email) return false;
  const at = email.lastIndexOf('@');
  return at > 0 && at <= LIMITS.emailLocal && EMAIL.test(email);
}

/** The part after "@". */
export function emailDomain(value) {
  const email = cleanEmail(value);
  return email.slice(email.lastIndexOf('@') + 1);
}

const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/**
 * One person = one address (V5-21): Gmail ignores dots and anything after "+", so r.a.mesh+x@gmail.com is
 * ramesh@gmail.com. Other providers are only lower-cased.
 */
export function normalizeEmail(value) {
  const email = cleanEmail(value);
  const at = email.lastIndexOf('@');
  if (at < 1 || !GMAIL.has(email.slice(at + 1))) return email;
  const local = email.slice(0, at).split('+')[0].replaceAll('.', '');
  return `${local}@gmail.com`;
}

/**
 * What an Indian mobile box keeps while typing: digits only, at most 10. A pasted "+91 98250 12345" or
 * "09825012345" becomes "9825012345".
 */
export function cleanPhoneInput(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length > LIMITS.phone && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length > LIMITS.phone && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, LIMITS.phone);
}

/** Indian mobile after +91: exactly 10 digits, the first 6, 7, 8 or 9. */
export function isIndianMobile(value) {
  return /^[6-9]\d{9}$/.test(String(value ?? ''));
}

/** What a code box keeps while typing or pasting: digits only, at most 6. */
export function cleanOtpInput(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, LIMITS.otp);
}

/** A one-time code: exactly 6 digits. */
export function isOtp(value) {
  return /^\d{6}$/.test(String(value ?? ''));
}
