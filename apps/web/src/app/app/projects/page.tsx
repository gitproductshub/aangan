import { one, type Query } from '../../../lib/query';
import { SENT_PROJECTS } from '../_admin/project-types';
import { ProjectsPageOf } from '../PanelPages';

/** A builder's own projects; for Super Admin all of them (`?show=WAITING`, `late`: lines of the dashboard). */
export default async function ProjectsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const show = SENT_PROJECTS.find((s) => s === one(query.show)) ?? null;
  const late = one(query.late) === '1';
  return <ProjectsPageOf key={`${show} ${late}`} show={show} late={late} />;
}
