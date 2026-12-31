import type { Metadata } from 'next';
import { isClosed, pageMeta, readEvents } from '../../../lib/site.server';
import { EventsScreen } from '../_site/EventsScreen';
import { eventsAsk, readEventsAddress } from '../_site/site-links';
import { SiteClosed } from '../_site/SiteClosed';

export const generateMetadata = (): Promise<Metadata> => pageMeta('events', '/events');

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await isClosed('siteEvents')) return <SiteClosed />;
  const { kind, at } = readEventsAddress(await searchParams);
  return <EventsScreen key={`${kind} ${at.after ?? at.before}`} kind={kind} at={at} initial={await readEvents(eventsAsk(kind, at))} />;
}
