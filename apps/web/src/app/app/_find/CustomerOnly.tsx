'use client';

import type { ReactNode } from 'react';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/** A page of the customer, or (`broker`) also of a broker, (`builder`) also of the owner of a builder's company, (`vendor`) also of a vendor; `only`: of this role alone (`heads`: of a builder's company the owner, or also a manager); `admin`: what Super Admin has at the same address; the other roles in their own Parts: everybody else goes Home. The API checks again. */
export function CustomerOnly({ broker = false, builder = false, vendor = false, only, heads, admin, children }: { broker?: boolean; builder?: boolean; vendor?: boolean; only?: 'BROKER' | 'BUILDER'; heads?: 'OWNER' | 'MANAGER'; admin?: ReactNode; children: ReactNode }) {
  const { role, team } = useMember();
  if (role === 'SUPER_ADMIN' && admin) return admin;
  if (heads && team && team.role !== heads) return <PanelSection section="find" />;
  return (only ? role === only : role === 'CUSTOMER' || (broker && role === 'BROKER') || (builder && role === 'BUILDER' && !team) || (vendor && role === 'VENDOR')) ? children : <PanelSection section="find" />;
}
