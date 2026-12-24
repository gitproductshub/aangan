import type { FileKind } from '@aangan/validation';
import { fileLink } from '../files/file-links.js';

export interface ListingFile {
  id: string;
  kind: FileKind;
  /** Links that work for an hour or two: the file, and for a photo the small one. */
  url: string;
  small: string;
  name: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  seconds: number | null;
}

export const STILL_THERE = { deletedAt: null } as const;

export function listingFile(secret: string, file: Omit<ListingFile, 'kind' | 'url' | 'small'> & { kind: string }): ListingFile {
  const photo = file.kind === 'PHOTO';
  const url = fileLink(secret, file.id, photo ? 'big' : 'file');
  return {
    id: file.id,
    kind: file.kind as FileKind,
    url,
    small: photo ? fileLink(secret, file.id, 'small') : url,
    name: file.name,
    bytes: file.bytes,
    width: file.width,
    height: file.height,
    seconds: file.seconds,
  };
}
