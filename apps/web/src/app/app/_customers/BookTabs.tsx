'use client';

import { useRouter } from 'next/navigation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { ControlTabs } from '../_admin/ControlTable';
import { useEnquiryNumbers } from '../_enquiry/useEnquiryNumbers';

const PAGE = { mine: '/app/customers', asked: '/app/enquiries' } as const;

/** Both sides of a broker's work with buyers: the ones he wrote down, and who asked on Aangan. */
export function BookTabs({ value }: { value: keyof typeof PAGE }) {
  const t = usePreferences().messages.book;
  const router = useRouter();
  const asked = useEnquiryNumbers(true)?.in ?? 0;
  return (
    <ControlTabs
      label={t.which}
      options={[
        { value: 'mine', label: t.mineTab },
        { value: 'asked', label: asked > 0 ? `${t.askedTab} (${asked})` : t.askedTab },
      ]}
      value={value}
      onChange={(next: keyof typeof PAGE) => next !== value && router.push(PAGE[next])}
    />
  );
}
