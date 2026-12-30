'use client';

import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { type AccountRole, SECTION_ICON } from '../../../lib/panel-nav';
import { ROLE_ICONS } from '../../../lib/role-icons';
import { endUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import { openAnew, testName, testStaff } from '../TestBar';
import { Nothing } from './ControlTable';
import type { AdminListingLine } from './listing-types';
import { ListingLines } from './ListingsScreen';
import type { AdminProjectLine } from './project-types';
import { ProjectLines } from './ProjectsScreen';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import styles from './SwitchPanel.module.css';
import { FIRST, useList } from './useList';
import { useRefresh } from './useRefresh';

type TestRole = Exclude<AccountRole, 'SUPER_ADMIN'>;
/** `ready`: its panel is built. The others open too: menu, account and settings, the rest "Coming soon". */
const PANEL_CARDS: Record<TestRole, { icon: string; ready: boolean }> = {
  CUSTOMER: { icon: ROLE_ICONS.customer, ready: true },
  BROKER: { icon: ROLE_ICONS.broker, ready: true },
  BUILDER: { icon: ROLE_ICONS.builder, ready: true },
  DEVELOPER: { icon: ROLE_ICONS.developer, ready: true },
  VENDOR: { icon: ROLE_ICONS.vendor, ready: true },
  STAFF: { icon: SECTION_ICON.tickets, ready: true },
};
interface Account {
  id: string;
  role: TestRole;
  name: string;
}

interface State {
  on: boolean;
  defaults: { on: boolean };
  accounts: Account[];
}
type Asking = { what: 'open'; account: Account } | { what: 'empty' } | { what: 'fill' } | { what: 'switch' };

/** Super Admin > Manage account > Switch panel (owner, 25/12/2026; Phase 2.9): every panel for real, as its marked test account. */
export function SwitchPanelScreen() {
  const { messages } = usePreferences();
  const t = messages.switchPanel;
  const toast = useToast();
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const load = useCallback(async () => {
    const res = await api<State>('/admin/test-panel');
    setFailed(!res.ok);
    if (res.ok) setState(res.data);
  }, []);
  useRefresh(load);
  const [place, setPlace] = useState(FIRST);
  const list = useList<AdminListingLine>('/admin/listings?test=1', place, setPlace);
  const [projectPlace, setProjectPlace] = useState(FIRST);
  const projects = useList<AdminProjectLine>('/admin/projects?test=1', projectPlace, setProjectPlace);
  if (!state) {
    return (
      <>
        {failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}
      </>
    );
  }
  const { on, defaults, accounts } = state;
  const word = (value: boolean) => (value ? messages.security.on : messages.security.off);
  const close = () => setAsking(null);
  const change = (value: boolean, reason: string) => api('/admin/test-panel/switch', { method: 'POST', body: { on: value, reason } });
  const nameOf = ({ role, name }: Account) => testName(messages, role, name);
  /** What this one is good for: "Buys: searches and asks". */
  const hintOf = (a: Account) => (a.role === 'STAFF' ? t.hints.STAFF[testStaff(a.name).id ?? 'support'] : t.hints[a.role][accounts.filter((x) => x.role === a.role).indexOf(a)]);

  return (
    <>
      <div className={styles.page}>
        <section className={`${settings.card} ${styles.all}`} aria-label={t.choose}>
          <p className={settings.heading}>{t.choose}</p>
          <p className={settings.sub}>{t.chooseSub}</p>
          <ul className={styles.roles}>
            {accounts.map((account) => (
              <li key={account.id}>
                <button type="button" className={styles.role} disabled={!on} onClick={() => setAsking({ what: 'open', account })}>
                  <span className={styles.icon}>
                    <Icon path={PANEL_CARDS[account.role].icon} size={22} strokeWidth={1.9} />
                  </span>
                  <span className={styles.text}>
                    <span className={styles.name}>{nameOf(account)}</span>
                    {hintOf(account) ? <span className={styles.hint}>{hintOf(account)}</span> : null}
                    {PANEL_CARDS[account.role].ready ? null : (
                      <Badge tone="off" className={styles.state}>
                        {t.soon}
                      </Badge>
                    )}
                  </span>
                  <span className={styles.go}>
                    <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={`${settings.card} ${styles.props}`} aria-label={t.props}>
          <div className={styles.head}>
            <div>
              <p className={settings.heading}>{t.props}</p>
              <p className={settings.sub}>{t.propsSub}</p>
            </div>
            {list.items && list.total > 0 ? (
              <button type="button" className={styles.empty} onClick={() => setAsking({ what: 'empty' })}>
                {t.empty}
              </button>
            ) : null}
          </div>
          <Button variant="secondary" fullWidth onClick={() => setAsking({ what: 'fill' })}>
            {t.fill}
          </Button>
          {!list.items ? (
            list.failed ? (
              <LoadFailed onRetry={() => void list.load()} />
            ) : (
              <SkeletonList rows={2} label={messages.common.loading} />
            )
          ) : list.items.length === 0 ? (
            <Nothing icon={SECTION_ICON.listings} title={t.none} sub={t.noneSub} />
          ) : (
            <>
              <ListingLines listings={list.items} />
              <div className={styles.foot}>
                <ListFooter {...list.pager} />
              </div>
            </>
          )}
          {projects.items?.length ? (
            <>
              <p className={settings.heading}>{t.projects}</p>
              <ProjectLines projects={projects.items} />
              <div className={styles.foot}>
                <ListFooter {...projects.pager} />
              </div>
            </>
          ) : null}
        </section>
        <section className={settings.card} aria-label={t.setting}>
          <Switch label={t.setting} on={on} onText={messages.security.on} offText={messages.security.off} onChange={() => setAsking({ what: 'switch' })} />
          <p className={styles.settingSub}>{t.settingSub}</p>
          <ResetToDefault
            sub={defaults.on ? t.onSub : t.offSub}
            lines={on === defaults.on ? [] : [{ label: t.setting, now: word(on), standard: word(defaults.on) }]}
            send={(reason) => change(defaults.on, reason)}
            onDone={() => void load()}
          />
        </section>
      </div>

      {asking?.what === 'open' ? (
        <ReasonDialog
          title={fill(t.ask, { role: nameOf(asking.account) })}
          sub={t.askSub}
          button={t.open}
          noReason
          send={() => api('/admin/test-panel/open', { method: 'POST', body: { id: asking.account.id } })}
          onClose={close}
          onDone={() => void endUnfinished().then(() => openAnew('/app'))}
        />
      ) : null}
      {asking?.what === 'fill' ? (
        <ReasonDialog
          title={t.fillAsk}
          sub={t.fillSub}
          button={t.fill}
          noReason
          send={() => api<{ properties: number }>('/admin/test-panel/fill', { method: 'POST' })}
          onClose={close}
          onDone={({ properties }) => {
            close();
            toast(properties > 0 ? fill(t.filled, { n: properties }) : t.filledNone);
            void list.load();
            void projects.load();
          }}
        />
      ) : null}
      {asking?.what === 'empty' ? (
        <ReasonDialog
          title={t.emptyAsk}
          sub={t.emptySub}
          button={t.empty}
          danger
          noReason
          send={() => api('/admin/test-panel/empty', { method: 'POST' })}
          onClose={close}
          onDone={() => {
            close();
            toast(t.emptied);
            void list.load();
            void projects.load();
          }}
        />
      ) : null}
      {asking?.what === 'switch' ? (
        <ReasonDialog
          title={on ? t.offAsk : t.onAsk}
          sub={on ? t.offSub : t.onSub}
          button={on ? t.turnOff : t.turnOn}
          send={(reason) => change(!on, reason)}
          onClose={close}
          onDone={() => {
            close();
            toast(on ? t.off : t.on);
            void load();
          }}
        />
      ) : null}
    </>
  );
}
