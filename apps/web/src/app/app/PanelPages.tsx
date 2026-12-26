'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { usePreferences } from '../../components/PreferencesProvider';
import { isSectionOf } from '../../lib/panel-nav';
import { BrokerHome } from './_agreement/BrokerHome';
import { Dashboard } from './_admin/Dashboard';
import { ListingScreen } from './_admin/ListingScreen';
import { BuilderHome } from './_builder/BuilderHome';
import { CustomerHome } from './_customer/CustomerHome';
import { EnquiriesScreen } from './_enquiry/EnquiriesScreen';
import { MyProperty } from './_property/MyProperty';
import { PropertyScreen } from './_property/PropertyScreen';
import { useMember } from './member-context';

/** Home of the panel: Super Admin's dashboard, the customer's BUY / SELL / RENT; the dashboard of another role comes at the end of its Part (until then a clear ready screen). */
export function PanelHome() {
  const t = usePreferences().messages.panel;
  const { role } = useMember();
  if (role === 'SUPER_ADMIN') return <Dashboard />;
  if (role === 'CUSTOMER') return <CustomerHome />;
  if (role === 'BROKER') return <BrokerHome />;
  if (role === 'BUILDER') return <BuilderHome />;
  return <EmptyState title={t.homeTitle} sub={t.homeSub} />;
}

/** One property: Super Admin decides about it, a member has his own. */
export function PropertyPageOf({ id }: { id: string }) {
  return useMember().role === 'SUPER_ADMIN' ? <ListingScreen id={id} /> : <PropertyScreen id={id} />;
}

/** Enquiries: the customer's, and a broker's about the properties that owners gave him (Phase 3.9); the other roles in their own Parts, until then "Coming soon". */
export function EnquiriesPageOf({ property, asked }: { property: string | null; asked: boolean }) {
  const { role } = useMember();
  return role === 'CUSTOMER' || role === 'BROKER' ? <EnquiriesScreen key={property} property={property} asked={asked && role === 'CUSTOMER'} /> : <PanelSection section="enquiries" />;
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
  if (section === 'listings' && (member.role === 'CUSTOMER' || member.role === 'BROKER')) return <MyProperty />;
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
