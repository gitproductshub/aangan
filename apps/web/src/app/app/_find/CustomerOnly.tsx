'use client';

import type { ReactNode } from 'react';
import { useMember } from '../member-context';
import { PanelSection } from '../PanelPages';

/** Finding a property is the customer's (other roles in their own Parts): everybody else goes Home. The API checks again. */
export function CustomerOnly({ children }: { children: ReactNode }) {
  return useMember().role === 'CUSTOMER' ? children : <PanelSection section="find" />;
}
