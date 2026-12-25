'use client';

import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import property from '../_property/Property.module.css';
import { AskAangan } from './AskAangan';
import styles from './Help.module.css';

/** Questions and answers in the language of the member, and the way to a person (Common p3). */
export function HelpScreen() {
  const t = useMessages().help.faq;
  return (
    <div className={styles.two}>
      <div className={styles.column}>
        {t.groups.map((group) => (
          <section key={group.title} className={`${property.card} ${styles.faq}`}>
            <h2 className={property.partTitle}>{group.title}</h2>
            {group.list.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Icon path={ICON.chevronDown} size={18} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </section>
        ))}
      </div>
      <div className={styles.column}>
        <AskAangan title={t.ask} sub={t.askSub} />
      </div>
    </div>
  );
}
