'use client';

import { createContext, useContext } from 'react';
import { type AgreementKindName, STAFF_DAYS } from '@aangan/validation';
import { lookOfPage, type OffList } from '../../lib/features';
import type { AccountRole, AccountStatus } from '../../lib/panel-nav';

type TeamPlace = 'MANAGER' | 'SALES' | 'OUT';
export interface Member {
  id: string;
  fullName: string;
  email: string;
  role: AccountRole;
  status: AccountStatus;
  sessionKind: 'remembered' | 'browser' | 'admin';
  demo: { daysLeft: number; totalDays: number } | null;
  /** His plan ends in so many days, and nothing is bought for after it; only in its last three (Phase 11.8). */
  planDaysLeft?: number;
  /** Suspended for some days: when it opens by itself; null = no end, or not suspended. */
  suspendedUntil?: string | null;
  /** Records on one page of a list (V5-35). */
  rowsPerPage?: number;
  /** What a staff member may do (keys of STAFF_RIGHTS); empty for everybody else. */
  rights?: string[];
  /** Of the team of a builder's company (Phase 6.4), and which one; OUT = in none now. Not there for anybody else, also not for the owner. */
  team?: { role: TeamPlace; company: string | null };
  /** "Switch panel" (Phase 2.9): Super Admin is working as this test account. */
  test?: boolean;
  /** "Aangan's own property" (Phase 10.9): Super Admin is working as Aangan. */
  house?: boolean;
  /** What Super Admin switched off for him and on the website (Phase 10.5), and what stands there instead. */
  off?: OffList;
  /** "View as user" (Phase 9.6): somebody of the staff looks at this member's screens, until then. */
  look?: { until: string; private?: true };
  /** Kinds of agreement of which no new one can be made (Phase 10.8). */
  noNew?: AgreementKindName[];
  /** Staff: how many free days, or days on hold, he may give at most, when that is not 7 (Phase 10.10). */
  staffDays?: number;
}

/** Sales looks at the projects of the company and changes nothing (the server says the same). */
export const onlyLooks = (member: Member) => member.team?.role === 'SALES';

/** 1, 2, 3 ...: the days that staff may give a member, or put him on hold for. */
export const useStaffDays = (): number[] => Array.from({ length: useMember().staffDays ?? STAFF_DAYS }, (_, i) => i + 1);

const Ctx = createContext<Member | null>(null);
export const MemberProvider = Ctx.Provider;

/** The logged-in member (only inside the panel gate, which sends logged-out visitors to the login screen). */
export function useMember(): Member {
  const member = useContext(Ctx);
  if (!member) throw new Error('useMember outside the panel');
  return member;
}

/** This page is switched off for him (Phase 10.5): what comes from it is not asked for and not waited for. */
export const usePageOff = (page: string): boolean => lookOfPage(useMember().off, page) !== null;
