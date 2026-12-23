'use client';

import type { ReactNode } from 'react';
import type { StaffRight } from '@aangan/validation';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/**
 * Super Admin's screen; staff (their Members page comes in Part 9) and others see the normal menu page. `right`: staff whose
 * role has it may open it too. The API checks again.
 */
export function AdminOnly({ section, right, children }: { section: string; right?: StaffRight; children: ReactNode }) {
  const { role, rights } = useMember();
  return role === 'SUPER_ADMIN' || (right !== undefined && rights?.includes(right)) ? children : <PanelSection section={section} />;
}
