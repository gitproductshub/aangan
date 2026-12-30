import { Transform } from 'class-transformer';
import { ValidateBy, ValidateIf, type ValidationOptions } from 'class-validator';
import { cleanLines, cleanRera, cleanText, isBackupCode, isCallTime, isCity, isContactName, isContactPhone, isDay, isDemoDays, isDeviceLimit, isDiaryText, isEmail, isEntryName, isFreeListings, isFullName, isIndianMobile, isInviteCode, isInviteUses, isNote, isOtp, isPerDay, isPolicyEnglish, isPolicySection, isReason, isRera, isRoleName, isRupees, isSiteMessage, isTalkText, isTicketText, isStaffDays, isSuspendDays, isVideoMinutes, isVisitTime, isAanganLine, isAnswerDays } from '@aangan/validation';

// class-validator rules built on the shared schema (@aangan/validation), so the API checks exactly what the website
// checks and never trusts it.

/** null = not said; everything else has to be right. */
export const OrNull = () => ValidateIf((_, value) => value !== null);

/** Removes spaces around a typed value (V5-28). */
export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Any real email address, within the length limits. */
export const IsAanganEmail = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isAanganEmail', validator: { validate: (v) => isEmail(v), defaultMessage: () => 'email' } }, options);

/** Exactly 6 digits. */
export const IsOtpCode = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isOtpCode', validator: { validate: (v) => isOtp(v), defaultMessage: () => 'code' } }, options);

/** Two-step login: the 6 digits of the authenticator app, or a 10-digit backup code. */
export const IsTwoFactorCode = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isTwoFactorCode', validator: { validate: (v) => typeof v === 'string' && (isOtp(v) || isBackupCode(v)), defaultMessage: () => 'code' } }, options);

/** Spaces around removed and runs of spaces made one (names, places). */
export const CleanText = () => Transform(({ value }) => (typeof value === 'string' ? cleanText(value) : value));

/** A person's full name (letters of any language, 2 to 80). */
export const IsFullName = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isFullName', validator: { validate: (v) => isFullName(v), defaultMessage: () => 'fullName' } }, options);

/** A city / town / village (letters of any language, 2 to 60). */
export const IsCity = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isCity', validator: { validate: (v) => isCity(v), defaultMessage: () => 'city' } }, options);

/** The 10 digits after +91, first digit 6-9. */
export const IsIndianMobile = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isIndianMobile', validator: { validate: (v) => isIndianMobile(v), defaultMessage: () => 'phone' } }, options);

/** Why Super Admin did something: 3 to 200 characters. */
export const IsReason = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isReason', validator: { validate: (v) => typeof v === 'string' && isReason(v), defaultMessage: () => 'reason' } }, options);

/** Suspended for 1 to 365 whole days. */
export const IsSuspendDays = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isSuspendDays', validator: { validate: (v) => isSuspendDays(v), defaultMessage: () => 'days' } }, options);

/** 1 to 7 days: what staff may give or hold (Phase 9.6). */
export const IsStaffDays = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isStaffDays', validator: { validate: (v) => isStaffDays(v), defaultMessage: () => 'days' } }, options);

/** 1 to 365 whole days of demo (or of an invite). */
export const IsDemoDays = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isDemoDays', validator: { validate: (v) => isDemoDays(v), defaultMessage: () => 'days' } }, options);

/** 1 to 5 devices at the same time. */
export const IsDeviceLimit = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isDeviceLimit', validator: { validate: (v) => isDeviceLimit(v), defaultMessage: () => 'devices' } }, options);

/** 1 to 50 free listings of one customer. */
export const IsFreeListings = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isFreeListings', validator: { validate: (v) => isFreeListings(v), defaultMessage: () => 'listings' } }, options);

/** 1 to 99 times a day. */
export const IsPerDay = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isPerDay', validator: { validate: (v) => isPerDay(v), defaultMessage: () => 'perDay' } }, options);

/** 1 to 30 days to answer an agreement. */
export const IsAnswerDays = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isAnswerDays', validator: { validate: (v) => isAnswerDays(v), defaultMessage: () => 'days' } }, options);

