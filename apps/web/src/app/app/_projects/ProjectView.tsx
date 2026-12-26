import type { ReactNode } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { ProjectLook } from '../../../components/project/ProjectLook';
import type { LookedProject } from '../../../components/project/project-look';
import look from '../../../components/property/Look.module.css';
import { Part } from '../../../components/property/PropertyLook';
import { Papers } from '../_property/MediaBlocks';

const FILE = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z';

/** A project in a panel: the page that everybody sees, with its brochure. `side` = what can be done with it. */
export function ProjectView({ project, state, side, narrow }: { project: LookedProject; state?: ReactNode; side: ReactNode; /** Half a page: in one column. */ narrow?: boolean }) {
  const { project: t } = useMessages();
  const papers = project.files.filter((f) => f.kind === 'BROCHURE');
  return (
    <ProjectLook panel narrow={narrow} project={project} state={state} side={side}>
      {papers.length > 0 ? (
        <Part icon={FILE} title={t.brochure}>
          <div className={look.inside}>
            <Papers list={papers} />
          </div>
        </Part>
      ) : null}
    </ProjectLook>
  );
}
