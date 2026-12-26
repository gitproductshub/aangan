import type { Metadata } from 'next';
import { loggedIn, pageMeta } from '../../../lib/site.server';
import { ExploreScreen } from '../_site/ExploreScreen';

export const generateMetadata = (): Promise<Metadata> => pageMeta('explore', '/explore');

export default async function ExplorePage() {
  return <ExploreScreen loggedIn={await loggedIn()} />;
}
