import type { Metadata } from 'next';
import { pageMeta, readFound } from '../../../lib/site.server';
import { ListScreen } from '../_site/ListScreen';
import { foundPath, readSearch } from '../_site/site-links';

export const generateMetadata = (): Promise<Metadata> => pageMeta('properties', '/properties');

/** Search and list (Phase 4.2). "Near me" is only known in the browser: until then the newest ones stand there. */
export default async function PropertiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { search, at } = readSearch(await searchParams);
  return <ListScreen search={search} at={at} initial={await readFound(foundPath(search, search.near ? {} : at))} />;
}
