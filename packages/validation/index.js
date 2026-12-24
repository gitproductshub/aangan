// One validation schema for the website AND the API (owner rule 16 Dec, V5-21, V5-28). The API checks again with
// the same rules and never trusts the website. Plain JavaScript (types in index.d.ts) so both apps use it without a
// build step.

/** Longest values we accept (V5-28: max length on every field). */
export const LIMITS = Object.freeze({ email: 254, emailLocal: 64, otp: 6, backupCode: 10, phone: 10, fullName: 80, city: 60, search: 80, reason: 200, suspendDays: 365, demoDays: 365, inviteCode: 10, inviteUses: 1000, inviteNote: 60, devices: 5, roleName: 40, listName: 60, rera: 80, note: 200, policyHeading: 120, policyPoint: 1500, policyPoints: 40, policySide: 6000, policySections: 60 });

// Records on one page of a list (V5-35, owner 22 Dec): Super Admin / Staff 10, 20, 50, 100; the other roles 10, 20, 50;
// the public website always 20. Never "All". The API checks the same lists.
export const PAGE_SIZE = 20;
export const PAGE_SIZES = Object.freeze([10, 20, 50, 100]);
const MEMBER_PAGE_SIZES = Object.freeze([10, 20, 50]);
const PUBLIC_PAGE_SIZES = Object.freeze([PAGE_SIZE]);

/** The choices of a role; `null` = nobody logged in (public website). */
export function pageSizesFor(role) {
  if (role === null) return PUBLIC_PAGE_SIZES;
  return role === 'SUPER_ADMIN' || role === 'STAFF' ? PAGE_SIZES : MEMBER_PAGE_SIZES;
}

/** The saved choice when this role may use it, else 20. */
export function pageSizeFor(role, chosen) {
  return pageSizesFor(role).includes(chosen) ? chosen : PAGE_SIZE;
}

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

/** What a backup-code box keeps while typing or pasting ("12345 67890"): digits only, at most 10. */
export function cleanBackupInput(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, LIMITS.backupCode);
}

/** A backup code of two-step login: exactly 10 digits (an authenticator code has 6). */
export function isBackupCode(value) {
  return /^\d{10}$/.test(String(value ?? ''));
}

/** Spaces around removed, runs of spaces made one (names and places as typed). */
export function cleanText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

// Letters of any script (English, Hindi, Gujarati ...) with their signs, plus space . ' - (no digits, no symbols).
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u;

/** A person's full name: 2 to 80 characters, letters (any language), spaces and . ' - only. */
export function isFullName(value) {
  const name = cleanText(value);
  return name.length >= 2 && name.length <= LIMITS.fullName && NAME.test(name);
}

/** A city / town / village name: 2 to 60 characters, same letters as a name. */
export function isCity(value) {
  const city = cleanText(value);
  return city.length >= 2 && city.length <= LIMITS.city && NAME.test(city);
}

/** Why Super Admin did something (reject, suspend, block ...): 3 to 200 characters. */
export function isReason(value) {
  const reason = cleanText(value);
  return reason.length >= 3 && reason.length <= LIMITS.reason;
}

/** For how many days an account is suspended: a whole number, 1 to 365. */
export function isSuspendDays(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.suspendDays;
}

/** Days of a free demo, or for how long an invite works: a whole number, 1 to 365. */
export function isDemoDays(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.demoDays;
}

/** Devices of one member at the same time (per role): a whole number, 1 to 5. */
export function isDeviceLimit(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.devices;
}

// What a staff role may do (P1 RBAC, P7). Never in this list, so no staff role can ever get it: a broker's private data, Master
// Control, roles, plans and prices, refunds, deleting or exporting data, security settings, blocking for good.
export const STAFF_RIGHTS = Object.freeze([
  'members.view', 'members.phone', 'members.login', 'members.activate', 'members.demo', 'members.suspend', 'members.view_as',
  'listings.approve', 'listings.edit', 'listings.status', 'listings.check',
  'verify.rera', 'verify.vendor', 'verify.documents',
  'tickets.work', 'tickets.lead', 'complaints.work', 'outreach.work',
  'content.help', 'content.site',
  'finance.view', 'reports.view',
]);
/** Whose work a staff role sees: only what was given to him, his team's, or everything. */
export const STAFF_SCOPES = Object.freeze(['OWN', 'COMPANY', 'ALL']);

/** Name of a staff role: 2 to 40 characters, letters (any language), digits, spaces and . ' - / & ( ). */
export function isRoleName(value) {
  const name = cleanText(value);
  return name.length >= 2 && name.length <= LIMITS.roleName && /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'/&()-]*$/u.test(name);
}

/** The lists of Super Admin (P1 Master data). */
export const LIST_KINDS = Object.freeze(['PROPERTY', 'VENDOR', 'CITY', 'AREA']);

/** A name in those lists, in one language: 2 to 60 characters. */
export function isEntryName(value) {
  const name = cleanText(value);
  return name.length >= 2 && name.length <= LIMITS.listName && /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N} .,'/&()-]|\u200c|\u200d)*$/u.test(name);
}

/** A note on Super Admin's dashboard: 1 to 200 characters. */
export function isNote(value) {
  const note = cleanText(value);
  return note.length >= 1 && note.length <= LIMITS.note;
}

/** The years a calendar of a panel offers. */
export const CALENDAR_YEARS = Object.freeze([2026, 2126]);
/** A real day of those years, written "2026-12-24". */
export function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const at = new Date(`${value}T00:00:00Z`);
  return year >= CALENDAR_YEARS[0] && year <= CALENDAR_YEARS[1] && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

