'use client';

import type { PaidPlace } from '@aangan/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { LOCK, MEGAPHONE } from '../../../lib/page-icons';
import { endUnfinished } from '../../../lib/unfinished';
import { rupees } from '../../../lib/money';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { type Column, ControlCard, ControlTable, NameCell, Nothing, RowButton, useControlTable } from '../_admin/ControlTable';
import featured from '../_admin/Featured.module.css';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import { days, placeWrong } from '../_admin/member-types';
import { useRefresh } from '../_admin/useRefresh';
import { AskAangan } from '../_help/AskAangan';
import { payWrong } from '../_plan/pay-types';
import { usePayNow } from '../_plan/PlanShop';
import property from '../_property/Property.module.css';
import { BannerAskDialog, EventAskDialog } from './AdDialog';
import { PickOne } from './PickOne';
import styles from './Promote.module.css';
import { adPath, isAd, mayChange, mayPay, type MyPlace, type MyPlaces, PLACE_ICON, PLACE_TONE, type PlaceOffer, priceText } from './promote-types';

type Mine = MyPlace & { id: string };
type Open = { do: 'pick'; what: 'PROPERTY' | 'PROJECT' } | { do: 'ad'; what: 'BANNER' | 'EVENT'; place?: MyPlace } | { do: 'remove'; place: MyPlace };
const PAGE_OF = { SHOP: '/app/shop', BROKER: '/app/profile' };

