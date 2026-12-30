import type { Metadata } from 'next';
import type { HomeSetupData } from '../../../components/vendor/setup-picks';
import { isClosed, pageMeta, readSetup } from '../../../lib/site.server';
import { HomeSetupScreen } from '../_site/HomeSetupScreen';
import { readSearch } from '../_site/site-links';
import { SiteClosed } from '../_site/SiteClosed';

export const generateMetadata = (): Promise<Metadata> => pageMeta('homeSetup', '/home-setup');

/** The Home Setup Package on the website (P6; Phase 8.6). */
export default async function HomeSetupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await isClosed('siteHomeSetup')) return <SiteClosed />;
  const { city } = readSearch(await searchParams).search;
  const initial: HomeSetupData | null = await readSetup(city);
  return <HomeSetupScreen key={city} city={city} initial={initial} />;
}
