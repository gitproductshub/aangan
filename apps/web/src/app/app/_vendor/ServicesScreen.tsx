'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { rateText, type ShopService } from '../../../components/vendor/shop-look';
import { api } from '../../../lib/api';
import { TAG } from '../../../lib/page-icons';
import banner from '../_admin/Banners.module.css';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { AddButton, ControlCard, ControlTable, RowButton, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { Fact, InfoCard } from '../_admin/InfoCard';
import { adminErrorText } from '../_admin/member-types';
import members from '../_admin/Members.module.css';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { FIRST, useList } from '../_admin/useList';
import { ServiceDialog } from './ServiceDialog';
import { ShopStrip } from './ShopStrip';
import styles from './Services.module.css';

/** "Services and rates" of a vendor (P6 "Product / service photo and rate list"; Phase 8.2), in the order in which people see them. */
export function ServicesScreen() {
  const { messages } = usePreferences();
  const t = messages.myServices;
  const toast = useToast();
  const wide = useControlTable();
  const router = useRouter();
  const [place, setPlace] = useState(FIRST);
  const list = useList<ShopService>('/vendor/services', place, setPlace);
  const [form, setForm] = useState<{ service?: ShopService } | null>(null);
  const [away, setAway] = useState<ShopService | null>(null);
  /** Phone: the service in the card. */
  const [card, setCard] = useState<string | null>(null);
  // From the Plus of the bar: the card is open at once.
  const wanted = useSearchParams().has('add');
  useEffect(() => {
    if (!wanted) return;
    setForm({});
    router.replace('/app/services', { scroll: false });
  }, [wanted, router]);

  const done = (text: string, undo?: () => void) => {
    setForm(null);
    setAway(null);
    toast(text, undo);
    void list.load();
  };
  const picture = (s: ShopService): ReactNode => (s.photo ? <img src={s.photo} alt="" className={banner.thumb} /> : <Icon path={TAG} size={20} strokeWidth={1.9} />);
  const add = <AddButton text={t.add} onClick={() => setForm({})} />;
  const strip = <ShopStrip text={t.seen} />;
  const empty = { icon: TAG, title: t.none, sub: t.noneSub, action: <Button onClick={() => setForm({})}>{t.first}</Button> };
  const rate = (s: ShopService) => rateText(s, messages.site.vendors);
  const shown = list.items?.find((s) => s.id === card);
  const some = Boolean(list.items?.length);
  return (
    <div className={wide ? `${members.page} ${control.page}` : lines.page}>
      {wide ? (
        <ControlCard head={strip} right={some ? add : undefined}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              {
                label: t.what,
                cell: (s) => (
                  <div className={members.who}>
                    <span className={banner.wideThumb}>{picture(s)}</span>
                    <div className={members.whoText}>
                      <p className={control.name}>{s.name}</p>
                    </div>
                  </div>
                ),
              },
              { label: t.rate, width: 220, cell: (s) => <span className={styles.rate}>{rate(s)}</span> },
              { label: t.about, width: 330, cell: (s) => (s.about ? <p className={styles.about}>{s.about}</p> : '—') },
            ]}
            action={{
              label: messages.admin.action,
              width: 200,
              cell: (s) => (
                <>
                  <RowButton text={t.change} name={s.name} onClick={() => setForm({ service: s })} />
                  <RowButton text={t.remove} name={s.name} onClick={() => setAway(s)} />
                </>
              ),
            }}
          />
        </ControlCard>
      ) : (
        <ControlLines list={list} add={some ? add : undefined} strip={strip} empty={empty} onOpen={(s) => setCard(s.id)} line={(s) => ({ mark: picture(s), name: s.name, sub: <p className={styles.lineRate}>{rate(s)}</p> })} />
      )}
      {shown && !form && !away ? (
        <InfoCard
          mark={picture(shown)}
          name={shown.name}
          under={<p className={styles.lineRate}>{rate(shown)}</p>}
          facts={shown.about ? <Fact label={t.about}>{shown.about}</Fact> : null}
          buttons={[
            <Button key="away" variant="secondary" fullWidth onClick={() => setAway(shown)}>
              {t.remove}
            </Button>,
            <Button key="change" fullWidth onClick={() => setForm({ service: shown })}>
              {t.change}
            </Button>,
          ]}
          onClose={() => setCard(null)}
        />
      ) : null}
      {form ? <ServiceDialog service={form.service} onClose={() => setForm(null)} onDone={() => done(messages.settings.saved)} /> : null}
      {away ? (
        <ReasonDialog
          title={t.removeTitle}
          sub={t.removeSub}
          button={t.remove}
          noReason
          danger
          send={() => api(`/vendor/services/${away.id}/remove`, { method: 'POST' })}
          onClose={() => setAway(null)}
          onDone={() => {
            const { id } = away;
            setCard(null);
            done(messages.property.removed, async () => {
              const res = await api(`/vendor/services/${id}/restore`, { method: 'POST' });
              done(res.ok ? messages.common.undone : adminErrorText(messages, res));
            });
          }}
        />
      ) : null}
    </div>
  );
}
