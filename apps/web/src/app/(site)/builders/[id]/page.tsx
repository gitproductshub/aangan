import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '../../../../i18n/config';
import { getPreferences } from '../../../../lib/preferences.server';
import { readTexts } from '../../../../lib/texts.server';
import { isClosed, readBuilder, siteOrigin } from '../../../../lib/site.server';
import { BuilderScreen } from '../../_site/BuilderScreen';
import { SiteClosed } from '../../_site/SiteClosed';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [builder, { locale }] = [await readBuilder(id), await getPreferences()];
  if (!builder || builder === 'gone') return { title: 'Aangan: Builder' };
  const t = (await readTexts(locale)).site.builders;
  const title = `${builder.city ? fill(t.titles[builder.role], { n: builder.name, c: builder.city }) : builder.name} | Aangan`;
  const description = [fill(t.since, { y: builder.since }), builder.rera && t.verified, builder.about?.split('\n')[0]].filter(Boolean).join(' · ').slice(0, 200);
  const url = `/builders/${id}`;
  return { metadataBase: new URL(await siteOrigin()), title, description, alternates: { canonical: url }, openGraph: { type: 'profile', siteName: 'Aangan', url, title, description, images: ['/icons/icon-512.png'] } };
}

/** The public page of one company (P2 Company, Web Profiles; Phase 6.1). */
export default async function BuilderPage({ params }: Props) {
  if (await isClosed('siteDirectory')) return <SiteClosed />;
  const { id } = await params;
  const builder = await readBuilder(id);
  if (builder === 'gone') notFound();
  return <BuilderScreen key={id} id={id} initial={builder} />;
}
