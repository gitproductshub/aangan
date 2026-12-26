import { type DealStage, OPEN_STAGES } from '@aangan/validation';
import styles from './Deals.module.css';

/** Five small bars, filled as far as the deal has come. Only a picture: the name of the stage always stands beside it. */
export function StageDots({ stage }: { stage: DealStage }) {
  const at = stage === 'DONE' ? OPEN_STAGES.length : OPEN_STAGES.findIndex((s) => s === stage) + 1;
  return (
    <span className={styles.dots} data-stage={stage} aria-hidden="true">
      {OPEN_STAGES.map((s, i) => (
        <i key={s} data-on={i < at ? '' : undefined} />
      ))}
    </span>
  );
}
