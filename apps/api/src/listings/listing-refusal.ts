import { HttpException, HttpStatus } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';

type ListingErrorCode =
  | 'LISTING_GONE'
  /** It is not a draft (any more). */
  | 'LISTING_SENT'
  | 'LISTING_NOT_COMPLETE'
  | 'LISTING_DRAFTS_FULL'
  | 'LIST_ENTRY_GONE'
  | 'ACCOUNT_NOT_ACTIVE'
  /** The storage does not work now. */
  | 'FILES_OFF'
  | 'FILES_FULL'
  | 'FILES_TOO_MANY'
  | 'FILE_TOO_BIG'
  | 'FILE_NOT_PHOTO'
  | 'FILE_NOT_VIDEO'
  | 'FILE_NOT_PDF'
  | 'VIDEO_TOO_LONG';
export const refuse = (code: ListingErrorCode, status: HttpStatus) => new HttpException({ statusCode: status, code }, status);

/** A closed, waiting or ended account sees no panel; its requests are refused here too. */
export function mayAdd(member: AuthMember): void {
  if (member.status !== 'ACTIVE' && member.status !== 'DEMO') throw refuse('ACCOUNT_NOT_ACTIVE', HttpStatus.FORBIDDEN);
}
