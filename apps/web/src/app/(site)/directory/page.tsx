import type { Metadata } from 'next';
import { DirectoryScreen } from '../_site/DirectoryScreen';

/** Nothing to find there yet: not for Google. */
export const metadata: Metadata = { title: 'Aangan: Directory', robots: { index: false } };

export default function DirectoryPage() {
  return <DirectoryScreen />;
}
