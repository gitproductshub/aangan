'use client';

import { LOCALE_NAMES, LOCALES } from '../i18n/config';
import { useMenu } from '../lib/useMenu';
import styles from './HeaderControls.module.css';
import { Icon, ICON } from './icons';
import { usePreferences } from './PreferencesProvider';

/** Header language button (EN / हि / ગુ) with its menu. Switching redraws the whole product in that language. */
export function LanguageSwitch({ size = 44 }: { size?: 44 | 40 | 38 }) {
  const { locale, setLocale, messages } = usePreferences();
  const { open, wrap, button, toggle, onKey, done } = useMenu();
  return (
    <div ref={wrap} className={styles.wrap}>
      <button ref={button} type="button" className={`${styles.lang} ${styles[`s${size}`]}`} aria-label={messages.common.language} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Icon path={ICON.globe} size={18} strokeWidth={1.9} />
        {LOCALE_NAMES[locale].short}
      </button>
      {open ? (
        <div role="menu" aria-label={messages.common.language} className={size === 38 ? `${styles.menu} ${styles.site}` : styles.menu} onKeyDown={onKey}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={l === locale}
              lang={l}
              className={styles.item}
              onClick={() => {
                done();
                if (l !== locale) setLocale(l);
              }}
            >
              {LOCALE_NAMES[l].label}
              <span className={styles.mark} aria-hidden="true">
                {l === locale ? '✓' : ''}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
