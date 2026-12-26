'use client';

import { useRouter } from 'next/navigation';
import { useMessages } from '../../../components/PreferencesProvider';
import { ControlTabs } from '../_admin/ControlTable';

const PAGE = { deals: '/app/deals', money: '/app/deals/commission', count: '/app/deals/calculator' } as const;
type Tab = keyof typeof PAGE;

/** Deals, the commission of them, and the calculator (P4 "Lead aur deal"). */
export function DealTabs({ value }: { value: Tab }) {
  const t = useMessages().deal;
  const router = useRouter();
  return <ControlTabs label={t.which} options={(Object.keys(PAGE) as Tab[]).map((tab) => ({ value: tab, label: t.tabs[tab] }))} value={value} onChange={(next: Tab) => next !== value && router.push(PAGE[next])} />;
}
