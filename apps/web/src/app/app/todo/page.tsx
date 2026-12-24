import { AdminOnly } from '../_admin/AdminOnly';
import { TodoScreen } from '../_admin/TodoScreen';

export default function TodoPage() {
  return (
    <AdminOnly section="todo">
      <TodoScreen />
    </AdminOnly>
  );
}
