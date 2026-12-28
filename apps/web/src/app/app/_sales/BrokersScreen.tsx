'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { priceText } from '../../../lib/money';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { type Column, ControlCard, ControlTable, ControlTabs, type Empty, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import members from '../_admin/Members.module.css';
import { CLOCK } from '../_admin/MembersTop';
import { StatCard } from '../_admin/StatCard';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useRefresh } from '../_admin/useRefresh';
import customers from '../_customers/Customers.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { useMember } from '../member-context';
import { MarkDeal } from './DealParts';
import styles from './Sales.module.css';
import { amountText, type CompanyBroker, type CompanyBrokers, type CompanyDeal, dealFee, dealState, salesWords } from './sales-types';

/** Two hands over a coin. */
export const FEE = 'M12 3a4.500 4.500 0 1 0 0 9a4.500 4.500 0 0 0 0-9zM12 5.600v3.800M3 16.500l3.500-1.500h4l3 1.500h-4M3 21h9l8.500-4.500-1.500-1.500-4 1.500';
type Tab = 'brokers' | 'deals';
type Show = 'all' | 'open' | 'paid';
interface View {
  tab: Tab;
  show: Show;
  place: Place;
}
/** Coming back from an agreement shows the same list (this tab of the browser). */
let kept: View = { tab: 'brokers', show: 'all', place: FIRST };

/** "Kis broker ne kitni lead / deal" and "Commission ka record" (P2; Phase 6.7, of a developer 7.10): only for the owner of the company. */
export function BrokersScreen() {
  const { messages } = usePreferences();
  const t = messages.sales;
  const wide = useControlTable();
  const [view, setView] = useState(kept);
  const [sums, setSums] = useState<CompanyBrokers['sums'] | null>(null);
  const go = (next: Partial<View>) => {
    kept = { ...view, place: FIRST, ...next };
    setView(kept);
  };
  const load = useCallback(async () => {
    const res = await api<CompanyBrokers>('/builder/brokers?limit=10');
    if (res.ok) setSums(res.data.sums);
  }, []);
  useRefresh(load);
  const { tab, show, place } = view;
  const onPlace = (next: Place) => go({ place: next });
  const tabs = (
    <ControlTabs
      label={t.which}
      options={[
        { value: 'brokers', label: t.tabs.brokers },
        { value: 'deals', label: t.tabs.deals },
      ]}
      value={tab}
      onChange={(next: Tab) => next !== tab && go({ tab: next })}
    />
  );
  return (
    <div className={customers.page}>
      <div className={wide ? members.stats : `${members.stats} ${lines.stats}`}>
        <StatCard tone={members.info} icon={SECTION_ICON.customers} label={t.stats.brokers} value={sums?.brokers} pressed={tab === 'brokers'} onClick={() => go({ tab: 'brokers' })} />
        <StatCard tone={members.info} icon={SECTION_ICON.enquiries} label={t.stats.given} value={sums?.given} href="/app/enquiries" />
        <StatCard tone={members.ok} icon={SECTION_ICON.projects} label={t.stats.deals} value={sums?.deals} pressed={tab === 'deals' && show !== 'open'} onClick={() => go({ tab: 'deals', show: 'all' })} />
        <StatCard tone={members.warn} icon={CLOCK} label={t.stats.open} value={sums ? priceText(sums.open, messages.site.money) : undefined} pressed={tab === 'deals' && show === 'open'} onClick={() => go({ tab: 'deals', show: 'open' })} />
      </div>
      {wide ? null : tabs}
      {tab === 'brokers' ? <Brokers tabs={wide ? tabs : null} place={place} onPlace={onPlace} /> : <Deals tabs={wide ? tabs : null} show={show} onShow={(next) => go({ show: next })} place={place} onPlace={onPlace} />}
    </div>
  );
}

const useSalesWords = () => salesWords(usePreferences().messages, useMember().role === 'DEVELOPER');

