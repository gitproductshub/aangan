import { Icon } from '../../../components/icons';
import { Photo } from '../../../components/property/Photo';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { ROLE_ICONS } from '../../../lib/role-icons';
import { Picture } from '../_property/Preview';
import type { EnquiryLine } from './enquiry-types';
import property from '../_property/Property.module.css';

/** The small picture of what was asked about: a property, a project of a builder (Phase 6.5) or a shop (Phase 8.3). */
export function AskedPicture({ enquiry: { property: listing, project, toShop, shop } }: { enquiry: Pick<EnquiryLine, 'property' | 'project' | 'toShop' | 'shop'> }) {
  if (!project && !toShop) return <Picture listing={listing ?? { typeId: null, form: null, cover: null }} />;
  const mark = (
    <span className={property.picture} aria-hidden="true">
      <Icon path={toShop ? ROLE_ICONS.vendor : SECTION_ICON.projects} size={38} strokeWidth={1.4} />
    </span>
  );
  const src = project?.cover ?? shop?.photo;
  return src ? <Photo src={src} instead={mark} /> : mark;
}
