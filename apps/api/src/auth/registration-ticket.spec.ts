import { describe, expect, it } from 'vitest';
import { decryptText, encryptText } from '../common/crypto.js';
import { openTicket, sealTicket, ticketMatches } from './registration-ticket.js';

const SECRET = 'unit-test-secret-0123456789-abcdefghij';

describe('field encryption (V5-24)', () => {
  it('round trip; another purpose, another key or a changed value opens nothing', () => {
    const sealed = encryptText(SECRET, 'phone', '+919876543210');
    expect(sealed).not.toContain('9876543210');
    expect(sealed).not.toBe(encryptText(SECRET, 'phone', '+919876543210')); // random IV
    expect(decryptText(SECRET, 'phone', sealed)).toBe('+919876543210');
    expect(decryptText(SECRET, 'other', sealed)).toBeNull();
    expect(decryptText(`${SECRET}x`, 'phone', sealed)).toBeNull();
    // Not the last character: some of its bits say nothing, so now and then the "changed" value was the same one.
    const at = sealed.length - 5;
    expect(decryptText(SECRET, 'phone', sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1))).toBeNull();
    expect(decryptText(SECRET, 'phone', 'garbage')).toBeNull();
    // A shortened authentication tag is refused (no forging with a short tag).
    const [v, iv, tag = '', data] = sealed.split('.');
    const short = Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url');
    expect(decryptText(SECRET, 'phone', [v, iv, short, data].join('.'))).toBeNull();
  });
});

describe('registration ticket (owner rule 16 Dec)', () => {
  it('opens for 15 minutes, matches the same person (Gmail dots / plus), never another email', () => {
    const now = Date.now();
    const sealed = sealTicket(SECRET, { email: 'R.amesh@Gmail.com', via: 'email' }, now);
    const ticket = openTicket(SECRET, sealed, now + 14 * 60_000);
    expect(ticket).toEqual({ email: 'r.amesh@gmail.com', via: 'email' });
    expect(ticketMatches(ticket, 'ramesh+x@gmail.com')).toBe(true);
    expect(ticketMatches(ticket, 'other@gmail.com')).toBe(false);
    expect(openTicket(SECRET, sealed, now + 16 * 60_000)).toBeNull();
    expect(openTicket('another-secret-0123456789-abcdefghijkl', sealed, now)).toBeNull();
    expect(openTicket(SECRET, undefined)).toBeNull();
    expect(ticketMatches(null, 'ramesh@gmail.com')).toBe(false);
  });
});