interface Listed {
  /** On a computer in the card of the list; null on a phone. */
  tabs: ReactNode;
  place: Place;
  onPlace: (next: Place) => void;
}
/** Every broker who sold or sells something for the company. A tap opens his newest agreement. */
function Brokers({ tabs, place, onPlace }: Listed) {
  const { messages } = usePreferences();
  const { site } = messages;
  const t = useSalesWords();
  const list = useList<CompanyBroker>('/builder/brokers', place, onPlace);
  const href = (b: CompanyBroker) => `/app/agreements/${b.id}`;
  const count = (b: CompanyBroker) => (b.projects === 1 ? t.projectOne : fill(t.projects, { n: b.projects }));
  const money = (n: number) => (n ? priceText(n, site.money) : '—');
  const empty: Empty = {
    icon: SECTION_ICON.customers,
    title: t.none,
    sub: t.noneSub,
    action: (
      <Link href="/app/projects" className={find.goFind}>
        {t.myProjects}
      </Link>
    ),
  };
  if (!tabs)
    return (
      <ControlLines
        list={list}
        empty={empty}
        line={(b) => ({
          mark: initials(b.name),
          name: b.name,
          badge: b.active ? { tone: 'ok', text: t.now } : { tone: 'off', text: t.over },
          sub: <p className={members.whoMail}>{fill(t.line, { a: b.given, b: b.deals })}</p>,
          third: b.open > 0 ? <p className={styles.owed}>{fill(t.openLine, { a: priceText(b.open, site.money) })}</p> : undefined,
          href: href(b),
        })}
      />
    );
  const columns: Column<CompanyBroker>[] = [
    {
      label: messages.agreement.broker,
      cell: (b) => (
        <Link href={href(b)} className={enquiry.cellLink}>
          <NameCell mark={initials(b.name)} name={b.name} sub={count(b)} />
        </Link>
      ),
    },
    { label: t.registered, width: 110, cell: (b) => b.registered },
    { label: t.given, width: 130, cell: (b) => b.given },
    { label: t.sold, width: 110, cell: (b) => b.deals },
    { label: t.amount, width: 140, cell: (b) => <span className={styles.money}>{money(b.amount)}</span> },
    { label: t.open, width: 140, cell: (b) => <span className={b.open > 0 ? `${styles.money} ${styles.owed}` : styles.money}>{money(b.open)}</span> },
    { label: messages.admin.status, width: 150, cell: (b) => <Badge tone={b.active ? 'ok' : 'off'}>{b.active ? t.now : t.over}</Badge> },
    {
      label: messages.admin.view,
      width: 70,
      cell: (b) => (
        <Link href={href(b)} className={enquiry.arrow} aria-label={`${messages.admin.view}: ${b.name}`}>
          <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
        </Link>
      ),
    },
  ];
  return (
    <ControlCard head={tabs}>
      <ControlTable list={list} columns={columns} empty={empty} />
    </ControlCard>
  );
}

