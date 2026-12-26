'use client';

import { CONTACT_KINDS, type ContactKind, DIARY } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { mobileIn, type Person, peopleIn, peopleOf, XLSX } from '../../../lib/sheet';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { Nothing, TICK } from '../_admin/ControlTable';
import enquiry from '../_enquiry/Enquiry.module.css';
import { Ask } from '../_property/Ask';
import { Choose } from '../_property/MediaBlocks';
import property from '../_property/Property.module.css';
import styles from './Diary.module.css';
import { diaryWrong, phoneText } from './diary-types';

const BOOK = 'M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6zM6 3v18M3.5 8H7M3.5 12H7M3.5 16H7M13 8a2 2 0 1 0 0 4a2 2 0 0 0 0-4M10 16a3 3 0 0 1 6 0';
const GRID = 'M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 10h16M4 15h16M10 4v16';
/** So many are drawn; an ordinary phone gets slow with thousands of lines. */
const SHOWN = 200;

/** The contact list of the phone itself: only Android's Chrome has it, and the member ticks there whom he gives. */
interface PhoneBook {
  select: (what: ('name' | 'tel')[], how: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
}
const phoneBook = (): PhoneBook | null => (navigator as Navigator & { contacts?: PhoneBook }).contacts ?? null;

/** "Contacts import, from the phone or Excel" (P4; Phase 5.5): the file is read here on the phone, he sees every name, and only what he ticks is saved. */
export function ImportContacts() {
  const { messages } = usePreferences();
  const t = messages.diary;
  const router = useRouter();
  const [book, setBook] = useState<PhoneBook | null>(null);
  useEffect(() => setBook(phoneBook()), []);
  const [kind, setKind] = useState<ContactKind>('CLIENT');
  const [people, setPeople] = useState<Person[] | null>(null);
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [going, setGoing] = useState<number | null>(null);
  const [done, setDone] = useState<{ added: number; known: number } | null>(null);
  useUnfinished(people !== null && done === null, 'page', { hold: going !== null });

  const take = (found: Person[] | null) => {
    setError(found === null ? t.importBad : found.length === 0 ? t.importNone : null);
    if (!found?.length) return;
    setPeople(found.slice(0, DIARY.contacts));
    setOff(new Set());
  };
  const open = (files: FileList | null) => {
    if (files?.[0]) void peopleIn(files[0]).then(take);
  };
  const fromPhone = async () => {
    try {
      const chosen = await phoneBook()?.select(['name', 'tel'], { multiple: true });
      if (!chosen?.length) return;
      take(chosen.flatMap((c) => peopleOf([['Name', ''], [c.name?.[0] ?? '', (c.tel ?? []).find((n) => mobileIn(n)) ?? '']])));
    } catch {
      // He closed the list of his phone.
    }
  };
  const chosen = (people ?? []).filter((_, i) => !off.has(i));
  const save = async () => {
    const sum = { added: 0, known: 0 };
    setError(null);
    for (let from = 0; from < chosen.length; from += DIARY.import) {
      setGoing(from);
      const res = await api<{ added: number; known: number }>('/broker/diary/contacts/import', { method: 'POST', body: { kind, people: chosen.slice(from, from + DIARY.import) } });
      if (!res.ok) {
        setGoing(null);
        // What went in already is known the next time, so he can simply tap again.
        setError(diaryWrong(res.error.code, t.wrong));
        return;
      }
      sum.added += res.data.added;
      sum.known += res.data.known;
    }
    setGoing(null);
    setDone(sum);
    await endUnfinished();
  };

  if (done)
    return (
      <section className={`${property.card} ${property.part} ${styles.narrow}`} role="status">
        <Nothing good icon={TICK} title={fill(t.importDone, { n: done.added })} sub={done.known > 0 ? fill(t.importKnown, { n: done.known }) : undefined} action={<Button onClick={() => router.replace('/app/diary/contacts')}>{t.toContacts}</Button>} />
      </section>
    );
  const wrong = error ? (
    <OneLine className={property.wrongLine} role="alert">
      {error}
    </OneLine>
  ) : null;
  if (!people)
    return (
      <div className={styles.narrow}>
        <Ask region title={t.importFrom}>
          <p className={property.hint}>{t.importHelp}</p>
          <div className={styles.sources}>
            {book ? (
              <button type="button" className={styles.source} onClick={() => void fromPhone()}>
                <Icon path={SECTION_ICON.customers} size={22} strokeWidth={1.7} />
                {t.fromPhone}
              </button>
            ) : null}
            <Choose icon={BOOK} text={t.fromCards} accept=".vcf,text/vcard,text/x-vcard" onChoose={open} />
            <Choose icon={GRID} text={t.fromExcel} accept={`.xlsx,.csv,text/csv,${XLSX}`} onChoose={open} />
          </div>
          {wrong}
        </Ask>
        <div className={`${property.card} ${property.part} ${styles.help}`}>
          <p>{t.cardsHelp}</p>
          <p>{t.excelHelp}</p>
        </div>
      </div>
    );
  return (
    <div className={styles.narrow}>
      <Ask title={t.importWho}>
        <div className={enquiry.how}>
          <OptionGroup label={t.importWho} options={CONTACT_KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} value={kind} onChange={(next: ContactKind) => setKind(next)} />
        </div>
      </Ask>
      <section className={`${property.card} ${property.part}`} aria-label={t.tabs.contacts}>
        <p className={styles.found}>{fill(t.importFound, { n: people.length })}</p>
        <ul className={styles.choose}>
          {people.slice(0, SHOWN).map((p, i) => (
            <li key={i}>
              <button
                type="button"
                role="checkbox"
                aria-checked={!off.has(i)}
                disabled={going !== null}
                onClick={() =>
                  setOff((now) => {
                    const next = new Set(now);
                    if (!next.delete(i)) next.add(i);
                    return next;
                  })
                }
              >
                <span className={styles.box}>
                  <Icon path={TICK} size={15} strokeWidth={3} />
                </span>
                <span className={styles.personText}>
                  <b>{p.name}</b>
                  <span>{p.phone ? phoneText(p.phone) : t.importNoNumber}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {people.length > SHOWN ? <p className={property.nowText}>{fill(t.importMore, { n: people.length - SHOWN })}</p> : null}
      </section>
      <div className={`${property.card} ${property.foot}`}>
        {wrong}
        <Button fullWidth disabled={chosen.length === 0 || going !== null} aria-busy={going !== null} onClick={() => void save()}>
          {going === null ? fill(t.importSave, { n: chosen.length }) : fill(t.importGoing, { a: going, b: chosen.length })}
        </Button>
        <button type="button" className={styles.other} disabled={going !== null} onClick={() => setPeople(null)}>
          {t.importOther}
        </button>
      </div>
    </div>
  );
}
