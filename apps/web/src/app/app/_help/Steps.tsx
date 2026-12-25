import property from '../_property/Property.module.css';
import styles from './Help.module.css';

/** What to do, one after the other. */
export function Steps({ title, list }: { title: string; list: readonly string[] }) {
  return (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{title}</h3>
      <ol className={styles.steps}>
        {list.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}
