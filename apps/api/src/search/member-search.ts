import { cleanPhoneInput, isIndianMobile } from '@aangan/validation';
import { keyedHash } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
import type { Prisma } from '../generated/prisma/client.js';

/** A full mobile number (looked up by its keyed hash: numbers are encrypted), an email's start, or part of a name.
 * `whole`: for staff, who see emails shortened: only the whole email finds somebody, so none can be guessed letter by letter. */
export function memberSearch(hashSecret: string, q: string, whole = false): Prisma.UserWhereInput {
  if (/^[+\d\s-]+$/.test(q)) {
    const phone = cleanPhoneInput(q);
    // Part of a number cannot be found (only the hash is searchable): no result instead of a wrong one.
    return { phoneHash: isIndianMobile(phone) ? keyedHash(hashSecret, 'phone', `+91${phone}`) : '' };
  }
  if (whole) return q.includes('@') ? { emailNormalized: normalizeEmail(q) } : { fullName: { contains: q, mode: 'insensitive' } };
  if (q.includes('@')) return { email: { startsWith: q.toLowerCase() } };
  return { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { email: { startsWith: q.toLowerCase() } }] };
}
