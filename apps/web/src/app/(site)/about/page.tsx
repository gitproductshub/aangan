import type { Metadata } from 'next';
import { readContact } from '../../../lib/site.server';
import { AboutScreen } from '../_site/AboutScreen';

export const metadata: Metadata = { title: 'About Aangan' };

export default async function AboutPage() {
  return <AboutScreen contact={await readContact()} />;
}
