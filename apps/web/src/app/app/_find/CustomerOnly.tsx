'use client';

import type { ReactNode } from 'react';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/** A page of the customer, or (`broker`) also of a broker; the other roles in their own Parts: everybody else goes Home. The API checks again. */
export function CustomerOnly({ broker = false, children }: { broker?: boolean; children: ReactNode }) {
  const { role } = useMember();
  return role === 'CUSTOMER' || (broker && role === 'BROKER') ? children : <PanelSection section="find" />;
}
