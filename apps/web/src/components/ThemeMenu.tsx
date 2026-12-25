'use client';

import { useMenu } from '../lib/useMenu';
import type { Theme } from '../lib/preferences';
import styles from './HeaderControls.module.css';
import { Icon, ICON } from './icons';
import { usePreferences } from './PreferencesProvider';

const PHONE = 'M7 4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM11 4h2M12 17v.01';
const COMPUTER = 'M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4';

/** "As the device": a phone on a phone, a screen on a computer. */
function Mark({ theme, size }: { theme: Theme; size: number }) {
  if (theme !== 'auto') return <Icon path={theme === 'dark' ? ICON.moon : ICON.sun} size={size} strokeWidth={1.9} />;
  return (
    <>
      <Icon path={PHONE} size={size} strokeWidth={1.9} className={styles.onPhone} />
      <Icon path={COMPUTER} size={size} strokeWidth={1.9} className={styles.onComputer} />
    </>
  );
}

/** Theme button of the website with its menu: Light / Dark / System (Website-LOCKED.dc.html). */
export function ThemeMenu() {
  const { theme, setTheme, messages } = usePreferences();
  const { common, site } = messages;
  const { open, wrap, button, toggle, onKey, done } = useMenu();
  const themes: [Theme, string][] = [
    ['light', common.light],
    ['dark', common.dark],
    ['auto', site.system],
  ];
  return (
    <div ref={wrap} className={styles.wrap}>
      <button ref={button} type="button" className={styles.theme} aria-label={site.themeTitle} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Mark theme={theme} size={19} />
      </button>
      {open ? (
        <div role="menu" aria-label={site.themeTitle} className={`${styles.menu} ${styles.site} ${styles.wide}`} onKeyDown={onKey}>
          <p className={styles.menuTitle}>{site.themeTitle}</p>
          {themes.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === theme}
              className={`${styles.item} ${styles.withIcon}`}
              onClick={() => {
                setTheme(value);
                done();
              }}
            >
              <Mark theme={value} size={18} />
              <span>{label}</span>
              <span className={styles.mark} aria-hidden="true">
                {value === theme ? '✓' : ''}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
