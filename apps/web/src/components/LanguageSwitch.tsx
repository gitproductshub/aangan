'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { LOCALE_NAMES, LOCALES } from '../i18n/config';
import styles from './HeaderControls.module.css';
import { Icon, ICON } from './icons';
import { usePreferences } from './PreferencesProvider';

/** Header language button (EN / हि / ગુ) with its menu. Switching redraws the whole product in that language. */
export function LanguageSwitch({ size = 44 }: { size?: 44 | 40 }) {
  const { locale, setLocale, messages } = usePreferences();
  const [open, setOpen] = useState(false);
  // Opened with the keyboard (Enter / Space): move focus into the menu. With a tap: no focus ring, as in the locked UI.
  const [byKeyboard, setByKeyboard] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    if (byKeyboard) wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, [open, byKeyboard]);

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrap} className={styles.wrap}>
      <button
        ref={button}
        type="button"
        className={`${styles.lang} ${size === 44 ? styles.s44 : styles.s40}`}
        aria-label={messages.common.language}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          setByKeyboard(e.detail === 0);
          setOpen((v) => !v);
        }}
      >
        <Icon path={ICON.globe} size={18} strokeWidth={1.9} />
        {LOCALE_NAMES[locale].short}
      </button>
      {open ? (
        <div role="menu" aria-label={messages.common.language} className={styles.menu} onKeyDown={onMenuKey}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={l === locale}
              lang={l}
              className={styles.item}
              onClick={() => {
                setOpen(false);
                if (l !== locale) setLocale(l);
                button.current?.focus();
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
