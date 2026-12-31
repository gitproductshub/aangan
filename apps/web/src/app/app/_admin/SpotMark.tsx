import { Icon } from '../../../components/icons';
import { SECTION_ICON } from '../../../lib/panel-nav';
import type { ListingLine } from '../_property/property-types';
import type { ProjectLine } from '../_projects/project-types';
import styles from './Featured.module.css';
import { Mark } from './ListingsScreen';

interface Of {
  listing: ListingLine | null;
  project: ProjectLine | null;
}
/** The photo of a property or a project, else its icon. */
export const SpotPicture = ({ spot: { listing, project } }: { spot: Of }) => (listing ? <Mark listing={listing} /> : project?.cover ? <img src={project.cover} alt="" loading="lazy" className={styles.photo} /> : <Icon path={SECTION_ICON.projects} size={20} />);
export const SpotMark = ({ spot }: { spot: Of }) => (
  <span className={styles.mark} aria-hidden="true">
    <SpotPicture spot={spot} />
  </span>
);
