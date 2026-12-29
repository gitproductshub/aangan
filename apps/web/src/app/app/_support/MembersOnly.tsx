'use client';

import type { ReactNode } from 'react';
import type { AccountRole } from '../../../lib/panel-nav';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/** Support is for every member; Super Admin and staff are the other side of it. */
export const asksSupport = (role: AccountRole) => role !== 'SUPER_ADMIN' && role !== 'STAFF';

/** A page of every member, also of somebody in the team of a company. The API checks again. */
export function MembersOnly({ children }: { children: ReactNode }) {
  return asksSupport(useMember().role) ? children : <PanelSection section="find" />;
}
