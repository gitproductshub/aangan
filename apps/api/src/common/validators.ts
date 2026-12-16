import { Transform } from 'class-transformer';
import { ValidateBy, type ValidationOptions } from 'class-validator';
import { isEmail, isOtp } from '@aangan/validation';

// class-validator rules built on the shared schema (@aangan/validation), so the API checks exactly what the website
// checks and never trusts it.

/** Removes spaces around a typed value (V5-28). */
export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Any real email address, within the length limits. */
export const IsAanganEmail = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isAanganEmail', validator: { validate: (v) => isEmail(v), defaultMessage: () => 'email' } }, options);

/** Exactly 6 digits. */
export const IsOtpCode = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isOtpCode', validator: { validate: (v) => isOtp(v), defaultMessage: () => 'code' } }, options);
