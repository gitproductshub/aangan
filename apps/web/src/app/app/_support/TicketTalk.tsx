'use client';

import { useState } from 'react';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText, timeText } from '../../../lib/date';
import { PAPER } from '../../../lib/page-icons';
import { PhotoCard } from '../_property/PhotoCard';
import styles from './Support.module.css';
import type { TicketPicture, TicketWord } from './support-types';

const photosOf = (m: TicketWord) => m.files.filter((f) => f.kind === 'PHOTO');

/** What was said, the oldest first: his own words at the right, the other side at the left, and in the middle what happened. */
export function TicketTalk({ list, them }: { list: TicketWord[]; /** Who writes from the other side. */ them: string }) {
  const t = useMessages().support;
  const [open, setOpen] = useState<{ photos: TicketPicture[]; at: number } | null>(null);
  const events: Record<string, string> = t.events;
  return (
    <>
      <ol className={styles.talk}>
        {list.map((m) =>
          m.event && !m.words ? (
            <li key={m.id} className={styles.event}>
              {`${fill(events[m.event] ?? '', { s: m.detail ?? '' })}  ·  ${dateText(m.at)}`}
            </li>
          ) : (
            <li key={m.id} className={m.mine ? styles.mine : styles.theirs}>
              <p className={styles.by}>
                <b>{m.mine ? t.you : them}</b>
                {`${dateText(m.at)}, ${timeText(m.at)}`}
              </p>
              {m.event ? <p className={styles.happened}>{fill(events[m.event] ?? '', { s: m.detail ?? '' })}</p> : null}
              <p className={styles.said}>{m.words}</p>
              {m.files.length ? (
                <div className={styles.sentPictures}>
                  {m.files.map((f, i) =>
                    f.kind === 'PDF' ? (
                      <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" className={styles.pdf}>
                        <Icon path={PAPER} size={20} strokeWidth={1.9} />
                        PDF
                      </a>
                    ) : (
                      <button key={f.id} type="button" aria-label={fill(t.pictureOf, { n: i + 1 })} onClick={() => setOpen({ photos: photosOf(m), at: photosOf(m).indexOf(f) })}>
                        <img src={f.small ?? f.url} alt="" loading="lazy" />
                      </button>
                    ),
                  )}
                </div>
              ) : null}
            </li>
          ),
        )}
      </ol>
      {open ? <PhotoCard photos={open.photos.map((p) => ({ ...p, width: null, height: null }))} at={open.at} zoom={{ more: t.more, less: t.less }} onAt={(at) => setOpen({ ...open, at })} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
