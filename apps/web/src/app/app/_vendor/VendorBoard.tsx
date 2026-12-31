'use client';

import { FEWEST_RATINGS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge, type BadgeTone } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import type { ShopStars } from '../../../components/vendor/shop-look';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { monthName } from '../../../lib/date';
import { PAPER, PICTURES, REPORT, STAR, TAG } from '../../../lib/page-icons';
import { initials, SECTION_ICON } from '../../../lib/panel-nav';
import { ROLE_ICONS } from '../../../lib/role-icons';
import { Nothing } from '../_admin/ControlTable';
import members from '../_admin/Members.module.css';
import { StatCard } from '../_admin/StatCard';
import { useRefresh } from '../_admin/useRefresh';
import { type AgreementLine, aboutOf, dateLine } from '../_agreement/agreement-types';
import board from '../_board/Board.module.css';
import reports from '../_board/Reports.module.css';
import styles from '../_builder/CompanyBoard.module.css';
import { monthText } from '../_builder/SoldBars';
import { type EnquiryLine, STATE_TONE, whoText } from '../_enquiry/enquiry-types';
import { useMember } from '../member-context';
import type { OwnShop } from './vendor-types';
import own from './VendorBoard.module.css';

/** GET /vendor/dashboard (apps/api/src/vendor/board.service.ts). */
export interface VendorBoardData {
  months: { month: string; n: number }[];
  latest: EnquiryLine[];
  works: { items: AgreementLine[]; total: number };
  stars: Pick<ShopStars, 'n' | 'stars'>;
  shop: { services: number; photos: number; videos: number; badge: OwnShop['badge'] };
}

/** Coming back to Home shows it at once, then what is new (this tab, this login only). */
let kept: { memberId: string; data: VendorBoardData } | null = null;

/** The dashboard of a vendor (P6 "Customer inquiry dashboard"; Phase 8.8): who waits for him, who asked last, how many asked month by month, the work that runs, how the shop stands. */
export function VendorBoard({ asked, works }: { /** New enquiries; undefined = not known yet. */ asked: number | undefined; /** Work requests that wait for an answer. */ works: number }) {
  const { id } = useMember();
  const { messages } = usePreferences();
  const [data, setData] = useState<VendorBoardData | null>(kept && kept.memberId === id ? kept.data : null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<VendorBoardData>('/vendor/dashboard');
    setFailed(!res.ok);
    if (!res.ok) return;
    kept = { memberId: id, data: res.data };
    setData(res.data);
  }, [id]);
  useRefresh(load);
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { vendorHome: t, myRatings, developerHome } = messages;
  const [before, now] = [data.months.at(-2)?.n ?? 0, data.months.at(-1)?.n ?? 0];
  const { n, stars } = data.stars;
  return (
    <div className={styles.board}>
      <div className={`${members.stats} ${styles.today}`}>
        <StatCard tone={asked ? members.warn : members.ok} icon={SECTION_ICON.enquiries} label={t.fresh} value={asked} sub={asked ? t.call : developerHome.calm} href="/app/enquiries" />
        <StatCard tone={works ? members.warn : members.ok} icon={PAPER} label={t.requests} value={works} sub={works ? t.answer : developerHome.calm} href="/app/agreements?tab=waiting" />
        <StatCard tone={members.info} icon={REPORT} label={t.month} value={now} sub={fill(t.before, { n: before })} href="/app/enquiries" />
        <StatCard tone={members.info} icon={STAR} label={t.stars} value={stars ?? '–'} sub={n === 0 ? t.noStars : stars === null ? fill(myRatings.fewTitle, { n, m: FEWEST_RATINGS }) : fill(t.from, { n })} href="/app/ratings" />
      </div>
      <div className={styles.two}>
        <div className={styles.column}>
          <Latest lines={data.latest} />
          <Works works={data.works} />
        </div>
        <div className={styles.column}>
          <Months months={data.months} />
          <ShopCard shop={data.shop} />
        </div>
      </div>
    </div>
  );
}

