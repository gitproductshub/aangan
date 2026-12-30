import type { Metadata } from 'next';
import { isClosed, loggedIn, pageMeta } from '../../../lib/site.server';
import { ExploreScreen } from '../_site/ExploreScreen';
import { SiteClosed } from '../_site/SiteClosed';

export const generateMetadata = (): Promise<Metadata> => pageMeta('explore', '/explore');

export default async function ExplorePage() {
  if (await isClosed('siteMap')) return <SiteClosed />;
  return <ExploreScreen loggedIn={await loggedIn()} />;
}
