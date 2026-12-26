import type { Metadata } from 'next';
import { pageMeta, readContact } from '../../../lib/site.server';
import { AboutScreen } from '../_site/AboutScreen';

export const generateMetadata = (): Promise<Metadata> => pageMeta('about', '/about');

export default async function AboutPage() {
  return <AboutScreen contact={await readContact()} />;
}
