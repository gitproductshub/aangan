import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fill } from '../../../../i18n/config';
import { priceText } from '../../../../lib/money';
import { getPreferences } from '../../../../lib/preferences.server';
import { readTexts, siteLook } from '../../../../lib/texts.server';
import { isClosed, loggedIn, readProject, siteOrigin } from '../../../../lib/site.server';
import { kindsText, placeText } from '../../../../components/project/project-look';
import { ProjectScreen } from '../../_site/ProjectScreen';
import { SiteClosed } from '../../_site/SiteClosed';

interface Props {
  params: Promise<{ id: string }>;
}

/** The name in the tab, and what WhatsApp and others show of the link: the project, the place, the price and its photo. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [project, { locale }] = [await readProject(id), await getPreferences()];
  const { siteName } = await siteLook();
  if (!project || project === 'gone') return { title: `${siteName}: Project` };
  const { project: t, site } = await readTexts(locale);
  const title = [project.name ?? t.noName, project.from && fill(t.from, { p: priceText(project.from, site.money) })].filter(Boolean).join(' · ');
  const description = [kindsText(project, t), placeText(project, locale), project.company.name].filter(Boolean).join(' · ');
  const images = project.cover ? [{ url: `/api/v1/site/projects/${id}/photo`, width: 1200, height: 630 }] : [];
  const url = `/projects/${id}`;
  return { metadataBase: new URL(await siteOrigin()), title: `${title} | ${siteName}`, description, alternates: { canonical: url }, openGraph: { type: 'website', siteName, url, title, description, images } };
}

/** The page of one project (P2 "Project detail page"; Phase 6.3): open to everybody, also from a link that was sent around. */
export default async function ProjectPage({ params }: Props) {
  if (await isClosed('siteProjects')) return <SiteClosed />;
  const { id } = await params;
  const [project, known] = [await readProject(id), await loggedIn()];
  if (project === 'gone') notFound();
  return <ProjectScreen key={id} id={id} initial={project} loggedIn={known} />;
}
