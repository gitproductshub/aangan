'use client';

import Link from 'next/link';
import type { FeatureLook } from '@aangan/validation';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { usePreferences } from '../../components/PreferencesProvider';
import { CLOCK, LOCK } from '../../lib/page-icons';
import { Nothing } from './_admin/ControlTable';
import styles from './FeatureOff.module.css';
import { ContactActions } from './ContactActions';
import { useMember } from './member-context';
import { HelpLink, StateFrame } from './StateScreen';

/** Instead of a page that Super Admin switched off (Phase 10.5): "Coming soon", a lock with the plans, or simply not here. */
export function FeatureOff({ look }: { look: FeatureLook }) {
  const t = usePreferences().messages.featureOff;
  const { role } = useMember();
  // A customer never pays for a plan.
  const plans = look === 'LOCK' && role !== 'CUSTOMER';
  return (
    <section className={styles.card}>
      <Nothing
        icon={look === 'SOON' ? CLOCK : LOCK}
        title={look === 'SOON' ? t.soonTitle : look === 'LOCK' ? t.lockTitle : t.goneTitle}
        sub={look === 'SOON' ? t.soonSub : look === 'HIDDEN' ? t.goneSub : plans ? t.lockSub : t.lockSubPlain}
        action={
          <Link href={plans ? '/app/plan' : '/app'}>
            <Button variant="primary" size="md" tabIndex={-1}>
              {plans ? t.upgrade : t.home}
            </Button>
          </Link>
        }
      />
    </section>
  );
}

/** At a line of the menu whose page is switched off: "Soon", or a small lock. */
export function OffPill({ look }: { look: FeatureLook }) {
  const t = usePreferences().messages.featureOff;
  return look === 'SOON' ? (
    <span className={styles.pill}>{t.soonPill}</span>
  ) : (
    <span className={styles.pill} role="img" aria-label={t.locked}>
      <Icon path={LOCK} size={13} />
    </span>
  );
}

/** The whole panel of this role is closed: help and his tickets stay open. */
export function PanelOff({ look }: { look: FeatureLook }) {
  const t = usePreferences().messages.featureOff;
  const soon = look === 'SOON';
  return (
    <StateFrame icon={soon ? CLOCK : LOCK} title={soon ? t.panelSoon : t.panelLock} sub={soon ? t.panelSoonSub : t.panelLockSub}>
      <ContactActions />
      <HelpLink />
    </StateFrame>
  );
}
