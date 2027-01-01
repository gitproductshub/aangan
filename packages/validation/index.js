// One validation schema for the website AND the API (owner rule 16 Dec, V5-21, V5-28). The API checks again with
// the same rules and never trusts the website. Plain JavaScript (types in index.d.ts) so both apps use it without a
// build step.

/** Longest values we accept (V5-28: max length on every field). */
export const LIMITS = Object.freeze({ email: 254, emailLocal: 64, otp: 6, backupCode: 10, phone: 10, fullName: 80, city: 60, search: 80, reason: 200, suspendDays: 365, demoDays: 365, inviteCode: 10, inviteUses: 1000, inviteNote: 60, devices: 5, roleName: 40, listName: 60, rera: 80, note: 200, policyHeading: 120, policyPoint: 1500, policyPoints: 40, policySide: 6000, policySections: 60, address: 200, nearby: 80, survey: 40, power: 99_999, description: 1500, fileName: 80, rupees: 9_999_999_999, size: 10_000_000, floors: 99, parking: 20, freeListings: 50, videoMinutes: 60, perDay: 99, agreementWords: 500, siteMessage: 1000, office: 60, experience: 60, diaryText: 1000, company: 80, companyAbout: 600, project: 80, bannerTitle: 60, bannerLine: 90, bannerSmall: 40, bannerLink: 300, banners: 8, planName: 20, planDays: 730, planPrice: 99_999, planPhotos: 50, planNumber: 9_999, shop: 80, serviceAbout: 300, rate: 9_999_999, ticketWords: 2000, ticketFiles: 3, helpQuestion: 120, helpAnswer: 1500, replyName: 40, noticeWords: 160, reviewWords: 300, bannedWord: 40, ownText: 2000, helpVideo: 200, notices: 3, paidBanners: 5, adsAsked: 3, eventTitle: 60, eventAbout: 600, eventPlace: 80, upiId: 100, upiName: 50, gatewayKey: 200 });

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
/** "Contact us" of the website: a few words, line breaks stay. */
export function isSiteMessage(value) {
  return typeof value === 'string' && value.length <= LIMITS.siteMessage && cleanText(value).length >= 3;
}

export function isNote(value) {
  const note = cleanText(value);
  return note.length >= 1 && note.length <= LIMITS.note;
}

/** The years a calendar of a panel offers. */
export const CALENDAR_YEARS = Object.freeze([2026, 2126]);
/** A real day of those years, written "2026-12-24". */
export function isDay(value) {
  const year = isRealDay(value) ? Number(value.slice(0, 4)) : 0;
  return year >= CALENDAR_YEARS[0] && year <= CALENDAR_YEARS[1];
}
function isRealDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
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

// ---------- Property (Common p3, P5 Bechna; Phase 3.2) ----------
/** What is asked about a property depends on its kind; a type that Super Admin added himself is OTHER. */
export const PROPERTY_FORMS = Object.freeze(['FLAT', 'HOME', 'SHOP', 'LAND', 'FARM', 'FACTORY', 'ESTATE', 'OTHER']);
export const LISTING_PURPOSES = Object.freeze(['SELL', 'RENT']);
/** A plot and farm land are only sold (P5: on rent are home, flat, shop, office; factory, godown and industrial land either way). */
const RENT_FORMS = Object.freeze(['FLAT', 'HOME', 'SHOP', 'FACTORY', 'ESTATE', 'OTHER']);
export const purposeFits = (purpose, form) => purpose !== 'RENT' || RENT_FORMS.includes(form);
/** A developer buys and sells land (P3; Phase 7.8): plots, farm land, industrial land, never a home or a shop. */
/** "Home Setup Package" for a new home (P6; Phase 8.6): interior + furniture + electric + paint in one place. */
export const SETUP_KINDS = Object.freeze(['INTERIOR', 'FURNITURE', 'ELECTRIC', 'PAINT']);
export const LAND_FORMS = Object.freeze(['LAND', 'FARM', 'ESTATE']);
export const tradesIn = (role, purpose, form) => role !== 'DEVELOPER' || (purpose === 'SELL' && LAND_FORMS.includes(form));
export const AREA_UNITS = Object.freeze(['SQFT', 'SQYD', 'SQM', 'VIGHA', 'GUNTHA', 'ACRE']);
/** Farm land is said in these here (P5 Farmer). */
const FARM_UNITS = Object.freeze(['VIGHA', 'GUNTHA', 'ACRE']);
export const unitsOf = (form) => (form === 'FARM' ? FARM_UNITS : AREA_UNITS);
/** What stands there before the owner says anything; a plot is measured in many ways, so nothing. */
export const firstUnit = (form) => (form === 'FARM' ? 'VIGHA' : form === 'LAND' || form === 'ESTATE' ? null : 'SQFT');
export const FACINGS = Object.freeze(['EAST', 'WEST', 'NORTH', 'SOUTH', 'NORTH_EAST', 'NORTH_WEST', 'SOUTH_EAST', 'SOUTH_WEST']);
export const POSSESSIONS = Object.freeze(['READY', 'BUILDING']);
export const OWNERSHIPS = Object.freeze(['FREEHOLD', 'LEASEHOLD', 'SOCIETY']);
export const AMENITIES = Object.freeze(['WATER', 'POWER_BACKUP', 'SECURITY', 'CCTV', 'GARDEN', 'PLAY_AREA', 'GYM', 'POOL', 'CLUB', 'GAS']);
export const MOST_BHK = 10;
/** On rent (P5 Rent dena): to whom, and how furnished. */
export const TENANTS = Object.freeze(['FAMILY', 'BACHELOR', 'COMPANY']);
export const FURNISHINGS = Object.freeze(['FURNISHED', 'SEMI', 'UNFURNISHED']);
/** Where the water comes from (P5 Farmer, Industry). */
const WATER = Object.freeze({ FARM: Object.freeze(['BOREWELL', 'WELL', 'CANAL', 'RAIN']), WORKS: Object.freeze(['BOREWELL', 'PIPELINE', 'TANKER']) });
export const waterOf = (form) => (form === 'FARM' ? WATER.FARM : WATER.WORKS);
/** Whose property a broker puts in (P4; Phase 5.2). */
export const WHOSE = Object.freeze(['OWNER', 'MINE']);
/** Papers of industrial land (P5 Industry). */
export const ZONES = Object.freeze(['NA', 'GIDC', 'INDUSTRIAL']);

/**
 * The questions of every step, per kind of property (owner, 25/12/2026): `need` = with a red star, `more` = closed under "More information
 * (not necessary)". A kind without needed questions in "details" has no such step; its few extra questions stand with size and price.
 */
const SIZES = ['carpet', 'builtUp', 'superBuiltUp'];
const NEAR = ['school', 'hospital'];
const ROOMS = ['lift', 'parking', 'facing', 'vastu', 'ownership', 'gated', 'amenities'];
const ASKS = {
  FLAT: { need: ['bhk', 'floor', 'floors', 'possession'], place: NEAR, price: [...SIZES, 'maintenance'], details: ROOMS },
  // A floor of a house can be let or sold too.
  HOME: { need: ['bhk', 'floors', 'possession'], place: NEAR, price: [...SIZES, 'maintenance'], details: ['floor', ...ROOMS] },
  SHOP: { need: ['floor'], price: [...SIZES, 'maintenance'], details: ['floors', 'lift', 'parking', 'furnishing', 'facing', 'possession', 'ownership', 'amenities'] },
  LAND: { place: NEAR, price: ['facing', 'ownership', 'gated'] },
  FARM: { need: ['water', 'road'], details: ['survey'] },
  FACTORY: { need: ['zone'], price: ['builtUp'], details: ['power', 'water', 'truck', 'parking', 'facing', 'possession', 'ownership'] },
  ESTATE: { price: ['zone', 'power', 'water', 'truck', 'facing', 'ownership'] },
  OTHER: { place: NEAR, price: [...SIZES, 'maintenance', 'tenants', 'furnishing', 'floor', 'floors', 'possession', ...ROOMS] },
};
/** Asked only on rent; and what says nothing to a tenant. */
const ONLY_RENT = ['deposit', 'tenants', 'furnishing'];
const ONLY_SOLD = ['possession', 'ownership'];
const HOMES = ['FLAT', 'HOME'];
/** The questions of one step: what is needed, and what may be left out. */
export function listingAsks({ form, purpose, whose }, step) {
  const asks = ASKS[form ?? 'OTHER'];
  const rent = purpose === 'RENT';
  const fit = (fields = []) => fields.filter((field) => !(rent ? ONLY_SOLD : ONLY_RENT).includes(field));
  switch (step) {
    case 'type':
      return { need: ['typeId'], more: [] };
    case 'owner':
      return whose === 'OWNER' ? { need: ['whose', 'ownerName'], more: ['ownerPhone'] } : { need: ['whose'], more: [] };
    case 'place':
      return { need: ['cityId', 'areaId'], more: ['pincode', 'address', 'pin', ...fit(asks.place)] };
    case 'price':
      return { need: ['size', 'unit', 'price', ...(rent ? ['deposit'] : [])], more: fit(asks.price) };
    case 'details':
      return { need: [...(rent && HOMES.includes(form) ? ['tenants', 'furnishing'] : []), ...fit(asks.need)], more: fit(asks.details) };
    case 'words':
      return { need: [], more: ['description'] };
    default:
      return { need: [], more: [] };
  }
}
/** The steps of "Add property": "owner" only for a broker (whose property is it?), "details" only where something in it is needed. */
export function listingSteps(listing) {
  return ['type', ...(listing.byBroker ? ['owner'] : []), 'place', 'price', ...(listingAsks(listing, 'details').need.length > 0 ? ['details'] : []), 'media', 'words'];
}
/** What is said about the property itself, the most asked first: not the place, the price and the papers. */
const APART = ['typeId', 'cityId', 'areaId', 'pincode', 'address', 'pin', 'price', 'deposit', 'unit', 'description', 'survey'];
export function listingFacts(listing) {
  const asked = ['details', 'price', 'place'].flatMap((step) => Object.values(listingAsks(listing, step)).flat());
  return ['size', ...asked.filter((field) => field !== 'size' && !APART.includes(field))];
}
/** Answers of another kind of property or purpose, given before it was changed: they are emptied when it is sent. */
export function listingNotAsked(listing) {
  const askedOf = (kind) => ['place', 'price', 'details'].flatMap((step) => Object.values(listingAsks(kind, step)).flat());
  const asked = new Set(askedOf(listing));
  const every = Object.keys(ASKS).flatMap((form) => LISTING_PURPOSES.flatMap((purpose) => askedOf({ form, purpose })));
  return [...new Set(every)].filter((field) => !asked.has(field));
}

