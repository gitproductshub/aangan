import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { eventWhen } from '../../../../lib/event-when';
import { getPreferences } from '../../../../lib/preferences.server';
import { isClosed, readEvent, siteOrigin } from '../../../../lib/site.server';
import { siteLook } from '../../../../lib/texts.server';
import { nameIn } from '../../../app/_property/property-types';
import { EventScreen } from '../../_site/EventScreen';
import { SiteClosed } from '../../_site/SiteClosed';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link: what it is, when, where, and its photo. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [event, { locale }, { siteName, picture }] = [await readEvent(id), await getPreferences(), await siteLook()];
  if (!event || event === 'gone') return { title: `${siteName}: Event` };
  const title = nameIn(event.title, locale);
  const description = [eventWhen(event), event.place, event.city && nameIn(event.city, locale), event.by].filter(Boolean).join(' · ');
  const url = `/events/${id}`;
  const images = event.photo ? [{ url: `/api/v1/site/events/${id}/photo`, width: 1200, height: 630 }] : [picture];
  return { metadataBase: new URL(await siteOrigin()), title: `${title} | ${siteName}`, description, alternates: { canonical: url }, openGraph: { type: 'website', siteName, url, title, description, images } };
}

export default async function EventPage({ params }: Props) {
  if (await isClosed('siteEvents')) return <SiteClosed />;
  const { id } = await params;
  const event = await readEvent(id);
  if (event === 'gone') notFound();
  return <EventScreen key={id} id={id} initial={event} />;
}
