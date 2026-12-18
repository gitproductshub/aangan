import { describe, expect, it } from 'vitest';
import { scrubText } from './error-reporting';

describe('website error reports carry no personal data', () => {
  it('cleans emails, phones, codes and tokens', () => {
    const out = scrubText('login failed for ramesh@gmail.com +91 98765 43210 code 482913 key a1b2c3d4e5f6g7h8i9j0k1l2m3');
    expect(out).not.toMatch(/ramesh|gmail|98765|482913|a1b2c3/);
    expect(out).toBe('login failed for <email> <phone> code <code> key <token>');
  });
});