/** Aangan's own line on every agreement. */
export const IsAanganLine = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isAanganLine', validator: { validate: (v) => isAanganLine(v), defaultMessage: () => 'line' } }, options);

/** A full hour of the day in the next 30 days. */
export const IsVisitTime = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isVisitTime', validator: { validate: (v) => isVisitTime(v), defaultMessage: () => 'visit' } }, options);

/** A full hour of the day in the next three months (Phase 5.3). */
export const IsCallTime = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isCallTime', validator: { validate: (v) => isCallTime(v), defaultMessage: () => 'call' } }, options);

/** The number of another person, written down. */
export const IsContactPhone = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isContactPhone', validator: { validate: (v) => isContactPhone(v), defaultMessage: () => 'phone' } }, options);

/** 1 to 60 minutes of a video. */
export const IsVideoMinutes = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isVideoMinutes', validator: { validate: (v) => isVideoMinutes(v), defaultMessage: () => 'minutes' } }, options);

/** A price: whole rupees. */
export const IsRupees = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isRupees', validator: { validate: (v) => isRupees(v), defaultMessage: () => 'price' } }, options);

/** Name of a staff role: 2 to 40 characters. */
export const IsRoleName = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isRoleName', validator: { validate: (v) => typeof v === 'string' && isRoleName(v), defaultMessage: () => 'name' } }, options);

/** A name in the lists of Super Admin (category, city, area): 2 to 60 characters. */
export const IsEntryName = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isEntryName', validator: { validate: (v) => typeof v === 'string' && isEntryName(v), defaultMessage: () => 'name' } }, options);

/** A RERA number, always written the same way (capitals, no spaces around "/"). */
export const CleanRera = () => Transform(({ value }) => (typeof value === 'string' ? cleanRera(value) : value));
export const IsRera = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isRera', validator: { validate: (v) => typeof v === 'string' && isRera(v), defaultMessage: () => 'number' } }, options);

/** How many people may use an invite: 1 to 1000. */
export const IsInviteUses = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isInviteUses', validator: { validate: (v) => isInviteUses(v), defaultMessage: () => 'uses' } }, options);

/** A demo invite code. */
export const IsInviteCode = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isInviteCode', validator: { validate: (v) => typeof v === 'string' && isInviteCode(v), defaultMessage: () => 'code' } }, options);

/** The English of one section of the Terms / Privacy (shape, sizes, no unknown fields). */
export const IsPolicyEnglish = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isPolicyEnglish', validator: { validate: (v) => isPolicyEnglish(v), defaultMessage: () => 'english' } }, options);

/** One section of the Terms / Privacy in all three languages (shape, sizes, no unknown fields). */
export const IsPolicySection = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isPolicySection', validator: { validate: (v) => isPolicySection(v), defaultMessage: () => 'section' } }, options);

/** A message from "Contact us": 3 to 1000 characters. */
export const IsSiteMessage = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isSiteMessage', validator: { validate: (v) => isSiteMessage(v), defaultMessage: () => 'text' } }, options);

export const IsTicketText = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isTicketText', validator: { validate: (v) => isTicketText(v), defaultMessage: () => 'text' } }, options);

export const IsTalkText = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isTalkText', validator: { validate: (v) => isTalkText(v), defaultMessage: () => 'text' } }, options);

/** A note on the dashboard: 1 to 200 characters. */
export const IsNote = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isNote', validator: { validate: (v) => typeof v === 'string' && isNote(v), defaultMessage: () => 'text' } }, options);

/** Spaces taken away in every line, the lines stay. */
export const CleanLines = () => Transform(({ value }) => (typeof value === 'string' ? cleanLines(value) : value));

/** Words in the private diary of a broker, also in several lines. */
export const IsDiaryText = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isDiaryText', validator: { validate: (v) => typeof v === 'string' && isDiaryText(v), defaultMessage: () => 'text' } }, options);

/** How somebody is called in it. */
export const IsContactName = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isContactName', validator: { validate: (v) => typeof v === 'string' && isContactName(v), defaultMessage: () => 'name' } }, options);

/** A day of the calendar, "2026-12-24". */
export const IsDay = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isDay', validator: { validate: (v) => isDay(v), defaultMessage: () => 'day' } }, options);
