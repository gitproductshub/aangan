'use client';

import { createContext, useContext } from 'react';
import type { AccountRole, AccountStatus } from '../../lib/panel-nav';

export interface Member {
  id: string;
  fullName: string;
  email: string;
  role: AccountRole;
  status: AccountStatus;
  sessionKind: 'remembered' | 'browser' | 'admin';
  demo: { daysLeft: number; totalDays: number } | null;
  /** Suspended for some days: when it opens by itself; null = no end, or not suspended. */
  suspendedUntil?: string | null;
  /** Records on one page of a list (V5-35). */
  rowsPerPage?: number;
  /** What a staff member may do (keys of STAFF_RIGHTS); empty for everybody else. */
  rights?: string[];
  /** "Switch panel" (Phase 2.9): Super Admin is working as this test account. */
  test?: boolean;
}

const Ctx = createContext<Member | null>(null);
export const MemberProvider = Ctx.Provider;

/** The logged-in member (only inside the panel gate, which sends logged-out visitors to the login screen). */
export function useMember(): Member {
  const member = useContext(Ctx);
  if (!member) throw new Error('useMember outside the panel');
  return member;
}
