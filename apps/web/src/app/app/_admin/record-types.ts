import type { AccountRole } from '../../../lib/panel-nav';
import type { Deal } from '../_sales/sales-types';
import type { AgreementLine, AgreementRecord } from '../_agreement/agreement-types';

/** Answers of /admin/agreements (apps/api/src/agreements/admin-agreements.service.ts), as the one who sent it reads them: `other` was asked. */
export const STANDS = ['waiting', 'active', 'old'] as const;
export type Stand = (typeof STANDS)[number];
export type RecordNumbers = Record<Stand, number> & { total: number };
export interface RecordLine extends AgreementLine {
  from: string;
}
export interface RecordPerson {
  id: string;
  fullName: string;
  role: AccountRole;
  city: string | null;
  email: string;
  phone: string | null;
  closed: boolean;
}
export interface RecordFull extends AgreementRecord {
  from: RecordPerson;
  to: RecordPerson;
  /** null = no property: what a customer looks for. */
  listing: { id: string; there: boolean; deletedAt: string | null; address: string | null } | null;
  /** Of PROJECT. */
  project: RecordFull['listing'];
  /** Units sold by it, and the commission as both wrote it down. */
  deals: Deal[];
  test: boolean;
}
