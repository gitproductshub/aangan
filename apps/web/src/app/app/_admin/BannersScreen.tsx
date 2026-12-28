'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { MEGAPHONE } from '../../../lib/page-icons';
import { type Banner, BannerDialog } from './BannerDialog';
import styles from './Banners.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { AddButton, ControlCard, ControlTable, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import { adminErrorText } from './member-types';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { useRefresh } from './useRefresh';

const UP = 'M6 15l6-6l6 6';
const DOWN = 'M6 9l6 6l6-6';

/** Super Admin > Banner (P1 Banner; owner, 28/12/2026): the ads on top of the public Home, in the order in which they come there. */
export function BannersScreen() {
  const { messages } = usePreferences();
  const t = messages.banners;
  const toast = useToast();
  const wide = useControlTable();
  const [items, setItems] = useState<Banner[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<{ banner?: Banner } | null>(null);
  const [away, setAway] = useState<Banner | null>(null);
  /** Phone: the banner in the card. */
  const [card, setCard] = useState<string | null>(null);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    const res = await api<{ items: Banner[] }>('/admin/banners');
    if (mine !== latest.current) return;
    setFailed(!res.ok);
    if (res.ok) setItems(res.data.items);
  }, []);
  useRefresh(load);

  const done = (text: string, undo?: () => void) => {
    setForm(null);
    setAway(null);
    toast(text, undo);
    void load();
  };
  /** Shown at once; when the server says no, the list is as it was. */
  const send = async (next: Banner[], path: string, body?: object) => {
    const before = items;
    latest.current++;
    setItems(next);
    const res = await api(path, { method: 'POST', body });
    if (!res.ok) {
      setItems(before);
      toast(adminErrorText(messages, res));
    }
    void load();
  };
  const all = items ?? [];
  const flip = (b: Banner) => send(all.map((x) => (x.id === b.id ? { ...x, shown: !b.shown } : x)), `/admin/banners/${b.id}/${b.shown ? 'off' : 'on'}`);
  const move = (b: Banner, by: 1 | -1) => {
    const at = all.findIndex((x) => x.id === b.id);
    const next = all.filter((x) => x.id !== b.id);
    next.splice(at + by, 0, b);
    return send(next, '/admin/banners/order', { ids: next.map((x) => x.id) });
  };
  const stateOf = (b: Banner): State => (!b.photo ? { tone: 'warn', text: t.noPhoto } : b.shown ? { tone: 'ok', text: t.on } : { tone: 'off', text: t.off });
  const picture = (b: Banner): ReactNode => (b.photo ? <img src={b.photo} alt="" className={styles.thumb} /> : <Icon path={MEGAPHONE} size={20} />);
  const arrows = (b: Banner) => {
    const at = all.indexOf(b);
    return (
      <span className={styles.arrows}>
        <button type="button" disabled={at === 0} aria-label={`${t.up}: ${b.title}`} onClick={() => void move(b, -1)}>
          <Icon path={UP} size={18} strokeWidth={2.2} />
        </button>
        <button type="button" disabled={at === all.length - 1} aria-label={`${t.down}: ${b.title}`} onClick={() => void move(b, 1)}>
          <Icon path={DOWN} size={18} strokeWidth={2.2} />
        </button>
      </span>
    );
  };
  const full = all.length >= LIMITS.banners;
  const add = items && !full ? <AddButton text={t.add} onClick={() => setForm({})} /> : full ? <p className={styles.full}>{fill(t.full, { n: LIMITS.banners })}</p> : null;
  const list = { items, failed, load };
  const empty = { icon: MEGAPHONE, title: t.none, sub: t.noneSub };
  const shown = all.find((b) => b.id === card);
  const facts = (b: Banner) =>
    (
      [
        [t.kind, t.kinds[b.kind]],
        [t.line, b.line],
        [t.by, b.by],
        [t.place, b.place],
        [t.price, b.price],
        [t.link, b.link],
      ] as const
    ).map(([label, value]) =>
      value ? (
        <Fact key={label} label={label}>
          {value}
        </Fact>
      ) : null,
    );
  const note = (
    <p className={styles.note}>
      {t.note}{' '}
      <Link href="/" prefetch={false}>
        {t.see}
        <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
      </Link>
    </p>
  );
  return (
    <div className={wide ? `${members.page} ${control.page}` : lines.page}>
      {wide ? (
        <ControlCard head={note} right={add}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              {
                label: t.ad,
                cell: (b) => (
                  <div className={members.who}>
                    <span className={styles.wideThumb}>{picture(b)}</span>
                    <div className={members.whoText}>
                      <p className={control.name}>{b.title}</p>
                      <p className={styles.link}>{`${t.kinds[b.kind]} · ${b.link}`}</p>
                    </div>
                  </div>
                ),
              },
              { label: t.state, width: 120, cell: (b) => <StateLine {...stateOf(b)} /> },
              { label: t.order, width: 116, cell: arrows },
            ]}
            action={{
              label: messages.admin.action,
              width: 290,
              cell: (b) => (
                <>
                  {b.photo ? <RowButton text={b.shown ? t.turnOff : t.turnOn} name={b.title} onClick={() => void flip(b)} /> : null}
                  <RowButton text={t.change} name={b.title} onClick={() => setForm({ banner: b })} />
                  <RowButton text={t.remove} name={b.title} onClick={() => setAway(b)} />
                </>
              ),
            }}
          />
        </ControlCard>
      ) : (
        <ControlLines list={list} add={add} strip={note} empty={empty} onOpen={(b) => setCard(b.id)} line={(b) => ({ mark: picture(b), name: b.title, badge: stateOf(b), sub: <p className={lines.small}>{t.kinds[b.kind]}</p> })} />
      )}
      {shown && !form && !away ? (
        <InfoCard
          mark={picture(shown)}
          name={shown.title}
          under={<StateLine {...stateOf(shown)} />}
          facts={facts(shown)}
          buttons={[
            <Button key="flip" variant="secondary" fullWidth disabled={!shown.photo} onClick={() => void flip(shown)}>
              {shown.shown ? t.turnOff : t.turnOn}
            </Button>,
            <Button key="change" fullWidth onClick={() => setForm({ banner: shown })}>
              {t.change}
            </Button>,
          ]}
          onClose={() => setCard(null)}
        >
          <div className={styles.more}>
            <span>{t.order}</span>
            {arrows(shown)}
            <button type="button" className={styles.remove} onClick={() => setAway(shown)}>
              {t.remove}
            </button>
          </div>
        </InfoCard>
      ) : null}
      {form ? <BannerDialog banner={form.banner} onClose={() => setForm(null)} onDone={() => done(messages.settings.saved)} /> : null}
      {away ? (
        <ReasonDialog
          title={t.removeTitle}
          sub={t.removeSub}
          button={t.remove}
          noReason
          danger
          send={() => api(`/admin/banners/${away.id}/remove`, { method: 'POST' })}
          onClose={() => setAway(null)}
          onDone={() => {
            const { id } = away;
            setCard(null);
            done(t.removed, async () => {
              const res = await api(`/admin/banners/${id}/restore`, { method: 'POST' });
              done(res.ok ? messages.common.undone : adminErrorText(messages, res));
            });
          }}
        />
      ) : null}
    </div>
  );
}
