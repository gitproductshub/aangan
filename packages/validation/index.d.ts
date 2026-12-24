export declare const LIMITS: Readonly<{
  email: number;
  emailLocal: number;
  otp: number;
  backupCode: number;
  phone: number;
  fullName: number;
  city: number;
  search: number;
  reason: number;
  suspendDays: number;
  demoDays: number;
  inviteCode: number;
  inviteUses: number;
  inviteNote: number;
  devices: number;
  roleName: number;
  listName: number;
  rera: number;
  note: number;
  policyHeading: number;
  policyPoint: number;
  policyPoints: number;
  policySide: number;
  policySections: number;
}>;
/** Records on one page of a list (V5-35): the choices of a role; `null` = the public website (always 20). */
export declare const PAGE_SIZE: number;
export declare const PAGE_SIZES: readonly number[];
export declare function pageSizesFor(role: string | null): readonly number[];
export declare function pageSizeFor(role: string | null, chosen: unknown): number;
export declare function cleanEmail(value: unknown): string;
export declare function isEmail(value: unknown): boolean;
export declare function emailDomain(value: unknown): string;
export declare function normalizeEmail(value: unknown): string;
export declare function cleanPhoneInput(value: unknown): string;
export declare function isIndianMobile(value: unknown): boolean;
export declare function cleanOtpInput(value: unknown): string;
export declare function isOtp(value: unknown): boolean;
export declare function cleanBackupInput(value: unknown): string;
export declare function isBackupCode(value: unknown): boolean;
export declare function cleanText(value: unknown): string;
export declare function isFullName(value: unknown): boolean;
export declare function isCity(value: unknown): boolean;
export declare function isReason(value: unknown): boolean;
export declare function isSuspendDays(value: unknown): boolean;
export declare function isDemoDays(value: unknown): boolean;
export declare function isDeviceLimit(value: unknown): boolean;
/** What a staff role may do (P1 RBAC, P7). */
export type StaffRight =
  | 'members.view' | 'members.phone' | 'members.login' | 'members.activate' | 'members.demo' | 'members.suspend' | 'members.view_as'
  | 'listings.approve' | 'listings.edit' | 'listings.status' | 'listings.check'
  | 'verify.rera' | 'verify.vendor' | 'verify.documents'
  | 'tickets.work' | 'tickets.lead' | 'complaints.work' | 'outreach.work'
  | 'content.help' | 'content.site' | 'finance.view' | 'reports.view';
export declare const STAFF_RIGHTS: readonly StaffRight[];
export type StaffScope = 'OWN' | 'COMPANY' | 'ALL';
export declare const STAFF_SCOPES: readonly StaffScope[];
export declare function isRoleName(value: unknown): boolean;
export type ListKind = 'PROPERTY' | 'VENDOR' | 'CITY' | 'AREA';
export declare const LIST_KINDS: readonly ListKind[];
export declare function isEntryName(value: unknown): boolean;
export declare function isNote(value: unknown): boolean;
export declare const CALENDAR_YEARS: readonly [number, number];
export declare function isDay(value: unknown): value is string;
export declare const RERA_ROLES: readonly ['BUILDER', 'DEVELOPER'];
export declare function cleanRera(value: unknown): string;
export declare function isRera(value: unknown): boolean;
export declare const PHONE_CHANGE_DAYS: number;
export declare function isInviteUses(value: unknown): boolean;
export declare function cleanInviteInput(value: unknown): string;
export declare const INVITE_LETTERS: string;
export declare function isInviteCode(value: unknown): boolean;
export type RegisterRole = 'customer' | 'broker' | 'builder' | 'developer' | 'vendor';
export declare const REGISTER_ROLES: readonly RegisterRole[];
export declare function isRegisterRole(value: unknown): value is RegisterRole;
export type CustomerKind = 'BUYER' | 'SELLER' | 'RENT' | 'FARMER' | 'INDUSTRY';
export declare const CUSTOMER_KINDS: readonly CustomerKind[];
export type CustomerMode = 'BUY' | 'SELL' | 'RENT';
export declare const CUSTOMER_MODES: readonly CustomerMode[];
export type PolicyDoc = 'terms' | 'privacy';
export type PolicyLocale = 'en' | 'hi' | 'gu';
/** One language of a section. */
export type PolicySide = { heading: string; points: string[] };
export type PolicySection = Record<PolicyLocale, PolicySide>;
export type PolicyTexts = Record<PolicyDoc, PolicySection[]>;
export declare const POLICY_DOCS: readonly PolicyDoc[];
export declare const POLICY_LOCALES: readonly PolicyLocale[];
export declare function policyPoints(text: unknown): string[];
export declare function policyTooLong(side: PolicySide): 'heading' | 'points' | null;
export declare function policySideReady(side: PolicySide): boolean;
export declare function policySideEmpty(side: PolicySide): boolean;
export declare function isPolicyEnglish(side: unknown): side is PolicySide;
export declare function isPolicySection(section: unknown): section is PolicySection;
export declare function policyReady(texts: PolicyTexts): boolean;
export declare function samePolicySection(a: PolicySection, b: PolicySection): boolean;
export declare function samePolicy(a: PolicyTexts, b: PolicyTexts): boolean;
