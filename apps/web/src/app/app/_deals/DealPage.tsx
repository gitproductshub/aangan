'use client';

import { type DealStage, OPEN_STAGES, type OpenStage } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, dayDate } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { initials } from '../../../lib/panel-nav';
import { TICK } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import book from '../_customers/Customers.module.css';
import enquiry from '../_enquiry/Enquiry.module.css';
import find from '../_find/Find.module.css';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { CameBar } from './CommissionScreen';
import { amountText, type DealFull, dealWrong, placeText, stageTone } from './deal-types';
import { CameDialog, DoneDialog } from './DealDialogs';
import { DealForm } from './DealForm';
import styles from './Deals.module.css';

const EDIT = 'M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4M13.5 6.5l4 4';
const RUPEE = 'M7 5h10M7 9h10M7 5h3a4 4 0 0 1 0 8H7l6 6';

/** Reads one deal; what is shown of it is up to the page. */
function useDeal(id: string) {
  const [deal, setDeal] = useState<DealFull | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const load = useCallback(async () => {
    const res = await api<DealFull>(`/broker/deals/${id}`);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setDeal(res.data);
  }, [id]);
  return { deal, failed, load };
}
function NotThere({ failed, onRetry }: { failed: 'gone' | 'load' | null; onRetry: () => void }) {
  const { messages } = usePreferences();
  if (failed === 'gone')
    return (
      <EmptyState
        title={messages.deal.gone}
        action={
          <Link href="/app/deals" className={find.goFind}>
            {messages.deal.title}
          </Link>
        }
      />
    );
  return failed ? <LoadFailed onRetry={onRetry} /> : <SkeletonList rows={4} label={messages.common.loading} />;
}

export function EditDeal({ id }: { id: string }) {
  const { deal, failed, load } = useDeal(id);
  // Read once: a form that is being filled in never changes by itself.
  useEffect(() => void load(), [load]);
  return deal ? <DealForm deal={deal} /> : <NotThere failed={failed} onRetry={() => void load()} />;
}

