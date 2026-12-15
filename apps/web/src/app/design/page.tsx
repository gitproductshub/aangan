import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DesignShowcase } from './DesignShowcase';

export const metadata: Metadata = {
  title: 'Aangan · Design system',
  robots: { index: false, follow: false },
};

// Component page for checking the design system (Phase 1.3). Only on development and staging, never on live.
export default function DesignPage() {
  if (process.env.APP_ENV === 'production') notFound();
  return <DesignShowcase />;
}
