'use client';

import { useCallback, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { useTabInAddress } from '../../../lib/useTabInAddress';
import type { PaymentSettings } from './payment-types';
import { PaymentRecord } from './PaymentRecord';
import styles from './Payment.module.css';
import { PaymentWay } from './PaymentWay';
import { useRefresh } from './useRefresh';

type Tab = 'WAY' | 'RECORD';

/** Settings > Payment (V5-17, V5-18): the locked screen design-reference/SuperAdmin-Payment-Settings.html. */
export function PaymentScreen() {
  const { messages } = usePreferences();
  const t = messages.paySet;
  const [tab, setTab] = useTabInAddress<Tab>('show', 'WAY', { RECORD: 'record' });
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<PaymentSettings>('/admin/payment');
    setFailed(!res.ok);
    if (res.ok) setSettings(res.data);
  }, []);
  useRefresh(load);
  const tabs: [Tab, string][] = [
    ['WAY', t.way],
    ['RECORD', t.record],
  ];
  return (
    <div className={styles.page}>
      <div className={styles.tabs} role="group" aria-label={t.title}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={id === tab} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'RECORD' ? (
        <PaymentRecord />
      ) : settings ? (
        <PaymentWay settings={settings} load={load} />
      ) : failed ? (
        <LoadFailed onRetry={() => void load()} />
      ) : (
        <SkeletonList rows={4} label={messages.common.loading} />
      )}
    </div>
  );
}
