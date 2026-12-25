import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { fill } from '../../../../i18n/config';
import { MESSAGES } from '../../../../i18n/messages';
import { priceText, rupees } from '../../../../lib/money';
import { getPreferences } from '../../../../lib/preferences.server';
import { loggedIn, readProperty } from '../../../../lib/site.server';
import { placeOf, sizeText } from '../../../app/_property/property-types';
import { PropertyScreen } from '../../_site/PropertyScreen';
import { headOf } from '../../_site/site-links';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link: what it is, the price, the place and its photo. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [listing, { locale }, asked] = [await readProperty(id), await getPreferences(), await headers()];
  if (!listing || listing === 'gone') return { title: 'Aangan: Property' };
  const messages = MESSAGES[locale];
  const { site: t, property } = messages;
  const price = listing.price && (listing.purpose === 'RENT' ? fill(t.aMonth, { p: rupees(listing.price) }) : priceText(listing.price, t.money));
  const title = [headOf(listing, messages, locale), listing.sold ? property.status.SOLD : price].filter(Boolean).join(' · ');
  const description = [listing.purpose === 'RENT' ? t.forRent : t.forSale, listing.size && sizeText(listing.size, listing.unit, property), placeOf(listing, locale)].filter(Boolean).join(' · ');
  const images = listing.cover ? [{ url: `/api/v1/site/properties/${id}/photo`, width: 1200, height: 630 }] : [];
  const host = asked.get('x-forwarded-host') ?? asked.get('host');
  return {
    metadataBase: host ? new URL(`${asked.get('x-forwarded-proto')?.split(',')[0] ?? 'https'}://${host}`) : null,
    title: `${title} | Aangan`,
    description,
    alternates: { canonical: `/property/${id}` },
    openGraph: { type: 'website', siteName: 'Aangan', url: `/property/${id}`, title, description, images },
  };
}

/** The page of one property (Phase 4.4): open to everybody, also from a link that was sent around. */
export default async function PropertyPage({ params }: Props) {
  const { id } = await params;
  const [listing, known] = [await readProperty(id), await loggedIn()];
  if (listing === 'gone') notFound();
  return <PropertyScreen key={id} id={id} initial={listing} loggedIn={known} />;
}
