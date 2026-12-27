import { one, type Query } from '../../../lib/query';
import { RecordsScreen } from '../_admin/RecordsScreen';
import { AgreementsScreen } from '../_agreement/AgreementsScreen';
import { AGREEMENT_TABS } from '../_agreement/agreement-types';
import { CustomerOnly } from '../_find/CustomerOnly';

export default async function AgreementsPage({ searchParams }: { searchParams: Query }) {
  const asked = one((await searchParams).tab);
  return (
    <CustomerOnly broker builder vendor developer admin={<RecordsScreen />}>
      <AgreementsScreen start={AGREEMENT_TABS.find((tab) => tab === asked) ?? null} />
    </CustomerOnly>
  );
}
