import type { ListingFile } from '../_property/property-types';
import type { AdminListingLine } from './listing-types';

/** Answers of apps/api/src/listings/listing-checks.service.ts. */
export interface DoubleLine {
  id: string;
  at: string;
  signs: ('PHOTO' | 'OWNER' | 'ALIKE')[];
  /** So many photos are the same. */
  photos: number;
  /** The older one first. */
  pair: [AdminListingLine, AdminListingLine];
  /** Of one member: they can become one. */
  join: boolean;
}
export type PoorFile = ListingFile & { hints: ('SMALL' | 'DARK' | 'BLURRY' | 'SHORT')[] };
export interface PoorPhotos {
  id: string;
  listing: AdminListingLine;
  files: PoorFile[];
}
export interface CheckNumbers {
  doubles: number;
  photos: number;
}
