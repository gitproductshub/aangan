'use client';

import type { ReactNode } from 'react';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/** A page of the customer, or (`broker`) also of a broker; `only`: of this role alone; `admin`: what Super Admin has at the same address; the other roles in their own Parts: everybody else goes Home. The API checks again. */
export function CustomerOnly({ broker = false, only, admin, children }: { broker?: boolean; only?: 'BROKER' | 'BUILDER'; admin?: ReactNode; children: ReactNode }) {
  const { role } = useMember();
  if (role === 'SUPER_ADMIN' && admin) return admin;
  return (only ? role === only : role === 'CUSTOMER' || (broker && role === 'BROKER')) ? children : <PanelSection section="find" />;
}
