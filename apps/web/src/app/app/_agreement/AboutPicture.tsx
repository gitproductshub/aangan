import type { ProjectKind } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { Photo } from '../../../components/property/Photo';
import { KIND_ICON } from '../../../components/project/project-look';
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

/** The first photo of a project, small. */
export function ProjectPicture({ cover, kind = 'FLAT' }: { cover: string | null; kind?: ProjectKind }) {
  const mark = (
    <span className={styles.seek}>
      <Icon path={KIND_ICON[kind]} size={26} strokeWidth={1.7} />
    </span>
  );
  return cover ? <Photo src={cover} instead={mark} /> : mark;
}

/** What an agreement is about: the photo of the property, or the sign of a customer who looks for one (Phase 5.8). */
export const AboutPicture = ({ agreement: { kind, property } }: { agreement: Pick<AgreementLine, 'kind' | 'property'> }) => (kind === 'NEED' ? <SeekMark /> : property.project ? <ProjectPicture cover={property.cover} kind={property.project.kinds[0]} /> : <Picture listing={{ ...property, typeId: null }} />);
