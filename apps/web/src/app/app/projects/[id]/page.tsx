import { ProjectPageOf } from '../../PanelPages';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectPageOf key={id} id={id} />;
}
