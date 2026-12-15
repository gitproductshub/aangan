import styles from './Brand.module.css';

const HOUSE = ['M5 12l-2 0l9-9l9 9l-2 0', 'M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7', 'M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6'];

export function Brand() {
  return (
    <span className={styles.brand}>
      <span className={styles.mark}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {HOUSE.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      </span>
      <span className={styles.word}>Aangan</span>
    </span>
  );
}
