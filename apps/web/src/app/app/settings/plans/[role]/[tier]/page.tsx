import { PLAN_ROLES, PLAN_TIERS } from '@aangan/validation';
import { redirect } from 'next/navigation';
import { AdminOnly } from '../../../../_admin/AdminOnly';
import { PlanEdit } from '../../../../_admin/PlanEdit';

/** /app/settings/plans/broker/premium */
export default async function PlanPage({ params }: { params: Promise<{ role: string; tier: string }> }) {
  const { role, tier } = await params;
  const [of, one] = [PLAN_ROLES.find((r) => r.toLowerCase() === role), PLAN_TIERS.find((p) => p.toLowerCase() === tier)];
  if (!of || !one) redirect('/app/settings/plans');
  return (
    <AdminOnly section="settings">
      <PlanEdit role={of} tier={one} />
    </AdminOnly>
  );
}
