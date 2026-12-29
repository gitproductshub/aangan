import { FOLLOW_LISTS } from '@aangan/validation';
import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { FollowScreen } from '../_care/FollowScreen';

/** `?list=ENDING`: the list a line on Home asks for. */
export default async function FollowUpPage({ searchParams }: { searchParams: Query }) {
  const asked = one((await searchParams).list);
  const start = FOLLOW_LISTS.find((list) => list === asked);
  return (
    <AdminOnly section="members" right="outreach.work">
      <FollowScreen key={start} start={start} />
    </AdminOnly>
  );
}
