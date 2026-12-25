import type { Metadata } from 'next';
import { DirectoryScreen } from '../_site/DirectoryScreen';

export const metadata: Metadata = { title: 'Aangan: Directory' };

export default function DirectoryPage() {
  return <DirectoryScreen />;
}
