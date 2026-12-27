'use client';

import { ReportsScreen } from '../_board/ReportsScreen';
import { CustomerOnly } from '../_find/CustomerOnly';
import { useMember } from '../member-context';
import { DeveloperReport } from '../_developer/DeveloperReport';
import { CompanyReport } from './CompanyReport';

/** "Reports": of a broker his own year, of a builder's company that of the company (not for Sales), of a developer his own with his money (Phase 7.9). */
export function ReportsPageOf() {
  if (useMember().role === 'DEVELOPER') return <DeveloperReport />;
  return useMember().role === 'BUILDER' ? (
    <CustomerOnly only="BUILDER" heads="MANAGER">
      <CompanyReport />
    </CustomerOnly>
  ) : (
    <CustomerOnly only="BROKER">
      <ReportsScreen />
    </CustomerOnly>
  );
}
