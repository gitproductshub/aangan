import type { StaffRight, StaffScope } from '@aangan/validation';
import type { AccountRole, AccountStatus } from '../../../lib/panel-nav';
import type { MemberRole } from './member-types';

/** Answers of apps/api/src/admin/control.controller.ts. */
export interface SecuritySettings {
  twoFactor: Record<MemberRole, boolean>;
  /** Customer: devices in all. The others: so many phones and so many computers. */
  devices: Record<MemberRole, number>;
}
export interface AuditPerson {
  id: string;
  fullName: string;
  role: AccountRole;
}
type FactKind = 'state' | 'days' | 'twoFactor' | 'devices' | 'demoOn' | 'demoStart' | 'demoDays' | 'loginDays' | 'provider' | 'version' | 'uses' | 'members' | 'staffRole' | 'scope' | 'rightOn' | 'rightOff';
export interface AuditFact {
  what: FactKind;
  role: string | null;
  from: string | null;
  to: string | null;
}
export interface AuditRow {
  id: string;
  at: string;
  action: string;
  /** null = the server by itself. */
  by: AuditPerson | null;
  /** Whose account it was, when somebody else changed it. */
  on: AuditPerson | null;
  reason: string | null;
  facts: AuditFact[];
}
export interface TeamRow {
  id: string;
  fullName: string;
  email: string;
  open: boolean;
  twoFactorOn: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  me: boolean;
  /** Staff: the staff role; null for a Super Admin. */
  roleId: string | null;
}
export interface StaffRole {
  id: string;
  /** A role of the PDF: its name comes from the language file and stays. */
  key: string | null;
  name: string;
  scope: StaffScope;
  rights: StaffRight[];
  people: number;
}
export interface PhoneChangeRow {
  id: string;
  fullName: string;
  role: AccountRole;
  status: AccountStatus;
  city: string | null;
  oldPhone: string;
  newPhone: string;
  askedAt: string;
  otherAccount: boolean;
  /** null = still open. */
  approved: boolean | null;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
}
