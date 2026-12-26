import { Icon } from '../../../components/icons';
import { Photo } from '../../../components/property/Photo';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { Picture } from '../_property/Preview';
import type { EnquiryLine } from './enquiry-types';
import property from '../_property/Property.module.css';

/** The small picture of what was asked about: a property, or a project of a builder (Phase 6.5). */
export function AskedPicture({ enquiry: { property: listing, project } }: { enquiry: Pick<EnquiryLine, 'property' | 'project'> }) {
  if (!project) return <Picture listing={listing ?? { typeId: null, form: null, cover: null }} />;
  const mark = (
    <span className={property.picture} aria-hidden="true">
      <Icon path={SECTION_ICON.projects} size={38} strokeWidth={1.4} />
    </span>
  );
  return project.cover ? <Photo src={project.cover} instead={mark} /> : mark;
}
