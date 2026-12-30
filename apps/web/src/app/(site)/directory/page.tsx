import type { Metadata } from 'next';
import { isClosed, pageMeta, readPeople } from '../../../lib/site.server';
import { DirectoryScreen } from '../_site/DirectoryScreen';
import { peoplePath, readDirectory } from '../_site/site-links';
import { SiteClosed } from '../_site/SiteClosed';

export const generateMetadata = (): Promise<Metadata> => pageMeta('directory', '/directory');

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await isClosed('siteDirectory')) return <SiteClosed />;
  const { tab, at, filter } = readDirectory(await searchParams);
  return <DirectoryScreen key={`${tab} ${filter.kind} ${filter.city} ${at.after ?? at.before}`} tab={tab} at={at} filter={filter} initial={await readPeople(peoplePath(tab, at, filter))} />;
}
