'use client';

import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { PAPER, TALK } from '../../../lib/page-icons';
import { endUnfinished } from '../../../lib/unfinished';
import { FORM_ICON } from '../_property/property-types';
import members from '../_admin/Members.module.css';
import { ARROW } from '../_admin/MembersTop';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { StatCard } from '../_admin/StatCard';
import { useRefresh } from '../_admin/useRefresh';
import { openAnew } from '../TestBar';
import styles from './Own.module.css';
import type { OwnNumbers } from './own-types';

const PEOPLE = 'M9 7a4 4 0 1 0 0 8a4 4 0 0 0 0-8M3 21v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1M16 3.1a4 4 0 0 1 0 7.8M21 21v-1a4 4 0 0 0-3-3.9';
const WORLD = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18';

/** Super Admin > "Aangan's property" (V4 point 9; Phase 10.9): how much stands where, what waits, and the way in. `to`: news leads to this page of it. */
export function OwnStart({ to }: { to: string | null }) {
  const t = usePreferences().messages.own;
  const [n, setN] = useState<OwnNumbers | null>(null);
  const [going, setGoing] = useState<string | null>(to);
  const load = useCallback(async () => {
    const res = await api<OwnNumbers>('/admin/own');
    if (res.ok) setN(res.data);
  }, []);
  useRefresh(load);
  const card = (tab: 'saved' | 'website' | 'network' | 'broker', tone: string | undefined, icon: string) => <StatCard tone={tone} icon={icon} label={t.tabs[tab]} value={n?.[tab]} sub={t.hint[tab]} onClick={() => setGoing(`/app?tab=${tab}`)} />;
  const waits = [n?.enquiries ? fill(t.asked, { n: n.enquiries }) : '', n?.agreements ? fill(t.toAnswer, { n: n.agreements }) : ''].filter(Boolean);
  return (
    <div className={members.page}>
      <div className={members.stats}>
        {card('saved', members.warn, SECTION_ICON.listings)}
        {card('website', members.ok, WORLD)}
        {card('network', members.info, PEOPLE)}
        {card('broker', members.info, PAPER)}
      </div>
      {waits.length > 0 ? (
        <div className={members.strip}>
          <span className={`${members.statIcon} ${members.stripIcon} ${members.warn}`}>
            <Icon path={TALK} size={18} />
          </span>
          <div className={members.stripText}>
            <p className={members.stripTitle}>{waits.join('  ·  ')}</p>
            <p className={members.stripSub}>{t.waitSub}</p>
          </div>
          <button type="button" className={members.stripButton} onClick={() => setGoing(n?.enquiries ? '/app/enquiries' : '/app/agreements')}>
            {t.open}
            <Icon path={ARROW} size={14} strokeWidth={2.4} />
          </button>
        </div>
      ) : null}
      <div className={styles.two}>
        <section className={styles.card} aria-label={t.openCard}>
          <span className={styles.mark}>
            <Icon path={FORM_ICON.HOME} size={26} />
          </span>
          <h2>{t.openCard}</h2>
          <p>{t.openSub}</p>
          <Button fullWidth onClick={() => setGoing('/app')}>
            {t.open}
          </Button>
        </section>
        <section className={styles.card} aria-label={t.how}>
          <h2>{t.how}</h2>
          <ol className={styles.steps}>
            {t.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      </div>
      {going ? <ReasonDialog title={t.ask} sub={t.askSub} button={t.open} noReason send={() => api('/admin/own/open', { method: 'POST' })} onClose={() => setGoing(null)} onDone={() => void endUnfinished().then(() => openAnew(going))} /> : null}
    </div>
  );
}
