import { cleanPhoneInput, isIndianMobile } from '@aangan/validation';
import { keyedHash } from '../common/crypto.js';
import type { Prisma } from '../generated/prisma/client.js';

/** A full mobile number (looked up by its keyed hash: numbers are encrypted), an email's start, or part of a name. */
export function memberSearch(hashSecret: string, q: string): Prisma.UserWhereInput {
  if (/^[+\d\s-]+$/.test(q)) {
    const phone = cleanPhoneInput(q);
    // Part of a number cannot be found (only the hash is searchable): no result instead of a wrong one.
    return { phoneHash: isIndianMobile(phone) ? keyedHash(hashSecret, 'phone', `+91${phone}`) : '' };
  }
  if (q.includes('@')) return { email: { startsWith: q.toLowerCase() } };
  return { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { email: { startsWith: q.toLowerCase() } }] };
}
