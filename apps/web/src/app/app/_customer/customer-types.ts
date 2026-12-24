import type { CustomerKind, CustomerMode } from '@aangan/validation';

/** Answer of GET /customer/start (apps/api/src/customer/customer.service.ts). */
export interface CustomerStart {
  /** The first-time questions are still open. */
  guide: boolean;
  kinds: CustomerKind[];
  mode: CustomerMode;
  city: string | null;
  phoneMasked: string | null;
}

const TAG = 'M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592-5.592a2.41 2.41 0 0 0 0-3.408l-7.71-7.71A2 2 0 0 0 11.172 3H6a3 3 0 0 0-3 3z';
const KEY = 'M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1-4.069 0l-.301-.301l-6.558 6.558a2 2 0 0 1-1.239.578L5.172 21H4a1 1 0 0 1-.993-.883L3 20v-1.172a2 2 0 0 1 .467-1.284l.119-.13L4 17h2v-2h2v-2l2.144-2.144l-.301-.301a2.877 2.877 0 0 1 0-4.069l2.643-2.643a2.877 2.877 0 0 1 4.069 0zM15 9h.01';
const HOUSE = 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6';

export const MODE_ICON: Record<CustomerMode, string> = { BUY: HOUSE, SELL: TAG, RENT: KEY };
export const KIND_ICON: Record<CustomerKind, string> = {
  BUYER: HOUSE,
  SELLER: TAG,
  RENT: KEY,
  FARMER: 'M12 10a6 6 0 0 0-6-6H3v2a6 6 0 0 0 6 6h3M12 14a6 6 0 0 1 6-6h3v1a6 6 0 0 1-6 6h-3M12 20V10',
  INDUSTRY: 'M3 21h18M5 21V10l5 3.5V10l5 3.5V6l4 2v13M9 17.5h1M14 17.5h1',
};
/** The first mode somebody with these answers looks at. */
export function modeFor(kinds: CustomerKind[]): CustomerMode {
  if (kinds.includes('BUYER')) return 'BUY';
  if (kinds.includes('SELLER')) return 'SELL';
  return kinds.includes('RENT') ? 'RENT' : 'BUY';
}