/** Finding a property (P5 Kharidna, Rent; Phase 3.6): the orders, and the bedrooms one can ask for (the last one: or more). */
export const SEARCH_SORTS = Object.freeze(['NEW', 'CHEAP', 'DEAR', 'NEAR']);
export const NEAR_KM = Object.freeze([2, 5, 10, 25]);
export const SEARCH_BHK = Object.freeze([1, 2, 3, 4]);
/** "More filters": only what is asked about this kind of property is offered; without a kind what fits homes. */
const SEARCH_MORE = ['bhk', 'tenants', 'furnishing', 'possession', 'zone', 'road'];
export function searchMore(listing) {
  const asked = ['price', 'details'].flatMap((step) => Object.values(listingAsks({ form: listing.form ?? 'FLAT', purpose: listing.purpose }, step)).flat());
  return SEARCH_MORE.filter((field) => asked.includes(field));
}

/** Files of one property (Common p3-4, V5-24 "Files"): how many of a kind, and how big one may be when it is sent. */
export const FILE_RULES = Object.freeze({
  PHOTO: Object.freeze({ most: 15, bytes: 20 * 1024 * 1024 }),
  VIDEO: Object.freeze({ most: 1, bytes: 50 * 1024 * 1024 }),
  PDF: Object.freeze({ most: 3, bytes: 10 * 1024 * 1024 }),
});
export const FILE_KINDS = Object.freeze(Object.keys(FILE_RULES));
/** How long a video may be, in minutes: any whole number up to an hour (Super Admin's number; owner, 25/12/2026). */
export function isVideoMinutes(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.videoMinutes;
}
/** Phones stop a little after the minute. */
export const videoFits = (seconds, minutes) => seconds <= minutes * 60 + 1.5;

/** How many properties a customer may have up for free at the same time (P5 Bechna; Super Admin's number). */
export function isFreeListings(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.freeListings;
}

/** How often something may be done in one day (V5-24: properties sent, enquiries; Super Admin's numbers). */
export function isPerDay(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.perDay;
}

