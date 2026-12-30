'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ComponentProps, useEffect } from 'react';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { usePreferences } from '../../components/PreferencesProvider';
import { LISTING_RIGHTS } from '../../lib/panel-menu';
import { isSectionOf } from '../../lib/panel-nav';
import { BrokerHome } from './_agreement/BrokerHome';
import { Dashboard } from './_admin/Dashboard';
import { ListingScreen } from './_admin/ListingScreen';
import { AdminProject } from './_admin/ProjectOne';
import { AdminProjects } from './_admin/ProjectsScreen';
import { BuilderHome } from './_builder/BuilderHome';
import { CustomerHome } from './_customer/CustomerHome';
import { DeveloperHome } from './_developer/DeveloperHome';
import { EnquiriesScreen } from './_enquiry/EnquiriesScreen';
import { EnquiryPage } from './_enquiry/EnquiryPage';
import { LeadPage } from './_leads/LeadPage';
import { DeveloperEnquiries, ENQUIRIES_OF } from './_partner/DeveloperEnquiries';
import { LeadsScreen } from './_leads/LeadsScreen';
import { OwnList } from './_own/OwnList';
import { ProjectScreen } from './_projects/ProjectScreen';
import { ProjectsScreen } from './_projects/ProjectsScreen';
import { MyProperty } from './_property/MyProperty';
import { PropertyScreen } from './_property/PropertyScreen';
import { StaffHome } from './_staff/StaffHome';
import { VendorHome } from './_vendor/VendorHome';
import { useMember } from './member-context';

/** Home of the panel: Super Admin's dashboard, the customer's BUY / SELL / RENT; each other role its own Home. */
export function PanelHome() {
  const { role, house } = useMember();
  if (role === 'SUPER_ADMIN') return <Dashboard />;
  if (house) return <OwnList />;
  if (role === 'CUSTOMER') return <CustomerHome />;
  if (role === 'BROKER') return <BrokerHome />;
  if (role === 'BUILDER') return <BuilderHome />;
  if (role === 'DEVELOPER') return <DeveloperHome />;
  if (role === 'VENDOR') return <VendorHome />;
  return <StaffHome />;
}

/** One property: Super Admin and staff decide about it or help with it, a member has his own. */
export function PropertyPageOf({ id }: { id: string }) {
  const { role, rights } = useMember();
  if (role === 'STAFF' && !LISTING_RIGHTS.some((right) => rights?.includes(right))) return <PanelSection section="listings" />;
  return role === 'SUPER_ADMIN' || role === 'STAFF' ? <ListingScreen id={id} /> : <PropertyScreen id={id} />;
}

/** Projects: a builder's or a developer's own (Phase 6.2, 7.3), and all of them for Super Admin. */
export function ProjectsPageOf({ units, ...start }: ComponentProps<typeof AdminProjects> & { units: boolean }) {
  const { role } = useMember();
  return role === 'SUPER_ADMIN' ? <AdminProjects {...start} /> : role === 'BUILDER' || role === 'DEVELOPER' ? <ProjectsScreen units={units && role === 'BUILDER'} /> : <PanelSection section="projects" />;
}
export function ProjectPageOf({ id }: { id: string }) {
  const { role } = useMember();
  return role === 'SUPER_ADMIN' ? <AdminProject id={id} /> : role === 'BUILDER' || role === 'DEVELOPER' ? <ProjectScreen id={id} /> : <PanelSection section="projects" />;
}

/** Enquiries: the customer's, and a broker's about the properties that owners gave him (Phase 3.9); a builder's team has the customers of the company (Phase 6.5), a developer who asked about his projects (Phase 7.3), a vendor who asked his shop (Phase 8.3); the other roles in their own Parts, until then "Coming soon". */
export function EnquiriesPageOf({ property, asked, forVisit, free, of }: { property: string | null; asked: boolean; forVisit: boolean; free: boolean; of: string | undefined }) {
  const { role } = useMember();
  if (role === 'DEVELOPER') return <DeveloperEnquiries of={ENQUIRIES_OF.find((x) => x === of) ?? 'buyers'} forVisit={forVisit} property={property} />;
  if (role === 'BUILDER') return <LeadsScreen key={`${forVisit} ${free}`} forVisit={forVisit} free={free} />;
  return role === 'CUSTOMER' || role === 'BROKER' || role === 'VENDOR' ? <EnquiriesScreen key={property} property={property} asked={asked && role === 'CUSTOMER'} /> : <PanelSection section="enquiries" />;
}

export function EnquiryPageOf({ id, plan }: { id: string; plan: boolean }) {
  const { role } = useMember();
  return role === 'BUILDER' || role === 'DEVELOPER' ? <LeadPage id={id} plan={plan} /> : role === 'CUSTOMER' || role === 'BROKER' || role === 'VENDOR' ? <EnquiryPage id={id} /> : <PanelSection section="enquiries" />;
}

/** A menu page that is not built yet: "Coming soon" (never a 404). A page that is not in this role's menu goes Home. */
export function PanelSection({ section }: { section: string }) {
  const t = usePreferences().messages.panel;
  const member = useMember();
  const router = useRouter();
  /** "My property"; a developer has it as "Land for sale", from Home (Phase 7.8). */
  const sells = section === 'listings' && ['CUSTOMER', 'BROKER', 'DEVELOPER'].includes(member.role);
  const known = sells || isSectionOf(member.role, section);

  useEffect(() => {
    if (!known) router.replace('/app');
  }, [known, router]);

  if (!known) return null;
  if (sells) return member.house ? <OwnList /> : <MyProperty />;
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
