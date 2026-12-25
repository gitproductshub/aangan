'use client';

import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { TICK } from '../_admin/ControlTable';
import property from '../_property/Property.module.css';
import { AskAangan } from './AskAangan';
import styles from './Help.module.css';
import { Steps } from './Steps';

/** Home loan (P5 Kharidna): what to know first and whom to ask. Aangan only informs and connects. */
export function LoanScreen() {
  const t = useMessages().help.loan;
  return (
    <div className={styles.two}>
      <div className={styles.column}>
        <section className={`${property.card} ${property.part}`}>
          <h2 className={styles.big}>{t.title}</h2>
          <p className={property.nowText}>{t.sub}</p>
        </section>
        <Steps title={t.steps} list={t.stepList} />
      </div>
      <div className={styles.column}>
        <section className={`${property.card} ${property.part}`}>
          <h3 className={property.partTitle}>{t.papers}</h3>
          <ul className={styles.ticks}>
            {t.paperList.map((paper) => (
              <li key={paper}>
                <Icon path={TICK} size={17} strokeWidth={2.4} />
                {paper}
              </li>
            ))}
          </ul>
        </section>
        <AskAangan title={t.ask} sub={t.askSub} />
        <p className={styles.quiet}>{t.outside}</p>
      </div>
    </div>
  );
}