/** One deal: whom and what it is about, how far it is, and the commission with what came of it. */
export function DealPage({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.deal;
  const router = useRouter();
  const toast = useToast();
  const { deal: d, failed, load } = useDeal(id);
  useRefresh(load);
  const [asking, setAsking] = useState<'done' | 'came' | 'lost' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);

  if (!d || failed === 'gone') return <NotThere failed={failed} onRetry={() => void load()} />;
  const done = async (text: string) => {
    setAsking(null);
    toast(text);
    await load();
  };
  const send = async (path: string, body: object, text: string) => {
    setBusy(true);
    const res = await api(`/broker/deals/${id}/${path}`, { method: 'POST', body });
    setBusy(false);
    if (res.ok) await done(text);
    else toast(dealWrong(res.error.code, t.wrong));
  };
  const to = (stage: DealStage) => send('stage', { stage }, t.saved);
  const lose = async (): Promise<string | null> => {
    const res = await api(`/broker/deals/${id}/stage`, { method: 'POST', body: { stage: 'LOST' } });
    if (!res.ok) return dealWrong(res.error.code, t.wrong);
    await done(t.saved);
    return null;
  };
  const remove = async (): Promise<string | null> => {
    const res = await api(`/broker/deals/${id}/remove`, { method: 'POST', body: {} });
    if (!res.ok) return dealWrong(res.error.code, t.wrong);
    setAsking(null);
    router.replace('/app/deals');
    toast(t.deleted, () => {
      void api(`/broker/deals/${id}/restore`, { method: 'POST', body: {} }).then((back) => {
        toast(back.ok ? messages.common.undone : dealWrong(back.error.code, t.wrong));
        if (back.ok) router.push(`/app/deals/${id}`);
      });
    });
    return null;
  };
  const place = placeText(d, messages, locale);
  const at = OPEN_STAGES.indexOf(d.stage as OpenStage);
  const next = at >= 0 ? OPEN_STAGES[at + 1] : undefined;
  const over = d.stage === 'DONE' || d.stage === 'LOST';
  const left = Math.max(0, (d.feeTotal ?? 0) - d.received);
  return (
    <div className={enquiry.one}>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-label={t.facts}>
          <div className={enquiry.person}>
            <span className={enquiry.face} aria-hidden="true">
              {initials(d.name)}
            </span>
            <div className={book.who}>
              <h2 className={enquiry.name}>{d.name}</h2>
              <p className={enquiry.role}>{t.kindLong[d.kind]}</p>
            </div>
            <Link href={`/app/deals/${id}/edit`} className={book.edit} aria-label={t.change}>
              <Icon path={EDIT} size={18} strokeWidth={1.9} />
            </Link>
          </div>
          <dl className={book.facts}>
            <div>
              <dt>{t.property}</dt>
              <dd>
                {d.property ? (
                  <Link href={d.property.mine ? `/app/listings/${d.property.id}` : `/app/find/${d.property.id}`} className={styles.toPlace}>
                    {place}
                  </Link>
                ) : (
                  (place ?? '—')
                )}
              </dd>
            </div>
            <div>
              <dt>{d.kind === 'RENT' ? t.rentPrice : t.price}</dt>
              <dd>{d.amount === null ? '—' : amountText(d.kind, d.amount, messages)}</dd>
            </div>
            <div>
              <dt>{messages.book.since}</dt>
              <dd>{dateText(d.at)}</dd>
            </div>
          </dl>
          {d.note ? <p className={styles.note}>{d.note}</p> : null}
          {d.customerId ? (
            <Link href={`/app/customers/${d.customerId}`} className={book.kept}>
              {messages.book.openMine}
            </Link>
          ) : null}
        </section>
        <section className={`${property.card} ${property.part}`} aria-label={t.steps} aria-busy={busy}>
          <div className={styles.partHead}>
            <h3 className={property.partTitle}>{t.steps}</h3>
            <Badge tone={stageTone(d.stage)}>{t.stages[d.stage]}</Badge>
          </div>
          {over ? (
            <p className={property.nowText}>{`${t.stageLong[d.stage]}, ${dateText(d.stageAt)}`}</p>
          ) : (
            <ol className={styles.path}>
              {OPEN_STAGES.map((s, i) => (
                <li key={s} data-is={i < at ? 'past' : i === at ? 'now' : undefined}>
                  <button type="button" aria-current={i === at ? 'step' : undefined} disabled={busy || i === at} onClick={() => void to(s)}>
                    <span className={styles.pathMark}>{i < at ? <Icon path={TICK} size={14} strokeWidth={2.8} /> : i + 1}</span>
                    <span>{t.stageLong[s]}</span>
                    {i === at ? <small>{fill(t.sinceOf, { d: dateText(d.stageAt) })}</small> : null}
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className={property.acts}>
            {over ? (
              <Act icon="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" text={t.open} disabled={busy} onClick={() => void to(d.stage === 'DONE' ? 'PAPERS' : 'TALK')} />
            ) : (
              <>
                {next ? <Act icon={ICON.chevronRight} text={fill(t.next, { s: t.stages[next] })} first disabled={busy} onClick={() => void to(next)} /> : null}
                <Act icon={TICK} text={t.done} first={!next} disabled={busy} onClick={() => setAsking('done')} />
                <Act icon={ICON.close} text={t.lost} red disabled={busy} onClick={() => setAsking('lost')} />
              </>
            )}
          </div>
          {d.stage === 'DONE' && d.property?.mine && !d.property.sold ? (
            <div className={styles.markSold}>
              <p>{t.markSold}</p>
              <Link href={`/app/listings/${d.property.id}`}>{t.markSoldGo}</Link>
            </div>
          ) : null}
        </section>
      </div>
      <div className={enquiry.column}>
        <section className={`${property.card} ${property.part}`} aria-label={t.commission}>
          <h3 className={property.partTitle}>{t.commission}</h3>
          {d.feeTotal === null ? (
            <>
              <p className={property.nowText}>{t.noFee}</p>
              <Link href={`/app/deals/${id}/edit`} className={book.kept}>
                {t.noFeeAdd}
              </Link>
            </>
          ) : (
            <>
              <p className={styles.fee}>
                <b>{rupees(d.feeTotal)}</b>
                <small>{d.feeKind === 'AMOUNT' || d.fee === null ? t.feeKinds.AMOUNT : d.feeKind === 'PERCENT' ? `${d.fee}%` : d.fee === 1 ? t.monthOne : d.fee === 0.5 ? t.monthHalf : `${t.feeKinds.MONTHS}: ${d.fee}`}</small>
              </p>
              <CameBar received={d.received} total={d.feeTotal} />
              <dl className={styles.pair}>
                <div>
                  <dt>{t.came}</dt>
                  <dd>{rupees(d.received)}</dd>
                </div>
                <div>
                  <dt>{t.left}</dt>
                  <dd className={left > 0 ? styles.due : styles.all}>{left > 0 ? rupees(left) : t.allCame}</dd>
                </div>
              </dl>
            </>
          )}
          {d.payments.length === 0 ? null : (
            <ul className={styles.payments}>
              {d.payments.map((p) => (
                <li key={p.id}>
                  <span>{dayDate(p.day)}</span>
                  <b>{rupees(p.amount)}</b>
                  <button type="button" aria-label={fill(t.takeOut, { m: rupees(p.amount), d: dayDate(p.day) })} disabled={busy} onClick={() => void send(`payments/${p.id}/remove`, {}, t.takenOut)}>
                    <Icon path={ICON.close} size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {d.feeTotal === null || (left === 0 && d.received > 0) ? null : (
            <div className={property.acts}>
              <Act icon={RUPEE} text={t.addCame} first={d.stage === 'DONE'} disabled={busy} onClick={() => setAsking('came')} />
            </div>
          )}
          <p className={styles.record}>{t.record}</p>
        </section>
        <Act icon={ICON.close} text={t.delete} red onClick={() => setAsking('delete')} />
      </div>
      {asking === 'done' ? <DoneDialog deal={d} onClose={() => setAsking(null)} onDone={() => void done(t.saved)} /> : null}
      {asking === 'came' ? <CameDialog deal={d} onClose={() => setAsking(null)} onDone={() => void done(t.cameSaved)} /> : null}
      {asking === 'lost' ? <AskCard danger title={t.lostAsk} sub={t.lostSub} button={t.lost} yes={lose} onClose={() => setAsking(null)} /> : null}
      {asking === 'delete' ? <AskCard danger title={t.deleteAsk} sub={fill(t.deleteSub, { n: d.name })} button={t.delete} yes={remove} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}
