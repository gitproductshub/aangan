import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '../../../../i18n/config';
import { getPreferences } from '../../../../lib/preferences.server';
import { readTexts, siteLook } from '../../../../lib/texts.server';
import { isClosed, readVendor, siteOrigin } from '../../../../lib/site.server';
import { nameIn } from '../../../app/_property/property-types';
import { VendorScreen } from '../../_site/VendorScreen';
import { SiteClosed } from '../../_site/SiteClosed';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [shop, { locale }] = [await readVendor(id), await getPreferences()];
  const { siteName, picture } = await siteLook();
  if (!shop || shop === 'gone') return { title: `${siteName}: Vendor` };
  const work = shop.categories.map((c) => nameIn(c, locale));
  const title = `${shop.city && work[0] ? fill((await readTexts(locale)).site.vendors.title, { n: shop.name, k: work[0], c: shop.city }) : shop.name} | ${siteName}`;
  const description = [...work, shop.address].filter(Boolean).join(' · ');
  const url = `/vendors/${id}`;
  return { metadataBase: new URL(await siteOrigin()), title, description, alternates: { canonical: url }, openGraph: { type: 'profile', siteName, url, title, description, images: [picture] } };
}

/** The public page of one shop (P6 Business profile; Phase 8.1). */
export default async function VendorPage({ params }: Props) {
  if (await isClosed('siteDirectory')) return <SiteClosed />;
  const { id } = await params;
  const shop = await readVendor(id);
  if (shop === 'gone') notFound();
  return <VendorScreen key={id} id={id} initial={shop} />;
}