/** "Promote" (P1 Banner, P6 "Featured promotion", V4-8; Phase 11.9): the places on the website that a member can pay for, and the ones he has. */
export function PromoteScreen() {
  const { messages, locale } = usePreferences();
  const { promote: t, pay } = messages;
  const wide = useControlTable();
  const router = useRouter();
  const toast = useToast();
  const now = usePayNow();
  const [all, setAll] = useState<MyPlaces | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  /** Phone: the one in the card. */
  const [card, setCard] = useState<{ offer: PaidPlace } | { mine: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await api<MyPlaces>('/my-places');
    setFailed(!res.ok);
    if (res.ok) setAll(res.data);
  }, []);
  useRefresh(load);
  if (!all) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const mine: Mine[] = all.mine.map((p) => ({ ...p, id: `${p.what} ${p.ref}` }));
  const wrongText = (code: string | undefined) => placeWrong(messages, code) ?? payWrong(pay, code);
  /** His bill for it, then the page where it is paid. Gives back what went wrong. */
  const buy = async (what: PaidPlace, ref: string | null): Promise<string | null> => {
    setBusy(`${what} ${ref}`);
    setWrong(null);
    const res = await api<{ id: string }>('/my-bills/place', { method: 'POST', body: { what, ...(ref && { ref }) } });
    if (!res.ok) {
      setBusy(null);
      return wrongText(res.error.code);
    }
    await endUnfinished();
    router.push(`/app/plan/${res.data.id}`);
    return null;
  };
  const show = (next: Open) => {
    setWrong(null);
    setCard(null);
    setOpen(next);
  };
  const close = () => {
    setCard(null);
    setWrong(null);
  };
  const take = (offer: PlaceOffer) => {
    const { what } = offer;
    if (isAd(what)) return show({ do: 'ad', what });
    if (what === 'PROPERTY' || what === 'PROJECT') return show({ do: 'pick', what });
    void buy(what, null).then(setWrong);
  };
  const bring = async (place: MyPlace) => {
    const res = await api(`${adPath(place.what as 'BANNER')}/${place.ref}/restore`, { method: 'POST', body: {} });
    toast(res.ok ? t.back : wrongText(res.error.code));
    void load();
  };
  const remove = async (place: MyPlace) => {
    setOpen(null);
    const res = await api(`${adPath(place.what as 'BANNER')}/${place.ref}/remove`, { method: 'POST', body: {} });
    toast(res.ok ? t.removed : wrongText(res.error.code), res.ok ? () => void bring(place) : undefined);
    void load();
  };

  const nameOf = (p: MyPlace) => p.name[locale] || t.names[p.what];
  const picture = (p: MyPlace) => (p.photo ? <img src={p.photo} alt="" loading="lazy" className={featured.photo} /> : <Icon path={PLACE_ICON[p.what]} size={20} />);
  const until = (p: MyPlace) => (p.until ? dateText(p.until) : '—');
  const offerOf = (what: PaidPlace) => all.offers.find((o) => o.what === what);
  /** Money is taken now, and nobody looks at a payment for it already. */
  const payable = (p: MyPlace) => mayPay(p) && !p.bill && Boolean(now?.open && offerOf(p.what) && !all.locked);
  const payWord = (p: MyPlace) => (p.state === 'PAY' ? fill(t.pay, { a: rupees(offerOf(p.what)?.price ?? 0) }) : t.renew);

  const dialogs = !open ? null : open.do === 'pick' ? (
    <PickOne what={open.what} onPick={(ref) => buy(open.what, ref)} onClose={() => setOpen(null)} />
  ) : open.do === 'remove' ? (
    <ConfirmDialog title={t.removeTitle} sub={t.removeSub} stay={messages.common.cancel} leave={t.remove} onStay={() => setOpen(null)} onLeave={() => void remove(open.place)} />
  ) : (
    (() => {
      const asks = {
        place: open.place,
        onClose: () => setOpen(null),
        onDone: () => {
          setOpen(null);
          toast(t.form.sent);
          void load();
        },
      };
      return open.what === 'BANNER' ? <BannerAskDialog {...asks} /> : <EventAskDialog {...asks} />;
    })()
  );

  /** Why it cannot be taken now, or its button. */
  const actionOf = (offer: PlaceOffer) => {
    const { what } = offer;
    if (all.locked) return <p className={styles.note}>{t.locked}</p>;
    if (!offer.ready && (what === 'SHOP' || what === 'BROKER')) {
      return (
        <>
          <p className={styles.note}>{t.page[what]}</p>
          <Link href={PAGE_OF[what]} className={styles.link}>
            {t.toPage[what]}
          </Link>
        </>
      );
    }
    if (offer.full) return <p className={styles.note}>{t.full}</p>;
    // A banner or an event is asked for first; the money comes after the yes.
    if (!isAd(what) && !now?.open) return null;
    return (
      <Button fullWidth size="md" variant={isAd(what) ? 'outline' : 'primary'} disabled={busy !== null} aria-busy={busy === `${what} null`} onClick={() => take(offer)}>
        {t.take[what]}
      </Button>
    );
  };
  const words = ({ what }: PlaceOffer) => (
    <>
      <p className={styles.where}>{t.where[what]}</p>
      <p className={styles.turns}>{isAd(what) ? `${t.first} ${t.turns[what]}` : t.turns[what]}</p>
    </>
  );
  const strips = (
    <>
      {all.locked ? (
        <section className={styles.locked}>
          <Icon path={LOCK} size={20} />
          <div>
            <b>{t.locked}</b>
            <p>{t.lockedSub}</p>
          </div>
          <Link href="/app/plan">{t.toPlans}</Link>
        </section>
      ) : null}
      {now && !now.open && !all.locked ? <AskAangan title={pay.soon} sub={t.soonSub} /> : null}
      {wrong && !card ? <OneLine className={styles.wrong}>{wrong}</OneLine> : null}
    </>
  );
  const none = <Nothing icon={MEGAPHONE} title={t.none[0] ?? ''} sub={t.none[1]} />;

  if (wide) {
    const columns: Column<Mine>[] = [
      { label: t.admin.place, cell: (p) => <NameCell square mark={picture(p)} name={nameOf(p)} sub={t.names[p.what]} /> },
      {
        label: t.admin.state,
        width: 340,
        cell: (p) => (
          <div>
            <StateLine tone={PLACE_TONE[p.state]} text={t.states[p.state]} />
            <p className={styles.under}>{p.reason ?? t.about[p.state]}</p>
          </div>
        ),
      },
      { label: messages.featured.lastDay, width: 130, cell: until },
    ];
    return (
      <div className={property.mine}>
        {strips}
        {mine.length ? (
          <ControlCard head={<h2 className={styles.cardTitle}>{t.mine}</h2>}>
            <ControlTable
              list={{ items: mine, failed: false, load }}
              empty={{ icon: MEGAPHONE, title: '' }}
              columns={columns}
              action={{
                label: messages.admin.action,
                width: 300,
                cell: (p) => (
                  <>
                    {p.bill ? <RowButton text={t.see} name={nameOf(p)} onClick={() => router.push(`/app/plan/${p.bill}`)} /> : null}
                    {payable(p) ? <RowButton text={payWord(p)} name={nameOf(p)} disabled={busy !== null} onClick={() => void buy(p.what, p.ref).then(setWrong)} /> : null}
                    {isAd(p.what) && mayChange(p) ? <RowButton text={t.change} name={nameOf(p)} onClick={() => show({ do: 'ad', what: p.what as 'BANNER', place: p })} /> : null}
                    {isAd(p.what) && p.state !== 'CHECK' ? <RowButton text={t.remove} name={nameOf(p)} onClick={() => show({ do: 'remove', place: p })} /> : null}
                  </>
                ),
              }}
            />
          </ControlCard>
        ) : null}
        <section aria-label={t.offers}>
          <h2 className={property.partTitle}>{t.offers}</h2>
          {all.offers.length ? (
            <div className={styles.offers} data-four={all.offers.length === 4 ? '' : undefined}>
              {all.offers.map((offer) => (
                <article key={offer.what} className={`${property.card} ${styles.offer}`}>
                  <div className={styles.top}>
                    <span className={styles.icon}>
                      <Icon path={PLACE_ICON[offer.what]} size={24} strokeWidth={1.8} />
                    </span>
                    <div>
                      <h3>{t.names[offer.what]}</h3>
                      <p className={styles.price}>
                        <b>{rupees(offer.price)}</b> {offer.days === null ? t.untilOver : days(offer.days, locale)}
                      </p>
                    </div>
                  </div>
                  {words(offer)}
                  <div className={styles.action}>{actionOf(offer)}</div>
                </article>
              ))}
            </div>
          ) : (
            <div className={`${property.card} ${property.none}`}>{none}</div>
          )}
        </section>
        {dialogs}
      </div>
    );
  }

  const one = card && 'mine' in card ? mine.find((p) => p.id === card.mine) : undefined;
  const offer = card && 'offer' in card ? offerOf(card.offer) : undefined;
  const error = wrong ? <OneLine className={styles.wrong}>{wrong}</OneLine> : null;
  return (
    <div className={property.mine}>
      {strips}
      {mine.length ? (
        <section aria-label={t.mine} className={styles.part}>
          <h2 className={property.partTitle}>{t.mine}</h2>
          <ControlLines list={{ items: mine, failed: false, load }} empty={{ icon: MEGAPHONE, title: '' }} onOpen={(p) => setCard({ mine: p.id })} line={(p) => ({ mark: picture(p), name: nameOf(p), sub: <p className={lines.small}>{p.until ? `${t.names[p.what]} · ${fill(t.until, { d: dateText(p.until) })}` : t.names[p.what]}</p>, third: <div className={lines.third}><StateLine tone={PLACE_TONE[p.state]} text={t.states[p.state]} /></div> })} />
        </section>
      ) : null}
      <section aria-label={t.offers} className={styles.part}>
        <h2 className={property.partTitle}>{t.offers}</h2>
        <ControlLines
          list={{ items: all.offers.map((o) => ({ ...o, id: o.what })), failed: false, load }}
          empty={{ icon: MEGAPHONE, title: t.none[0] ?? '', sub: t.none[1] }}
          onOpen={(o) => setCard({ offer: o.what })}
          line={(o) => ({ mark: <Icon path={PLACE_ICON[o.what]} size={20} />, name: t.names[o.what], sub: <p className={lines.small}>{priceText(t, o.price, o.days, locale)}</p>, alert: o.full && !all.locked ? t.admin.taken : undefined })}
        />
      </section>
      {dialogs ??
        (one ? (
          <InfoCard
            mark={picture(one)}
            name={nameOf(one)}
            under={<StateLine tone={PLACE_TONE[one.state]} text={t.states[one.state]} />}
            facts={
              <>
                <Fact label={t.admin.place}>{t.names[one.what]}</Fact>
                {one.until ? <Fact label={messages.featured.lastDay}>{until(one)}</Fact> : null}
                {one.reason ? <Fact label={t.reason}>{one.reason}</Fact> : null}
              </>
            }
            text={<p className={styles.where}>{t.about[one.state]}</p>}
            buttons={[
              ...(isAd(one.what) && mayChange(one)
                ? [
                    <Button key="change" fullWidth onClick={() => show({ do: 'ad', what: one.what as 'BANNER', place: one })}>
                      {t.change}
                    </Button>,
                  ]
                : []),
              ...(one.bill
                ? [
                    <Button key="see" variant="outline" fullWidth onClick={() => void endUnfinished().then(() => router.push(`/app/plan/${one.bill}`))}>
                      {t.see}
                    </Button>,
                  ]
                : []),
              ...(payable(one)
                ? [
                    <Button key="pay" fullWidth disabled={busy !== null} aria-busy={busy !== null} onClick={() => void buy(one.what, one.ref).then(setWrong)}>
                      {payWord(one)}
                    </Button>,
                  ]
                : []),
            ]}
            onClose={close}
          >
            {error}
            {isAd(one.what) && one.state !== 'CHECK' ? (
              <button type="button" className={styles.remove} onClick={() => show({ do: 'remove', place: one })}>
                {t.remove}
              </button>
            ) : null}
          </InfoCard>
        ) : offer ? (
          <InfoCard mark={<Icon path={PLACE_ICON[offer.what]} size={24} strokeWidth={1.8} />} name={t.names[offer.what]} under={<p className={styles.price}>{priceText(t, offer.price, offer.days, locale)}</p>} facts={null} text={words(offer)} onClose={close}>
            {error}
            {actionOf(offer)}
          </InfoCard>
        ) : null)}
    </div>
  );
}