function Latest({ lines }: { lines: EnquiryLine[] }) {
  const { vendorHome: t, builderHome, enquiry: e } = usePreferences().messages;
  return (
    <section className={board.part} aria-label={t.latest}>
      <div className={board.partHead}>
        <h2>{t.latest}</h2>
        {lines.length > 0 ? <Link href="/app/enquiries">{builderHome.all}</Link> : null}
      </div>
      <ul className={board.people}>
        {lines.length === 0 ? <li className={board.nobody}>{t.noLatest}</li> : null}
        {lines.map((l) => (
          <li key={l.id}>
            <Link href={`/app/enquiries/${l.id}`} className={board.person}>
              <span className={board.face} aria-hidden="true">
                {l.name ? initials(l.name) : '–'}
              </span>
              <span className={board.personText}>
                <b>{whoText(l, e)}</b>
                <span>{l.waits ? e.waits.line : (l.words ?? t.noWords)}</span>
              </span>
              <Badge tone={l.waits ? 'off' : l.fresh ? 'warn' : STATE_TONE[l.status ?? 'NEW']}>{l.waits ? e.waits.chip : l.fresh ? e.fresh : e.states[l.status ?? 'NEW']}</Badge>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Only while there is some: most shops work for customers. */
function Works({ works: { items, total } }: { works: VendorBoardData['works'] }) {
  const { messages, locale } = usePreferences();
  const { vendorHome: t, builderHome } = messages;
  if (total === 0) return null;
  return (
    <section className={board.part} aria-label={t.works}>
      <div className={board.partHead}>
        <h2>{t.works}</h2>
        <Link href="/app/agreements?tab=active">{total > items.length ? `${builderHome.all} (${total})` : builderHome.all}</Link>
      </div>
      <ul className={board.people}>
        {items.map((a) => (
          <li key={a.id}>
            <Link href={`/app/agreements/${a.id}`} className={board.person}>
              <span className={board.face} aria-hidden="true">
                {initials(a.other)}
              </span>
              <span className={board.personText}>
                <b>{a.other}</b>
                <span>{aboutOf(a, messages, locale).what}</span>
                <span>{dateLine(a, messages.agreement)}</span>
              </span>
              <Icon path={ICON.chevronRight} size={18} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A column for each month with its number on top. */
function Months({ months }: { months: VendorBoardData['months'] }) {
  const { messages, locale } = usePreferences();
  const t = messages.vendorHome;
  const all = months.reduce((n, m) => n + m.n, 0);
  const highest = Math.max(1, ...months.map((m) => m.n));
  return (
    <section className={styles.card} aria-label={t.half}>
      <div className={board.partHead}>
        <h2>{t.half}</h2>
      </div>
      {all === 0 ? (
        <Nothing icon={SECTION_ICON.enquiries} title={t.halfNone} sub={t.halfNoneSub} />
      ) : (
        <>
          <p className={styles.big}>
            <b>{all}</b> {all === 1 ? t.customer : t.customers}
          </p>
          <ul className={own.months}>
            {months.map((m) => (
              <li key={m.month} aria-label={`${monthText(m.month)}: ${m.n}`}>
                <span className={`${reports.barRoom} ${own.room}`} aria-hidden="true">
                  <b>{m.n}</b>
                  <i style={{ height: `${Math.max(3, (m.n / highest) * 78)}%` }} />
                </span>
                <span aria-hidden="true">{monthName(m.month, locale, 'short')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** What everybody finds on the page of the shop. */
function ShopCard({ shop }: { shop: VendorBoardData['shop'] }) {
  const { vendorHome: t, myServices, myShop } = usePreferences().messages;
  const { verified, waiting } = shop.badge;
  const count = (n: number, [one, many]: readonly string[]) => (n === 1 ? (one ?? '') : fill(many ?? '', { n }));
  const badge: [BadgeTone, string] = verified ? ['ok', t.verified] : waiting ? ['warn', t.checking] : ['off', t.notAsked];
  const lines: [href: string, icon: string, name: string, now: string | [BadgeTone, string]][] = [
    ['/app/services', TAG, myServices.title, shop.services ? count(shop.services, t.entries) : t.nothing],
    ['/app/old-work', PICTURES, myServices.work, [shop.photos ? count(shop.photos, t.photos) : null, shop.videos ? count(shop.videos, t.videos) : null].filter(Boolean).join(' · ') || t.nothing],
    ['/app/shop', ROLE_ICONS.vendor, myShop.badge.title, badge],
  ];
  return (
    <section className={styles.card} aria-label={t.shop}>
      <div className={board.partHead}>
        <h2>{t.shop}</h2>
      </div>
      <ul className={own.lines}>
        {lines.map(([href, icon, name, now]) => (
          <li key={href}>
            <Link href={href}>
              <Icon path={icon} size={20} strokeWidth={1.9} />
              <span>{name}</span>
              {typeof now === 'string' ? <b>{now}</b> : <Badge tone={now[0]}>{now[1]}</Badge>}
              <Icon path={ICON.chevronRight} size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
