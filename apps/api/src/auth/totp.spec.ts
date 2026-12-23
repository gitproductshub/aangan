import { describe, expect, it } from 'vitest';
import { base32Encode, newTotpSecret, otpauthUri, totpCode, totpStep, verifyTotp } from './totp.js';
import { devicesToLogOut } from './device-lock.js';

describe('TOTP (RFC 6238)', () => {
  // RFC 6238 appendix B, SHA-1, secret "12345678901234567890", 6 digits (last 6 of the 8-digit test values).
  const rfc = base32Encode(Buffer.from('12345678901234567890'));
  it('matches the RFC test vectors', () => {
    expect(totpCode(rfc, totpStep(59_000))).toBe('287082');
    expect(totpCode(rfc, totpStep(1_111_111_109_000))).toBe('081804');
    expect(totpCode(rfc, totpStep(2_000_000_000_000))).toBe('279037');
  });
  it('accepts one step either side, once only, never a wrong or malformed code', () => {
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    expect(verifyTotp(rfc, totpCode(rfc, step), now, null)).toBe(step);
    expect(verifyTotp(rfc, totpCode(rfc, step - 1), now, null)).toBe(step - 1);
    expect(verifyTotp(rfc, totpCode(rfc, step + 1), now, null)).toBe(step + 1);
    expect(verifyTotp(rfc, totpCode(rfc, step + 2), now, null)).toBeNull();
    expect(verifyTotp(rfc, totpCode(rfc, step), now, step)).toBeNull();
    expect(verifyTotp(rfc, '12345', now, null)).toBeNull();
    expect(verifyTotp(rfc, 'abcdef', now, null)).toBeNull();
  });
  it('makes 32-letter secrets and an otpauth address', () => {
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUri('ABC', 'a@b.com')).toBe('otpauth://totp/Aangan%3Aa%40b.com?secret=ABC&issuer=Aangan&algorithm=SHA1&digits=6&period=30');
  });
});

describe('device limits', () => {
  const d = (id: string, kind: 'PHONE' | 'COMPUTER', minutesAgo: number) => ({ id, kind, lastUsedAt: new Date(Date.now() - minutesAgo * 60_000) });
  it('business: a new phone takes the old phone only', () => {
    expect(devicesToLogOut('BROKER', 1, 'PHONE', [d('p', 'PHONE', 5), d('c', 'COMPUTER', 1)]).map((x) => x.id)).toEqual(['p']);
    expect(devicesToLogOut('BUILDER', 1, 'COMPUTER', [d('p', 'PHONE', 5)])).toEqual([]);
  });
  it('Super Admin gave the role 2 phones + 2 computers: the third phone sends the longest unused away', () => {
    expect(devicesToLogOut('BROKER', 2, 'PHONE', [d('p', 'PHONE', 5), d('c', 'COMPUTER', 90)])).toEqual([]);
    expect(devicesToLogOut('BROKER', 2, 'PHONE', [d('p', 'PHONE', 5), d('q', 'PHONE', 9), d('c', 'COMPUTER', 90)]).map((x) => x.id)).toEqual(['q']);
    // The number went down meanwhile: the next login brings it in line.
    expect(devicesToLogOut('BROKER', 1, 'PHONE', [d('p', 'PHONE', 5), d('q', 'PHONE', 9)]).map((x) => x.id)).toEqual(['q', 'p']);
  });
  it('customer: 2 devices of any kind; the longest unused goes', () => {
    expect(devicesToLogOut('CUSTOMER', 2, 'PHONE', [d('a', 'PHONE', 30), d('b', 'COMPUTER', 10)]).map((x) => x.id)).toEqual(['a']);
    expect(devicesToLogOut('CUSTOMER', 2, 'PHONE', [d('a', 'PHONE', 30)])).toEqual([]);
  });
});
