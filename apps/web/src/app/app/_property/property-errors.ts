import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';

/** Why a file did not go up. */
export function fileText(code: string | undefined, messages: Messages, minutes: number | null = null): string {
  const t = messages.property.files.wrong;
  if (code === 'VIDEO_TOO_LONG' && minutes === null) return t.FILE_TOO_BIG;
  return code && code in t ? fill(t[code as keyof typeof t], { m: minutes ?? '' }) : t.other;
}

export function failText(code: string | undefined, messages: Messages): string {
  const t = messages.property;
  switch (code) {
    case 'LISTING_DRAFTS_FULL':
      return t.draftsFull;
    case 'LISTING_PLACES_FULL':
      return t.placesFull;
    case 'LISTING_DAY_FULL':
      return t.dayFull;
    case 'LISTING_CHANGED':
    case 'LISTING_GONE':
      return t.changedMeanwhile;
    case 'LISTING_NOT_COMPLETE':
      return t.notComplete;
    case 'LISTING_NOT_ON_RENT':
      return t.notOnRent;
    case 'LIST_ENTRY_GONE':
      return t.entryGone;
    default:
      return messages.customer.saveFail;
  }
}
