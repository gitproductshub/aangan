import { one, type Query } from '../../../lib/query';
import { SENT_PROJECTS } from '../_admin/project-types';
import { ProjectsPageOf } from '../PanelPages';

/** A builder's own projects; for Super Admin all of them (`?show=WAITING`, `late`: lines of the dashboard). `?for=units`: a builder chooses the project first. */
export default async function ProjectsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const show = SENT_PROJECTS.find((s) => s === one(query.show)) ?? null;
  const late = one(query.late) === '1';
  const units = one(query.for) === 'units';
  return <ProjectsPageOf key={`${show} ${late} ${units}`} show={show} late={late} units={units} />;
}
