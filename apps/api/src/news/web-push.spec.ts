import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NEWS_ALWAYS, NEWS_CHOICES } from '@aangan/validation';
import { NEWS_TEXTS, newsWords } from './news-texts.js';
import { isPushEndpoint, isPushKeys, pushKeys, sealPush } from './web-push.js';

const b64 = (text: string) => Buffer.from(text, 'base64url');

describe('Web Push (Phase 10.1)', () => {
  // The worked example that stands in the standard itself (RFC 8291, section 5): public numbers, the key of nobody.
  const EXAMPLE = ['BTBZMqHH6r4Tts7J_aSIgg', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'] as const;
  const [auth, p256dh] = EXAMPLE;

  it('seals exactly like the example of the standard', () => {
    const own = createECDH('prime256v1');
    own.setPrivateKey(b64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'));
    const sealed = sealPush('When I grow up, I want to be a watermelon', { p256dh, auth }, { own, salt: b64('DGv6ra1nlYgDCS1FRnbzlw') });
    expect(sealed.toString('base64url')).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });

  it('only the browser of the member can open it, and each envelope is another one', () => {
    const his = createECDH('prime256v1');
    his.setPrivateKey(b64('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94'));
    const words = 'नई पूछताछ';
    const sealed = sealPush(words, { p256dh, auth });
    expect(sealPush(words, { p256dh, auth }).equals(sealed)).toBe(false);
    const mine = sealed.subarray(21, 86);
    const key = Buffer.from(hkdfSync('sha256', his.computeSecret(mine), b64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), b64(p256dh), mine]), 32));
    const part = (info: string, n: number) => Buffer.from(hkdfSync('sha256', key, sealed.subarray(0, 16), info, n));
    const open = createDecipheriv('aes-128-gcm', part('Content-Encoding: aes128gcm\0', 16), part('Content-Encoding: nonce\0', 12), { authTagLength: 16 });
    open.setAuthTag(sealed.subarray(-16));
    expect(Buffer.concat([open.update(sealed.subarray(86, -16)), open.final()]).toString('utf8')).toBe(`${words}\u0002`);
  });

  it('the proof is signed with our key, which is the same after every start and another one for another secret', () => {
    const keys = pushKeys('a'.repeat(40));
    expect(pushKeys('a'.repeat(40)).publicKey).toBe(keys.publicKey);
    expect(pushKeys('b'.repeat(40)).publicKey).not.toBe(keys.publicKey);
    const [, token = '', key = ''] = /^vapid t=(\S+), k=(\S+)$/.exec(keys.proof('https://fcm.googleapis.com/fcm/send/abc', 'https://example.com', 1_000_000)) ?? [];
    expect(key).toBe(keys.publicKey);
    const [head = '', body = '', signature = ''] = token.split('.');
    expect(JSON.parse(b64(body).toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1000 + 43_200, sub: 'https://example.com' });
    const point = b64(key);
    const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') };
    expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b64(signature))).toBe(true);
  });

  it('nothing but the push companies of the browsers is ever called', () => {
    for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) expect(isPushEndpoint(good, false), good).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://localhost/x', 'http://169.254.169.254/x', 'https://aangan-db/x', 'nothing']) expect(isPushEndpoint(bad, false), bad).toBe(false);
    expect(isPushEndpoint('http://localhost:2531/x', true)).toBe(true);
    expect(isPushKeys({ p256dh, auth })).toBe(true);
    expect(isPushKeys({ p256dh: b64(p256dh).fill(7, 10, 20).toString('base64url'), auth })).toBe(false);
    expect(isPushKeys({ p256dh, auth: 'short' })).toBe(false);
  });
});

describe('The words of the news', () => {
  it('each kind has its group and short words in three languages; a name, phone or amount has no place in them', () => {
    for (const [kind, texts] of Object.entries(NEWS_TEXTS)) {
      expect([...NEWS_ALWAYS, ...NEWS_CHOICES]).toContain(kind.split('.')[0]);
      for (const [title, text] of Object.values(texts)) {
        expect(title.length, title).toBeLessThanOrEqual(40);
        expect(text.length, text).toBeLessThanOrEqual(80);
        expect(`${title}${text}`.replace('{n}', ''), title).not.toMatch(/[{}₹\d]/);
      }
    }
    expect(newsWords('SUPPORT.ANSWER', 1007, 'en')).toEqual({ title: 'Support has answered you', text: 'Ticket 1007. Tap to read the answer.' });
    expect(newsWords('SOME.THING', null, 'en')).toBeNull();
  });
});
