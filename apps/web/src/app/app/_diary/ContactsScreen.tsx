'use client';

import { CONTACT_KINDS, type ContactKind } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type BadgeTone, Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { dateText } from '../../../lib/date';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { AddButton, type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import { MemberSearch } from '../_admin/ListTools';
import { FIRST, type Place, useList } from '../_admin/useList';
import customers from '../_customers/Customers.module.css';
import { PHONE } from '../_enquiry/ContactLinks';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import { ContactDialog } from './ContactDialog';
import styles from './Diary.module.css';
import { DiaryFrame, DiaryTabs } from './DiaryFrame';
import { type ContactLine, phoneText } from './diary-types';

export const KIND_TONE: Record<ContactKind, BadgeTone> = { CLIENT: 'info', OWNER: 'ok', BROKER: 'warn', OTHER: 'off' };
interface View {
  kind: ContactKind | null;
  text: string;
  q: string;
  place: Place;
}
const ALL: View = { kind: null, text: '', q: '', place: FIRST };
/** Coming back from one contact shows the same list (this tab of the browser, this login). */
let kept: { id: string; view: View } | null = null;

/** "Private contacts" (P4; Phase 5.5): find somebody and call: on a phone the green button stands in every line. */
export function ContactsScreen() {
  const { messages } = usePreferences();
  const t = messages.diary;
  const wide = useControlTable();
  const router = useRouter();
  const toast = useToast();
  const { id } = useMember();
  const [view, setView] = useState<View>(() => (kept?.id === id ? kept.view : ALL));
  useEffect(() => {
    kept = { id, view };
  }, [id, view]);
  const [adding, setAdding] = useState(false);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const { kind, q } = view;
  const list = useList<ContactLine>(`/broker/diary/contacts?${new URLSearchParams({ ...(kind && { kind }), ...(q && { q }) })}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const bring = (
    <Link href="/app/diary/contacts/import" className={styles.bring}>
      {t.importShort}
    </Link>
  );
  const add = <AddButton text={t.contactAdd} onClick={() => setAdding(true)} />;
  const search = <MemberSearch text={view.text} q={q} label={t.search} placeholder={t.search} book onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => change({ q: next })} />;
  const chips = (
    <ChipGroup label={t.kind}>
      <Chip selected={!kind} onClick={() => change({ kind: null })}>
        {t.all}
      </Chip>
      {CONTACT_KINDS.map((k) => (
        <Chip key={k} selected={kind === k} onClick={() => change({ kind: k })}>
          {t.kinds[k]}
        </Chip>
      ))}
    </ChipGroup>
  );
  const empty =
    kind || q
      ? {
          icon: SECTION_ICON.customers,
          title: t.nothing,
          action: (
            <button type="button" className={find.goFind} onClick={() => change(ALL)}>
              {t.showAll}
            </button>
          ),
        }
      : {
          icon: SECTION_ICON.customers,
          title: t.noContacts,
          sub: t.noContactsSub,
          action: (
            <Link href="/app/diary/contacts/import" className={find.goFind}>
              {t.import}
            </Link>
          ),
        };
  const call = (c: ContactLine) =>
    c.phone ? (
      <a href={`tel:+91${c.phone}`} className={styles.quickCall} aria-label={`${messages.enquiry.call}: ${c.name}`}>
        <Icon path={PHONE} size={19} strokeWidth={1.9} />
      </a>
    ) : null;
  const columns: Column<ContactLine>[] = [
    {
      label: t.contact,
      cell: (c) => (
        <Link href={`/app/diary/contacts/${c.id}`} className={enquiry.cellLink}>
          <NameCell mark={initials(c.name)} name={c.name} sub={c.phone ? phoneText(c.phone) : messages.book.noPhone} />
        </Link>
      ),
    },
    { label: t.kind, width: 170, cell: (c) => <Badge tone={KIND_TONE[c.kind]}>{t.kinds[c.kind]}</Badge> },
    { label: t.since, width: 170, cell: (c) => dateText(c.at) },
    { label: messages.enquiry.call, width: 110, cell: (c) => call(c) ?? '—' },
    {
      label: messages.admin.view,
      width: 80,
      cell: (c) => (
        <Link href={`/app/diary/contacts/${c.id}`} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${c.name}`}>
          <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
        </Link>
      ),
    },
  ];
  return (
    <DiaryFrame>
      {wide ? (
        <ControlCard
          head={<DiaryTabs value="contacts" />}
          right={
            <div className={customers.tools}>
              {search}
              {bring}
              {add}
            </div>
          }
        >
          <div className={customers.chips}>{chips}</div>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      ) : (
        <>
          <DiaryTabs value="contacts" />
          {search}
          <div className={styles.pair}>
            {bring}
            {add}
          </div>
          {chips}
          {!list.items ? (
            list.failed ? (
              <LoadFailed onRetry={() => void list.load()} />
            ) : (
              <SkeletonList rows={4} label={messages.common.loading} />
            )
          ) : list.items.length === 0 ? (
            <div className={`${find.card} ${find.none}`}>
              <Nothing {...empty} />
            </div>
          ) : (
            <>
              <ul className={`${customers.card} ${styles.people}`}>
                {list.items.map((c) => (
                  <li key={c.id}>
                    <Link href={`/app/diary/contacts/${c.id}`} className={styles.person}>
                      <span className={enquiry.face} aria-hidden="true">
                        {initials(c.name)}
                      </span>
                      <span className={styles.personText}>
                        <b>{c.name}</b>
                        <span>
                          <Badge tone={KIND_TONE[c.kind]}>{t.kinds[c.kind]}</Badge>
                          {c.phone ? null : messages.book.noPhone}
                        </span>
                      </span>
                    </Link>
                    {call(c) ?? <Icon path={ICON.chevronRight} size={18} className={customers.go} />}
                  </li>
                ))}
              </ul>
              <ListFooter {...list.pager} />
            </>
          )}
        </>
      )}
      {adding ? (
        <ContactDialog
          kind={kind ?? undefined}
          onClose={() => setAdding(false)}
          onDone={(added, known) => {
            setAdding(false);
            toast(known ? t.known : messages.book.saved);
            // Somebody who is there already is opened; a new one stands on top of the list.
            if (known) router.push(`/app/diary/contacts/${added}`);
            else void list.load();
          }}
        />
      ) : null}
    </DiaryFrame>
  );
}
