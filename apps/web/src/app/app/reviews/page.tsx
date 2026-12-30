import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { ReviewsScreen } from '../_reviews/ReviewsScreen';

/** `open`: this one's card (a line of the to-do list). */
export default async function ReviewsPage({ searchParams }: { searchParams: Query }) {
  const { open } = await searchParams;
  return (
    <AdminOnly section="reviews">
      <ReviewsScreen key={one(open) ?? ''} open={one(open)} />
    </AdminOnly>
  );
}
