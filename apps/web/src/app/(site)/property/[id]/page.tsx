import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '../../../../i18n/config';
import { priceText, rupees } from '../../../../lib/money';
import { getPreferences } from '../../../../lib/preferences.server';
import { readTexts, siteLook } from '../../../../lib/texts.server';
import { loggedIn, readProperty, siteOrigin } from '../../../../lib/site.server';
import { headOf, placeOf, sizeText } from '../../../app/_property/property-types';
import { PropertyScreen } from '../../_site/PropertyScreen';
import type { SiteProperty } from '../../_site/site-types';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link: what it is, the price, the place and its photo. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [listing, { locale }] = [await readProperty(id), await getPreferences()];
  const { siteName } = await siteLook();
  if (!listing || listing === 'gone') return { title: `${siteName}: Property` };
  const messages = await readTexts(locale);
  const { site: t, property } = messages;
  const price = listing.price && (listing.purpose === 'RENT' ? fill(t.aMonth, { p: rupees(listing.price) }) : priceText(listing.price, t.money));
  const title = [headOf(listing, messages, locale), listing.sold ? property.status.SOLD : price].filter(Boolean).join(' · ');
  const description = [listing.purpose === 'RENT' ? t.forRent : t.forSale, listing.size && sizeText(listing.size, listing.unit, property), placeOf(listing, locale)].filter(Boolean).join(' · ');
  const images = listing.cover ? [{ url: `/api/v1/site/properties/${id}/photo`, width: 1200, height: 630 }] : [];
  return {
    metadataBase: new URL(await siteOrigin()),
    title: `${title} | ${siteName}`,
    description,
    alternates: { canonical: `/property/${id}` },
    openGraph: { type: 'website', siteName, url: `/property/${id}`, title, description, images },
  };
}

/** The same facts once more as Google reads them (schema.org, Phase 4.6): only what stands on the page. It is data, it never runs. */
async function ForGoogle({ listing }: { listing: SiteProperty }) {
  const [origin, { locale }] = [await siteOrigin(), await getPreferences()];
  const url = `${origin}/property/${listing.id}`;
  const facts = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: headOf(listing, await readTexts(locale), locale),
    url,
    ...(listing.description && { description: listing.description }),
    ...(listing.cover && { image: `${origin}/api/v1/site/properties/${listing.id}/photo` }),
    about: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: listing.city?.en, addressCountry: 'IN' } },
    ...(listing.price && {
      offers: {
        '@type': 'Offer',
        price: listing.price,
        priceCurrency: 'INR',
        availability: `https://schema.org/${listing.sold ? 'SoldOut' : 'InStock'}`,
        businessFunction: `http://purl.org/goodrelations/v1#${listing.purpose === 'RENT' ? 'LeaseOut' : 'Sell'}`,
      },
    }),
  };
  return <script type="application/ld+json">{JSON.stringify(facts)}</script>;
}

/** The page of one property (Phase 4.4): open to everybody, also from a link that was sent around. */
export default async function PropertyPage({ params }: Props) {
  const { id } = await params;
  const [listing, known] = [await readProperty(id), await loggedIn()];
  if (listing === 'gone') notFound();
  return (
    <>
      {listing ? <ForGoogle listing={listing} /> : null}
      <PropertyScreen key={id} id={id} initial={listing} loggedIn={known} />
    </>
  );
}
