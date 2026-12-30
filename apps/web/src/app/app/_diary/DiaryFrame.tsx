'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText, dayDate, indiaTime, todayDay } from '../../../lib/date';
import { bookOf, saveFile } from '../../../lib/sheet';
import { ControlTabs } from '../_admin/ControlTable';
import { useMember } from '../member-context';
import customers from '../_customers/Customers.module.css';
import { nameIn } from '../_property/property-types';
import styles from './Diary.module.css';
import { type ContactLine, type DiaryNote, diaryWrong, type PrivateFull } from './diary-types';

export const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';
const DOWN = 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5l5-5M12 4v12';
const PAGE = { notes: '/app/diary', contacts: '/app/diary/contacts', property: '/app/diary/property', files: '/app/diary/files' } as const;
export type DiaryTab = keyof typeof PAGE;

/** The four parts of the diary (P4 "Mera Private Data"). */
export function DiaryTabs({ value }: { value: DiaryTab }) {
  const t = usePreferences().messages.diary;
  const router = useRouter();
  return <ControlTabs label={t.which} options={(Object.keys(PAGE) as DiaryTab[]).map((tab) => ({ value: tab, label: t.tabs[tab] }))} value={value} onChange={(next: DiaryTab) => next !== value && router.push(PAGE[next])} />;
}

/** One part of the diary; at its end: who can see it, and all of it as an Excel file. */
export function DiaryFrame({ children }: { children: ReactNode }) {
  return (
    <div className={customers.page}>
      {children}
      <Safe />
    </div>
  );
}

interface Everything {
  contacts: ContactLine[];
  properties: (Pick<PrivateFull, 'purpose' | 'type' | 'place' | 'address' | 'bhk' | 'size' | 'unit' | 'price' | 'note' | 'at'> & { owner: string | null })[];
  notes: DiaryNote[];
  files: { name: string | null; kind: string; at: string }[];
}
function Safe() {
  const { messages, locale } = usePreferences();
  const { diary: t, property: p, site } = messages;
  const toast = useToast();
  const looking = useMember().look;
  const [busy, setBusy] = useState(false);
  const time = (at: string | null) => {
    if (!at) return null;
    const when = indiaTime(at);
    return `${dayDate(when.day)}, ${when.time}`;
  };
  const download = async () => {
    setBusy(true);
    const res = await api<Everything>('/broker/diary/export');
    if (res.ok) {
      const all = res.data;
      const book = await bookOf([
        { name: t.tabs.contacts, rows: [[messages.book.name, messages.book.phone, t.kind, t.since], ...all.contacts.map((c) => [c.name, c.phone, t.kinds[c.kind], dateText(c.at)])] },
        {
          name: t.tabs.property,
          rows: [
            [t.q.what, '', p.fields.bhk, t.place, t.address, t.price, t.size, p.unit, t.kinds.OWNER, t.note, t.since],
            ...all.properties.map((x) => [x.purpose === 'RENT' ? site.forRent : site.forSale, nameIn(x.type, locale), x.bhk, x.place, x.address, x.price, x.size, x.unit && p.units[x.unit], x.owner, x.note, dateText(x.at)]),
          ],
        },
        { name: t.tabs.notes, rows: [[t.note, t.contact, t.hisProperty, t.reminders, t.notesDone, t.since], ...all.notes.map((n) => [n.text, n.contact?.name ?? null, n.property?.place ?? null, time(n.remindAt), time(n.doneAt), dateText(n.at)])] },
        { name: t.tabs.files, rows: [[t.fileName, '', t.since], ...all.files.map((f) => [f.name, f.kind === 'PDF' ? 'PDF' : t.photos, dateText(f.at)])] },
      ]);
      saveFile(book, `aangan-${todayDay()}.xlsx`);
    }
    setBusy(false);
    toast(res.ok ? t.excelDone : diaryWrong(res.error.code, t.wrong));
  };
  return (
    <section className={`${customers.card} ${styles.safe}`} aria-label={t.safe}>
      <span className={styles.lock}>
        <Icon path={LOCK} size={20} strokeWidth={1.9} />
      </span>
      <div className={styles.safeText}>
        <b>{t.safe}</b>
        <p>{t.safeSub}</p>
      </div>
      {looking ? null : (
        <div className={styles.safeDo}>
          <button type="button" className={styles.excel} disabled={busy} aria-busy={busy} onClick={() => void download()}>
            <Icon path={DOWN} size={18} strokeWidth={1.9} />
            {t.excel}
          </button>
          <p>{t.excelNote}</p>
        </div>
      )}
    </section>
  );
}
