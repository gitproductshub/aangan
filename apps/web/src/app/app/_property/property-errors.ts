import type { Messages } from '../../../i18n/en';

/** Why a file did not go up. */
export function fileText(code: string | undefined, messages: Messages): string {
  const t = messages.property.files.wrong;
  return code && code in t ? t[code as keyof typeof t] : t.other;
}

export function failText(code: string | undefined, messages: Messages): string {
  const t = messages.property;
  switch (code) {
    case 'LISTING_DRAFTS_FULL':
      return t.draftsFull;
    case 'LISTING_PLACES_FULL':
      return t.placesFull;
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
