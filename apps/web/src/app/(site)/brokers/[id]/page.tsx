import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { brokerFacts } from '../../../../components/broker/broker-text';
import { fill } from '../../../../i18n/config';
import { getPreferences } from '../../../../lib/preferences.server';
import { readTexts, siteLook } from '../../../../lib/texts.server';
import { isClosed, loggedIn, readBroker, siteOrigin } from '../../../../lib/site.server';
import { BrokerScreen } from '../../_site/BrokerScreen';
import { SiteClosed } from '../../_site/SiteClosed';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [broker, { locale }] = [await readBroker(id), await getPreferences()];
  const { siteName, picture } = await siteLook();
  if (!broker || broker === 'gone') return { title: `${siteName}: Broker` };
  const t = (await readTexts(locale)).site.brokers;
  const title = `${broker.city ? fill(t.title, { n: broker.name, c: broker.city }) : broker.name} | ${siteName}`;
  const description = [broker.office, brokerFacts(broker, t)].filter(Boolean).join(' · ');
  const url = `/brokers/${id}`;
  return { metadataBase: new URL(await siteOrigin()), title, description, alternates: { canonical: url }, openGraph: { type: 'profile', siteName, url, title, description, images: [picture] } };
}

/** The public page of one broker (P4 Profile, V3-6; Phase 5.1). */
export default async function BrokerPage({ params }: Props) {
  if (await isClosed('siteDirectory')) return <SiteClosed />;
  const { id } = await params;
  const [broker, known] = [await readBroker(id), await loggedIn()];
  if (broker === 'gone') notFound();
  return <BrokerScreen key={id} id={id} initial={broker} loggedIn={known} />;
}
