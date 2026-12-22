'use client';

import Link from 'next/link';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import type { MemberAction } from './ActionDialog';
import { holdActions, type MemberRow } from './member-types';
import styles from './Members.module.css';

const DOTS = 'M12 5v.01M12 12v.01M12 19v.01';

/** ⋮ at the end of a table line: the member's full page, and Suspend / Block / Open again. */
export function MemberMenu({ member, onAction }: { member: MemberRow; onAction: (action: MemberAction) => void }) {
  const t = useMessages().admin;
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={wrap} className={styles.menuWrap}>
      <button ref={button} type="button" className={styles.dots} aria-label={`${t.more}: ${member.fullName}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon path={DOTS} size={18} strokeWidth={3} />
      </button>
      {open ? (
        <div role="menu" aria-label={member.fullName} className={styles.menu} onKeyDown={onKey}>
          <Link role="menuitem" href={`/app/members/${member.id}`} prefetch={false} className={styles.menuItem}>
            {t.fullDetails}
          </Link>
          {holdActions(member).map((action) => (
            <button
              key={action}
              type="button"
              role="menuitem"
              className={action === 'restore' ? styles.menuItem : `${styles.menuItem} ${styles.menuBad}`}
              onClick={() => {
                setOpen(false);
                button.current?.focus();
                onAction(action);
              }}
            >
              {t[action]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
