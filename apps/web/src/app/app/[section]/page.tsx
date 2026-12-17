import { PanelSection } from '../PanelPages';

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <PanelSection section={section} />;
}
