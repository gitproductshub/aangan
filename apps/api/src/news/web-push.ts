import { createCipheriv, createECDH, type ECDH, hkdfSync, randomBytes, sign } from 'node:crypto';

/**
 * Web Push, the open standard every browser speaks (RFC 8030 the sending, RFC 8291 the encryption, RFC 8292 the proof who sends). Our own few lines
 * with Node's crypto instead of a package. The push company (Google, Apple, Mozilla, Microsoft) carries only a sealed envelope.
 */
const CURVE = 'prime256v1';
const RECORD = 4096;
const hkdf = (key: Buffer, salt: Buffer, info: Buffer | string, length: number) => Buffer.from(hkdfSync('sha256', key, salt, info, length));

/** What the browser gave: where to send, and the two keys only it can open. */
export interface PushAddress {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** The only companies a browser sends its push over. A member gives the address, so nothing else is ever called (no SSRF). */
const COMPANIES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, /^[a-z0-9.-]+\.notify\.windows\.com$/];
export function isPushEndpoint(value: string, development: boolean): boolean {
  if (value.length > 1000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username || url.password) return false;
  if (development && url.hostname === 'localhost') return true;
  return url.protocol === 'https:' && url.port === '' && COMPANIES.some((company) => company.test(url.hostname));
}

/** A point of the curve (65 bytes) and 16 secret bytes: anything else is not from a browser. */
export function isPushKeys({ p256dh, auth }: { p256dh: string; auth: string }): boolean {
  const point = Buffer.from(p256dh, 'base64url');
  if (point.length !== 65 || point[0] !== 4 || Buffer.from(auth, 'base64url').length !== 16) return false;
  try {
    const own = createECDH(CURVE);
    own.generateKeys();
    own.computeSecret(point);
    return true;
  } catch {
    return false;
  }
}

/** The sealed envelope (aes128gcm). `fixed` only for the example of the standard in the test. */
export function sealPush(words: string, to: Pick<PushAddress, 'p256dh' | 'auth'>, fixed?: { own: ECDH; salt: Buffer }): Buffer {
  const own = fixed?.own ?? createECDH(CURVE);
  if (!fixed) own.generateKeys();
  const salt = fixed?.salt ?? randomBytes(16);
  const theirs = Buffer.from(to.p256dh, 'base64url');
  const mine = own.getPublicKey();
  const key = hkdf(own.computeSecret(theirs), Buffer.from(to.auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32);
  const cipher = createCipheriv('aes-128-gcm', hkdf(key, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(key, salt, 'Content-Encoding: nonce\0', 12));
  const head = Buffer.alloc(5);
  head.writeUInt32BE(RECORD, 0);
  head[4] = mine.length;
  // The 2 at the end: this is the last (only) record.
  const data = Buffer.concat([cipher.update(words, 'utf8'), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
  if (data.length > RECORD - 86) throw new Error('push message too long');
  return Buffer.concat([salt, head, mine, data]);
}

export interface PushKeys {
  /** For the browser ("applicationServerKey"). */
  publicKey: string;
  /** The proof in the header of each message: this push comes from us. */
  proof(endpoint: string, subject: string, now?: number): string;
}

/** Our key pair comes from HASH_SECRET, so it lives only in the settings of the server and nobody has to make or paste one more key. */
export function pushKeys(secret: string): PushKeys {
  const own = createECDH(CURVE);
  own.setPrivateKey(hkdf(Buffer.from(secret), Buffer.from('aangan-web-push'), 'vapid', 32));
  const point = own.getPublicKey();
  const publicKey = point.toString('base64url');
  const key = { kty: 'EC', crv: 'P-256', d: own.getPrivateKey().toString('base64url').padStart(43, 'A'), x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return {
    publicKey,
    proof(endpoint, subject, now = Date.now()) {
      const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
      return `vapid t=${body}.${sign('sha256', Buffer.from(body), { key, format: 'jwk', dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${publicKey}`;
    },
  };
}
