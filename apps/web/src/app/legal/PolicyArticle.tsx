import type { PolicySide } from '@aangan/validation';
import styles from './PolicyPage.module.css';

/** The text as members read it: title, version, numbered sections. `mark` (Super Admin's preview): a label at changed sections. */
export function PolicyArticle({
  title,
  version,
  sections,
  mark,
  lang,
  level: Title = 'h1',
}: {
  title: string;
  version: string;
  sections: readonly PolicySide[];
  mark?: (index: number) => string | null;
  lang?: string;
  level?: 'h1' | 'h2';
}) {
  const Heading = Title === 'h1' ? 'h2' : 'h3';
  return (
    <article className={styles.card} lang={lang}>
      <div className={styles.head}>
        <Title className={styles.title}>{title}</Title>
        <p className={styles.version}>{version}</p>
      </div>
      <div className={styles.body}>
        {sections.map(({ heading, points }, i) => {
          const label = mark?.(i);
          return (
            // The order never changes while it is shown.
            <section key={i} className={styles.section}>
              <Heading className={styles.heading}>
                {`${i + 1}. ${heading}`}
                {label ? <span className={styles.mark}>{label}</span> : null}
              </Heading>
              <ul>
                {points.map((p, n) => (
                  <li key={n}>{p}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </article>
  );
}
