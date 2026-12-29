'use client';

import { REPORT_RIGHTS } from '../../../lib/panel-menu';
import { AdminOnly } from '../_admin/AdminOnly';
import { ReportsScreen } from '../_board/ReportsScreen';
import { SupportReport } from '../_content/SupportReport';
import { CustomerOnly } from '../_find/CustomerOnly';
import { useMember } from '../member-context';
import { DeveloperReport } from '../_developer/DeveloperReport';
import { CompanyReport } from './CompanyReport';

/** "Reports": of staff how support is doing (Phase 9.10); of a broker his own year, of a builder's company that of the company (not for Sales), of a developer his own with his money (Phase 7.9). */
export function ReportsPageOf() {
  const { role } = useMember();
  if (role === 'DEVELOPER') return <DeveloperReport />;
  if (role === 'STAFF' || role === 'SUPER_ADMIN')
    return (
      <AdminOnly section="reports" right={REPORT_RIGHTS}>
        <SupportReport />
      </AdminOnly>
    );
  return role === 'BUILDER' ? (
    <CustomerOnly only="BUILDER" heads="MANAGER">
      <CompanyReport />
    </CustomerOnly>
  ) : (
    <CustomerOnly only="BROKER">
      <ReportsScreen />
    </CustomerOnly>
  );
}
