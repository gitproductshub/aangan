'use client';

import { type ReactNode, useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { ProjectTile } from '../../../components/project/ProjectTile';
import { Tiles } from '../../../components/property/PropertyTile';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { Nothing } from '../_admin/ControlTable';
import { useRefresh } from '../_admin/useRefresh';
import { type Place, useList } from '../_admin/useList';
import agreement from '../_agreement/Agreement.module.css';
import { feeText, unitCount } from '../_agreement/agreement-types';
import customers from '../_customers/Customers.module.css';
import find from '../_find/Find.module.css';
import type { NetworkProject, ProjectsGlimpse } from '../_sales/sales-types';
import styles from './Network.module.css';
import { LOCK } from './network-types';

/** Projects that builders (V4-2; Phase 6.7) and developers (Phase 8.5) offer to every broker, as the cards that everybody sees; whose it is and the commission under each. */
export function NetworkProjects({ demo, place, onPlace }: { demo: boolean; place: Place; onPlace: (place: Place) => void }) {
  return demo ? <Glimpse /> : <All place={place} onPlace={onPlace} />;
}

function None() {
  const t = usePreferences().messages.sales.find;
  return (
    <div className={`${find.card} ${find.none}`}>
      <Nothing icon={SECTION_ICON.projects} title={t.none} sub={t.noneSub} />
    </div>
  );
}

function All({ place, onPlace }: { place: Place; onPlace: (place: Place) => void }): ReactNode {
  const { messages } = usePreferences();
  const { agreement: words, network } = messages;
  const list = useList<NetworkProject>('/network/projects', place, onPlace);
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0) return <None />;
  return (
    <>
      <Tiles panel>
        {list.items.map((n) => (
          <li key={n.id}>
            <ProjectTile line={n.project} href={n.agreement ? `/app/agreements/${n.agreement.id}` : `/app/network/projects/${n.project.id}`} state={n.agreement ? <Badge tone={n.agreement.active ? 'ok' : 'warn'}>{n.agreement.active ? network.has : network.asked}</Badge> : undefined} />
            <p className={agreement.under}>
              <b>{n.from}</b>
              <span>{[feeText(n.terms, 'PROJECT', words), n.units === null ? words.share.whole : unitCount(n.units, words, n.project.kinds)].join('  ·  ')}</span>
            </p>
          </li>
        ))}
      </Tiles>
      <ListFooter {...list.pager} />
    </>
  );
}

/** V3-11: how many there are, a few without the company, and that the rest comes with a plan. The server sends nothing more. */
function Glimpse() {
  const { messages } = usePreferences();
  const { network, sales } = messages;
  const [seen, setSeen] = useState<ProjectsGlimpse | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<ProjectsGlimpse>('/network/projects/glimpse');
    setFailed(!res.ok);
    if (res.ok) setSeen(res.data);
  }, []);
  useRefresh(load);
  if (!seen) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (seen.total === 0) return <None />;
  return (
    <>
      <section className={`${customers.card} ${styles.count}`} aria-label={network.title}>
        <p className={styles.number}>
          <b>{seen.total}</b> {sales.find.count}
        </p>
        <p className={styles.words}>{sales.find.sub}</p>
      </section>
      <Tiles panel>
        {seen.items.map((p) => (
          <li key={p.id}>
            <ProjectTile line={p} />
            <p className={styles.locked}>
              <Icon path={LOCK} size={16} strokeWidth={2} />
              {network.demo.lock}
            </p>
          </li>
        ))}
      </Tiles>
    </>
  );
}