/** Every unit that a customer of a broker bought, and whether his commission is paid. A record, never a payment. */
function Deals({ tabs, show, onShow, place, onPlace }: Listed & { show: Show; onShow: (next: Show) => void }) {
  const { messages } = usePreferences();
  const { agreement, site } = messages;
  const t = useSalesWords();
  const [open, setOpen] = useState<CompanyDeal | null>(null);
  const [paying, setPaying] = useState<CompanyDeal | null>(null);
  const list = useList<CompanyDeal>(`/builder/deals${show === 'all' ? '' : `?state=${show}`}`, place, onPlace);
  const empty: Empty = show === 'all' ? { icon: FEE, title: t.noDeals, sub: t.noDealsSub } : { icon: FEE, title: t.noInState, good: show === 'open' };
  const name = (d: CompanyDeal) => `${d.project.name ?? ''} ${d.unit}`.trim();
  const filter = (
    <div role="group" aria-label={messages.property.show} className={members.tabs}>
      {(['all', 'open', 'paid'] as const).map((s) => (
        <button key={s} type="button" aria-pressed={s === show} className={members.tab} onClick={() => s !== show && onShow(s)}>
          {t.show[s]}
        </button>
      ))}
    </div>
  );
  const cards = (
    <>
      {open ? (
        <InfoCard
          mark={<Icon path={FEE} size={24} />}
          name={name(open)}
          under={<StateLine {...dealState(open, t)} />}
          facts={
            <>
              <Fact label={agreement.broker}>{open.broker}</Fact>
              <Fact label={t.soldOn}>{dateText(open.soldAt)}</Fact>
              <Fact label={t.price}>{open.price ? priceText(open.price, site.money) : t.noAmount}</Fact>
              <Fact label={t.fee}>{dealFee(open, agreement)}</Fact>
              <Fact label={t.amount}>{amountText(open, t)}</Fact>
              {open.undoneAt ? null : <Fact label={t.paidBy}>{open.paidAt ? dateText(open.paidAt) : t.notYet}</Fact>}
              {open.undoneAt ? null : <Fact label={t.gotBy}>{open.gotAt ? dateText(open.gotAt) : t.notYet}</Fact>}
            </>
          }
          buttons={[
            <Link key="open" href={`/app/agreements/${open.agreementId}`} className={styles.toAgreement}>
              {t.toAgreement}
            </Link>,
            ...(open.paidAt || open.undoneAt
              ? []
              : [
                  <Button
                    key="paid"
                    fullWidth
                    onClick={() => {
                      setPaying(open);
                      setOpen(null);
                    }}
                  >
                    {t.paid}
                  </Button>,
                ]),
          ]}
          onClose={() => setOpen(null)}
        >
          <p className={styles.record}>{open.undoneAt ? fill(t.undone, { d: dateText(open.undoneAt) }) : t.record}</p>
        </InfoCard>
      ) : null}
      {paying ? (
        <MarkDeal
          path={`/builder/deals/${paying.id}/paid`}
          paid
          other={paying.broker}
          onDone={() => setPaying(null)}
          onClose={() => setPaying(null)}
        />
      ) : null}
    </>
  );
  if (!tabs)
    return (
      <>
        {filter}
        <ControlLines
          list={list}
          empty={empty}
          onOpen={setOpen}
          line={(d) => ({
            mark: <Icon path={FEE} size={22} />,
            name: name(d),
            badge: dealState(d, t),
            sub: <p className={members.whoMail}>{d.broker}</p>,
            third: <p className={styles.money}>{amountText(d, t)}</p>,
          })}
        />
        <p className={enquiry.quiet}>{t.record}</p>
        {cards}
      </>
    );
  const columns: Column<CompanyDeal>[] = [
    { label: t.unit, cell: (d) => <NameCell mark={<Icon path={FEE} size={20} />} square name={d.unit} sub={d.project.name} /> },
    { label: agreement.broker, width: 190, cell: (d) => d.broker },
    { label: t.price, width: 130, cell: (d) => (d.price ? priceText(d.price, site.money) : '—') },
    { label: t.amount, width: 150, cell: (d) => <span className={styles.money}>{amountText(d, t)}</span> },
    { label: t.soldOn, width: 120, cell: (d) => dateText(d.soldAt) },
    {
      label: messages.admin.status,
      width: 130,
      cell: (d) => {
        const { tone, text } = dealState(d, t);
        return <Badge tone={tone}>{text}</Badge>;
      },
    },
    { label: messages.admin.view, width: 90, cell: (d) => <RowButton text={messages.admin.view} name={name(d)} onClick={() => setOpen(d)} /> },
  ];
  return (
    <>
      <ControlCard head={tabs} right={filter}>
        <ControlTable list={list} columns={columns} empty={empty} />
      </ControlCard>
      <p className={enquiry.quiet}>{t.record}</p>
      {cards}
    </>
  );
}
