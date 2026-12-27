import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { kindsText, type LookedProject, placeText, readyText } from '../../../components/project/project-look';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { PIN } from '../_admin/MemberRows';
import styles from '../_property/Property.module.css';
import { photosOf } from '../_property/property-types';

/** Beside the steps on a computer: how the project looks so far. */
export function ProjectPreview({ project }: { project: Partial<LookedProject> }) {
  const { messages, locale } = usePreferences();
  const { projects: t, project: words, property } = messages;
  const cover = photosOf({ files: project.files ?? [] })[0]?.small;
  const place = placeText({ area: project.area ?? null, city: project.city ?? null }, locale);
  const { stage = null, readyBy = null } = project;
  const facts = [
    [t.fields.kinds, kindsText({ type: project.type ?? null, kinds: project.kinds ?? [] }, words)],
    [t.fields.stage, stage ? words.stages[stage] : ''],
    [t.fields.readyBy, stage === 'READY' ? '' : (readyText({ stage, readyBy }, words) ?? '')],
  ].filter(([, value]) => value);
  return (
    <section className={styles.card} aria-label={property.soFar}>
      {cover ? (
        <img src={cover} alt="" loading="lazy" className={`${styles.photo} ${styles.pictureBig}`} />
      ) : (
        <span className={`${styles.picture} ${styles.pictureBig}`} aria-hidden="true">
          <Icon path={SECTION_ICON.projects} size={64} strokeWidth={1.4} />
        </span>
      )}
      <div className={styles.previewBody}>
        <p className={styles.soFar}>{property.soFar}</p>
        <p className={styles.title}>{project.name || t.nothingYet}</p>
        {place ? (
          <p className={styles.place}>
            <Icon path={PIN} size={15} />
            {place}
          </p>
        ) : null}
        {facts.length > 0 ? (
          <dl className={styles.facts}>
            {facts.map(([label, value]) => (
              <div key={label} className={styles.long}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}
