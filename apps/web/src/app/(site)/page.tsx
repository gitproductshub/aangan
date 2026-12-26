import type { Metadata } from 'next';
import { pageMeta, readHome } from '../../lib/site.server';
import { HomeScreen } from './_site/HomeScreen';

export const generateMetadata = (): Promise<Metadata> => pageMeta('home', '/');

export default async function HomePage() {
  return <HomeScreen initial={await readHome()} />;
}
