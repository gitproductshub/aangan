import { keyedHash, sameHash } from '../common/crypto.js';

const DAY_S = 86_400;
const signature = (secret: string, until: number) => keyedHash(secret, 'map-pictures', String(until));

/**
 * Address of the map pictures that come through our server. Signed (V5-24), so nobody uses our key from another website; the same
 * for a whole day, so a phone finds the pictures it already has. Works 1 to 2 days.
 */
export function pictureLink(secret: string, now = Date.now()): string {
  const until = (Math.floor(now / 1000 / DAY_S) + 2) * DAY_S;
  return `/api/v1/map/pictures/{z}/{x}/{y}?until=${until}&sig=${signature(secret, until)}`;
}

export function pictureLinkOk(secret: string, until: number, sig: string, now = Date.now()): boolean {
  return until * 1000 > now && sameHash(sig, signature(secret, until));
}