// Enquiries (V3-4; Phase 3.7): how far the owner is with one; which side of it somebody looks at.
export const ENQUIRY_STATES = Object.freeze(['NEW', 'CONTACTED', 'CLOSED']);
export const ENQUIRY_SIDES = Object.freeze(['in', 'out']);
/** A visit is on a full hour from 8:00 to 19:00 in India, from the next hour on to 30 days ahead. */
export const VISIT_HOURS = Object.freeze([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
export const VISIT_DAYS = 30;
/** "2026-12-27" and 11 (India) as a moment. */
export const visitAt = (day, hour) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00+05:30`).toISOString();
const isHourAhead = (value, days, now) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:30:00(\.000)?Z$/.test(value)) return false;
  const at = Date.parse(value);
  return at > now && at <= now + days * 86_400_000 && VISIT_HOURS.includes(new Date(at + 5.5 * 3_600_000).getUTCHours());
};
export const isVisitTime = (value, now = Date.now()) => isHourAhead(value, VISIT_DAYS, now);

// Customers of a broker (Phase 5.3).
/** A reminder to call again: on the same hours, up to three months ahead. */
export const CALL_DAYS = 92;
export const isCallTime = (value, now = Date.now()) => isHourAhead(value, CALL_DAYS, now);
export const CUSTOMER_VISIT_STATES = Object.freeze(['PLANNED', 'DONE', 'OFF']);
/** A number that somebody writes down of another person. 0000000xxx = the people of the test accounts: a number nobody can have, so what they have can be edited too. */
export const isContactPhone = (value) => isIndianMobile(value) || (typeof value === 'string' && /^0{7}\d{3}$/.test(value));

// The private diary of a broker (P4 "Mera Private Data"; Phase 5.5): only he reads it.
export const CONTACT_KINDS = Object.freeze(['CLIENT', 'OWNER', 'BROKER', 'OTHER']);
/** As people save a name in their phone: also with digits ("Ramesh Plot 12"); something to read has to be in it. */
export function isContactName(value) {
  const name = cleanText(value);
  return name.length >= 1 && name.length <= LIMITS.fullName && /[\p{L}\p{N}]/u.test(name);
}
/** Words with their lines: spaces at the ends of each go, and more than one empty line. */
export const cleanLines = (value) => String(value ?? '').split(/\r?\n/).map(cleanText).join('\n').replace(/\n{3,}/g, '\n\n').trim();
export function isDiaryText(value) {
  const text = cleanLines(value);
  return text.length >= 1 && text.length <= LIMITS.diaryText;
}
/** So much fits in one diary; `import`: contacts sent at once. */
export const DIARY = Object.freeze({ contacts: 5000, properties: 500, photos: 10, files: 100, import: 200 });

// Deals of a broker and his commission (Phase 5.4): his own record.
/** BUY = for a buyer, SELL = for an owner. */
export const DEAL_KINDS = Object.freeze(['BUY', 'SELL', 'RENT']);
/** From the first talk to the papers; then it is done, or nothing came of it. */
export const OPEN_STAGES = Object.freeze(['TALK', 'SHOWN', 'PRICE', 'TOKEN', 'PAPERS']);
export const DEAL_STAGES = Object.freeze([...OPEN_STAGES, 'DONE', 'LOST']);
/** On rent the commission is said in months of rent (P4: "1 month's rent"), else in percent; or a plain amount. */
const SALE_FEES = Object.freeze(['PERCENT', 'AMOUNT']);
const RENT_FEES = Object.freeze(['MONTHS', 'AMOUNT']);
export const DEAL_FEE_KINDS = Object.freeze(['PERCENT', 'MONTHS', 'AMOUNT']);
export const dealFeesOf = (kind) => (kind === 'RENT' ? RENT_FEES : SALE_FEES);
export function isDealFee(feeKind, fee, kind) {
  if (!dealFeesOf(kind).includes(feeKind)) return false;
  if (feeKind === 'MONTHS') return typeof fee === 'number' && fee > 0 && fee <= 12 && Math.round(fee * 100) / 100 === fee;
  return isFee(feeKind, fee);
}
/** The day a commission came: today or before, at most five years back. */
export function isPaidDay(value, now = Date.now()) {
  if (!isRealDay(value)) return false;
  const at = Date.parse(`${value}T00:00:00+05:30`);
  return at <= now && at > now - 5 * 366 * 86_400_000;
}
/** The commission in whole rupees; null = the price is not known yet. */
export function feeOf(feeKind, fee, amount) {
  if (feeKind === 'AMOUNT') return fee;
  if (amount === null || amount === undefined) return null;
  return Math.round(feeKind === 'MONTHS' ? amount * fee : (amount * fee) / 100);
}

// Help of the customer (Phase 3.8).
/** How many things one member may look for at the same time ("My requirements"). */
export const MOST_NEEDS = 5;
/** What a member adds in his own words to a requirement: others will read it, so nothing to contact him in it. */
export function isNeedNote(value) {
  return typeof value === 'string' && value.length <= LIMITS.note && !hasContact(value);
}
/** Why a property is reported (Common p3; V3-7 "already sold"). OTHER needs words. */
export const REPORT_REASONS = Object.freeze(['SOLD', 'FAKE', 'WRONG', 'OTHER']);
/** Why Aangan does not approve a property: the ready list of staff (P7; Phase 9.7). Whoever reads one of these reads it in his own language. */
export const REFUSALS = Object.freeze(
  [
    ['Photos are missing. Please add photos of the property.', 'फ़ोटो नहीं हैं। प्रॉपर्टी के फ़ोटो डालें।', 'ફોટા નથી. પ્રોપર્ટીના ફોટા મૂકો.'],
    ['The photos are not clear, or not of this property.', 'फ़ोटो साफ़ नहीं हैं, या इस प्रॉपर्टी के नहीं हैं।', 'ફોટા ચોખ્ખા નથી, કે આ પ્રોપર્ટીના નથી.'],
    ['The price does not look right. Please check it.', 'दाम सही नहीं लगता। कृपया जाँचें।', 'ભાવ બરાબર લાગતો નથી. કૃપા કરી તપાસો.'],
    ['The area or the address is not right.', 'इलाका या पता सही नहीं है।', 'વિસ્તાર કે સરનામું બરાબર નથી.'],
    ['A phone number or a name of a company stands in the photos.', 'फ़ोटो में फ़ोन नंबर या किसी कंपनी का नाम लिखा है।', 'ફોટામાં ફોન નંબર કે કંપનીનું નામ લખેલું છે.'],
    ['This property is on Aangan already.', 'यह प्रॉपर्टी आंगन पर पहले से है।', 'આ પ્રોપર્ટી આંગન પર પહેલેથી છે.'],
  ].map(([en, hi, gu]) => Object.freeze({ en, hi, gu })),
);
/** The words of Aangan to an owner in the language of the one who reads them; what was written by hand stays as it is. */
export const refusalIn = (text, locale) => REFUSALS.find((r) => Object.values(r).includes(text))?.[locale] ?? text;
/** The ready words of a rating: other ones for four or five stars than for fewer, and other ones for the shop of a vendor (P6; Phase 8.4). */
export const ratingPoints = (stars, shop = false) => (shop ? (stars >= 4 ? SHOP_GOOD : SHOP_BAD) : stars >= 4 ? RATED_GOOD : RATED_BAD);
const RATED_GOOD = Object.freeze(['QUICK', 'POLITE', 'AS_SAID']);
const RATED_BAD = Object.freeze(['SLOW', 'RUDE', 'NOT_AS_SAID']);
const SHOP_GOOD = Object.freeze(['GOOD_WORK', 'ON_TIME', 'FAIR_PRICE', 'POLITE']);
const SHOP_BAD = Object.freeze(['BAD_WORK', 'LATE', 'PRICE_UP', 'RUDE']);
/** What a customer says of a shop in his own words (Phase 10.10): everybody reads it once Aangan has looked at it. */
export function isReviewText(value) {
  return isWords(value, 3, LIMITS.reviewWords) && !hasContact(value);
}
/** WAITING for Aangan, SHOWN on the page of the shop, or REFUSED with a reason. */
export const REVIEW_STATES = Object.freeze(['WAITING', 'SHOWN', 'REFUSED']);
/** Stars are shown from so many ratings on, so nobody can be guessed. */
export const FEWEST_RATINGS = 3;

/** What everybody sees of a broker (P4 Profile; Phase 5.1): the name of his office, where it is, and for how many years he does this work. */
export function isOffice(value) {
  const office = cleanText(value);
  return office.length >= 2 && office.length <= LIMITS.office && !hasContact(office);
}
/** May be left out. */
export function isOfficeAddress(value) {
  return typeof value === 'string' && value.length <= LIMITS.address && !hasContact(value);
}
export function isExperience(value) {
  return Number.isInteger(value) && value >= 0 && value <= LIMITS.experience;
}
/** Whose ad stands on the public Home (Phase 7.11). */
export const BANNER_KINDS = Object.freeze(['BUILDER', 'DEVELOPER', 'BROKER', 'VENDOR', 'OWNER', 'AANGAN']);
/** What stands on the page "Events" (Phase 10.13): an offer for a festival, an expo, a seminar. */
export const EVENT_KINDS = Object.freeze(['OFFER', 'EXPO', 'SEMINAR']);

export const DOWNLOAD_KINDS = Object.freeze(['members', 'listings', 'projects', 'leads', 'agreements', 'tickets', 'complaints', 'changes']);
/** The days a property or project stands under "Featured": one tap, or any other number. */
export const FEATURED_DAYS = Object.freeze([7, 15, 30]);
const EVENT_YEARS_MS = 2 * 366 * 24 * 3_600_000;
/** It ends after it starts, and not in two years or more. */
export function isEventTime(startsAt, endsAt) {
  const [from, to] = [Date.parse(startsAt), Date.parse(endsAt)];
  return to > from && to - Date.now() < EVENT_YEARS_MS && to - from < EVENT_YEARS_MS;
}
/** One line of a banner: 2 characters to so many. Super Admin writes it, so a phone number may stand in it. */
export function isBannerText(value, most) {
  if (typeof value !== 'string') return false;
  const text = cleanText(value);
  return text.length >= 2 && text.length <= most;
}
/** Where its button goes: a page of our own website ("/projects/..."), or a secure address ("https://..."). Nothing else, so no script. */
export function isBannerLink(value) {
  if (typeof value !== 'string' || value.length > LIMITS.bannerLink || /[\s\\\p{Cc}]/u.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && value.toLowerCase().startsWith('https://') && url.hostname.includes('.') && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** What a vendor offers, with its rate (P6 "Product / service photo and rate list"; Phase 8.2): ₹45 for one square foot, for one job ... */
export const RATE_UNITS = Object.freeze(['JOB', 'PIECE', 'SQFT', 'RFT', 'DAY', 'HOUR', 'VISIT', 'MONTH', 'KG', 'LITRE']);
export const MOST_SERVICES = 50;
/** May be left out. */
export function isServiceAbout(value) {
  return typeof value === 'string' && value.length <= LIMITS.serviceAbout && !hasContact(value);
}
/** Whole rupees. */
export function isRate(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.rate;
}
/** Photos and videos of old work: `as` = how one is checked and stored (FILE_RULES), `most` = so many of this kind. */
export const SHOP_FILES = Object.freeze({ PHOTO: Object.freeze({ as: 'PHOTO', most: 30 }), VIDEO: Object.freeze({ as: 'VIDEO', most: 3 }) });
export const SHOP_FILE_KINDS = Object.freeze(Object.keys(SHOP_FILES));

/** The shop of a vendor (P6; Phase 8.1). */
export function isShop(value) {
  const name = cleanText(value);
  return name.length >= 2 && name.length <= LIMITS.shop && !hasContact(name);
}
/** So many things one shop does, from Super Admin's list. */
export const MOST_SHOP_CATEGORIES = 5;
export const MOST_SHOP_AREAS = 20;
/** Opening hours, in minutes after midnight, on every half hour; both or none. */
export const SHOP_HOUR_STEP = 30;
const isShopTime = (value) => Number.isInteger(value) && value >= 0 && value <= 1440 && value % SHOP_HOUR_STEP === 0;
export function areShopHours(opensAt, closesAt) {
  if (opensAt === null && closesAt === null) return true;
  return isShopTime(opensAt) && isShopTime(closesAt) && opensAt < closesAt;
}
/** The days on which it is closed, 0 = Sunday; one day at least it is open. */
export function areClosedDays(value) {
  return Array.isArray(value) && value.length <= 6 && new Set(value).size === value.length && value.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);
}

/** The company of a builder (P2 Company; Phase 6.1), for everybody to read: its name, since which year, a few words. */
export function isCompany(value) {
  const name = cleanText(value);
  return name.length >= 2 && name.length <= LIMITS.company && !hasContact(name);
}
const FIRST_YEAR = 1900;
export function isSinceYear(value, now = new Date()) {
  return Number.isInteger(value) && value >= FIRST_YEAR && value <= now.getFullYear();
}
/** May be left out. */
export function isCompanyAbout(value) {
  return typeof value === 'string' && value.length <= LIMITS.companyAbout && !hasContact(value);
}
/** A project of a builder (P2 Project; Phase 6.2): what is built, how far it is, and the questions of its steps. */
export const PROJECT_KINDS = Object.freeze(['PLOT', 'FLAT', 'BUNGALOW', 'SHOP', 'OFFICE']);
/** What a developer develops (P3 Project; Phase 7.3), and what there can be in it. A builder's project has no type. */
const TYPE_KINDS = Object.freeze({
  TOWNSHIP: PROJECT_KINDS,
  PLOTTING: Object.freeze(['PLOT']),
  RESIDENTIAL: Object.freeze(['FLAT', 'BUNGALOW']),
  COMMERCIAL: Object.freeze(['SHOP', 'OFFICE']),
});
export const PROJECT_TYPES = Object.freeze(Object.keys(TYPE_KINDS));
const BUILDER_KINDS = Object.freeze(PROJECT_KINDS.filter((kind) => kind !== 'PLOT'));
export const projectKinds = (type) => (type ? TYPE_KINDS[type] : BUILDER_KINDS);
export const PROJECT_STAGES = Object.freeze(['SOON', 'BUILDING', 'READY']);
export const PROJECT_STEPS = Object.freeze(['base', 'place', 'words', 'media', 'check']);
/** Its files: `as` = how one is checked and stored (FILE_RULES), `most` = so many of this kind. */
export const PROJECT_FILES = Object.freeze({
  PHOTO: Object.freeze({ as: 'PHOTO', most: 15 }),
  PLAN: Object.freeze({ as: 'PHOTO', most: 10 }),
  // The master plan of a developer's project: the whole land with its roads and plots.
  MASTER: Object.freeze({ as: 'PHOTO', most: 5 }),
  DESIGN: Object.freeze({ as: 'PHOTO', most: 10 }),
  VIDEO: Object.freeze({ as: 'VIDEO', most: 1 }),
  BROCHURE: Object.freeze({ as: 'PDF', most: 3 }),
});
export const PROJECT_FILE_KINDS = Object.freeze(Object.keys(PROJECT_FILES));
const READY_YEARS = 15;
/** The month in which it will be ready, "2027-06". */
export function isReadyBy(value, now = new Date()) {
  const [, year] = typeof value !== 'string' ? [] : /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value) ?? [];
  return year !== undefined && Number(year) >= now.getFullYear() - 1 && Number(year) <= now.getFullYear() + READY_YEARS;
}
const PROJECT_ANSWERS = {
  name: (value) => isCompany(value) && cleanText(value).length <= LIMITS.project,
  type: (value) => PROJECT_TYPES.includes(value),
  kinds: (value) => someOf(PROJECT_KINDS)(value),
  stage: (value) => PROJECT_STAGES.includes(value),
  readyBy: (value) => isReadyBy(value),
  cityId: (value) => id(value),
  areaId: (value) => id(value),
  areaText: (value) => publicText(LIMITS.listName)(value),
  address: (value) => publicText(LIMITS.address)(value),
  pin: (value) => isPin(value),
  // Of this project, not of the company (owner, 27/12/2026).
  rera: (value) => typeof value === 'string' && isRera(value),
  amenities: (value) => someOf(AMENITIES)(value),
  about: (value) => publicText(LIMITS.description)(value),
};
export const PROJECT_FIELDS = Object.freeze(Object.keys(PROJECT_ANSWERS));
/** One answer about a project may be kept. null = no answer; a list is empty instead. */
export function projectAnswerOk(field, value) {
  return value === null ? field !== 'kinds' && field !== 'amenities' : PROJECT_ANSWERS[field](value);
}
/** What is still needed, of one step or of all. */
export function projectMissing(project, step) {
  const need = {
    base: ['name', 'kinds', 'stage', ...(project.stage && project.stage !== 'READY' ? ['readyBy'] : [])],
    place: ['cityId', 'areaId'],
  };
  const has = (field) => filled(field === 'areaId' ? (project.areaId ?? project.areaText) : project[field]);
  return (step ? (need[step] ?? []) : [...need.base, ...need.place]).filter((field) => !has(field));
}
/** In so many areas a broker works at most: who ticks every area says nothing. */
export const MOST_BROKER_AREAS = 20;

/** Agreement between two members (V4-3; Phase 3.9): how the brokerage is said, and for how long it can be made. */
export const FEE_KINDS = Object.freeze(['PERCENT', 'AMOUNT']);
/** Who gets a property out of the Broker Network (V3-9): every broker at once, each one after a yes, or the first five. */
export const NETWORK_ACCESS = Object.freeze(['OPEN', 'ASK', 'FIVE']);
export const NETWORK_MOST = 5;
/** So many properties of the network a broker sees in his demo (V3-11). */
export const NETWORK_GLIMPSE = 12;

export const AGREEMENT_DAYS = Object.freeze([30, 60, 90, 180]);
/** Every kind of agreement (V4-2); Super Admin can switch each one off for new ones (V4-6). */
export const AGREEMENT_KINDS = Object.freeze(['OWNER_BROKER', 'BROKER_BROKER', 'NETWORK', 'NEED', 'PROJECT', 'WORK', 'FOR_OWNER']);
/** So many days the other one has to answer (V4-5; Super Admin's number). */
export const ANSWER_DAYS_MOST = 30;
export function isAnswerDays(value) {
  return Number.isInteger(value) && value >= 1 && value <= ANSWER_DAYS_MOST;
}
/** Aangan's own line on every agreement (V4-1): never empty, never a novel. */
export const AANGAN_LINE_LENGTH = Object.freeze([20, 400]);
export function isAanganLine(value) {
  return typeof value === 'string' && value.trim().length >= AANGAN_LINE_LENGTH[0] && value.length <= AANGAN_LINE_LENGTH[1];
}
/** Brokerage: up to 20 % with two decimals, or whole rupees. On rent only rupees: a percent of what would not be clear. */
export function isFee(kind, value, purpose = 'SELL') {
  if (kind === 'AMOUNT') return isRupees(value);
  return kind === 'PERCENT' && purpose === 'SELL' && typeof value === 'number' && value > 0 && value <= 20 && Math.round(value * 100) / 100 === value;
}
/** Between two brokers: his part of the whole commission in percent, or whole rupees. */
export function isSplit(kind, value) {
  return kind === 'AMOUNT' ? isRupees(value) : kind === 'PERCENT' && typeof value === 'number' && value > 0 && value <= 100 && Math.round(value * 100) / 100 === value;
}
/** Own words in an agreement: nothing to contact somebody in it, because the numbers open only with the yes of both. */
export function isAgreementWords(value) {
  return typeof value === 'string' && value.length <= LIMITS.agreementWords && !hasContact(value);
}

/** Rupees without paise: 1 to 999 crore. */
export function isRupees(value) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.rupees;
}
/** A size with at most two decimals (2.5 vigha). */
function isSize(value) {
  return typeof value === 'number' && value > 0 && value <= LIMITS.size && Math.round(value * 100) / 100 === value;
}
/** What a number box keeps while typing or pasting: digits (also Hindi / Gujarati ones), with `decimals` one dot and two digits. */
export function cleanNumberInput(value, decimals = false) {
  const text = latinDigits(value).replace(decimals ? /[^0-9.]/g : /[^0-9]/g, '');
  const [whole = '', ...rest] = text.split('.');
  const front = whole.replace(/^0+(?=\d)/, '').slice(0, 10);
  return decimals && rest.length > 0 ? `${front || '0'}.${rest.join('').slice(0, 2)}` : front;
}
/** Digits of the Devanagari and Gujarati scripts as 0-9. */
export function latinDigits(value) {
  return String(value ?? '').replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(/[\u0AE6-\u0AEF]/g, (d) => String(d.charCodeAt(0) - 0x0ae6));
}
/** A text written by a member that everybody reads: a phone number, email or link in it (Common p3: not allowed; call masking V3-4). */
export function hasContact(value) {
  const text = latinDigits(value).toLowerCase();
  if (/https?:|www\.|wa\.me|[a-z0-9._-]@[a-z0-9]|(^|\s)@[a-z_][a-z0-9_.]{2,}|\b[a-z0-9-]{2,}\.(com|in|net|org|co|io|app|me|info|biz|shop|site|online|link)\b/.test(text)) return true;
  // 10 digits of a mobile number, also written with spaces, dots, dashes or brackets between them ("98 250-12345").
  return /(?<!\d)(?:\+?91|0)?[6-9]\d{9}(?!\d)/.test(text.replace(/(?<=[\d)])[\s.\-_()/*]+(?=[\d(])/g, '').replace(/[()]/g, ''));
}

/** What nobody may write where others read it (P1 "Spam / banned words list"; Phase 10.10): the starting list, Super Admin changes it. */
export const BANNED_WORDS = Object.freeze(['casino', 'betting', 'satta', 'lottery', 'escort', 'सट्टा', 'लॉटरी', 'સટ્ટો', 'લોટરી']);
export const MOST_BANNED_WORDS = 300;
/** Only the words, small, one space between them: so "SATTA!!" is found, and "satta" is not found in "Sattar". */
const onlyWords = (value) => latinDigits(value).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
/** A word, or a few together, as it stands in the list. */
export const cleanBannedWord = (value) => onlyWords(value);
export function isBannedWord(value) {
  return typeof value === 'string' && value === onlyWords(value) && value.length >= 2 && value.length <= LIMITS.bannedWord;
}
/** The first word of the list that stands in this text, or null. */
export function bannedWordIn(value, words) {
  const text = ` ${onlyWords(value)} `;
  return words.find((word) => text.includes(` ${word} `)) ?? null;
}

export const PINCODE = /(?<!\d)([1-9]\d{2}) ?(\d{3})(?!\d)/;
/** The first Indian pincode in a text ("362001", "362 001"), or '' when there is none. */
export const pincodeIn = (value) => PINCODE.exec(latinDigits(value))?.slice(1).join('') ?? '';
/** The digits of a pincode as they are typed: only digits, at most six. */
export const cleanPincodeInput = (value) => latinDigits(value).replace(/\D/g, '').slice(0, 6);

const oneOf = (values) => (value) => values.includes(value);
const whole = (from, to) => (value) => Number.isInteger(value) && value >= from && value <= to;
const yesNo = (value) => typeof value === 'boolean';
const text = (most) => (value) => typeof value === 'string' && value.length <= most;
/** Everybody will read it: nothing to contact somebody in it. */
const publicText = (most) => (value) => text(most)(value) && !hasContact(value);
const someOf = (values) => (value) => Array.isArray(value) && new Set(value).size === value.length && value.every(oneOf(values));
const id = (value) => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
/** A place on the map, in India. */
export const isPin = (value) => typeof value === 'object' && value !== null && Object.keys(value).length === 2 && value.lat >= 6 && value.lat <= 38 && value.lng >= 68 && value.lng <= 98;
const ANSWERS = {
  typeId: id,
  cityId: id,
  areaId: id,
  areaText: publicText(LIMITS.listName),
  pincode: (value) => typeof value === 'string' && /^[1-9]\d{5}$/.test(value),
  address: text(LIMITS.address),
  pin: isPin,
  size: isSize,
  unit: oneOf(AREA_UNITS),
  price: isRupees,
  deposit: (value) => value === 0 || isRupees(value),
  bhk: whole(1, MOST_BHK),
  floor: whole(0, LIMITS.floors),
  floors: whole(0, LIMITS.floors),
  lift: yesNo,
  parking: whole(0, LIMITS.parking),
  maintenance: (value) => value === 0 || isRupees(value),
  carpet: isSize,
  builtUp: isSize,
  superBuiltUp: isSize,
  facing: oneOf(FACINGS),
  vastu: yesNo,
  possession: oneOf(POSSESSIONS),
  ownership: oneOf(OWNERSHIPS),
  gated: yesNo,
  amenities: someOf(AMENITIES),
  school: publicText(LIMITS.nearby),
  hospital: publicText(LIMITS.nearby),
  description: publicText(LIMITS.description),
  tenants: someOf(TENANTS),
  furnishing: oneOf(FURNISHINGS),
  survey: text(LIMITS.survey),
  water: someOf([...new Set([...WATER.FARM, ...WATER.WORKS])]),
  road: yesNo,
  truck: yesNo,
  power: whole(0, LIMITS.power),
  zone: oneOf(ZONES),
  whose: oneOf(WHOSE),
  ownerName: text(LIMITS.fullName),
  ownerPhone: isContactPhone,
};
/** Several answers at once: "nothing chosen" is an empty list, never null. */
export const LISTING_LISTS = Object.freeze(['amenities', 'tenants', 'water']);
export const LISTING_FIELDS = Object.freeze(Object.keys(ANSWERS));
/** One answer about a property may be kept. null = no answer (the kind of property always has one, a list is empty). */
export function listingAnswerOk(field, value) {
  return value === null ? field !== 'typeId' && !LISTING_LISTS.includes(field) : ANSWERS[field](value);
}

const filled = (value) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0);
/** What is still missing in one step, or (without a step) before the property can be sent. An area that is not in the list is typed. */
export function listingMissing(listing, step) {
  const steps = step ? [step] : listingSteps(listing);
  return steps.flatMap((s) => listingAsks(listing, s).need.filter((field) => !filled(listing[field]) && !(field === 'areaId' && filled(listing.areaText))));
}
/** The floor of a property is not above the top floor. */
export function floorsFit(listing) {
  return !filled(listing.floor) || !filled(listing.floors) || listing.floor <= listing.floors;
}

/** The units of a project (P2 Project; Phase 6.3): one flat, bungalow, shop or office with its number, and whether it is still free. */
/** What somebody of a builder's team is (P2 Team; Phase 6.4). The owner stands above them. */
export const TEAM_ROLES = ['MANAGER', 'SALES'];
/** Open places in one team, invites of one day, and how many days an invite works. */
export const TEAM = { most: 50, day: 20, inviteDays: 7 };
export const UNIT_STATES = Object.freeze(['AVAILABLE', 'BOOKED', 'SOLD']);
/** So many are put in at once, so many has one project, so many steps has a payment plan. */
export const UNITS = Object.freeze({ once: 200, project: 1000, steps: 12, name: 20, step: 60 });
/** Rooms are asked for a home only. */
export const unitHasBhk = (kind) => kind === 'FLAT' || kind === 'BUNGALOW';
const UNIT_ANSWERS = {
  kind: (value) => PROJECT_KINDS.includes(value),
  name: (value) => typeof value === 'string' && value.length <= UNITS.name && /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N} ./-]*[\p{L}\p{M}\p{N}])?$/u.test(value) && !hasContact(value),
  bhk: (value) => value === null || whole(1, MOST_BHK)(value),
  area: (value) => value === null || whole(1, LIMITS.size)(value),
  price: (value) => value === null || isRupees(value),
};
export const unitAnswerOk = (field, value) => UNIT_ANSWERS[field](value);
/** "Booking 10%, slabs 60%, keys 30%": every step says what for, and together they are 100. No step = no plan. */
export function isPaymentPlan(value) {
  if (!Array.isArray(value) || value.length > UNITS.steps) return false;
  const ok = value.every((s) => s !== null && typeof s === 'object' && typeof s.what === 'string' && cleanText(s.what).length >= 2 && cleanText(s.what).length <= UNITS.step && !hasContact(s.what) && whole(1, 100)(s.percent));
  return ok && (value.length === 0 || value.reduce((n, s) => n + s.percent, 0) === 100);
}

// The land bank of a developer (P3 Company; Phase 7.2): his own record.
/** So many lands of one company; letters of its name, of the survey numbers, and of the number of a paper. */
export const LAND = Object.freeze({ lands: 500, name: 60, surveys: 200, no: 60 });
/** Farm land made building land, the town plan (TP), the permission to develop, RERA: in the order they come. */
export const LAND_PAPERS = Object.freeze(['NA', 'TP', 'PERMIT', 'RERA']);
/** null = not yet. */
export const LAND_PAPER_STATES = Object.freeze(['APPLIED', 'DONE', 'REFUSED']);
/** The day on a paper: also many years ago, never after today (India). */
export function isPaperDay(value, now = Date.now()) {
  return isRealDay(value) && value >= '1950-01-01' && value <= new Date(now + 5.5 * 3_600_000).toISOString().slice(0, 10);
}
const isWords = (value, from, to) => typeof value === 'string' && cleanText(value).length >= from && cleanText(value).length <= to;
export function isLandPaper(paper, value) {
  if (value === null || typeof value !== 'object' || Object.keys(value).sort().join() !== 'no,on,state') return false;
  const { state, no, on } = value;
  if (state === null) return no === null && on === null;
  return LAND_PAPER_STATES.includes(state) && (no === null || (paper === 'RERA' ? typeof no === 'string' && isRera(no) : isWords(no, 1, LAND.no))) && (on === null || isPaperDay(on));
}
const LAND_ANSWERS = {
  name: (value) => isWords(value, 2, LAND.name),
  place: (value) => isWords(value, 2, LIMITS.city),
  address: (value) => value === null || isWords(value, 2, LIMITS.address),
  surveys: (value) => value === null || (isWords(value, 1, LAND.surveys) && /\p{N}/u.test(value)),
  size: (value) => value === null || isSize(value),
  unit: (value) => value === null || AREA_UNITS.includes(value),
  pin: (value) => value === null || isPin(value),
  note: (value) => value === null || isDiaryText(value),
  papers: (value) => value !== null && typeof value === 'object' && Object.keys(value).length === LAND_PAPERS.length && LAND_PAPERS.every((paper) => isLandPaper(paper, value[paper] ?? null)),
};
export const landAnswerOk = (field, value) => LAND_ANSWERS[field](value);
/** A size says of what. */
export const landSizeFits = ({ size, unit }) => (size === null) === (unit === null);

// How far a developer's project is, for everybody to see (P3 "Project progress update"; Phase 7.5): one number and the kinds of work, ticked. No words of
// his own: it goes up at once, without a check of Aangan.
/** Of land: levelled, roads, drains, water, power, wall and gate. Of a building: base, frame, bricks, finishing. In the order they come. */
export const PROJECT_WORKS = Object.freeze(['LEVEL', 'ROADS', 'DRAINS', 'WATER', 'POWER', 'WALL', 'BASE', 'FRAME', 'BRICKS', 'FINISH', 'GARDEN']);
export const WORK_STATES = Object.freeze(['TODO', 'NOW', 'DONE']);
const LAND_WORKS = ['LEVEL', 'ROADS', 'DRAINS', 'WALL'];
const BUILDING_WORKS = ['BASE', 'FRAME', 'BRICKS', 'FINISH'];
/** The kinds of work that a project of this type can have. */
export const projectWorks = (type, kinds) => {
  const land = type === 'TOWNSHIP' || type === 'PLOTTING';
  const building = kinds.some((kind) => kind !== 'PLOT');
  return PROJECT_WORKS.filter((work) => (LAND_WORKS.includes(work) ? land : BUILDING_WORKS.includes(work) ? building : true));
};
/** What he left out is not said. */
export function isProjectWorks(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([work, state]) => PROJECT_WORKS.includes(work) && WORK_STATES.includes(state));
}
export const isPercent = (value) => Number.isInteger(value) && value >= 0 && value <= 100;

// The money of a project, only for its developer (P3 "Project financial overview"; Phase 7.5). His own notes: Aangan takes and pays nothing.
export const PROJECT_MONEY = Object.freeze({ entries: 2000, most: 100_000_000_000 });
export const MONEY_WAYS = Object.freeze(['OUT', 'IN']);
/** What it was for, or where it came from. */
export const MONEY_FOR = Object.freeze({
  OUT: Object.freeze(['LAND', 'PAPERS', 'WORK', 'MATERIAL', 'LABOUR', 'ADS', 'OTHER']),
  IN: Object.freeze(['BUYERS', 'OWN', 'PARTNER', 'LOAN', 'OTHER']),
});
export const isMoneyAmount = (value) => Number.isInteger(value) && value >= 1 && value <= PROJECT_MONEY.most;
const MONEY_ANSWERS = {
  way: (value) => MONEY_WAYS.includes(value),
  what: (value) => MONEY_WAYS.some((way) => MONEY_FOR[way].includes(value)),
  amount: isMoneyAmount,
  day: (value) => isPaperDay(value),
  note: (value) => value === null || isWords(value, 2, 120),
};
export const moneyAnswerOk = (field, value) => MONEY_ANSWERS[field](value);
/** Money that came in did not come in for cement. */
export const moneyFits = ({ way, what }) => MONEY_WAYS.includes(way) && MONEY_FOR[way].includes(what);

// ---------- Document locker of a project (Phase 7.6) ----------
export const LOCKER_PAPERS = Object.freeze(['LAND712', 'NA', 'TP']);
/** `most` files of one paper; `days` it stays open; `minutes` a link works; `asks` one member may send in 24 hours. */
export const LOCKER = Object.freeze({ most: 10, days: 7, minutes: 5, asks: 10 });

// ---------- Investors and land owners ask a developer (P3 Investor; Phase 7.7) ----------
export const PARTNER_KINDS = Object.freeze(['INVEST', 'LAND']);
/** Letters of the own words; so many one member may send in 24 hours. */
export const PARTNER = Object.freeze({ words: 600, asks: 10 });
const PARTNER_ANSWERS = {
  words: (value) => value === null || isWords(value, 2, PARTNER.words),
  amount: (value) => value === null || isMoneyAmount(value),
  place: (value) => isWords(value, 2, 120),
  size: (value) => value === null || isSize(value),
  unit: (value) => value === null || AREA_UNITS.includes(value),
};
export const partnerAnswerOk = (field, value) => PARTNER_ANSWERS[field](value);

/**
 * Support of Aangan (owner, 28/12/2026): the starting values, all in this one place. Hours are the clock of India, the days Monday (1) to
 * Saturday (6). `answer`: the first answer within so many support hours; 9 = one support day, so "by the same time on the next working day" (owner, 30/12/2026). A solved ticket, or one where the member says nothing, closes after `closeDays`.
 */
export const SUPPORT = Object.freeze({ opens: 10, closes: 19, days: Object.freeze([1, 2, 3, 4, 5, 6]), answer: Object.freeze({ URGENT: 2, NORMAL: 9 }), closeDays: 7 });
/** What Super Admin may choose for support (P1 "Support settings"; Phase 10.10). Whole hours of one day; at least one day a week. */
export function isSupportTime(value) {
  const { opens, closes, days } = value ?? {};
  return Number.isInteger(opens) && Number.isInteger(closes) && opens >= 0 && closes <= 24 && opens < closes && Array.isArray(days) && days.length > 0 && new Set(days).size === days.length && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);
}
/** The first answer within so many support hours, and after how many days without a word a ticket closes. */
export function isSupportAnswer(value) {
  const { urgent, normal, closeDays } = value ?? {};
  return Number.isInteger(urgent) && Number.isInteger(normal) && Number.isInteger(closeDays) && urgent >= 1 && urgent <= normal && normal <= 99 && closeDays >= 1 && closeDays <= 30;
}
/** A member can always write about a person and about something else. */
export const TICKET_ALWAYS = Object.freeze(['MEMBER', 'OTHER']);
/** What staff may give or do to a member at most: free days (once), and days on hold (owner, 28/12/2026). */
export const STAFF_DAYS = 7;
/** Super Admin may choose another limit, up to this one (Phase 10.10); the database keeps to the one he chose. */
export const MOST_STAFF_DAYS = 30;
export const isStaffDays = (value) => Number.isInteger(value) && value >= 1 && value <= MOST_STAFF_DAYS;
/** A late ticket goes up to Super Admin by itself after so many support hours more; 0 = never. */
export const isLateHours = (value) => Number.isInteger(value) && value >= 0 && value <= 99;
/** MEMBER = about a person: it is a complaint too. A warning of Aangan has a kind of its own (WARNING), nobody chooses it. */
export const TICKET_CATEGORIES = Object.freeze(['LOGIN', 'LISTING', 'PAYMENT', 'DEMO', 'FAKE', 'MEMBER', 'OTHER']);
/** What a member complains about: spam, bad behaviour, or stars of himself that are not fair (P7 "Complaint aur report"; Phase 9.9). LISTING: a property. */
export const PERSON_COMPLAINTS = Object.freeze(['SPAM', 'BEHAVIOUR', 'RATING']);
export const COMPLAINT_KINDS = Object.freeze(['LISTING', ...PERSON_COMPLAINTS]);
/** What Aangan does about one. DONE = taken care of in another way. */
export const COMPLAINT_ENDS = Object.freeze(['WARNED', 'HIDDEN', 'SUSPENDED', 'RATING_OUT', 'DONE', 'NOTHING']);
/** Whom support calls (P7 "Follow-up list"): a day that was promised, free days that end or are over, an account that waits, a new builder or broker. */
export const FOLLOW_LISTS = Object.freeze(['TODAY', 'ENDING', 'OVER', 'WAITING', 'NEW']);
/** WAITING = for the answer of the member. */
export const TICKET_STATES = Object.freeze(['NEW', 'OPEN', 'WAITING', 'SOLVED', 'CLOSED']);
export const TICKET_PRIORITIES = Object.freeze(['NORMAL', 'URGENT']);
export const TICKET_FILE_KINDS = Object.freeze(['PHOTO', 'PDF']);
export const HELP_TOPICS = Object.freeze(['FIND', 'SELL', 'PEOPLE', 'PROJECT', 'PRIVATE', 'SHOP', 'ACCOUNT', 'MONEY']);

/** One text of the help, a ready reply or a notice, in one language: 3 characters to so many, more than one line allowed. */
export function isHelpText(value, most) {
  if (typeof value !== 'string') return false;
  const text = cleanLines(value);
  return text.length >= 3 && text.length <= most;
}
/** A help video: only a real address of YouTube, so nobody puts another website into the help. */
export function isHelpVideo(value) {
  return typeof value === 'string' && value.length <= LIMITS.helpVideo && /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)[\w-]{6,20}(?:[?&][\w=&-]*)?$/.test(value);
}
/** "Known problem" (P7; Phase 9.10): so many hours it stands there, if nobody ends it before. */
export const NOTICE_HOURS = Object.freeze([2, 6, 24, 72, 168]);
/** Reports of support (P7 "Quality aur reports"; Phase 9.10). */
export const REPORT_DAYS = Object.freeze([7, 30, 90]);

/** What a member or staff writes in a ticket: 5 to 2,000 characters, more than one line allowed. */
export function isTicketText(value) {
  const text = cleanLines(value);
  return text.length >= 5 && text.length <= LIMITS.ticketWords;
}

/** India has one clock and no summer time. */
const INDIA_MS = 5.5 * 3_600_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Midnight in India of the day of this moment. */
const indiaMidnight = (ms) => Math.floor((ms + INDIA_MS) / DAY_MS) * DAY_MS - INDIA_MS;
const supportDay = (midnight, days) => days.includes(new Date(midnight + INDIA_MS).getUTCDay());

/** Somebody answers now. `time`: the hours Super Admin chose. */
export function supportOpen(at = new Date(), time = SUPPORT) {
  const midnight = indiaMidnight(at.getTime());
  const hour = (at.getTime() - midnight) / HOUR_MS;
  return supportDay(midnight, time.days) && hour >= time.opens && hour < time.closes;
}

/** When so many support hours are over: the clock stands still at night and on a day off. */
export function supportDue(from, hours, time = SUPPORT) {
  let left = hours * HOUR_MS;
  for (let midnight = indiaMidnight(from.getTime()); ; midnight += DAY_MS) {
    if (!supportDay(midnight, time.days)) continue;
    const start = Math.max(from.getTime(), midnight + time.opens * HOUR_MS);
    const room = midnight + time.closes * HOUR_MS - start;
    if (room <= 0) continue;
    if (left <= room) return new Date(start + left);
    left -= room;
  }
}

/** Milliseconds of support time between two moments: nights and days off do not count. */
export function supportTime(from, to, time = SUPPORT) {
  let sum = 0;
  for (let midnight = indiaMidnight(from.getTime()); midnight < to.getTime(); midnight += DAY_MS) {
    if (!supportDay(midnight, time.days)) continue;
    sum += Math.max(0, Math.min(to.getTime(), midnight + time.closes * HOUR_MS) - Math.max(from.getTime(), midnight + time.opens * HOUR_MS));
  }
  return sum;
}

/**
 * Pages of a member that nobody of Aangan ever sees: the diary, the customers and the deals of a broker, the land and the money of a developer, papers under lock.
 * From there only the name of the page goes to support, and no picture (owner, 28/12/2026).
 */
const PRIVATE_PAGES = [/^\/app\/(diary|customers|deals|land|locker|partners|agreements)(\/|$)/, /^\/app\/projects\/[^/]+\/(money|locker)(\/|$)/, /^\/app\/reports(\/|$)/];
export const isPrivatePage = (path) => PRIVATE_PAGES.some((page) => page.test(path));

/** The page somebody came from, as support reads it: without the number of a thing, without anything behind "?"; of a private page only its name. */
export function pageForSupport(path) {
  const clean = String(path ?? '').split(/[?#]/)[0].slice(0, 200);
  if (!/^\/[A-Za-z0-9/_-]*$/.test(clean)) return null;
  const parts = clean.split('/').map((part) => (/\d/.test(part) || part.length > 30 ? '...' : part));
  return (isPrivatePage(clean) ? parts.slice(0, parts[2] === 'projects' ? 5 : 3) : parts).join('/');
}

/* Support about one member (P7 "Member"; Phase 9.5). */
/** How a talk with a member went ("Call ka nateeja"). */
export const TALK_RESULTS = Object.freeze(['TALKED', 'LATER', 'INTERESTED', 'NO']);
/** "Call again": in so many days. */
export const AGAIN_DAYS = Object.freeze([1, 3, 7, 30]);
export function isTalkText(value) {
  const text = cleanLines(value);
  return text.length >= 2 && text.length <= LIMITS.diaryText;
}

/* News for a member: on the phone and behind the bell (V4-11; Phase 10.1). The group is the part of the kind before the dot. */
/** What nobody can switch off: his account and his agreements. */
export const NEWS_ALWAYS = Object.freeze(['ACCOUNT', 'AGREEMENT']);
/** What he can switch off. */
export const NEWS_CHOICES = Object.freeze(['LISTING', 'ENQUIRY', 'REMINDER', 'SUPPORT', 'WORK']);
const TEAM_OF_AANGAN = ['SUPER_ADMIN', 'STAFF'];
/** The groups this role hears of, in the order of the screen. */
export const newsGroupsFor = (role) => (TEAM_OF_AANGAN.includes(role) ? ['ACCOUNT', 'WORK'] : [...NEWS_ALWAYS, 'ENQUIRY', 'LISTING', 'REMINDER', 'SUPPORT']);

/* Master Control (P1; Phase 10.5): what Super Admin can switch off. A new page or route of a panel gets its feature here; the tests ask for it. */
const FIVE = Object.freeze(['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']);
/** Key -> the panels that have it, and its pages ("*" = one part of an address; the pages below a page belong to it too). The first feature that fits a page has it. */
export const FEATURES = Object.freeze({
  /** The whole panel: only help, tickets and "Log out" stay. */
  panel: { roles: FIVE, pages: [] },
  vendors: { roles: ['BUILDER', 'DEVELOPER'], pages: ['/app/projects/*/vendors'] },
  brokers: { roles: ['BUILDER', 'DEVELOPER'], pages: ['/app/brokers', '/app/projects/*/brokers', '/app/projects/*/open'] },
  money: { roles: ['DEVELOPER'], pages: ['/app/projects/*/money'] },
  locker: { roles: FIVE, pages: ['/app/projects/*/locker', '/app/locker'] },
  projects: { roles: ['BUILDER', 'DEVELOPER'], pages: ['/app/projects'] },
  find: { roles: ['CUSTOMER', 'DEVELOPER'], pages: ['/app/find', '/app/saved'] },
  listings: { roles: ['CUSTOMER', 'BROKER', 'DEVELOPER'], pages: ['/app/listings'] },
  enquiries: { roles: FIVE, pages: ['/app/enquiries', '/app/visits', '/app/invest', '/app/partner', '/app/partners'] },
  customers: { roles: ['BROKER'], pages: ['/app/customers'] },
  deals: { roles: ['BROKER'], pages: ['/app/deals'] },
  diary: { roles: ['BROKER'], pages: ['/app/diary'] },
  network: { roles: ['BROKER'], pages: ['/app/network'] },
  requirements: { roles: ['CUSTOMER', 'DEVELOPER'], pages: ['/app/requirements'] },
  homeSetup: { roles: ['CUSTOMER'], pages: ['/app/home-setup'] },
  loan: { roles: ['CUSTOMER'], pages: ['/app/loan'] },
  papers: { roles: ['CUSTOMER'], pages: ['/app/papers'] },
  friends: { roles: ['CUSTOMER', 'BROKER'], pages: ['/app/friends'] },
  team: { roles: ['BUILDER'], pages: ['/app/team'] },
  land: { roles: ['DEVELOPER'], pages: ['/app/land'] },
  services: { roles: ['VENDOR'], pages: ['/app/services'] },
  oldWork: { roles: ['VENDOR'], pages: ['/app/old-work'] },
  ratings: { roles: ['VENDOR'], pages: ['/app/ratings'] },
  profile: { roles: ['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], pages: ['/app/profile', '/app/company', '/app/shop'] },
  reports: { roles: ['BROKER', 'BUILDER', 'DEVELOPER'], pages: ['/app/reports'] },
});
/**
 * The plans (Part 11): every role has its own three. For a customer the first one is the free one: no price, no end, always there.
 * `null` as a number = no limit; photos and video minutes always have one.
 */
export const PLAN_ROLES = FIVE;
export const PLAN_TIERS = Object.freeze(['BASIC', 'NORMAL', 'PREMIUM']);
export const PLAN_NUMBERS = Object.freeze({
  CUSTOMER: Object.freeze(['properties', 'photos', 'videoMinutes']),
  BROKER: Object.freeze(['properties', 'leads', 'photos', 'videoMinutes']),
  BUILDER: Object.freeze(['projects', 'team', 'leads', 'photos', 'videoMinutes']),
  DEVELOPER: Object.freeze(['projects', 'properties', 'leads', 'photos', 'videoMinutes']),
  VENDOR: Object.freeze(['leads', 'photos', 'videoMinutes']),
});
/**
 * What a plan can have or not have (Phase 11.2). Everything else is in every plan and on every demo: selling and the enquiries, own profile,
 * agreements and their proof, help, own data. Nothing of that is ever for money.
 */
export const PLAN_FEATURES = Object.freeze({
  CUSTOMER: Object.freeze(['requirements', 'homeSetup', 'loan', 'papers']),
  BROKER: Object.freeze(['customers', 'diary', 'deals', 'network', 'reports']),
  BUILDER: Object.freeze(['team', 'locker', 'brokers', 'vendors', 'reports']),
  DEVELOPER: Object.freeze(['find', 'requirements', 'land', 'locker', 'brokers', 'vendors', 'money', 'reports']),
  VENDOR: Object.freeze(['oldWork']),
});
export const isFreePlan = (role, tier) => role === 'CUSTOMER' && tier === 'BASIC';
const upTo = (value, most) => Number.isInteger(value) && value >= 1 && value <= most;
const PLAN_MOST = Object.freeze({ photos: LIMITS.planPhotos, videoMinutes: LIMITS.videoMinutes });
export function isPlanNumber(role, tier, name, value) {
  if (PLAN_MOST[name]) return upTo(value, PLAN_MOST[name]);
  if (isFreePlan(role, tier) && name === 'properties') return upTo(value, LIMITS.freeListings);
  return value === null || upTo(value, name === 'team' ? TEAM.most : LIMITS.planNumber);
}
/** Which fields of a plan are not right: "name", "price", "days" or the name of a number. */
export function planProblems(role, tier, plan) {
  const free = isFreePlan(role, tier);
  return [
    ...(TEXT_LANGUAGES.every((lang) => isOneLine(plan?.name?.[lang], LIMITS.planName)) ? [] : ['name']),
    ...((free ? plan?.price === 0 : upTo(plan?.price, LIMITS.planPrice)) ? [] : ['price']),
    ...((free ? plan?.days === 0 : upTo(plan?.days, LIMITS.planDays)) ? [] : ['days']),
    ...(PLAN_NUMBERS[role] ?? []).filter((name) => !isPlanNumber(role, tier, name, plan?.limits?.[name])),
    ...(Array.isArray(plan?.features) && plan.features.every((key) => PLAN_FEATURES[role]?.includes(key)) ? [] : ['features']),
  ];
}
const isOneLine = (value, most) => typeof value === 'string' && value.trim() !== '' && value === value.trim() && value.length <= most && !/[\n\r<>]/.test(value);
/**
 * Places that members pay for (P1, P2, P4 / V4-8, P6; Phase 11.9) and who can buy which. Featured: a property, a project, the shop of a vendor, a broker where an
 * owner chooses one. Advertising: a banner on the start page, a line on the page "Events". An event stands there until it is over, all the others for some days.
 */
export const PAID_PLACES = Object.freeze(['PROPERTY', 'PROJECT', 'SHOP', 'BROKER', 'BANNER', 'EVENT']);
export const PLACE_ROLES = Object.freeze({
  PROPERTY: Object.freeze(['CUSTOMER', 'BROKER', 'DEVELOPER']),
  PROJECT: Object.freeze(['BUILDER', 'DEVELOPER']),
  SHOP: Object.freeze(['VENDOR']),
  BROKER: Object.freeze(['BROKER']),
  BANNER: PLAN_ROLES,
  EVENT: Object.freeze(['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']),
});
/** How one payment is called in the database: a plan, or one of these. */
export const placeKind = (what) => (what === 'BANNER' || what === 'EVENT' ? what : 'FEATURED');
export const placeHasDays = (what) => what !== 'EVENT';
/** Which fields are not right: "price" or "days". */
export const placeProblems = (what, place) => [...(upTo(place?.price, LIMITS.planPrice) ? [] : ['price']), ...((placeHasDays(what) ? upTo(place?.days, LIMITS.suspendDays) : place?.days === null) ? [] : ['days'])];
/** How money comes to Aangan (V5-17/18; Phase 11.3): his own UPI ID with a QR code, or one of two companies (a "gateway") that say by themselves when it came. */
export const PAYMENT_PROVIDERS = Object.freeze(['UPI', 'RAZORPAY', 'CASHFREE']);
export const PAYMENT_GATEWAYS = Object.freeze(['RAZORPAY', 'CASHFREE']);
export const PAYMENT_MODES = Object.freeze(['TEST', 'LIVE']);
/** How Aangan comes: only a sample. As long as it stands there, no real member is asked to pay: a made-up ID could be the real one of a stranger. */
export const SAMPLE_UPI = Object.freeze({ id: 'aangan.junagadh@okaxis', name: 'Aangan' });
/** "aangan@okaxis": the part after the @ is the name of a bank, never a website. */
export const isUpiId = (value) => typeof value === 'string' && value.length <= LIMITS.upiId && /^[\w.-]{2,}@[a-zA-Z][a-zA-Z0-9]+$/.test(value);
export const isUpiName = (value) => isOneLine(value, LIMITS.upiName);
/** Also written with other capitals it is the sample. */
export const isSampleUpi = (id) => String(id).toLowerCase() === SAMPLE_UPI.id;
/** The number a UPI app shows for a payment (UTR / UPI transaction ID): 12 digits, never the same one twelve times. */
export const isUtr = (value) => typeof value === 'string' && /^(?!(\d)\1{11}$)\d{12}$/.test(value);
/** What every UPI app (GPay, PhonePe, Paytm) opens, also out of a QR code. `paise` are whole paise. */
export const upiLink = ({ id, name, paise, note }) => `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(name)}&am=${(paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
/**
 * Which keys of a gateway cannot be right: "id", "secret" or "webhook". A key says itself whether it is for testing, so the two never get mixed up.
 * Cashfree signs its messages with the same secret, so it has no webhook secret of its own.
 */
export function gatewayKeyProblems(provider, mode, keys) {
  const word = (value, least) => typeof value === 'string' && value.length >= least && value.length <= LIMITS.gatewayKey && /^[\x21-\x7e]+$/.test(value);
  const test = mode === 'TEST';
  const id = word(keys?.id, 6) && (provider === 'RAZORPAY' ? new RegExp(`^rzp_${test ? 'test' : 'live'}_[A-Za-z0-9]{6,}$`).test(keys.id) : test || !/^test/i.test(keys.id));
  const secret = word(keys?.secret, 8) && !(provider === 'CASHFREE' && (test ? /_prod_/ : /_test_/).test(keys.secret));
  return [...(id ? [] : ['id']), ...(secret ? [] : ['secret']), ...(provider !== 'RAZORPAY' || word(keys?.webhook, 6) ? [] : ['webhook'])];
}
/** Pages of the public website, the same for everybody. */
export const SITE_FEATURES = Object.freeze({
  siteMap: { pages: ['/explore'] },
  siteDirectory: { pages: ['/directory', '/brokers', '/builders', '/vendors'] },
  siteProjects: { pages: ['/projects'] },
  siteHomeSetup: { pages: ['/home-setup'] },
  siteEvents: { pages: ['/events'] },
});
/** What a member sees instead: nothing at all, "Coming soon", or a lock with "Upgrade". */
export const FEATURE_LOOKS = Object.freeze(['HIDDEN', 'SOON', 'LOCK']);
/** For whom a switch can be another way: those on a free demo, or active. What each plan has is ticked in the plan itself (PLAN_FEATURES). */
export const FEATURE_PLANS = Object.freeze(['DEMO', 'ACTIVE']);
export const isFeature = (key) => Object.hasOwn(FEATURES, key) || Object.hasOwn(SITE_FEATURES, key);

const onPage = (page, path) => {
  const parts = path.split('/');
  return page.split('/').every((part, i) => part === '*' ? parts[i] !== undefined && parts[i] !== '' : part === parts[i]);
};
/** Which feature a page belongs to; null = it is always open (Home, settings, help, notifications ...). */
export function featureOfPage(path, all = FEATURES) {
  const clean = String(path).split(/[?#]/)[0];
  return Object.keys(all).find((key) => all[key].pages.some((page) => onPage(page, clean))) ?? null;
}

/** Words of Aangan that Super Admin may write in another way (Phase 10.11). APP = the website and the panels, NEWS = notifications, EMAIL = emails. */
export const TEXT_AREAS = Object.freeze(['APP', 'NEWS', 'EMAIL']);
export const TEXT_LANGUAGES = Object.freeze(['en', 'hi', 'gu']);
export const isTextKey = (value) => typeof value === 'string' && value.length <= 120 && /^[\w-]+(?:\.[\w-]+)*$/.test(value);
/** The places that are filled in later, like {n}: always the same ones. */
export const textHoles = (text) => [...new Set(String(text).match(/\{\w+\}/g) ?? [])].sort();
/** A text keeps about its length: the room on a phone is made for it. */
export const longestText = (was) => Math.max(Math.ceil(was.length * 1.5), was.length + 20);
/** What is wrong with the new words for `was`; null = they fit. */
export function textProblem(was, next) {
  if (typeof next !== 'string' || next.trim() === '') return 'EMPTY';
  if (textHoles(next).join() !== textHoles(was).join()) return 'HOLES';
  if (next.includes('\n') && !was.includes('\n')) return 'LINES';
  return next.length > longestText(was) ? 'LONG' : null;
}
/** The newest properties on the start page of the website: rows of three on a computer; 0 = none stand there. */
export const HOME_NEWEST = Object.freeze([0, 3, 6, 9, 12]);
export * from './brand.js';
