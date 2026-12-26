import { keyedHash, sameHash } from '../common/crypto.js';

export const FILE_SIZES = ['big', 'small', 'file'] as const;
export type FileSize = (typeof FILE_SIZES)[number];

/** Links are made per hour, so the phone finds a photo it already has; each one works 1 to 2 hours. */
const HOUR_S = 3600;
const signature = (secret: string, id: string, size: FileSize, until: number) => keyedHash(secret, 'file-link', `${id}/${size}/${until}`);

/** The place of a file in the storage. */
export const fileKey = (id: string, size: FileSize): string => `listings/${id}/${size}`;
/** The same of a file in the private diary of a broker: encrypted, and never opened by a link. */
export const diaryKey = (id: string, size: FileSize): string => `diary/${id}/${size}`;

/** A link that opens one file for a short time, for whoever holds it (V5-24: private files, expiring signed links). */
export function fileLink(secret: string, id: string, size: FileSize, now = Date.now()): string {
  const until = (Math.floor(now / 1000 / HOUR_S) + 2) * HOUR_S;
  return `/api/v1/files/${id}/${size}?until=${until}&sig=${signature(secret, id, size, until)}`;
}

export function fileLinkOk(secret: string, id: string, size: FileSize, until: number, sig: string, now = Date.now()): boolean {
  return until * 1000 > now && sameHash(sig, signature(secret, id, size, until));
}
