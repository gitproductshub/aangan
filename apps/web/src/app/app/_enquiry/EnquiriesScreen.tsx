'use client';

import { ENQUIRY_STATES, type EnquirySide, type EnquiryState } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { dateText } from '../../../lib/date';
import { TALK } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { type Column, ControlCard, ControlTable, NameCell, Nothing, useControlTable } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import { BookTabs } from '../_customers/BookTabs';
import land from '../_developer/Land.module.css';
import { RUPEE } from '../_developer/money-types';
import { LOCK } from '../_diary/DiaryFrame';
import find from '../_find/Find.module.css';
import { directoryPath } from '../../(site)/_site/site-links';
import { nameIn } from '../_property/property-types';
import { useMember } from '../member-context';
import { AskedPicture } from './AskedPicture';
import { AskedShops } from './AskedShops';
import { askedText, type EnquiryLine, isAhead, STATE_TONE, VISIT_TONE, visitText, whoText, wordsOf } from './enquiry-types';
import styles from './Enquiry.module.css';
import { ReplyCard } from './ReplyCard';
import { useEnquiryNumbers } from './useEnquiryNumbers';

interface View {
  side: EnquirySide;
  status: EnquiryState | null;
  /** Only the enquiries for this property of the member. */
  property: string | null;
  place: Place;
}
/** Coming back from one enquiry shows the same list (this tab of the browser, this login). */
let kept: { key: string; view: View } | null = null;

