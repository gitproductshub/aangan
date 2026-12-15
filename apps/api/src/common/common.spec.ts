import { describe, expect, it } from 'vitest';
import { keyedHash, randomDigits, randomToken, sameHash } from './crypto.js';
import { cleanEmail, normalizeEmail } from './email.js';

describe('email', () => {
  it('cleans what the member typed', () => {
    expect(cleanEmail('  Ramesh@Example.COM ')).toBe('ramesh@example.com');
  });
  it('treats Gmail dot / plus variants as one person (V5-21)', () => {
    expect(normalizeEmail('R.a.Mesh+Aangan@GMAIL.com')).toBe('ramesh@gmail.com');
    expect(normalizeEmail('ramesh@googlemail.com')).toBe('ramesh@gmail.com');
    expect(normalizeEmail('r.amesh+x@example.com')).toBe('r.amesh+x@example.com');
  });
});

describe('crypto', () => {
  it('keyed hash depends on secret, purpose and value', () => {
    const h = keyedHash('s'.repeat(32), 'otp', '123456');
    expect(h).toBe(keyedHash('s'.repeat(32), 'otp', '123456'));
    expect(h).not.toBe(keyedHash('t'.repeat(32), 'otp', '123456'));
    expect(h).not.toBe(keyedHash('s'.repeat(32), 'email', '123456'));
    expect(sameHash(h, keyedHash('s'.repeat(32), 'otp', '123456'))).toBe(true);
    expect(sameHash(h, 'x')).toBe(false);
  });
  it('makes 6-digit codes and long tokens', () => {
    for (let i = 0; i < 200; i++) expect(randomDigits(6)).toMatch(/^\d{6}$/);
    expect(randomToken()).toMatch(/^[\w-]{43}$/);
  });
});
