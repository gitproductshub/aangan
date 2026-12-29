'use client';

import type { ReactNode } from 'react';
import { useMember } from '../member-context';

/** An address that members and staff share, with a page of its own for each. */
export const StaffOr = ({ staff, children }: { staff: ReactNode; children: ReactNode }) => (useMember().role === 'STAFF' ? staff : children);