/** "Poochhtaachh" (P5 Bechna, Kiraye pe dena): who asked about my property, and what I asked about myself. A vendor has who asked his shop, and what they need (P6; Phase 8.3). */
export function EnquiriesScreen({ property, asked: startOut = false, only }: { property: string | null; /** Opened for what the member asked himself. */ asked?: boolean; /** Only this side: of a developer, whose own page has the tabs (Phase 7.8); of a broker and a builder the shops they asked (Phase 8.9). */ only?: EnquirySide }) {
  const { messages, locale } = usePreferences();
  const wide = useControlTable();
  const { id, role, house } = useMember();
  const vendor = role === 'VENDOR';
  /** They ask nobody but shops. */
  const shops = only === 'out' && role !== 'DEVELOPER';
  const t = wordsOf(messages, vendor || shops ? 'shop' : 'owner');
  const key = [id, property, only].join(' ');
  const one = (e: EnquiryLine) => `/app/enquiries/${shops ? 'asked/' : only ? 'land/' : ''}${e.id}`;
  const [view, setView] = useState<View>(() => (kept?.key === key && !startOut ? kept.view : { side: only ?? (startOut ? 'out' : 'in'), status: null, property, place: FIRST }));
  useEffect(() => {
    kept = { key, view };
  }, [key, view]);
  const change = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const numbers = useEnquiryNumbers(true);
  const { side, status } = view;
  const asked = new URLSearchParams({ side, ...(status && { status }), ...(view.property && { listingId: view.property }) });
  const list = useList<EnquiryLine>(`/enquiries?${asked}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const withNumber = (text: string, n: number | undefined) => (n ? `${text} (${n})` : text);
  // A broker does not ask here himself: beside it stand the customers he wrote down (Phase 5.3).
  const tabs = only || vendor || house ? null : role === 'BROKER' ? <BookTabs value="asked" /> : (
    <OptionGroup
      label={t.which}
      look={wide ? 'compact' : 'tabs'}
      options={[
        { value: 'in', label: withNumber(t.inTab, numbers?.in) },
        { value: 'out', label: withNumber(t.outTab, numbers?.out) },
      ]}
      value={side}
      onChange={(next: EnquirySide) => change({ side: next, status: null, property: null })}
    />
  );
  const filters =
    side === 'in' ? (
      <div className={styles.filters}>
        <ChipGroup label={t.status}>
          {[null, ...ENQUIRY_STATES].map((s) => (
            <Chip key={s ?? 'all'} selected={status === s} onClick={() => change({ status: s })}>
              {s ? t.states[s] : t.all}
            </Chip>
          ))}
          {view.property ? (
            <Chip selected aria-label={`${messages.admin.clear}: ${t.oneProperty}`} onClick={() => change({ property: null })}>
              {t.oneProperty}
              <Icon path={ICON.close} size={14} strokeWidth={2.4} />
            </Chip>
          ) : null}
        </ChipGroup>
      </div>
    ) : null;
  const state = (e: EnquiryLine) =>
    e.waits ? (
      <Badge tone="off">{t.waits.chip}</Badge>
    ) : isAhead(e.visit) ? (
      <Badge tone={VISIT_TONE[e.visit.state]}>{t.visit.chip[e.visit.state]}</Badge>
    ) : e.fresh ? (
      <Badge tone="warn">{t.fresh}</Badge>
    ) : e.status ? (
      <Badge tone={STATE_TONE[e.status]}>{t.states[e.status]}</Badge>
    ) : null;
  const what = (e: EnquiryLine) => (vendor && e.waits ? t.waits.line : vendor ? (e.words ?? t.ofShop.noWords) : (askedText(e, messages, locale) ?? (e.toShop ? t.ofShop.closed : t.noProperty)));
  // The name of a shop leads already: here is what it does.
  const who = (e: EnquiryLine) => (side === 'out' && e.shop ? e.shop.categories.map((c) => nameIn(c, locale)).join(', ') : whoText(e, t));
  /** For the owner the person leads, for who asked the property. */
  const mark = (e: EnquiryLine) => (side === 'out' ? <span className={styles.fill}><AskedPicture enquiry={e} /></span> : e.waits ? <Icon path={LOCK} size={18} strokeWidth={2} /> : initials(e.name ?? '?'));
  const [lead, second] = side === 'in' ? [who, what] : [what, who];
  const narrowed = status !== null || view.property !== null;
  const go = (href: string, text: string) => (
    <Link href={href} className={find.goFind}>
      {text}
    </Link>
  );
  const all = (
    <button type="button" className={find.goFind} onClick={() => change({ status: null, property: null })}>
      {t.showAll}
    </button>
  );
  const empty =
    shops
      ? { icon: TALK, title: t.noOut, sub: messages.askedShops.noneSub, action: go(directoryPath('vendors'), messages.askedShops.find) }
      : side === 'out'
      ? { icon: TALK, title: t.noOut, sub: t.noOutSub, action: go('/app/find', only ? (messages.developerHome.find[0] ?? '') : messages.find.title) }
      : narrowed
        ? { icon: TALK, title: t.noInState, sub: t.noInStateSub, action: all }
        : { icon: TALK, title: t.noIn, sub: t.noInSub, action: role === 'BROKER' ? undefined : vendor ? go('/app/shop', messages.myShop.title) : go('/app/listings/add', only ? messages.developerHome.sellAdd : messages.property.add) };
  // Only who asked for the papers of a project (Phase 7.6) has the way to them.
  const papers = numbers?.papers ? (
    <Link href="/app/locker" className={land.safe}>
      <span aria-hidden="true">
        <Icon path={LOCK} size={20} strokeWidth={1.9} />
      </span>
      <p>
        <b>{withNumber(messages.locker.ask.list, numbers.papers)}</b>
        {messages.locker.ask.listSub}
      </p>
    </Link>
  ) : null;
  const partners = numbers?.partners ? (
    <Link href="/app/partners" className={land.safe}>
      <span aria-hidden="true">
        <Icon path={RUPEE} size={20} strokeWidth={1.9} />
      </span>
      <p>
        <b>{withNumber(messages.partner.list, numbers.partners)}</b>
        {messages.partner.listSub}
      </p>
    </Link>
  ) : null;
  const reply = (
    <>
      {role === 'BROKER' && !only ? <AskedShops numbers={numbers} /> : null}
      {shops || only === 'in' ? null : papers}
      {shops || only === 'in' ? null : partners}
      {side === 'in' ? <ReplyCard /> : null}
    </>
  );

  if (wide) {
    const columns: Column<EnquiryLine>[] = [
      {
        label: side === 'in' ? t.person : shops ? t.owner : t.property,
        cell: (e) => (
          <Link href={one(e)} className={styles.cellLink}>
            <NameCell square={side === 'out'} mark={mark(e)} name={lead(e)} />
          </Link>
        ),
      },
      { label: vendor ? t.ofShop.wants : side === 'in' ? t.property : shops ? messages.askedShops.does : t.owner, width: vendor ? 460 : side === 'in' ? 300 : 200, cell: vendor ? (e) => <span className={styles.wants}>{second(e)}</span> : second },
      ...(shops ? [{ label: t.ofShop.wrote, width: 380, cell: (e: EnquiryLine) => (e.words ? <span className={styles.wants}>{e.words}</span> : '—') }] : []),
      ...(vendor || shops ? [] : [{ label: t.visitWord, width: 160, cell: (e: EnquiryLine) => (isAhead(e.visit) ? visitText(e.visit.at) : '—') }]),
      ...(shops ? [] : [{ label: messages.admin.status, width: 130, cell: (e: EnquiryLine) => state(e) ?? '—' }]),
      { label: t.since, width: 110, cell: (e) => dateText(e.at) },
      {
        label: messages.admin.view,
        width: 70,
        cell: (e) => (
          <Link href={one(e)} className={styles.arrow} aria-label={`${t.one}: ${lead(e)}`}>
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
          </Link>
        ),
      },
    ];
    return (
      <div className={styles.page}>
        {reply}
        <ControlCard head={tabs ?? filters} right={tabs ? filters : null}>
          <ControlTable list={list} columns={columns} empty={empty} />
        </ControlCard>
      </div>
    );
  }
  return (
    <div className={styles.page}>
      {tabs}
      {reply}
      {filters}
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
          <ul className={`${find.card} ${styles.lines}`}>
            {list.items.map((e) => (
              <li key={e.id}>
                <Link href={one(e)} className={styles.line}>
                  <span className={side === 'out' ? styles.shot : styles.face} aria-hidden="true">
                    {mark(e)}
                  </span>
                  <span className={styles.lineText}>
                    <span className={styles.lineTop}>
                      <b>{lead(e)}</b>
                      {state(e)}
                    </span>
                    <span className={styles.lineSub}>{second(e)}</span>
                    <span className={styles.lineSub}>{isAhead(e.visit) ? visitText(e.visit.at) : dateText(e.at)}</span>
                  </span>
                  <Icon path={ICON.chevronRight} size={18} className={styles.go} />
                </Link>
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
    </div>
  );
}
