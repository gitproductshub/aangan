import type { EnquiryState, InvestAsk, LandAsk, PartnerKind } from '@aangan/validation';
import type { AccountRole } from '../../../lib/panel-nav';
import type { Messages } from '../../../i18n/en';
import { priceText } from '../../../lib/money';
import { sizeText } from '../_property/property-types';

type Details = InvestAsk | LandAsk;
/** Answers of GET /partners... and /developer/partners... (apps/api/src/developer/partners.service.ts). */
export interface PartnerPage {
  company: string;
  project: string | null;
  own: boolean;
  asked: { at: string; details: Details } | null;
}
export interface MyAsk {
  id: string;
  kind: PartnerKind;
  at: string;
  details: Details;
  companyId: string;
  projectId: string | null;
  company: string | null;
  project: string | null;
}
export interface PartnerLine {
  id: string;
  kind: PartnerKind;
  at: string;
  /** null = the account of who asked is closed. */
  name: string | null;
  role: AccountRole;
  city: string | null;
  project: { id: string; name: string | null } | null;
  details: Details;
  status: EnquiryState;
  fresh: boolean;
}
export interface PartnerFull extends PartnerLine {
  phone: string | null;
  note: string | null;
}
/** "₹25 lakh", or "6 Vigha, Khamdhrol"; null = nothing said. */
export const detailsText = (d: Details, m: Messages): string | null => ('place' in d ? [d.size === null ? null : sizeText(d.size, d.unit, m.property), d.place].filter(Boolean).join(', ') : d.amount === null ? null : priceText(d.amount, m.site.money));
