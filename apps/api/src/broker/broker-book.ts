import type { ListingPurpose } from '@aangan/validation';
import { decryptText, encryptText } from '../common/crypto.js';
import { searchKeys } from '../common/search-keys.js';

/** Who it is and what he looks for. Only name and purpose are needed: a broker writes it down while he is on the phone. */
export interface CustomerInput {
  name: string;
  phone: string | null;
  /** SELL = wants to buy. */
  purpose: ListingPurpose;
  typeId: string | null;
  areaText: string | null;
  bhk: number | null;
  /** Rupees; on rent: a month. */
  max: number | null;
}

/** What a broker writes about others stands encrypted, all with one key of its own (Phase 5.3). */
export const sealWords = (secret: string, text: string): string => encryptText(secret, 'broker-book', text);
export const openWords = (secret: string, sealed: string | null): string | null => (sealed ? decryptText(secret, 'broker-book', sealed) : null);

/** As a customer stands in the database: found by his name and number without a readable one. */
export const sealedCustomer = (secret: string, { name, phone, ...wanted }: CustomerInput) => ({
  ...wanted,
  nameEncrypted: sealWords(secret, name),
  phoneEncrypted: phone && sealWords(secret, phone),
  searchKeys: searchKeys(secret, name, phone),
});
