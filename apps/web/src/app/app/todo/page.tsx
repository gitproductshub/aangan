import { isDay } from '@aangan/validation';
import { one, oneOf, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { TODO_KINDS } from '../_admin/dashboard-types';
import { TodoScreen } from '../_admin/TodoScreen';

/** `?day=2026-12-24` (and `&kind=`): only the work of that day (calendar on Home). */
export default async function TodoPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const day = one(query.day);
  return (
    <AdminOnly section="todo">
      <TodoScreen day={isDay(day) ? day : null} kind={oneOf(query.kind, TODO_KINDS)} />
    </AdminOnly>
  );
}
