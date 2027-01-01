import { Icon } from '../../../components/icons';
import { SECTION_ICON } from '../../../lib/panel-nav';
import type { ListingLine } from '../_property/property-types';
import type { ProjectLine } from '../_projects/project-types';
import { PLACE_ICON } from '../_promote/promote-types';
import styles from './Featured.module.css';
import { Mark } from './ListingsScreen';

interface Of {
  listing: ListingLine | null;
  project: ProjectLine | null;
  person?: { of: 'SHOP' | 'BROKER'; photo: string | null } | null;
}
/** The photo of a property, a project, a shop or a broker, else its icon. */
export const SpotPicture = ({ spot: { listing, project, person } }: { spot: Of }) => (listing ? <Mark listing={listing} /> : person ? person.photo ? <img src={person.photo} alt="" loading="lazy" className={styles.photo} /> : <Icon path={PLACE_ICON[person.of]} size={20} /> : project?.cover ? <img src={project.cover} alt="" loading="lazy" className={styles.photo} /> : <Icon path={SECTION_ICON.projects} size={20} />);
export const SpotMark = ({ spot }: { spot: Of }) => (
  <span className={styles.mark} aria-hidden="true">
    <SpotPicture spot={spot} />
  </span>
);
