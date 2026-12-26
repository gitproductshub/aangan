import { Icon } from '../../../components/icons';
import { Picture } from '../_property/Preview';
import styles from './Agreement.module.css';
import type { AgreementLine } from './agreement-types';

const SEEK = 'M6 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M4 21v-1.5A4.5 4.5 0 0 1 8.5 15h2M15 16.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M20.2 18.7l2 2';

/** Somebody who looks for something, where a property has its photo. */
export const SeekMark = () => (
  <span className={styles.seek}>
    <Icon path={SEEK} size={26} strokeWidth={1.8} />
  </span>
);

/** What an agreement is about: the photo of the property, or the sign of a customer who looks for one (Phase 5.8). */
export const AboutPicture = ({ agreement: { kind, property } }: { agreement: Pick<AgreementLine, 'kind' | 'property'> }) => (kind === 'NEED' ? <SeekMark /> : <Picture listing={{ ...property, typeId: null }} />);
