'use client';

import type { ReactNode } from 'react';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/** Super Admin's screen; staff (their Members page comes in Part 9) and others see the normal menu page. The API checks again. */
export function AdminOnly({ section, children }: { section: string; children: ReactNode }) {
  return useMember().role === 'SUPER_ADMIN' ? children : <PanelSection section={section} />;
}
