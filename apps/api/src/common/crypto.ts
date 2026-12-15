import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Keyed hash (HMAC-SHA256, base64url). Same input + same secret = same hash; without the secret it cannot be guessed. */
export function keyedHash(secret: string, purpose: string, value: string): string {
  return createHmac('sha256', secret).update(`${purpose}\u0000${value}`).digest('base64url');
}

/** Compares two hashes without leaking timing information. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A random number code with exactly `digits` digits (leading zeros allowed), from the crypto random source. */
export function randomDigits(digits: number): string {
  return String(randomInt(0, 10 ** digits)).padStart(digits, '0');
}

/** A random token that cannot be guessed (256 bits). */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}
