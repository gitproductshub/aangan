import type { Metadata } from 'next';
import { loggedIn } from '../../../lib/site.server';
import { ExploreScreen } from '../_site/ExploreScreen';

export const metadata: Metadata = { title: 'Explore Aangan' };

export default async function ExplorePage() {
  return <ExploreScreen loggedIn={await loggedIn()} />;
}
