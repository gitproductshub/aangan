import type { Metadata } from 'next';
import { pageMeta, readTowns } from '../../../lib/site.server';
import { readTown, townsPath } from '../_site/site-links';
import { TownScreen } from '../_site/TownScreen';

export const generateMetadata = (): Promise<Metadata> => pageMeta('projects', '/projects');

export default async function TownPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { type, at } = readTown(await searchParams);
  return <TownScreen key={`${type} ${at.after ?? at.before}`} type={type} at={at} initial={await readTowns(townsPath(type, at))} />;
}