/** Who has a RERA number on Aangan (P1 21, P2, P3). */
export const RERA_ROLES = Object.freeze(['BUILDER', 'DEVELOPER']);

/** "pr/gj/ junagadh /raa00001" -> "PR/GJ/JUNAGADH/RAA00001": the same number is always written the same way. */
export function cleanRera(value) {
  return cleanText(value).toUpperCase().replace(/ ?([/-]) ?/g, '$1');
}
/** Letters, digits, spaces, / . and -, 6 to 80 characters, with a digit in it. */
export function isRera(value) {
  const number = cleanRera(value);
  return number.length >= 6 && number.length <= LIMITS.rera && /^[A-Z0-9][A-Z0-9 ./-]*$/.test(number) && /\d/.test(number);
}

/** Days between two changes of the phone number (owner, 18 Dec 2026). */
export const PHONE_CHANGE_DAYS = 90;

/** How many people may use one invite: a whole number, 1 to 1000. */
export function isInviteUses(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.inviteUses;
}

/** What an invite-code box keeps while typing or pasting ("abcd e2345"): capital letters and digits, at most 10. */
export function cleanInviteInput(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LIMITS.inviteCode);
}

/** The letters of an invite code: none that look alike (no I, L, O, 0, 1). */
export const INVITE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A demo invite code: exactly 10 of INVITE_LETTERS. */
export function isInviteCode(value) {
  const code = String(value ?? '');
  return code.length === LIMITS.inviteCode && [...code].every((c) => INVITE_LETTERS.includes(c));
}

/** The 5 roles a person can choose at registration (Common p3). Super Admin / staff accounts are made only inside. */
export const REGISTER_ROLES = Object.freeze(['customer', 'broker', 'builder', 'developer', 'vendor']);

/** true for one of REGISTER_ROLES. */
export function isRegisterRole(value) {
  return REGISTER_ROLES.includes(value);
}

/** What a customer came for (P5 Onboarding "aap kaun ho"): one or more. Super Admin > Members filters by it. */
export const CUSTOMER_KINDS = Object.freeze(['BUYER', 'SELLER', 'RENT', 'FARMER', 'INDUSTRY']);
/** The switch on top of the customer's panel (P5 Mode switch). */
export const CUSTOMER_MODES = Object.freeze(['BUY', 'SELL', 'RENT']);

// Terms & Conditions / Privacy Policy (V3-2; Super Admin changes them himself, owner 23 Dec 2026). A text is a list of
// sections; every section has the same three languages side by side: { en, hi, gu }, each { heading, points }.
export const POLICY_DOCS = Object.freeze(['terms', 'privacy']);
export const POLICY_LOCALES = Object.freeze(['en', 'hi', 'gu']);

/** The points box: one line = one point; empty lines and a pasted bullet sign go away. */
export function policyPoints(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => cleanText(line.replace(/^\s*[•●▪*–-]\s+/, '')))
    .filter((line) => line !== '');
}

/** The first thing that is too long in one language of a section, or null. */
export function policyTooLong({ heading, points }) {
  if (heading.length > LIMITS.policyHeading) return 'heading';
  if (points.length > LIMITS.policyPoints || points.some((p) => p.length > LIMITS.policyPoint)) return 'points';
  return points.join('\n').length > LIMITS.policySide ? 'points' : null;
}

function isPolicySide(side) {
  if (typeof side !== 'object' || side === null || Object.keys(side).length !== 2) return false;
  if (typeof side.heading !== 'string' || !Array.isArray(side.points)) return false;
  if (side.heading !== cleanText(side.heading)) return false;
  if (!side.points.every((p) => typeof p === 'string' && p !== '' && p === cleanText(p))) return false;
  return policyTooLong(side) === null;
}

/** One language of a section can be shown to members: it has a heading and at least one point. */
export function policySideReady(side) {
  return side.heading !== '' && side.points.length > 0;
}

/**
 * "Automatic": Super Admin writes only the English of a section (owner, 23 Dec 2026); Hindi and Gujarati come by translation.
 * May be kept in the draft: right shape and size, and at least a heading.
 */
export function isPolicyEnglish(side) {
  return isPolicySide(side) && side.heading !== '';
}

/** "I write all three": may be kept in the draft when shape and size are right and one language has a heading. */
export function isPolicySection(section) {
  if (typeof section !== 'object' || section === null || Object.keys(section).length !== POLICY_LOCALES.length) return false;
  return POLICY_LOCALES.every((l) => isPolicySide(section[l])) && POLICY_LOCALES.some((l) => section[l].heading !== '');
}

/** Nothing at all is written in this language. */
export function policySideEmpty(side) {
  return side.heading === '' && side.points.length === 0;
}

/** Both texts can be published: at least one section each, and every section complete in all three languages. */
export function policyReady(texts) {
  return POLICY_DOCS.every((doc) => texts[doc].length > 0 && texts[doc].every((s) => POLICY_LOCALES.every((l) => policySideReady(s[l]))));
}

/** The same section, word for word in all three languages. */
export function samePolicySection(a, b) {
  return POLICY_LOCALES.every(
    (l) => a[l].heading === b[l].heading && a[l].points.length === b[l].points.length && a[l].points.every((p, i) => p === b[l].points[i]),
  );
}

/** The same two texts: same sections in the same order. */
export function samePolicy(a, b) {
  return POLICY_DOCS.every((doc) => a[doc].length === b[doc].length && a[doc].every((s, i) => samePolicySection(s, b[doc][i])));
}
