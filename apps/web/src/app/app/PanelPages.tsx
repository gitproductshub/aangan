'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { usePreferences } from '../../components/PreferencesProvider';
import { isSectionOf } from '../../lib/panel-nav';
import { SearchLink } from './_admin/SearchLink';
import { useMember } from './member-context';

/** Home of the panel. The role's real screens are added part by part (Parts 2-10); until then a clear ready screen. */
export function PanelHome() {
  const t = usePreferences().messages.panel;
  const { role } = useMember();
  const ready = <EmptyState title={t.homeTitle} sub={t.homeSub} />;
  if (role !== 'SUPER_ADMIN') return ready;
  return (
    <>
      <SearchLink />
      {ready}
    </>
  );
}

/** A menu page that is not built yet: "Coming soon" (never a 404). A page that is not in this role's menu goes Home. */
export function PanelSection({ section }: { section: string }) {
  const t = usePreferences().messages.panel;
  const member = useMember();
  const router = useRouter();
  const known = isSectionOf(member.role, section);

  useEffect(() => {
    if (!known) router.replace('/app');
  }, [known, router]);

  if (!known) return null;
  return (
    <EmptyState
      title={t.soonTitle}
      sub={t.soonSub}
      action={
        <Link href="/app">
          <Button variant="primary" size="md" tabIndex={-1}>
            {t.soonBack}
          </Button>
        </Link>
      }
    />
  );
}
