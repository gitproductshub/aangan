'use client';

import { type ReactNode, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { PEN } from '../../../lib/page-icons';
import look from './NewsSwitches.module.css';
import { isChanged, type OwnGroup, type OwnLine } from './own-texts';
import styles from './OwnTexts.module.css';
import { TextDialog } from './TextDialog';

/**
 * The words of Aangan by their place (Phase 10.11): on a computer the places stand left and the words of the chosen one right, on a phone a place opens
 * under itself. A tap on a line opens its words in the three languages.
 */
export function TextGroups({ area, groups, extra, onSaved }: { area: 'APP' | 'NEWS' | 'EMAIL'; groups: OwnGroup[]; /** Stands above the words of one group. */ extra?: Partial<Record<string, ReactNode>>; onSaved: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.ownTexts;
  const [open, setOpen] = useState(groups[0]?.id);
  // Only a phone folds it: a computer always shows one.
  const [folded, setFolded] = useState(true);
  const [editing, setEditing] = useState<{ line: OwnLine; group: OwnGroup } | null>(null);
  return (
    <>
      <div className={`${look.grid} ${styles.grid}`} style={{ gridTemplateRows: `repeat(${groups.length}, auto) 1fr` }}>
        {groups.map((group) => {
          const chosen = group.id === open;
          const changed = group.lines.filter((l) => l.texts.some(isChanged)).length;
          return (
            <div key={group.id} className={look.subject}>
              <button
                type="button"
                className={look.name}
                aria-expanded={chosen}
                data-folded={folded}
                onClick={() => {
                  setFolded(chosen && !folded);
                  setOpen(group.id);
                }}
              >
                <span className={look.mark} aria-hidden="true">
                  <Icon path={group.icon} size={20} strokeWidth={1.9} />
                </span>
                <span className={look.words}>
                  <span>{group.name}</span>
                  <span className={changed ? styles.some : undefined}>{changed ? fill(t.someChanged, { n: changed }) : (group.sub ?? fill(t.count, { n: group.lines.length }))}</span>
                </span>
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} className={look.arrow} />
              </button>
              {chosen ? (
                <section className={`${look.kinds} ${styles.lines}`} style={{ gridRow: `1 / span ${groups.length + 1}` }} aria-label={group.name} data-folded={folded}>
                  <div className={styles.top} data-link={group.link ? '' : undefined}>
                    <p className={look.head}>{group.name}</p>
                    {group.link ? (
                      <a href={group.link} target="_blank" rel="noopener noreferrer" className={styles.see}>
                        {t.see}
                        <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
                      </a>
                    ) : null}
                  </div>
                  {extra?.[group.id]}
                  <ul>
                    {group.lines.map((line) => (
                      <li key={line.id}>
                        <button type="button" className={styles.line} onClick={() => setEditing({ line, group })}>
                          <span className={styles.said}>
                            {line.label ? <small>{line.label}</small> : null}
                            {line.texts.map((text, i) => (
                              <span key={text.keys[0]} className={line.texts.length > 1 && i === 0 ? styles.first : undefined}>
                                {text.now[locale] ?? text.now.en}
                              </span>
                            ))}
                          </span>
                          {line.texts.some(isChanged) ? <span className={styles.changed}>{t.changed}</span> : null}
                          <span className={styles.pen} aria-hidden="true">
                            <Icon path={PEN} size={16} strokeWidth={2} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          );
        })}
      </div>
      {editing ? (
        <TextDialog
          area={area}
          title={editing.group.name}
          line={editing.line}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onSaved();
          }}
        />
      ) : null}
    </>
  );
}
