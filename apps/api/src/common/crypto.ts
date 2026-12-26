import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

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

/** An id that sorts by its time (UUID v7), like the ones the database rows get, for a row whose id is needed before it is written. */
export function timeId(now = Date.now()): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(now, 0, 6);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

const TAG_BYTES = 16;

/**
 * Encryption of sensitive fields (V5-24), e.g. the phone number, and of short-lived cookie values. AES-256-GCM (the
 * stored value cannot be read or changed without the key); the key is derived from HASH_SECRET for each `purpose`, so
 * a value made for one purpose never opens for another. Result: "v1.<iv>.<tag>.<data>" (base64url).
 */
export function encryptText(secret: string, purpose: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', fieldKey(secret, purpose), iv, { authTagLength: TAG_BYTES });
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

/** The text back, or null when the value is not ours, was changed or belongs to another purpose. */
export function decryptText(secret: string, purpose: string, sealed: string): string | null {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || data === undefined) return null;
  const authTag = Buffer.from(tag, 'base64url');
  // Only a full 16-byte tag is accepted (a short tag would make forging easier).
  if (authTag.length !== TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', fieldKey(secret, purpose), Buffer.from(iv, 'base64url'), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** A whole file, encrypted the same way; `id` is part of it, so one file can never be put in the place of another. */
export function encryptFile(secret: string, id: string, plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', fieldKey(secret, 'broker-file'), iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(id));
  const data = [cipher.update(plain), cipher.final()];
  return Buffer.concat([iv, cipher.getAuthTag(), ...data]);
}

/** The file back, or null when it is not this one or was changed. */
export function decryptFile(secret: string, id: string, sealed: Buffer): Buffer | null {
  if (sealed.length < 12 + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', fieldKey(secret, 'broker-file'), sealed.subarray(0, 12), { authTagLength: TAG_BYTES }).setAAD(Buffer.from(id));
    decipher.setAuthTag(sealed.subarray(12, 12 + TAG_BYTES));
    return Buffer.concat([decipher.update(sealed.subarray(12 + TAG_BYTES)), decipher.final()]);
  } catch {
    return null;
  }
}

/** Made once for each purpose: a list of 300 names would else make the same key 300 times. */
const fieldKeys = new Map<string, Buffer>();
function fieldKey(secret: string, purpose: string): Buffer {
  const of = `${purpose}\n${secret}`;
  let key = fieldKeys.get(of);
  if (!key) fieldKeys.set(of, (key = Buffer.from(hkdfSync('sha256', secret, 'aangan-encryption', purpose, 32))));
  return key;
}
