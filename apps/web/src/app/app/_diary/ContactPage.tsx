'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import { useRefresh } from '../_admin/useRefresh';
import customers from '../_customers/Customers.module.css';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import enquiry from '../_enquiry/Enquiry.module.css';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { headOf, priceOf, typeIcon } from '../_property/property-types';
import { Act } from '../_property/PropertyView';
import { ContactDialog } from './ContactDialog';
import { KIND_TONE } from './ContactsScreen';
import styles from './Diary.module.css';
import { type ContactFull, tileOf } from './diary-types';
import { AddNote, NoteLines } from './NoteLines';
import { NotThere } from './NotThere';
import { useOne, useRemove } from './useDiary';

const EDIT = 'M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4M13.5 6.5l4 4';

/** One private contact: call or write, what was said, and the property that belongs to them. */
export function ContactPage({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.diary;
  const router = useRouter();
  const toast = useToast();
  const remove = useRemove();
  const { one: c, failed, load } = useOne<ContactFull>(`contacts/${id}`);
  useRefresh(load);
  const [asking, setAsking] = useState<'change' | 'delete' | null>(null);
  if (!c || failed === 'gone') return <NotThere failed={failed} back="/app/diary/contacts" onRetry={() => void load()} />;
  return (
    <div className={enquiry.one}>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-label={t.contact}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(c.name)}
            </span>
            <div className={customers.who}>
              <h2 className={enquiry.name}>{c.name}</h2>
              <p className={styles.kind}>
                <Badge tone={KIND_TONE[c.kind]}>{t.kinds[c.kind]}</Badge>
                {`${t.since} ${dateText(c.at)}`}
              </p>
            </div>
            <button type="button" className={`${customers.edit} ${styles.bare}`} aria-label={t.contactChange} onClick={() => setAsking('change')}>
              <Icon path={EDIT} size={18} strokeWidth={1.9} />
            </button>
          </div>
          {c.phone ? <PhoneLinks phone={`+91${c.phone}`} words={fill(messages.book.waHello, { n: c.name })} /> : <p className={enquiry.quiet}>{messages.book.noPhoneLong}</p>}
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.hisProperty}>
          <div className={styles.head}>
            <h3 className={property.partTitle}>{t.hisProperty}</h3>
            <Link href={`/app/diary/property/add?contact=${id}`} className={styles.addSmall}>
              {t.addHis}
            </Link>
          </div>
          {c.properties.length === 0 ? <p className={property.nowText}>{t.noHis}</p> : null}
          <ul className={styles.his}>
            {c.properties.map((p) => (
              <li key={p.id}>
                <Link href={`/app/diary/property/${p.id}`} className={styles.hisLine}>
                  <span className={customers.dayMark}>
                    <Icon path={typeIcon(p.typeId, p.form)} size={22} strokeWidth={1.7} />
                  </span>
                  <span className={styles.personText}>
                    <b>{headOf(tileOf(p), messages, locale)}</b>
                    <span>{priceOf(p, messages)}</span>
                  </span>
                  <Icon path={ICON.chevronRight} size={18} className={customers.go} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-label={t.notes}>
          <div className={styles.head}>
            <h3 className={property.partTitle}>{t.notes}</h3>
            <AddNote about={{ contactId: id, propertyId: null }} />
          </div>
          {c.notes.length === 0 ? <p className={property.nowText}>{messages.book.noNotes}</p> : <NoteLines notes={c.notes} plain />}
        </section>
        <Act icon={ICON.close} text={t.contactDelete} red onClick={() => setAsking('delete')} />
      </div>
      {asking === 'change' ? (
        <ContactDialog
          contact={c}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            toast(messages.book.saved);
            void load();
          }}
        />
      ) : null}
      {asking === 'delete' ? (
        <AskCard
          danger
          title={t.deleteAsk}
          sub={fill(t.contactDeleteSub, { n: c.name })}
          button={t.delete}
          yes={() => remove(`contacts/${id}`, () => router.replace('/app/diary/contacts'))}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </div>
  );
}
