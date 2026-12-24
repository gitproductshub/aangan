'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { type ListPager, ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLineText } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import queue from './Approvals.module.css';
import styles from './ControlLines.module.css';
import { type Empty, Nothing } from './ControlTable';
import type { State } from './InfoCard';
import { ALERT } from './MemberRows';
import members from './Members.module.css';

interface Line {
  /** Initials, a letter or an icon in the square. */
  mark: ReactNode;
  name: string;
  /** The name is a code: letters a little apart. */
  code?: boolean;
  /** Right after the name: "You". */
  chip?: ReactNode;
  /** At the right end of the name: how it stands. */
  badge?: State;
  sub?: ReactNode;
  third?: ReactNode;
  /** Why it needs a look, in orange. */
  alert?: string;
  /** Opens a page instead of the card in the middle. */
  href?: string;
}

/**
 * "Aangan control" on a phone (design-reference/superadmin-control-phone, 24/12/2026): how many there are and the main button,
 * then all of them as lines of one card. Only the needed things; a tap anywhere on a line opens the rest.
 */
export function ControlLines<T extends { id: string }>({
  list,
  line,
  onOpen,
  add,
  strip,
  countBelow,
  empty,
}: {
  list: { items: T[] | null; failed: boolean; load: () => unknown; pager?: ListPager };
  line: (row: T) => Line;
  onOpen?: (row: T) => void;
  /** The main button. */
  add?: ReactNode;
  /** One line to know, over the list. */
  strip?: ReactNode;
  countBelow?: boolean;
  empty: Empty;
}) {
  const { messages } = usePreferences();
  const { items, pager } = list;
  const count =
    pager && items?.length ? <p className={styles.count}>{fill(messages.pagination.showing, { a: pager.from, b: pager.to, n: pager.total })}</p> : null;
  return (
    <div className={styles.all}>
      {add || (count && !countBelow) ? (
        <div className={styles.head}>
          {countBelow ? null : count}
          {add}
        </div>
      ) : null}
      {strip}
      {!items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={4} label={messages.common.loading} />
        )
      ) : items.length === 0 ? (
        <div className={`${styles.card} ${styles.empty}`}>
          <Nothing {...empty} />
        </div>
      ) : (
        <ul className={styles.card}>
          {items.map((row) => (
            <li key={row.id}>
              <LineRow {...line(row)} onOpen={() => onOpen?.(row)} />
            </li>
          ))}
        </ul>
      )}
      {countBelow && count ? <div className={styles.below}>{count}</div> : null}
      {pager && items?.length ? (
        <div className={styles.foot}>
          <ListFooter {...pager} />
        </div>
      ) : null}
    </div>
  );
}

function LineRow({ mark, name, code, chip, badge, sub, third, alert, href, onOpen }: Line & { onOpen: () => void }) {
  const { messages } = usePreferences();
  const go = { className: `${members.go} ${styles.go}`, 'aria-label': `${messages.admin.view}: ${name}`, children: <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} /> };
  return (
    <div className={`${members.line} ${styles.line}`}>
      <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
        {mark}
      </span>
      <div className={members.whoText}>
        <div className={styles.top}>
          <p className={code ? `${styles.name} ${styles.code}` : styles.name}>
            {name}
            {chip}
          </p>
          {badge ? (
            <Badge tone={badge.tone === 'verified' ? 'ok' : badge.tone} className={styles.badge}>
              {badge.text}
            </Badge>
          ) : null}
        </div>
        {sub}
        {third}
        {alert ? (
          <p className={`${queue.warning} ${styles.alert}`}>
            <Icon path={ALERT} size={15} />
            <OneLineText>{alert}</OneLineText>
          </p>
        ) : null}
      </div>
      {/* Its finger area is the whole line. */}
      {href ? <Link href={href} {...go} /> : <button type="button" {...go} onClick={onOpen} />}
    </div>
  );
}
