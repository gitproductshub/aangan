'use client';

import type { ReactNode } from 'react';
import type { StaffRight } from '@aangan/validation';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/**
 * Super Admin's screen; staff (their Members page comes in Part 9) and others see the normal menu page. `right`: staff whose
 * role has it may open it too; `staff`: they get a page of their own. The API checks again.
 */
export function AdminOnly({ section, right, staff, children }: { section: string; right?: StaffRight; staff?: ReactNode; children: ReactNode }) {
  const { role, rights } = useMember();
  if (role === 'SUPER_ADMIN') return children;
  return right !== undefined && rights?.includes(right) ? (staff ?? children) : <PanelSection section={section} />;
}
