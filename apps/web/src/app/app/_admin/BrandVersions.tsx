'use client';

import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { HOUSE_ICON, OUR_NAME } from '../../../lib/brand';
import { dateText, timeText } from '../../../lib/date';
import settings from '../Settings.module.css';
import type { BrandPart, BrandView } from './brand-draft';
import styles from './Branding.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import { Fact, InfoCard, type State, StateLine } from './InfoCard';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';

interface Version extends BrandView {
  id: string;
  at: string;
  reason: string;
  changed: BrandPart[];
}

/** Every version that was published; an older one comes back with one tap (P1 "rollback"). */
export function BrandVersions({ round, onBack }: { /** Another number = there is a new one. */ round: number; onBack: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.branding;
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const [shown, setShown] = useState<Version | null>(null);
  const [asking, setAsking] = useState<Version | null>(null);
  const list = useList<Version>('/admin/brand/versions', place, setPlace);
  useEffect(() => {
    if (!round) return;
    setPlace(FIRST);
    void list.load();
    // Only for a new version; `load` is another one with every page.
  }, [round]);
  const live = (v: Version) => place.page === 1 && v.id === list.items?.[0]?.id;
  const state = (v: Version): State => (live(v) ? { tone: 'ok', text: t.live } : { tone: 'off', text: t.old });
  const when = (v: Version) => `${dateText(v.at)}, ${timeText(v.at)}`;
  const what = (v: Version) => v.changed.map((part) => t.parts[part]).join(', ');
  const mark = (v: Version) => (v.pictures.icon ? <img src={v.pictures.icon} alt="" className={styles.old} /> : <Icon path={HOUSE_ICON} size={20} strokeWidth={1.9} />);
  const name = (v: Version) => v.brand.name?.[locale] ?? v.brand.name?.en ?? OUR_NAME;
  const empty = { icon: HOUSE_ICON, title: t.noVersions, sub: t.noVersionsSub };
  return (
    <section className={styles.versions} aria-label={t.versions}>
      <div>
        <p className={settings.heading}>{t.versions}</p>
        <p className={settings.sub}>{t.versionsSub}</p>
      </div>
      {wide ? (
        <ControlCard head={null}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.when, width: 260, cell: (v) => <NameCell square mark={mark(v)} name={name(v)} sub={when(v)} /> },
              { label: t.what, cell: (v) => <span className={styles.wrap}>{what(v)}</span> },
              { label: t.why, width: 280, cell: (v) => <span className={styles.wrap}>{v.reason}</span> },
              {
                label: messages.admin.status,
                width: 120,
                cell: (v) => (
                  <Badge tone={state(v).tone === 'ok' ? 'ok' : 'off'} className={members.dotted}>
                    {state(v).text}
                  </Badge>
                ),
              },
            ]}
            action={{ label: messages.admin.action, width: 190, cell: (v) => (live(v) ? null : <RowButton text={t.again} name={when(v)} onClick={() => setAsking(v)} />) }}
          />
        </ControlCard>
      ) : (
        <ControlLines list={list} empty={empty} onOpen={setShown} line={(v) => ({ mark: mark(v), name: name(v), badge: state(v), sub: <p className={lines.small}>{when(v)}</p>, third: <p className={lines.small}>{what(v)}</p> })} />
      )}
      {shown && !asking ? (
        <InfoCard
          mark={mark(shown)}
          name={name(shown)}
          under={<StateLine {...state(shown)} />}
          facts={
            <>
              <Fact label={t.when}>{when(shown)}</Fact>
              <Fact label={t.what}>{what(shown)}</Fact>
              <Fact label={t.why}>{shown.reason}</Fact>
            </>
          }
          buttons={
            live(shown)
              ? []
              : [
                  <Button key="again" fullWidth onClick={() => setAsking(shown)}>
                    {t.again}
                  </Button>,
                ]
          }
          onClose={() => setShown(null)}
        />
      ) : null}
      {asking ? (
        <ReasonDialog
          title={t.againAsk}
          sub={t.againSub}
          button={t.again}
          send={(reason) => api(`/admin/brand/versions/${asking.id}/back`, { method: 'POST', body: { reason } })}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            setShown(null);
            onBack();
          }}
        />
      ) : null}
    </section>
  );
}
