import type { Messages } from '../../../i18n/en';

export function failText(code: string | undefined, messages: Messages): string {
  const t = messages.property;
  switch (code) {
    case 'LISTING_DRAFTS_FULL':
      return t.draftsFull;
    case 'LISTING_NOT_COMPLETE':
      return t.notComplete;
    case 'LIST_ENTRY_GONE':
      return t.entryGone;
    default:
      return messages.customer.saveFail;
  }
}
