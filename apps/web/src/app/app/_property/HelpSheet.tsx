'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { LOCALE_NAMES, type Locale, LOCALES } from '../../../i18n/config';
import type { HelpText } from '../../../i18n/help/en';
import { useBackCloses } from '../../../lib/unfinished';
import { useScrollLock } from '../../../lib/useScrollLock';
import styles from './Help.module.css';

// The page has the texts of one language only; these come when somebody opens the card.
const LOAD: Record<Locale, () => Promise<{ help: HelpText }>> = {
  en: () => import('../../../i18n/help/en'),
  hi: () => import('../../../i18n/help/hi'),
  gu: () => import('../../../i18n/help/gu'),
};

/** "?": what this step asks and how it is filled in, in the language of the app or another one. It only shows something: Back closes it. */
export function HelpSheet({ texts, onClose }: { /** What of the help stands in this step. */ texts: (help: HelpText) => { intro: string; need: string[][]; more: string[][] }; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const [language, setLanguage] = useState<Locale>(locale);
  const [help, setHelp] = useState<HelpText | null>(null);
  const box = useRef<HTMLElement>(null);
  useScrollLock();
  useBackCloses(true, onClose);
  useEffect(() => {
    let last = true;
    // No network: the text that is open stays.
    void LOAD[language]().then(
      (m) => last && setHelp(m.help),
      () => undefined,
    );
    return () => void (last = false);
  }, [language]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
    // Once per opening; onClose only writes state.
  }, []);
  const topics = help ? texts(help) : null;
  const list = (title: string, all: string[][]) =>
    all.length > 0 ? (
      <section className={styles.part}>
        <h3 className={styles.partTitle}>{title}</h3>
        <dl className={styles.list}>
          {all.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null;
  return (
    <div className={styles.backdrop}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={messages.property.help} className={styles.card} lang={language}>
        <div className={styles.head}>
          <span className={styles.mark} aria-hidden="true">
            ?
          </span>
          <h2 className={styles.title}>{help?.title ?? messages.property.help}</h2>
          <button type="button" className={styles.close} aria-label={messages.common.close} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div role="group" aria-label={help?.language ?? messages.common.language} className={styles.languages}>
          {LOCALES.map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={l === language} className={styles.language} onClick={() => setLanguage(l)}>
              {LOCALE_NAMES[l].label}
            </button>
          ))}
        </div>
        {help && topics ? (
          <>
            <p className={styles.intro}>{topics.intro}</p>
            {list(help.need, topics.need)}
            {list(help.more, topics.more)}
          </>
        ) : (
          <p className={styles.intro}>{messages.common.loading}</p>
        )}
      </section>
    </div>
  );
}
